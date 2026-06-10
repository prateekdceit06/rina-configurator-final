'use strict';
// Auto-allocate minimums on a process-attribute constraint:
//   (1) minAllocation — every INCLUDED process is guaranteed at least this floor.
//   (2) leftOutMin    — role/level-excluded ("left-out") processes get this value instead of 0.
// Built-ins (compute/buffer) carry neither → unchanged. Plus the builder UI round-trips both fields + tooltips.

module.exports = {
  build: true,
  async run({ page, t, h }) {
    const r = await page.evaluate(() => {
      const out = {};
      // Built-in compute is still sane + integer (the default floor path is unchanged).
      let lm = getLevelModel();
      const cdef = getAttributeDefinitions().find(d => d.id === 'process-allocated-compute');
      const cvals = Object.values(lm.processes || {}).filter(p => !(p.marks && p.marks.bridgeGroupId)).map(p => p.attributes[cdef.id] && p.attributes[cdef.id].value).filter(v => v != null);
      out.builtinMin = Math.min(...cvals);
      out.builtinAllInt = cvals.every(Number.isInteger);

      // Custom cores attr, auto-allocate, minAllocation = 5.
      commitNewAttributeDefinition('higherPlaneNode', 'Test Cores', 'number', 'cores', 1, null,
        { type: 'aggregate-capacity', machineAttr: 'machine-compute', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: null, enforcement: 'warn', autoAllocate: true, minAllocation: 5 });
      autoBuildLevelModel();
      lm = getLevelModel();
      const tdef = getAttributeDefinitions().find(d => d.name === 'Test Cores');
      const consumers = () => [...Object.values(lm.processes || {}).filter(p => !(p.marks && p.marks.bridgeGroupId)), ...Object.values(lm.bridges || {})];
      const vals = consumers().map(p => p.attributes[tdef.id] && p.attributes[tdef.id].value).filter(v => v != null);
      out.customAllGe5Int = vals.length > 0 && vals.every(v => Number.isInteger(v) && v >= 5);

      // Add a role filter (bridging only) + leftOutMin = 2 → non-bridging consumers get 2 (not 0).
      saveEditAttribute(tdef.id, { constraint: { type: 'aggregate-capacity', machineAttr: 'machine-compute', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: { roles: ['bridging'] }, enforcement: 'warn', autoAllocate: true, minAllocation: 5, leftOutMin: 2 } });
      autoBuildLevelModel();
      lm = getLevelModel();
      const roleOf = (p) => { const rr = p.attributes && p.attributes['process-role']; return (rr && rr.value != null) ? String(rr.value) : (p.role || ''); };
      const leftOut = consumers().filter(p => roleOf(p) !== 'bridging').map(p => p.attributes[tdef.id] && p.attributes[tdef.id].value).filter(v => v != null);
      out.leftOutCount = leftOut.length;
      out.leftOutAllEq2 = leftOut.length > 0 && leftOut.every(v => v === 2);

      // Builder UI round-trip: both inputs render with their values + tooltips, and read back.
      const host = document.createElement('div');
      host.innerHTML = renderConstraintControls({ type: 'aggregate-capacity', machineAttr: 'machine-compute', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: { roles: ['bridging'] }, enforcement: 'warn', autoAllocate: true, minAllocation: 7, leftOutMin: 3 });
      document.body.appendChild(host);
      out.uiMin = (host.querySelector('.con-min') || {}).value;
      out.uiLeft = (host.querySelector('.con-leftout') || {}).value;
      out.uiTips = !!host.querySelector('.constraint-min .hint-icon') && !!host.querySelector('.constraint-leftout .hint-icon');
      const rb = readConstraintControls(host);
      out.readMin = rb.minAllocation; out.readLeft = rb.leftOutMin;
      document.body.removeChild(host);
      return out;
    });

    t.eq('built-in compute floor unchanged (1)', r.builtinMin, 1);
    t.ok('built-in compute all integer', r.builtinAllInt);
    t.ok('custom minAllocation=5 → every process ≥5 (integer)', r.customAllGe5Int);
    t.ge('left-out processes exist', r.leftOutCount, 1);
    t.ok('leftOutMin=2 → every left-out process == 2 (not 0)', r.leftOutAllEq2);
    t.eq('builder renders min input value', r.uiMin, '7');
    t.eq('builder renders left-out input value', r.uiLeft, '3');
    t.ok('both fields have tooltips', r.uiTips);
    t.eq('readConstraintControls reads minAllocation', r.readMin, 7);
    t.eq('readConstraintControls reads leftOutMin', r.readLeft, 3);
  },
};
