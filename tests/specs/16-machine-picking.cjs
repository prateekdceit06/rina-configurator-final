'use strict';
// Bug fix: clicking a machine cube must select the MACHINE, not a physical link converging on it (machines now
// get the same projected-centre NODE_BIAS that level processes got). Links clicked mid-body still select the link.

module.exports = {
  build: true,
  async run({ page, t }) {
    const r = await page.evaluate(() => {
      // Frame the camera on the machines so the topology fills the view (the default headless zoom projects the whole
      // Wire into a ~4px cluster, which would make even a link's mid-body sit on a cube — not a meaningful test).
      const mpts = []; networkGroup.traverse(o => { if (o.userData && o.userData.inspectType === 'machine' && o.visible) mpts.push(o.getWorldPosition(new THREE.Vector3())); });
      if (mpts.length) {
        const c = mpts.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / mpts.length);
        let radius = 1; mpts.forEach(p => { radius = Math.max(radius, p.distanceTo(c)); });
        camera.position.set(c.x, c.y + radius * 1.3 + 6, c.z + radius * 1.7 + 6);
        camera.lookAt(c); camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
      }
      const rect = renderer.domElement.getBoundingClientRect();
      const vpL = (typeof sceneViewportInsetPx === 'function') ? sceneViewportInsetPx() : 0;
      const vpW = Math.max(1, rect.width - vpL);
      const screenOf = (world) => {
        const v = world.clone().project(camera);
        return { clientX: rect.left + vpL + (v.x * 0.5 + 0.5) * vpW, clientY: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
      };
      const ev = (pt) => ({ clientX: pt.clientX, clientY: pt.clientY, preventDefault() {}, stopPropagation() {} });
      const typeAt = (world) => { const res = pickInspectableObjectFromEvent(ev(screenOf(world))); return res && res.meta ? res.meta.inspectType : null; };

      // Machines: pick at each cube's centre → must be 'machine'.
      const machines = []; networkGroup.traverse(o => { if (o.userData && o.userData.inspectType === 'machine' && o.visible && o.geometry) machines.push(o); });
      const machineResults = machines.map(m => typeAt(m.getWorldPosition(new THREE.Vector3())));

      // Physical links: pick at the polyline's MIDDLE vertex (the arc apex, far from any machine centre) → 'physicalLink'.
      const links = []; networkGroup.traverse(o => { if (o.userData && o.userData.inspectType === 'physicalLink' && o.visible && o.isLine && o.geometry) links.push(o); });
      const linkResults = links.map(l => {
        const pa = l.geometry.attributes.position; const mid = new THREE.Vector3();
        for (let i = 0; i < pa.count; i++) { const w = new THREE.Vector3(pa.getX(i), pa.getY(i), pa.getZ(i)); l.localToWorld(w); mid.add(w); }
        mid.multiplyScalar(1 / pa.count);   // geometric midpoint (for a 2-vertex line = the visual middle, between the cubes)
        return typeAt(mid);
      });
      return { machineCount: machines.length, machineResults, linkCount: links.length, linkResults };
    });

    t.ge('found machines to test', r.machineCount, 1);
    const machinesOk = r.machineResults.filter(x => x === 'machine').length;
    t.eq('every machine-centre click selects the machine', machinesOk, r.machineCount,
      `results=${JSON.stringify(r.machineResults)}`);
    t.ok('no machine click leaks to a physical link', !r.machineResults.includes('physicalLink'),
      `results=${JSON.stringify(r.machineResults)}`);

    t.ge('found physical links to test', r.linkCount, 1);
    const linksOk = r.linkResults.filter(x => x === 'physicalLink').length;
    t.ge('mid-body link clicks still select the link (no regression)', linksOk, 1,
      `results=${JSON.stringify(r.linkResults)}`);
  },
};
