'use strict';
// Build → close → unbox lifecycle produces a coherent, fully-revealed recursive model.

module.exports = {
  build: true,
  async run({ page, t }) {
    const lm = await page.evaluate(() => {
      const m = getLevelModel();
      return {
        procs: Object.keys(m.processes || {}).length,
        layers: Object.keys(m.layers || {}).length,
        bridges: Object.keys(m.bridges || {}).length,
        closed: !!m.closed,
        topBand: m.topBand, appBand: m.appBand,
        up: (typeof currentUnboxProgress !== 'undefined') ? currentUnboxProgress : 0,
      };
    });
    t.ge('processes built', lm.procs, 1);
    t.ge('layers built', lm.layers, 1);
    t.ok('model is closed after auto-build', lm.closed);
    t.ge('topBand >= 1', lm.topBand, 1);
    t.ok('appBand >= topBand', lm.appBand >= lm.topBand, `appBand=${lm.appBand} topBand=${lm.topBand}`);
    t.ok('fully unboxed (progress ~1)', lm.up >= 0.999, `up=${lm.up}`);

    // Level 1 substrate invariant: band-1 layers exist (the physical mirror is always kept).
    const band1 = await page.evaluate(() => {
      const m = getLevelModel();
      return Object.values(m.layers || {}).some(l => l.band === 1);
    });
    t.ok('Level 1 substrate present', band1);

    // serializeBaseTopology emits the level model as plain data.
    const ser = await page.evaluate(() => {
      const s = serializeBaseTopology();
      return { hasAttrs: !!(s && s.attributes), hasLM: !!(s && s.attributes && s.attributes.levelModel) };
    });
    t.ok('serializeBaseTopology has attributes', ser.hasAttrs);
    t.ok('serializeBaseTopology carries levelModel', ser.hasLM);
  },
};
