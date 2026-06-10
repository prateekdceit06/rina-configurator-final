'use strict';
// T3: writes survive a failing/disabled localStorage (no uncaught throw, one-time notice), imports warn on a
// version mismatch but still load, and a malformed file fails gracefully (no crash). Deliberately exercises an
// error path, so allowConsoleErrors is on — but we assert NO UNEXPECTED console errors ourselves.

module.exports = {
  build: false,
  allowConsoleErrors: true,
  async run({ page, t }) {
    // --- safeLocalSet: normal write works ---
    const normal = await page.evaluate(() => {
      const ok = safeLocalSet('rina-test-key', 'hi');
      const read = localStorage.getItem('rina-test-key');
      localStorage.removeItem('rina-test-key');
      return { ok, read };
    });
    t.ok('safeLocalSet returns true on success', normal.ok === true);
    t.eq('safeLocalSet actually wrote', normal.read, 'hi');

    // --- safeLocalSet: storage throwing (quota/disabled) is swallowed, returns false, notifies once, no throw ---
    const failing = await page.evaluate(() => {
      const orig = localStorage.setItem;
      localStorage.setItem = () => { throw new Error('QuotaExceededError (simulated)'); };
      let threw = false, ret = null, callerThrew = false;
      try { ret = safeLocalSet('x', 'y'); } catch (e) { threw = true; }
      // a real write path must also not throw to its caller
      try { setAttributeDefinitions(getAttributeDefinitions()); } catch (e) { callerThrew = true; }
      const title = (document.getElementById('notificationTitle') || {}).textContent || '';
      localStorage.setItem = orig; // restore
      return { threw, ret, callerThrew, title };
    });
    t.ok('safeLocalSet does not throw when storage fails', failing.threw === false);
    t.ok('safeLocalSet returns false on failure', failing.ret === false);
    t.ok('a real write path does not throw when storage fails', failing.callerThrew === false);
    t.match('a storage-failure notice is shown', failing.title, /storage/i);

    // --- import version warning: current v6 → no warning; different version → warning, still attempts load ---
    const importFile = (payload) => page.evaluate((p) => {
      const file = new File([JSON.stringify(p)], 'cfg.json', { type: 'application/json' });
      importConfigsFromFile(file);
    }, payload);

    await importFile({ schema: 'rina-playground-export-v6', version: 6, configs: {}, currentConfig: null });
    await page.waitForTimeout(250);
    const v6title = await page.evaluate(() => (document.getElementById('notificationTitle') || {}).textContent || '');
    t.ok('current-version import shows NO version warning', !/different export version/i.test(v6title), `title="${v6title}"`);

    await importFile({ schema: 'rina-playground-export-v5', version: 5, configs: {}, currentConfig: null });
    await page.waitForTimeout(250);
    const v5title = await page.evaluate(() => (document.getElementById('notificationTitle') || {}).textContent || '');
    t.match('different-version import warns', v5title, /different export version/i);

    // --- malformed JSON import fails gracefully (no crash) ---
    const before = page._consoleErrors.length;
    await page.evaluate(() => {
      const file = new File(['{ this is not valid json'], 'bad.json', { type: 'application/json' });
      importConfigsFromFile(file);
    });
    await page.waitForTimeout(250);
    const stillAlive = await page.evaluate(() => typeof getAttributeDefinitions === 'function' && Array.isArray(getAttributeDefinitions()));
    t.ok('app still alive after malformed import', stillAlive);

    // No UNEXPECTED console errors: the only allowed error is the import-failure log from the malformed file.
    const unexpected = (page._consoleErrors || []).filter(e => !/import this json|could not import/i.test(e) && !/SyntaxError|JSON/i.test(e));
    t.ok('no unexpected console errors', unexpected.length === 0, unexpected.join(' | '));
  },
};
