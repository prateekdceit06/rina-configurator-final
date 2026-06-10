'use strict';
// Inspect & Edit button enable/disable + active-highlight behavior (incl. the Bulk/Resource mutual-exclusion
// cross-refresh and the shared green active glow). This is the "smallest feature" gate the user asked for.

module.exports = {
  build: true,
  async run({ page, t }) {
    // After build the four inspect tools are enabled.
    const enabled = await page.evaluate(() => ({
      details: !document.getElementById('detailsModeBtn').disabled,
      edit: !document.getElementById('editAttributesBtn').disabled,
      bulk: !document.getElementById('bulkEditBtn').disabled,
      capacity: !document.getElementById('capacityInspectorBtn').disabled,
    }));
    t.ok('Show Details enabled after build', enabled.details);
    t.ok('Edit enabled after build', enabled.edit);
    t.ok('Bulk Edit enabled after build', enabled.bulk);
    t.ok('Resource Inspector enabled after build', enabled.capacity);

    // Open Resource Inspector → it highlights + relabels; Bulk stays inactive.
    const ri = await page.evaluate(() => {
      openCapacityInspectorPanel();
      const cap = document.getElementById('capacityInspectorBtn');
      const bulk = document.getElementById('bulkEditBtn');
      return { capText: cap.textContent.trim(), capActive: cap.classList.contains('edit-active'), bulkActive: bulk.classList.contains('edit-active') };
    });
    t.eq('Resource Inspector label → "Hide Inspector"', ri.capText, 'Hide Inspector');
    t.ok('Resource Inspector button active (green glow)', ri.capActive);
    t.ok('Bulk Edit NOT active while Resource open', !ri.bulkActive);

    // Open Bulk Edit → it takes the drawer; Resource Inspector de-highlights + relabels (cross-refresh).
    const be = await page.evaluate(() => {
      openBulkEditPanel();
      const cap = document.getElementById('capacityInspectorBtn');
      const bulk = document.getElementById('bulkEditBtn');
      return { bulkActive: bulk.classList.contains('edit-active'), capActive: cap.classList.contains('edit-active'), capText: cap.textContent.trim() };
    });
    t.ok('Bulk Edit active after open', be.bulkActive);
    t.ok('Resource Inspector de-activated on switch', !be.capActive);
    t.eq('Resource Inspector relabeled back', be.capText, 'Resource Inspector');

    // Close everything → no active highlights, labels reset.
    const closed = await page.evaluate(() => {
      hideInspectionPanel();
      const cap = document.getElementById('capacityInspectorBtn');
      const bulk = document.getElementById('bulkEditBtn');
      return { capActive: cap.classList.contains('edit-active'), bulkActive: bulk.classList.contains('edit-active'), capText: cap.textContent.trim(), bulkText: bulk.textContent.trim() };
    });
    t.ok('no active highlight after close', !closed.capActive && !closed.bulkActive);
    t.eq('Resource Inspector label reset', closed.capText, 'Resource Inspector');
    t.eq('Bulk Edit label reset', closed.bulkText, 'Bulk Edit');

    // Show Details mode toggles its own active class.
    const det = await page.evaluate(() => {
      setDetailsMode(true);
      const on = document.getElementById('detailsModeBtn').classList.contains('details-active');
      setDetailsMode(false);
      const off = document.getElementById('detailsModeBtn').classList.contains('details-active');
      return { on, off };
    });
    t.ok('Show Details active class on enable', det.on);
    t.ok('Show Details active class cleared on disable', !det.off);

    // Initialize glow is OFF once a closed model exists (the "next-action" highlight logic's off-branch).
    const initGlow = await page.evaluate(() => {
      if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
      const init = document.getElementById('initializeBtn');
      return init ? init.classList.contains('mini-primary') : null;
    });
    t.ok('Initialize not glowing once model built', initGlow === false || initGlow === null);
  },
};
