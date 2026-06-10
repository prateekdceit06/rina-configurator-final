'use strict';
// The small "dimming / hiding / overlay-toggle" behaviors: dim-opacity slider drives the global + re-renders;
// overlay checkboxes update the active set + legend; toggling them back is clean.

module.exports = {
  build: true,
  async run({ page, t }) {
    // --- Dimming: the level dim-opacity slider updates the global and re-renders without error. ---
    const dim = await page.evaluate(() => {
      const s = document.getElementById('levelDimOpacitySlider');
      if (!s) return { found: false };
      const before = (typeof levelDimOpacity !== 'undefined') ? levelDimOpacity : null;
      // pick a value different from current, within the slider range
      const min = parseFloat(s.min || '0'), max = parseFloat(s.max || '1');
      const target = (parseFloat(s.value) === max) ? min : max;
      let err = null;
      try {
        s.value = String(target);
        s.dispatchEvent(new Event('input', { bubbles: true }));
        s.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (e) { err = String(e); }
      const after = (typeof levelDimOpacity !== 'undefined') ? levelDimOpacity : null;
      return { found: true, before, after, err };
    });
    t.ok('dim-opacity slider present', dim.found);
    t.ok('dim slider drives levelDimOpacity (no error)', dim.found && !dim.err, dim.err || '');
    t.ok('levelDimOpacity changed via slider', dim.found && dim.before !== dim.after, `before=${dim.before} after=${dim.after}`);

    // --- Overlays: toggling a Link View checkbox updates activeAttributeViews + the legend renders. ---
    const ov = await page.evaluate(() => {
      const host = document.getElementById('linkViewChecks');
      // Find a checkbox that starts UNCHECKED so a click reliably ENABLES a view (some may be on by default).
      const all = host ? Array.from(host.querySelectorAll('input[type=checkbox]')) : [];
      const cb = all.find(x => !x.checked) || all[0];
      if (!cb) return { found: false };
      const sz = () => (typeof activeAttributeViews !== 'undefined' && activeAttributeViews.size != null) ? activeAttributeViews.size : -1;
      const value = cb.value;                       // toggling re-renders the checks DOM → re-find by value, not by stale ref
      const refind = () => document.querySelectorAll('#linkViewChecks input[type=checkbox]'),
            byValue = () => Array.from(refind()).find(x => x.value === value) || refind()[0];
      const before = sz();
      byValue().click();                            // real toggle → fires the change handler
      const on = sz();
      const legendOn = document.getElementById('attributeViewLegend').childElementCount;
      byValue().click();                            // toggle back (re-found, since the DOM was rebuilt)
      const off = sz();
      return { found: true, before, on, off, legendOn };
    });
    t.ok('a Link View checkbox exists', ov.found);
    t.ok('toggling an overlay changes the active set', ov.found && ov.on !== ov.before, `before=${ov.before} on=${ov.on}`);
    t.ge('legend renders entries when an overlay is active', ov.found ? ov.legendOn : 0, 1);
    t.ok('toggling back restores the active set', ov.found && ov.off === ov.before, `before=${ov.before} on=${ov.on} off=${ov.off}`);
  },
};
