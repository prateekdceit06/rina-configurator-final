'use strict';
// Late, distinct-machine application-endpoint selection (auto mode). App endpoints are no longer pre-marked on
// band 2; they are chosen after bridging, guaranteed to N (floor guard) and spread across distinct machines.

// Build the auto level model with a chosen node count / seed / N (no page reload). Retried — swiftshader can
// no-op a frame. Returns the closed model summary.
async function buildWith(page, { nodes, density, seed, n }) {
  let last = { ok: false };
  for (let i = 0; i < 8; i++) {
    last = await page.evaluate((cfg) => {
      const set = (id, v) => { const el = document.getElementById(id); if (el) { el.value = String(v); if (el.dataset) el.dataset.userset = '1'; } };
      set('nodeCount', cfg.nodes); set('linkDensity', cfg.density); set('topologySeed', cfg.seed); set('bridgeSeed', cfg.seed);
      set('autoAppCount', cfg.n);
      try {
        if (typeof renderRINA === 'function') renderRINA();          // rebuild the Wire from these inputs
        if (typeof autoBuildLevelModel === 'function') autoBuildLevelModel();
      } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
      const m = (typeof getLevelModel === 'function') ? getLevelModel() : null;
      if (!m || !m.processes) return { ok: false };
      const top = Object.values(m.processes).filter(p => p.band === m.topBand);
      const apps = top.filter(p => p.role === 'application');
      return {
        ok: top.length > 0 && !!m.closed,
        closed: !!m.closed, topBand: m.topBand,
        appCount: apps.length,
        appMachines: new Set(apps.map(p => p.machineId)).size,
        totalEndpoints: top.length,
        bridges: Object.keys(m.bridges || {}).length,
        band1: Object.values(m.layers || {}).some(l => l.band === 1),
        machines: (typeof baseTopology !== 'undefined' && baseTopology.positions) ? baseTopology.positions.length : 0,
      };
    }, { nodes, density, seed, n });
    if (last.ok) break;
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(100);
  return last;
}

module.exports = {
  build: false,
  async run({ page, t }) {
    // --- N=4 on a roomy 8-machine topology: exactly N application endpoints, all on DISTINCT machines. ---
    const r = await buildWith(page, { nodes: 8, density: 2, seed: 4242, n: 4 });
    t.ok('auto build closed the model', r.ok && r.closed, JSON.stringify(r));
    t.eq('exactly N application endpoints', r.appCount, 4);
    t.eq('application endpoints on N DISTINCT machines', r.appMachines, r.appCount);
    t.ge('total endpoints >= N (apps + strays)', r.totalEndpoints, 4);
    t.ge('bridging happened (deeper recursion uses the full pool)', r.bridges, 1);
    t.ok('Level 1 substrate still present (no regression)', r.band1);

    // --- N=2 (the hard minimum): 2 application endpoints on 2 distinct machines. ---
    const r2 = await buildWith(page, { nodes: 8, density: 2, seed: 1357, n: 2 });
    t.ok('build (N=2) closed', r2.ok && r2.closed, JSON.stringify(r2));
    t.eq('N=2 → 2 application endpoints', r2.appCount, 2);
    t.eq('N=2 → 2 distinct machines', r2.appMachines, 2);

    // --- Floor guard never produces same-machine apps in the common case (distinct == count) ---
    const r3 = await buildWith(page, { nodes: 10, density: 3, seed: 999, n: 5 });
    t.ok('build (N=5,10 nodes) closed', r3.ok && r3.closed, JSON.stringify(r3));
    t.eq('app endpoints all on distinct machines', r3.appMachines, r3.appCount);
    t.ok('never exceeds the target N', r3.appCount <= 5, `appCount=${r3.appCount}`);
    t.ge('meets the floor (>=2)', r3.appCount, 2);
  },
};
