'use strict';
// Resource Inspector (the recently-added feature) — exercised end to end: scope, full-width dropdown,
// empty-level-selection, row drill-down + scene highlight, and per-process Edit-with-return.

module.exports = {
  build: true,
  async run({ page, t }) {
    // Open + by-machine render.
    const open = await page.evaluate(() => {
      openCapacityInspectorPanel();
      const c = document.getElementById('inspectionContent');
      const sel = c.querySelector('.ci-machine-select');
      const pick = c.querySelector('.ci-pick');
      const widthEq = sel && pick ? Math.abs(sel.getBoundingClientRect().width - pick.getBoundingClientRect().width) <= 1.5 : false;
      return {
        title: document.getElementById('inspectionTitle').textContent.trim(),
        hasMachine: /ci-machine-title/.test(c.innerHTML),
        hasRows: !!c.querySelector('tr.ci-proc-row'),
        widthEq,
      };
    });
    t.eq('panel titled "Resource Inspector"', open.title, 'Resource Inspector');
    t.ok('by-machine view renders a machine', open.hasMachine);
    t.ok('process rows present', open.hasRows);
    t.ok('machine dropdown spans the panel width', open.widthEq);

    // By-level: unticking every level → nothing in scope; re-ticking → machines return.
    const levels = await page.evaluate(() => {
      const c = document.getElementById('inspectionContent');
      const radio = c.querySelector('input[name="ci-mode"][value="levels"]');
      if (!radio || radio.disabled) return { ok: false, reason: 'no levels radio' };
      radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true }));
      // untick all pills (each change re-renders → re-query each time)
      for (let i = 0; i < 12; i++) {
        const cb = document.getElementById('inspectionContent').querySelector('.ci-band-cb:checked');
        if (!cb) break;
        cb.checked = false; cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
      const emptyHtml = document.getElementById('inspectionContent').innerHTML;
      const empty = /No processes in scope/.test(emptyHtml) && !/ci-machine-title/.test(emptyHtml);
      // re-tick one
      const cb = document.getElementById('inspectionContent').querySelector('.ci-band-cb');
      if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
      const back = /ci-machine-title/.test(document.getElementById('inspectionContent').innerHTML);
      return { ok: true, empty, back };
    });
    if (!levels.ok) t.skip('by-level empty-selection', levels.reason);
    else {
      t.ok('all levels off → no machines in scope', levels.empty);
      t.ok('re-ticking a level shows machines again', levels.back);
    }

    // Back to by-machine, then drill-down a row → inline detail + scene highlight.
    const drill = await page.evaluate(() => {
      const c = document.getElementById('inspectionContent');
      const radio = c.querySelector('input[name="ci-mode"][value="machine"]');
      if (radio) { radio.checked = true; radio.dispatchEvent(new Event('change', { bubbles: true })); }
      const row = document.getElementById('inspectionContent').querySelector('tr.ci-proc-row[data-ci-proc]');
      if (!row) return { ok: false };
      row.click();
      const html = document.getElementById('inspectionContent').innerHTML;
      let hl = false; if (typeof networkGroup !== 'undefined' && networkGroup) networkGroup.traverse(o => { if (o.userData && o.userData.selectionHighlight) hl = true; });
      return {
        ok: true,
        drill: /ci-drill"/.test(html),
        stats: /allocated/.test(html) && /machine total/.test(html) && /free/.test(html),
        active: /ci-row-active/.test(html),
        highlight: hl,
      };
    });
    t.ok('found a row to drill into', drill.ok);
    t.ok('row click shows the drill-down', drill.ok && drill.drill);
    t.ok('drill-down shows allocated/total/free', drill.ok && drill.stats);
    t.ok('clicked row marked active', drill.ok && drill.active);
    t.ok('drill-down highlights the process in the scene', drill.ok && drill.highlight);

    // Per-process Edit → "Back to Inspector" returns to the list.
    const editReturn = await page.evaluate(() => {
      const ebtn = document.getElementById('inspectionContent').querySelector('.ci-edit-btn');
      if (!ebtn) return { ok: false };
      ebtn.click();
      const back = !!document.getElementById('backToInspectorBtn');
      const inEdit = /Edit Attributes/.test(document.getElementById('inspectionContent').innerHTML);
      if (back) document.getElementById('backToInspectorBtn').click();
      const returned = (typeof capacityInspectorOpen !== 'undefined' && capacityInspectorOpen)
        && document.getElementById('inspectionTitle').textContent.trim() === 'Resource Inspector';
      return { ok: true, back, inEdit, returned };
    });
    t.ok('drill-down has an "Edit this process" button', editReturn.ok && /* found */ true);
    t.ok('Edit opens the edit panel', editReturn.ok && editReturn.inEdit);
    t.ok('"← Back to Inspector" button present', editReturn.ok && editReturn.back);
    t.ok('Back returns to the Resource Inspector', editReturn.ok && editReturn.returned);

    // Close.
    const closed = await page.evaluate(() => {
      hideInspectionPanel();
      return document.getElementById('inspectionPanel').classList.contains('is-hidden') && !capacityInspectorOpen;
    });
    t.ok('× closes the inspector', closed);
  },
};
