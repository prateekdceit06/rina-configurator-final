'use strict';
// Slicing membership: a slice = EXACTLY the selected link's realization (its layers' endpoint processes + their
// risers down to Level 1). It must NOT pull in a relay's UNRELATED branches — when the selected link's realization
// passes through a bridge (relay) that also relays OTHER links, those other branches' processes are not part of the
// slice (regression: js/slicing.js computeSliceMembers used to blanket-add every member of a touched bridge, so the
// relay's unrelated fan-out stayed bright on Extract / Dim-others).
//
// We build a DENSE model in-place (renderRINA → autoBuildLevelModel) so relays have multiple branches, then assert at
// the membership level (no flaky 3D picking): for every realization-bearing layer L, computeSliceMembers({L}).procs
// equals the independently-computed realization proc-set of L — and on a relay that the link only partly uses, the
// off-path branch processes are excluded while the relay node itself is kept.

module.exports = {
  build: false,
  async run({ page, t }) {
    // --- Build a denser model in-place (more parallel cables → relays with several branches) ---
    const built = await page.evaluate(async () => {
      const setVal = (id, v) => { const el = document.getElementById(id); if (el) { el.value = String(v); el.dataset.userset = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); } };
      setVal('nodeCount', 9);
      setVal('linkDensity', 5);
      setVal('topologySeed', 12345);
      setVal('bridgeSeed', 4242);
      setVal('autoBridgeDensity', 2);
      setVal('autoAppCount', 2);
      if (typeof renderRINA === 'function') renderRINA();
      return true;
    });
    await page.waitForTimeout(250);

    // Build + unbox with retries (swiftshader can drop a frame).
    let info = { ok: false };
    for (let i = 0; i < 8; i++) {
      info = await page.evaluate(() => {
        try {
          if (typeof autoBuildLevelModel === 'function') autoBuildLevelModel();
          if (typeof setUnboxProgress === 'function') setUnboxProgress(1, true);
        } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
        const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
        const procs = lm && lm.processes ? Object.keys(lm.processes).length : 0;
        return { ok: procs > 0, procs, bridges: lm ? Object.keys(lm.bridges || {}).length : 0, closed: !!(lm && lm.closed) };
      });
      if (info.ok && info.closed) break;
      await page.waitForTimeout(400);
    }
    t.ok('dense model built + closed', info.ok && info.closed, JSON.stringify(info));
    t.ge('model has relays (bridges) to exercise', info.bridges, 1);

    // --- Core: slice membership == the link's realization, for every realization-bearing layer ---
    const r = await page.evaluate(() => {
      const lm = getLevelModel();

      // Independent realization proc-set (mirrors computeSliceMembers MINUS the old bridge-member blanket add).
      const realizationProcs = (rootId) => {
        const seen = new Set(), procs = new Set();
        const visit = (lid) => {
          if (!lid || seen.has(lid)) return;
          const l = lm.layers[lid]; if (!l) return;
          seen.add(lid);
          [l.endA, l.endB].forEach(pid => { if (pid && lm.processes[pid]) procs.add(pid); });
          (l.realizedBy || []).forEach(visit);
        };
        visit(rootId);
        const walk = (pid) => { let cur = pid, g = 0; while (cur && g++ < 128) { const p = lm.processes[cur]; if (!p) break; procs.add(cur); const low = p.lowerProcessIds && p.lowerProcessIds[0]; if (!low || low === cur) break; cur = low; } };
        Array.from(procs).forEach(walk);
        return procs;
      };
      const eqSets = (a, b) => a.size === b.size && Array.from(a).every(x => b.has(x));

      // Distinct lower-process per bridge (the lower targets the relay's struts fan down to).
      const bridgeLowers = {};
      Object.values(lm.bridges || {}).forEach(b => {
        const lows = new Set();
        (b.memberProcessIds || []).forEach(mid => { const m = lm.processes[mid]; const lo = m && m.lowerProcessIds && m.lowerProcessIds[0]; if (lo) lows.add(lo); });
        if (lows.size) bridgeLowers[b.id] = Array.from(lows);
      });

      const candidates = Object.values(lm.layers || {}).filter(l => (l.realizedBy || []).length > 0).map(l => l.id);
      let allEqual = true, firstMismatch = null, bugTriggers = 0, example = null;

      candidates.forEach(Lid => {
        const expected = realizationProcs(Lid);
        sliceSelectedLayerIds.clear(); sliceSelectedLayerIds.add(Lid);
        const m = computeSliceMembers();
        if (!eqSets(m.procs, expected)) {
          allEqual = false;
          if (!firstMismatch) firstMismatch = { Lid, got: m.procs.size, want: expected.size };
        }
        // Bug-trigger: L's realization touches a relay that has a branch NOT on this link's path.
        for (const bid of Object.keys(bridgeLowers)) {
          const lows = bridgeLowers[bid];
          const inP = lows.filter(p => expected.has(p));
          const outP = lows.filter(p => !expected.has(p));
          if (inP.length > 0 && outP.length > 0) {
            bugTriggers++;
            if (!example) example = {
              Lid, bid,
              bridgeKept: m.bridges.has(bid),
              offExcluded: outP.every(p => !m.procs.has(p)),
              onIncluded: inP.every(p => m.procs.has(p)),
            };
            break;
          }
        }
      });
      sliceSelectedLayerIds.clear();
      return { candidates: candidates.length, allEqual, firstMismatch, bugTriggers, example };
    });

    t.ge('realization-bearing layers exist', r.candidates, 1);
    t.ok('slice procs == link realization for EVERY layer (no bridge-sibling extras)', r.allEqual, JSON.stringify(r.firstMismatch));
    t.ge('exercised at least one partial-relay scenario (the bug path)', r.bugTriggers, 1);
    if (r.example) {
      t.ok('relay node kept in the slice', r.example.bridgeKept, JSON.stringify(r.example));
      t.ok('on-path relay branch included', r.example.onIncluded);
      t.ok('off-path relay branch EXCLUDED (the fix)', r.example.offExcluded);
    }
  },
};
