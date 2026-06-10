'use strict';
// Boot sanity: the page loads cleanly, the global API surface is intact, and the key DOM is present.
// This is the canary for refactors (T2–T5, B1): if a global function or element id disappears, this fails.

const REQUIRED_GLOBALS = [
  'renderRINA', 'autoBuildLevelModel', 'getLevelModel', 'getAttributeDefinitions', 'setAttributeDefinitions',
  'setUnboxProgress', 'serializeBaseTopology', 'hydrateTopology', 'computeMachineBudget', 'activeProcessConstraints',
  'hideInspectionPanel', 'showInspectionPanel', 'showAttributeEditPanel', 'getInspectionData',
  'openCapacityInspectorPanel', 'toggleCapacityInspectorPanel', 'openBulkEditPanel', 'toggleBulkEditPanel',
  'setActiveManagerPanel', 'updateManagerTabCounts', 'validateAttributeValue', 'buildConfigExportPayload',
  'collectCurrentConfig', 'applyConfig', 'setDetailsMode', 'setEditAttributesMode', 'setPanelsHidden',
  'togglePanelStack', 'inspectionReady', 'getLinkCategories', 'getAttributeProfiles', 'renderLevelModelScene',
  'clearNetwork', 'buildOverlayViews', 'getMaxRoutesPerLevel', 'propagateMachineReliability', 'focusInspectionObject',
];
const REQUIRED_ELEMENTS = [
  'renderBtn', 'initializeBtn', 'unboxBtn', 'unboxSlider', 'lockPhysicalBtn', 'nodeCount', 'linkDensity',
  'detailsModeBtn', 'editAttributesBtn', 'bulkEditBtn', 'capacityInspectorBtn',
  'inspectionPanel', 'inspectionContent', 'inspectionTitle', 'controlsTab',
  'visualization-panel-stack', 'scene-container',
  'attributeManager', 'profileManager', 'linkCategoryManager', 'appRequirementManager',
  'linkViewChecks', 'processViewChecks', 'attributeViewLegend',
];

module.exports = {
  build: false,
  async run({ page, t }) {
    const present = await page.evaluate((g) => {
      const fns = {}; g.forEach(n => { try { fns[n] = typeof eval(n) === 'function'; } catch (e) { fns[n] = false; } });
      return fns;
    }, REQUIRED_GLOBALS);
    REQUIRED_GLOBALS.forEach(n => t.ok(`global fn: ${n}`, present[n]));

    const elems = await page.evaluate((ids) => ids.map(id => !!document.getElementById(id)), REQUIRED_ELEMENTS);
    REQUIRED_ELEMENTS.forEach((id, i) => t.ok(`element #${id}`, elems[i]));

    // Attribute definitions: factory set is present, with the built-in vlink + structural ids.
    const defs = await page.evaluate(() => {
      const d = getAttributeDefinitions();
      const ids = new Set(d.map(x => x.id));
      return {
        count: d.length,
        bw: ids.has('vlink-effective-bandwidth'), lat: ids.has('vlink-end-to-end-latency'),
        rel: ids.has('vlink-reliability'), role: ids.has('process-role'), plane: ids.has('process-plane'),
      };
    });
    t.ge('attribute defs count >= 17', defs.count, 17);
    t.ok('built-in vlink Effective Bandwidth def', defs.bw);
    t.ok('built-in vlink End-to-End Latency def', defs.lat);
    t.ok('built-in vlink Reliability def', defs.rel);
    t.ok('structural process-role def', defs.role);
    t.ok('structural process-plane (Level) def', defs.plane);
  },
};
