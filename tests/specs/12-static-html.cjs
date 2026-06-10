'use strict';
// Static (non-browser) assertions on index.html: the inspect tools ship DISABLED by default (so they can't be
// used before a model is ready), and the scripts load in the dependency order the global-scope design requires.

module.exports = {
  build: false,
  async run({ t, h }) {
    const html = h.readProjectFile('index.html');

    // Default-disabled inspect tools (the pre-ready state, asserted at the source so it can't silently regress).
    for (const id of ['detailsModeBtn', 'editAttributesBtn', 'bulkEditBtn', 'capacityInspectorBtn']) {
      const re = new RegExp(`id="${id}"[^>]*\\bdisabled\\b`);
      t.match(`#${id} ships disabled`, html, re);
    }

    // Script load order: scene.js first, level-model before interaction-inspection, main.js last among the app
    // scripts (tooltips.js loads after it — it only needs the globals to exist at init time).
    const order = [];
    const re = /<script[^>]+src="(js\/[^"]+)"/g;
    let m; while ((m = re.exec(html)) !== null) order.push(m[1]);
    t.ge('loads several js files', order.length, 8);
    const idx = (f) => order.indexOf('js/' + f);
    t.ok('scene.js loads first', idx('scene.js') === 0, `order=${order.join(', ')}`);
    t.ok('ui-storage.js before interaction-inspection.js', idx('ui-storage.js') >= 0 && idx('ui-storage.js') < idx('interaction-inspection.js'));
    t.ok('level-model.js before interaction-inspection.js', idx('level-model.js') >= 0 && idx('level-model.js') < idx('interaction-inspection.js'));
    t.ok('main.js loads near the end (the help/UI modules follow it)', idx('main.js') >= order.length - 6, `order tail=${order.slice(-6).join(', ')}`);
    t.ok('tooltips.js + tour.js + tutorials.js + help-content.js + docs-viewer.js load after main.js',
      ['tooltips.js', 'tour.js', 'tutorials.js', 'help-content.js', 'docs-viewer.js'].every(m => idx(m) > idx('main.js')), `tail=${order.slice(-6).join(', ')}`);
  },
};
