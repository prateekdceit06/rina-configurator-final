'use strict';
// Resource Inspector: "Edit this process" has a GREEN glow, "Close" has a RED glow. (Dark-only since B2 removed
// the light theme.)

module.exports = {
  build: true,
  async run({ page, t, h }) {
    const styles = await page.evaluate(() => {
      openCapacityInspectorPanel();
      const row = document.querySelector('#inspectionContent tr.ci-proc-row[data-ci-proc]');
      if (row) row.click();   // expand the drill-down so "Edit this process" exists
      const edit = document.querySelector('#inspectionContent .ci-edit-btn');
      const close = document.getElementById('ciCloseBtn');
      const read = (el) => el ? (() => { const s = getComputedStyle(el); return (s.boxShadow || '') + ' | ' + (s.borderColor || ''); })() : null;
      const out = { edit: read(edit), close: read(close) };
      hideInspectionPanel();
      return out;
    });
    const has = (str, rgbs) => !!str && rgbs.some(rgb => str.includes(rgb));
    // dark palette: green rgb(20,184,166), red rgb(255,77,87).
    t.ok('"Edit this process" exists', styles.edit != null);
    t.ok('Edit button has a GREEN glow', has(styles.edit, ['20, 184, 166']), `style="${styles.edit}"`);
    t.ok('Close button exists', styles.close != null);
    t.ok('Close button has a RED glow', has(styles.close, ['255, 77, 87']), `style="${styles.close}"`);
  },
};
