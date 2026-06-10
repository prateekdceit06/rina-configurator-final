'use strict';
// Manager tab bar: one panel open at a time, all closed by default, controller + click both work, counts present.

const SECTIONS = ['attributeManager', 'profileManager', 'linkCategoryManager', 'appRequirementManager'];

module.exports = {
  build: false,
  async run({ page, t }) {
    const displayOf = (id) => page.evaluate((x) => {
      const el = document.getElementById(x);
      return el ? getComputedStyle(el).display : 'missing';
    }, id);

    // All closed on load (collapsed = display:none).
    const initial = await page.evaluate((ids) => ids.map(id => {
      const el = document.getElementById(id);
      return el ? getComputedStyle(el).display : 'missing';
    }), SECTIONS);
    t.ok('all manager panels closed on load', initial.every(d => d === 'none'), JSON.stringify(initial));

    // Open one via the controller → only it is visible.
    await page.evaluate(() => setActiveManagerPanel('attributeManager'));
    const afterOpen = await page.evaluate((ids) => ids.map(id => getComputedStyle(document.getElementById(id)).display), SECTIONS);
    t.ok('attributeManager visible after setActiveManagerPanel', afterOpen[0] !== 'none', `display=${afterOpen[0]}`);
    t.ok('other panels stay closed (one-open invariant)', afterOpen.slice(1).every(d => d === 'none'), JSON.stringify(afterOpen));

    // Switch → previous closes.
    await page.evaluate(() => setActiveManagerPanel('linkCategoryManager'));
    const afterSwitch = await page.evaluate((ids) => ids.map(id => getComputedStyle(document.getElementById(id)).display), SECTIONS);
    t.ok('switching closes the previous panel', afterSwitch[0] === 'none' && afterSwitch[2] !== 'none', JSON.stringify(afterSwitch));

    // Close all.
    await page.evaluate(() => setActiveManagerPanel(null));
    const afterNull = await page.evaluate((ids) => ids.map(id => getComputedStyle(document.getElementById(id)).display), SECTIONS);
    t.ok('setActiveManagerPanel(null) closes all', afterNull.every(d => d === 'none'), JSON.stringify(afterNull));

    // Tab click path opens a panel too.
    const click = await page.evaluate(() => {
      const tab = document.querySelector('.manager-tabs .manager-tab');
      if (!tab) return { found: false };
      tab.click();
      const anyOpen = ['attributeManager', 'profileManager', 'linkCategoryManager', 'appRequirementManager']
        .some(id => getComputedStyle(document.getElementById(id)).display !== 'none');
      return { found: true, anyOpen };
    });
    t.ok('a .manager-tab button exists', click.found);
    t.ok('clicking a tab opens a panel', click.found && click.anyOpen);

    // Count badges update without error.
    const counts = await page.evaluate(() => { try { updateManagerTabCounts(); return true; } catch (e) { return false; } });
    t.ok('updateManagerTabCounts runs', counts);
  },
};
