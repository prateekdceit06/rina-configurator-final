'use strict';
// Persistence integrity: export schema is v6, the topology survives a JSON round-trip + re-hydrate, attribute
// defs persist to localStorage, and the export payload carries the expected sections.

module.exports = {
  build: true,
  async run({ page, t }) {
    const exp = await page.evaluate(() => {
      const p = buildConfigExportPayload();
      return {
        schema: p.schema, version: p.version,
        hasDefs: Array.isArray(p.attributeDefinitions) && p.attributeDefinitions.length > 0,
        hasCurrentKey: Object.prototype.hasOwnProperty.call(p, 'currentConfig'), // null on a fresh unsaved session
        hasConfigs: p.configs !== undefined && typeof p.configs === 'object',    // a map of saved configs (may be empty)
        hasCategories: Array.isArray(p.linkCategories),
      };
    });
    t.eq('export schema is rina-playground-export-v6', exp.schema, 'rina-playground-export-v6');
    t.eq('export version is 6', exp.version, 6);
    t.ok('export carries attributeDefinitions', exp.hasDefs);
    t.ok('export has a currentConfig slot', exp.hasCurrentKey);
    t.ok('export carries a configs map', exp.hasConfigs);
    t.ok('export carries linkCategories', exp.hasCategories);

    // Topology survives JSON clone + re-hydrate (no throw, structure preserved).
    const round = await page.evaluate(() => {
      const s = serializeBaseTopology();
      const posLen = (s.positions || []).length;
      const lmProcs = s.attributes && s.attributes.levelModel ? Object.keys(s.attributes.levelModel.processes || {}).length : 0;
      let clone, hydrated = false, err = null;
      try {
        clone = JSON.parse(JSON.stringify(s));     // proves it's pure JSON (no circular Three.js refs)
        const h = hydrateTopology(clone);
        hydrated = !!(h && (h.positions || h.attributes));
      } catch (e) { err = String(e && e.message || e); }
      const clonePos = clone ? (clone.positions || []).length : -1;
      const cloneProcs = clone && clone.attributes && clone.attributes.levelModel
        ? Object.keys(clone.attributes.levelModel.processes || {}).length : -1;
      return { posLen, lmProcs, clonePos, cloneProcs, hydrated, err };
    });
    t.ok('serializeBaseTopology is pure JSON (clone ok)', round.err === null, round.err || '');
    t.eq('positions preserved through clone', round.clonePos, round.posLen);
    t.eq('level-model processes preserved through clone', round.cloneProcs, round.lmProcs);
    t.ok('hydrateTopology re-ingests the clone', round.hydrated);

    // Attribute definitions persist to localStorage and parse back to an array.
    const ls = await page.evaluate(() => {
      const raw = localStorage.getItem('rina-attribute-definitions-v1');
      if (!raw) return { present: false };
      try { const a = JSON.parse(raw); return { present: true, isArray: Array.isArray(a), len: a.length }; }
      catch (e) { return { present: true, parseErr: String(e) }; }
    });
    t.ok('attribute-definitions localStorage key present', ls.present);
    t.ok('attribute-definitions parse to a non-empty array', ls.isArray && ls.len > 0, JSON.stringify(ls));
  },
};
