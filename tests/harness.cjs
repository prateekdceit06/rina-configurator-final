'use strict';
/*
 * Headless test harness for the RINA Recursive Level Model visualizer.
 *
 * The app is a static, no-build site: index.html loads js/*.js in order and ALL state lives in the page's
 * global lexical scope (top-level let/const/function), reachable from page.evaluate(). There is no module
 * system. So these tests drive the app the way a user would (DOM clicks + the real global functions) and
 * verify effects via the DOM, computed styles, the exposed globals, and the JSON export read-back.
 *
 * Design goals (professional regression net):
 *   - Deterministic: fresh browser CONTEXT per spec → isolated localStorage (factory defaults every time).
 *   - Robust: model build is retried (swiftshader can drop a frame); we wait on real conditions, not sleeps.
 *   - Strict: ANY console.error / pageerror during a spec fails that spec (unless it opts in).
 *   - Portable: resolves playwright-core + Chromium from the local install, the cached download, or env overrides.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');

// ---- playwright-core resolution (local devDependency first, then the /tmp scratch install) ----------------
let chromium;
try {
  ({ chromium } = require('playwright-core'));
} catch (e) {
  try { ({ chromium } = require('/tmp/node_modules/playwright-core')); }
  catch (e2) {
    console.error('Could not load playwright-core. Run `npm install` in the project root.');
    throw e;
  }
}

// ---- Chromium executable resolution ----------------------------------------------------------------------
function resolveChromiumPath() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  // Standard playwright cache locations (the project uses chromium-1169 with the swiftshader software renderer).
  const cacheRoots = [
    path.join(os.homedir(), 'Library/Caches/ms-playwright'),            // macOS
    path.join(os.homedir(), '.cache/ms-playwright'),                    // Linux
  ];
  const candidates = [];
  for (const root of cacheRoots) {
    if (!fs.existsSync(root)) continue;
    for (const dir of fs.readdirSync(root)) {
      if (!/^chromium-/.test(dir)) continue;
      candidates.push(
        path.join(root, dir, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'),
        path.join(root, dir, 'chrome-linux/chrome')
      );
    }
  }
  // Let playwright try its own resolution too (covers a full `npx playwright install`).
  try { const p = chromium.executablePath(); if (p && fs.existsSync(p)) candidates.unshift(p); } catch (_) {}
  const found = candidates.find(p => fs.existsSync(p));
  if (!found) {
    throw new Error('No Chromium found. Set CHROMIUM_PATH=/path/to/chromium, or run `npx playwright install chromium`.');
  }
  return found;
}

const INDEX_URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const CHROMIUM_ARGS = ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'];

async function launchBrowser() {
  return chromium.launch({
    executablePath: resolveChromiumPath(),
    headless: process.env.HEADLESS !== '0',
    args: CHROMIUM_ARGS,
  });
}

// A fresh context per spec = isolated localStorage, so attribute/profile/config mutations never leak between specs.
async function newPage(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  page._consoleErrors = [];
  page.on('console', m => { if (m.type() === 'error') page._consoleErrors.push(m.text()); });
  page.on('pageerror', e => page._consoleErrors.push('pageerror: ' + (e && e.message ? e.message : String(e))));
  page._context = context;
  return page;
}

// ---- App-driving helpers --------------------------------------------------------------------------------

// Load index.html and wait until the app's globals + key DOM are present.
async function boot(page) {
  await page.goto(INDEX_URL, { waitUntil: 'load' });
  await page.waitForFunction(
    () => typeof getAttributeDefinitions === 'function' && !!document.getElementById('renderBtn'),
    null, { timeout: 20000 }
  );
  await page.waitForTimeout(250); // let the ~100ms auto-build kick off
}

// Build the recursive level model and fully unbox it. Retried because the software renderer can occasionally
// no-op a build frame. Returns {ok, procs, layers, bridges, up}.
async function build(page) {
  let last = { ok: false };
  for (let i = 0; i < 8; i++) {
    last = await page.evaluate(() => {
      try {
        if (typeof autoBuildLevelModel === 'function') autoBuildLevelModel();
        if (typeof setUnboxProgress === 'function') setUnboxProgress(1, true);
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
      const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
      const procs = lm && lm.processes ? Object.keys(lm.processes).length : 0;
      const layers = lm && lm.layers ? Object.keys(lm.layers).length : 0;
      const bridges = lm && lm.bridges ? Object.keys(lm.bridges).length : 0;
      const up = (typeof currentUnboxProgress !== 'undefined') ? currentUnboxProgress : 0;
      return { ok: procs > 0, procs, layers, bridges, up };
    });
    if (last.ok) break;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(150);
  return last;
}

async function setTheme(page, name) {
  await page.evaluate(t => document.body.setAttribute('data-theme', t), name);
  await page.waitForTimeout(40);
}

// Read the project file (for static, non-browser assertions like default-disabled buttons / script order).
function readProjectFile(rel) {
  return fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');
}

module.exports = {
  chromium, launchBrowser, newPage, boot, build, setTheme,
  resolveChromiumPath, readProjectFile, INDEX_URL, CHROMIUM_ARGS,
};
