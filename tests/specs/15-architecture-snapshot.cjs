'use strict';
// T5: getArchitectureSnapshot() — a read-only, pure-JSON snapshot for external/automated consumers. Must contain
// the architecture data, be free of Three.js / live refs, and never mutate state.

module.exports = {
  build: true,
  async run({ page, t }) {
    const snap = await page.evaluate(() => {
      const s = getArchitectureSnapshot();
      // Stringify here proves it's pure JSON (would throw on a circular / Three.js ref); return shape facts.
      let stringifyOk = true; try { JSON.stringify(s); } catch (e) { stringifyOk = false; }
      const lmProcs = s && s.topology && s.topology.attributes && s.topology.attributes.levelModel
        ? Object.keys(s.topology.attributes.levelModel.processes || {}).length : -1;
      return {
        stringifyOk,
        schema: s && s.schema,
        hasTopology: !!(s && s.topology && s.topology.attributes),
        defsIsArray: Array.isArray(s && s.attributeDefinitions),
        defsLen: s && s.attributeDefinitions ? s.attributeDefinitions.length : -1,
        catsIsArray: Array.isArray(s && s.linkCategories),
        profsIsArray: Array.isArray(s && s.attributeProfiles),
        config: s && s.config,
        lmProcs,
      };
    });
    t.ok('snapshot is pure JSON (stringify ok)', snap.stringifyOk);
    t.eq('snapshot schema tag', snap.schema, 'rina-architecture-snapshot-v1');
    t.ok('snapshot carries topology.attributes', snap.hasTopology);
    t.ok('attributeDefinitions is an array', snap.defsIsArray);
    t.ge('attributeDefinitions non-empty', snap.defsLen, 17);
    t.ok('linkCategories is an array', snap.catsIsArray);
    t.ok('attributeProfiles is an array', snap.profsIsArray);
    t.ok('config present', !!snap.config);
    t.ok('config.physicalPlaneLocked true after build', snap.config && snap.config.physicalPlaneLocked === true);
    t.ok('config.closed true after build', snap.config && snap.config.closed === true);
    t.ge('config.topBand >= 1', snap.config ? snap.config.topBand : 0, 1);
    t.ge('snapshot level-model has processes', snap.lmProcs, 1);

    // Snapshot topology matches the canonical serializer (consistency).
    const match = await page.evaluate(() => {
      const a = JSON.stringify(getArchitectureSnapshot().topology);
      const b = JSON.stringify(serializeBaseTopology());
      return a === b;
    });
    t.ok('snapshot.topology deep-equals serializeBaseTopology()', match);

    // Read-only: calling it (and mutating the result) does not change internal state.
    const readonly = await page.evaluate(() => {
      const before = Object.keys(getLevelModel().processes || {}).length;
      const s = getArchitectureSnapshot();
      // Mutate the returned snapshot aggressively.
      if (s.topology && s.topology.attributes && s.topology.attributes.levelModel) s.topology.attributes.levelModel.processes = {};
      s.attributeDefinitions.length = 0;
      const after = Object.keys(getLevelModel().processes || {}).length;
      const defsAfter = getAttributeDefinitions().length;
      return { before, after, defsAfter };
    });
    t.eq('mutating snapshot does not change the live level model', readonly.after, readonly.before);
    t.ge('mutating snapshot does not change the live attribute defs', readonly.defsAfter, 17);
  },
};
