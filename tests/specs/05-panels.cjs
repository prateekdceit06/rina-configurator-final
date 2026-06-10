'use strict';
// Panel mechanics: viz-group expand/collapse, the shared inspection drawer open/close, and the Controls-tab
// "hide control panels" slide (the small show/hide feature).

module.exports = {
  build: true,
  async run({ page, t }) {
    // viz-group collapse/expand: groups start `viz-collapsed`; clicking the header toggles it.
    const vg = await page.evaluate(() => {
      const g = document.getElementById('view-controls-panel');
      if (!g) return { found: false };
      const before = g.classList.contains('viz-collapsed');
      const header = g.querySelector('.viz-group-header');
      header.click();
      const after = g.classList.contains('viz-collapsed');
      header.click(); // restore
      return { found: true, before, after };
    });
    t.ok('view-controls viz-group exists', vg.found);
    t.ok('viz-group header click toggles collapse', vg.found && vg.before !== vg.after, `before=${vg.before} after=${vg.after}`);

    // Inspection drawer: open via Show Details on a real level process, then close.
    const insp = await page.evaluate(() => {
      const m = getLevelModel();
      const proc = Object.values(m.processes || {}).find(p => !(p.role === 'bridge-member' || (p.marks && p.marks.bridgeGroupId)));
      if (!proc) return { found: false };
      showInspectionPanel({ inspectType: 'levelProcess', levelProcId: proc.id }, null, false);
      const panel = document.getElementById('inspectionPanel');
      const openHidden = panel.classList.contains('is-hidden');
      const hasContent = document.getElementById('inspectionContent').innerHTML.length > 0;
      hideInspectionPanel();
      const closedHidden = panel.classList.contains('is-hidden');
      return { found: true, openHidden, hasContent, closedHidden };
    });
    t.ok('found a level process to inspect', insp.found);
    t.ok('inspection panel visible after Show Details', insp.found && !insp.openHidden);
    t.ok('inspection panel has rendered content', insp.found && insp.hasContent);
    t.ok('inspection panel hidden after close', insp.found && insp.closedHidden);

    // Controls tab: hide → adds a class to the panel stack; show → removes it.
    const hide = await page.evaluate(() => {
      const stack = document.getElementById('visualization-panel-stack');
      const before = stack.className;
      setPanelsHidden(true);
      const hidden = stack.className;
      setPanelsHidden(false);
      const shown = stack.className;
      return { before, hidden, shown };
    });
    t.ok('hiding panels adds a class to the stack', hide.hidden !== hide.before, `before="${hide.before}" hidden="${hide.hidden}"`);
    t.ok('showing panels restores the stack class', hide.shown === hide.before, `before="${hide.before}" shown="${hide.shown}"`);
  },
};
