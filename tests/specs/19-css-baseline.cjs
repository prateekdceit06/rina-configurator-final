'use strict';
/*
 * B2.0 — DARK-theme computed-style baseline (the CSS-audit gate).
 *
 * Captures getComputedStyle for a curated matrix of representative elements/states in DARK theme and asserts it
 * stays byte-identical across the B2 CSS cleanup (light-theme removal, !important strip, dead-code removal, dedup).
 * The dark theme is what every user sees by default; it MUST NOT change. Light theme is being removed on purpose,
 * so this baseline is dark-only.
 *
 *   - First run (or UPDATE_CSS_BASELINE=1): writes tests/css-baseline.dark.json and passes.
 *   - Later runs: compares each captured value and FAILS on any drift (reports the first dozen diffs).
 *
 * Re-bless ONLY when a dark value legitimately changes: `UPDATE_CSS_BASELINE=1 npm test`.
 */
const fs = require('fs');
const path = require('path');

const SNAP_PATH = path.resolve(__dirname, '..', 'css-baseline.dark.json');

// The curated property set — the things a CSS edit would plausibly shift.
const PROPS = [
  'color', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderTopStyle',
  'borderRadius', 'boxShadow', 'fontSize', 'fontWeight', 'fontFamily', 'fontStyle',
  'display', 'paddingTop', 'paddingLeft', 'marginTop', 'opacity', 'textAlign',
  'width', 'height', 'textTransform', 'letterSpacing',
];

module.exports = {
  build: true,
  async run({ page, t, h }) {
    await h.setTheme(page, 'dark');

    // One big evaluate: open each needed surface, snapshot it, close it. Returns a flat map of key → {prop:value}.
    const current = await page.evaluate((PROPS) => {
      const snap = (el) => { if (!el) return null; const s = getComputedStyle(el); const o = {}; for (const p of PROPS) o[p] = s[p]; return o; };
      const sel = (q) => snap(document.querySelector(q));
      const out = {};

      // --- Scene 1: base chrome (no panel open) ---
      out['body'] = snap(document.body);
      ['#renderBtn', '#loadConfigBtn', '#importConfigsBtn', '#deleteConfigBtn', '#exportConfigsBtn',
       '#saveConfigBtn', '.viz-group', '.viz-group .viz-group-header', '#config-section',
       '#visualization-controls', '#controlsTab'].forEach(q => { out[q] = sel(q); });

      // --- Scene 2: manager tab bar (4 tabs, count badges) + an open panel body ---
      const tabs = document.querySelectorAll('.manager-tab');
      tabs.forEach((tb, i) => { out['.manager-tab#' + i] = snap(tb); });
      out['.manager-tab-count'] = sel('.manager-tab-count');
      if (tabs[0]) tabs[0].click(); // open the first manager panel
      out['.manager-tab.is-active'] = sel('.manager-tab.is-active');
      out['.attribute-manager:not(.collapsed)'] = sel('.attribute-manager:not(.collapsed)');
      out['.attribute-scope-title'] = sel('.attribute-scope-title');
      out['.attribute-scope-title>span:last-child'] = sel('.attribute-scope-title > span:last-child');
      out['.attribute-row'] = sel('.attribute-row');
      out['.attribute-form'] = sel('.attribute-form');
      out['.attribute-form input'] = sel('.attribute-form input');
      out['.mini-action'] = sel('.mini-action');
      out['.mini-primary'] = sel('.mini-primary');
      out['.secondary-button'] = sel('.secondary-button');
      out['.pill-toggle'] = sel('.pill-toggle');
      if (tabs[0]) tabs[0].click(); // close it again

      // --- Scene 3: Resource Inspector view in the floating inspection panel ---
      if (typeof openCapacityInspectorPanel === 'function') {
        openCapacityInspectorPanel();
        out['#inspectionPanel'] = sel('#inspectionPanel');
        out['#inspectionTitle'] = sel('#inspectionTitle');
        out['.ci-chip'] = sel('.ci-chip');
        out['.ci-table'] = sel('.ci-table');
        out['.ci-mode label'] = sel('.ci-mode label');
        const row = document.querySelector('#inspectionContent tr.ci-proc-row[data-ci-proc]');
        if (row) row.click(); // expand drill-down → Edit button + drill card exist
        out['.ci-drill-card'] = sel('.ci-drill-card');
        out['.ci-edit-btn'] = sel('.ci-edit-btn');
        out['#ciCloseBtn'] = snap(document.getElementById('ciCloseBtn'));
        if (typeof hideInspectionPanel === 'function') hideInspectionPanel();
      }

      // --- Scene 4: machine Edit view (budget readout + editable cards) ---
      try {
        const mid = Number(Object.keys(baseTopology.attributes.physicalNodes)[0]);
        showAttributeEditPanel({ inspectType: 'machine', nodeId: mid, machineId: mid }, null, false);
        out['.machine-budget'] = sel('.machine-budget');
        out['.machine-budget-title'] = sel('.machine-budget-title');
        out['.machine-budget-grid'] = sel('.machine-budget-grid');
        out['.attribute-edit-row'] = sel('.attribute-edit-row');
        out['.attribute-edit-label strong'] = sel('.attribute-edit-label strong');
        out['#inspectionPanel .mini-action'] = sel('#inspectionPanel .mini-action');
        out['#inspectionPanel input'] = sel('#inspectionPanel input');
        if (typeof hideInspectionPanel === 'function') hideInspectionPanel();
      } catch (e) { /* leave those keys absent */ }

      // Drop nulls so the baseline only bakes elements that actually exist now.
      Object.keys(out).forEach(k => { if (out[k] == null) delete out[k]; });
      return out;
    }, PROPS);

    const elementCount = Object.keys(current).length;
    t.ge('captured a meaningful element matrix', elementCount, 20);

    if (process.env.UPDATE_CSS_BASELINE || !fs.existsSync(SNAP_PATH)) {
      fs.writeFileSync(SNAP_PATH, JSON.stringify(current, null, 2) + '\n');
      t.ok('dark baseline written (first run / re-blessed)', true, `${elementCount} elements → ${SNAP_PATH}`);
      return;
    }

    const base = JSON.parse(fs.readFileSync(SNAP_PATH, 'utf8'));
    const baseKeys = Object.keys(base);
    const mismatches = [];
    for (const k of baseKeys) {
      const b = base[k], c = current[k];
      if (!c) { mismatches.push(`${k}: MISSING now (was present at baseline)`); continue; }
      for (const p of Object.keys(b)) {
        if (b[p] !== c[p]) mismatches.push(`${k}.${p}: "${b[p]}" → "${c[p]}"`);
      }
    }
    t.ok(`dark computed-style baseline unchanged (${baseKeys.length} elements)`,
         mismatches.length === 0, mismatches.slice(0, 12).join('  ;  '));
  },
};
