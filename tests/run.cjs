'use strict';
/*
 * Test runner / orchestrator.
 *
 * Loads every spec in tests/specs (in filename order), runs each in its own isolated browser context, and
 * aggregates results. A spec is a module: { name, build?, allowConsoleErrors?, run(ctx) }.
 *   - build:true             → the runner builds + unboxes the model before run() (most specs need this).
 *   - allowConsoleErrors:true→ the spec deliberately triggers errors (e.g. malformed-input tests).
 *   - run(ctx)               → ctx = { page, t, h } where t is the assertion API below.
 *
 * Exit code is non-zero if ANY check fails or a spec throws → safe for CI / pre-commit.
 */
const fs = require('fs');
const path = require('path');
const h = require('./harness.cjs');

const results = []; // { spec, name, status: 'pass'|'fail'|'skip', detail }

function makeT(specName) {
  const rec = (status, name, detail) => results.push({ spec: specName, name, status, detail: detail || '' });
  return {
    ok(name, cond, detail) { rec(cond ? 'pass' : 'fail', name, cond ? '' : (detail || 'expected truthy')); return !!cond; },
    eq(name, actual, expected, detail) {
      const pass = actual === expected;
      return this.ok(name, pass, detail || `got ${JSON.stringify(actual)} · expected ${JSON.stringify(expected)}`);
    },
    ge(name, actual, min, detail) {
      const pass = typeof actual === 'number' && actual >= min;
      return this.ok(name, pass, detail || `got ${JSON.stringify(actual)} · expected >= ${min}`);
    },
    match(name, str, re, detail) {
      const pass = typeof str === 'string' && re.test(str);
      return this.ok(name, pass, detail || `"${String(str).slice(0, 80)}" !~ ${re}`);
    },
    fail(name, detail) { rec('fail', name, detail || ''); },
    skip(name, reason) { rec('skip', name, reason || ''); },
  };
}

async function runSpec(browser, spec) {
  const t = makeT(spec.name);
  const page = await h.newPage(browser);
  try {
    await h.boot(page);
    if (spec.build) {
      const b = await h.build(page);
      t.ok('model builds + unboxes', b.ok, `procs=${b.procs} layers=${b.layers} bridges=${b.bridges} up=${b.up}`);
      if (!b.ok) { return; } // a failed build makes downstream checks meaningless; report and bail this spec
    }
    await spec.run({ page, t, h });
  } catch (err) {
    t.fail('spec threw (unexpected)', String(err && err.stack || err));
  } finally {
    // Strict console-error gate (unless the spec opts in to expected errors).
    if (!spec.allowConsoleErrors) {
      const errs = page._consoleErrors || [];
      t.ok('no console/page errors', errs.length === 0, errs.slice(0, 6).join(' | '));
    }
    try { await page._context.close(); } catch (_) {}
  }
}

async function main() {
  const specDir = path.join(__dirname, 'specs');
  const files = fs.readdirSync(specDir).filter(f => f.endsWith('.cjs')).sort();
  const specs = files.map(f => Object.assign({ name: f.replace(/\.cjs$/, '') }, require(path.join(specDir, f))));

  const browser = await h.launchBrowser();
  const t0 = Date.now();
  try {
    for (const spec of specs) {
      process.stdout.write(`\n▶ ${spec.name}\n`);
      await runSpec(browser, spec);
      // live per-spec line
      const mine = results.filter(r => r.spec === spec.name);
      for (const r of mine) {
        const icon = r.status === 'pass' ? '  ✓' : r.status === 'skip' ? '  ○' : '  ✗';
        process.stdout.write(`${icon} ${r.name}${r.status !== 'pass' && r.detail ? '  — ' + r.detail : ''}\n`);
      }
    }
  } finally {
    await browser.close();
  }

  const pass = results.filter(r => r.status === 'pass').length;
  const fail = results.filter(r => r.status === 'fail').length;
  const skip = results.filter(r => r.status === 'skip').length;
  const secs = ((Date.now() - t0) / 1000).toFixed(1);

  console.log('\n' + '='.repeat(64));
  if (fail) {
    console.log('FAILURES:');
    results.filter(r => r.status === 'fail').forEach(r => console.log(`  ✗ [${r.spec}] ${r.name}${r.detail ? '  — ' + r.detail : ''}`));
  }
  if (skip) {
    console.log('SKIPPED:');
    results.filter(r => r.status === 'skip').forEach(r => console.log(`  ○ [${r.spec}] ${r.name}${r.detail ? '  — ' + r.detail : ''}`));
  }
  console.log('='.repeat(64));
  console.log(`RESULT: ${pass} passed, ${fail} failed, ${skip} skipped  (${results.length} checks, ${secs}s)`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(err => { console.error('Runner crashed:', err); process.exit(2); });
