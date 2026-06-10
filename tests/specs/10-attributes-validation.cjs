'use strict';
// The shared value validator (single source of truth) enforces the type rules, and — critically — NO factory
// default is a false positive. A regression here would silently corrupt edits/imports.

module.exports = {
  build: false,
  async run({ page, t }) {
    const v = await page.evaluate(() => {
      const V = (val, def) => validateAttributeValue(val, def).ok;
      const num = { type: 'number', unit: '' };
      const prob = { type: 'probability', unit: '0-1' };
      const pct = { type: 'percentage', unit: 'Percentage (%)' };
      const cores = { type: 'number', unit: 'cores', name: 'Allocated Compute' };
      const en = { type: 'enum', unit: 'a|b|c' };
      const bool = { type: 'boolean', unit: '' };
      return {
        numAbc: V('abc', num), num42: V('42', num), numNeg: V('-5', num), numEmpty: V('', num),
        prob15: V(1.5, prob), prob05: V(0.5, prob), probNeg: V(-0.1, prob),
        pct150: V(150, pct), pct80: V(80, pct), pct805: V(80.5, pct),
        cores25: V(2.5, cores), cores3: V(3, cores), cores0: V(0, cores),
        enB: V('b', en), enZ: V('z', en),
        boolT: V('true', bool), boolMaybe: V('maybe', bool),
      };
    });
    t.ok('number rejects "abc"', !v.numAbc);
    t.ok('number accepts "42"', v.num42);
    t.ok('number accepts negative', v.numNeg);
    t.ok('number rejects empty', !v.numEmpty);
    t.ok('probability rejects 1.5', !v.prob15);
    t.ok('probability accepts 0.5', v.prob05);
    t.ok('probability rejects negative', !v.probNeg);
    t.ok('percentage rejects 150', !v.pct150);
    t.ok('percentage accepts 80', v.pct80);
    t.ok('percentage accepts decimals (80.5)', v.pct805);
    t.ok('cores reject fractional 2.5', !v.cores25);
    t.ok('cores accept integer 3', v.cores3);
    t.ok('cores reject 0 (must be >= 1)', !v.cores0);
    t.ok('enum accepts an option', v.enB);
    t.ok('enum rejects a non-option', !v.enZ);
    t.ok('boolean accepts "true"', v.boolT);
    t.ok('boolean rejects "maybe"', !v.boolMaybe);

    // No factory default is a false positive.
    const factory = await page.evaluate(() => {
      const bad = [];
      getAttributeDefinitions().forEach(def => {
        if (def.defaultValue === undefined || def.defaultValue === null) return;
        const r = validateAttributeValue(def.defaultValue, def);
        if (!r.ok) bad.push(def.id + ' (' + def.defaultValue + '): ' + r.message);
      });
      return bad;
    });
    t.ok('every factory default validates (no false positives)', factory.length === 0, factory.join(' | '));
  },
};
