'use strict';
// Bulk Edit drawer: opens, renders the category picker + live affected-count, and shares the drawer with the
// Resource Inspector (opening one closes the other).

module.exports = {
  build: true,
  async run({ page, t }) {
    const open = await page.evaluate(() => {
      openBulkEditPanel();
      const c = document.getElementById('inspectionContent');
      const sel = document.getElementById('bulkCategorySelect');
      return {
        flag: (typeof bulkEditPanelOpen !== 'undefined') ? bulkEditPanelOpen : null,
        visible: !document.getElementById('inspectionPanel').classList.contains('is-hidden'),
        hasCategory: !!sel,
        optionCount: sel ? sel.options.length : 0,
        hasAffected: /Affects|affect/i.test(c.innerHTML),
      };
    });
    t.ok('bulkEditPanelOpen flag set', open.flag === true);
    t.ok('drawer visible', open.visible);
    t.ok('category <select> rendered', open.hasCategory);
    t.ge('category select has options', open.optionCount, 2);
    t.ok('live affected-count shown', open.hasAffected);

    // Mutual exclusion: opening the Resource Inspector closes Bulk Edit.
    const mutual = await page.evaluate(() => {
      openCapacityInspectorPanel();
      return {
        bulk: (typeof bulkEditPanelOpen !== 'undefined') ? bulkEditPanelOpen : null,
        cap: (typeof capacityInspectorOpen !== 'undefined') ? capacityInspectorOpen : null,
      };
    });
    t.ok('opening Resource Inspector closes Bulk Edit', mutual.bulk === false);
    t.ok('Resource Inspector now open', mutual.cap === true);

    const closed = await page.evaluate(() => { hideInspectionPanel(); return (typeof bulkEditPanelOpen !== 'undefined') ? bulkEditPanelOpen : null; });
    t.ok('Bulk Edit closed after hide', closed === false);
  },
};
