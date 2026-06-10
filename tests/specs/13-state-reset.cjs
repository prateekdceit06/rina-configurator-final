'use strict';
// T2: clearNetwork() must reset ALL interaction state (no flag survives a rebuild / config load), and the app
// must still rebuild cleanly afterward. Guards the state-drift class of bugs.

module.exports = {
  build: true,
  async run({ page, t, h }) {
    // Put the app into several active modes + an open drawer + a stale inspection ref.
    const before = await page.evaluate(() => {
      if (typeof setMoveNodesMode === 'function') setMoveNodesMode(true);          // move mode on
      openCapacityInspectorPanel();                                                // drawer open (capacityInspectorOpen)
      // drill a row so a selection highlight + expanded state exist
      const row = document.querySelector('#inspectionContent tr.ci-proc-row[data-ci-proc]');
      if (row) row.click();
      return {
        move: typeof moveNodesModeEnabled !== 'undefined' ? moveNodesModeEnabled : null,
        cap: capacityInspectorOpen,
        panelOpen: !document.getElementById('inspectionPanel').classList.contains('is-hidden'),
        expanded: (typeof inspectorExpanded !== 'undefined') ? inspectorExpanded : null,
      };
    });
    t.ok('precondition: move mode active', before.move === true || before.move === null);
    t.ok('precondition: Resource Inspector open', before.cap === true);
    t.ok('precondition: drawer visible', before.panelOpen);

    // Tear down (what a config load / fresh render does).
    const after = await page.evaluate(() => {
      clearNetwork();
      const flag = (n) => { try { return eval(n); } catch (e) { return '<undef>'; } };
      return {
        details: flag('detailsModeEnabled'), edit: flag('editAttributesModeEnabled'),
        move: flag('moveNodesModeEnabled'), pan: flag('panModeEnabled'), pgMode: flag('playgroundMode'),
        bulk: flag('bulkEditPanelOpen'), cap: flag('capacityInspectorOpen'),
        bulkSelect: flag('bulkSelectModeEnabled'), bulkCopy: flag('bulkCopyMode'),
        editFromInsp: flag('editFromInspector'), returnState: flag('inspectorReturnState'),
        expanded: flag('inspectorExpanded'), currInsp: flag('currentInspection'),
        focused: flag('focusedInspectionObject'),
        selSize: (typeof bulkSelection !== 'undefined' && bulkSelection.size != null) ? bulkSelection.size : -1,
        panelHidden: document.getElementById('inspectionPanel').classList.contains('is-hidden'),
      };
    });
    t.ok('details mode reset', after.details === false);
    t.ok('edit mode reset', after.edit === false);
    t.ok('move mode reset', after.move === false);
    t.ok('pan mode reset', after.pan === false);
    t.eq('playground tool reset to none', after.pgMode, 'none');
    t.ok('Bulk Edit flag reset', after.bulk === false);
    t.ok('Resource Inspector flag reset', after.cap === false);
    t.ok('bulk-select mode reset', after.bulkSelect === false);
    t.ok('bulk-copy mode reset', after.bulkCopy === false);
    t.ok('inspector edit-handoff flag reset', after.editFromInsp === false);
    t.ok('inspector return-state cleared', after.returnState === null);
    t.ok('inspector expanded-row cleared', after.expanded === null);
    t.ok('current inspection cleared', after.currInsp === null);
    t.ok('focused inspection object cleared', after.focused === null);
    t.eq('bulk selection emptied', after.selSize, 0);
    t.ok('inspection drawer hidden after teardown', after.panelHidden);

    // Recovery: the app rebuilds cleanly after the reset.
    await page.evaluate(() => { if (typeof renderRINA === 'function') renderRINA(); });
    await page.waitForTimeout(200);
    const rebuilt = await h.build(page);
    t.ok('app rebuilds after reset', rebuilt.ok, `procs=${rebuilt.procs}`);
  },
};
