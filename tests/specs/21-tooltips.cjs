'use strict';
// Uniform custom tooltip system (js/tooltips.js): one shared #appTooltip, delegated, pointer-events:none,
// absorbs native title=, shows on hover (after a delay) + on focus, hides on mousedown, and works on
// dynamically-added elements (delegation → no re-binding).

module.exports = {
  build: false,
  async run({ page, t, h }) {
    await page.setViewportSize({ width: 1400, height: 900 });

    // 1) The shared element exists, is non-interfering, and starts hidden.
    const base = await page.evaluate(() => {
      const el = document.getElementById('appTooltip');
      return { exists: !!el, pe: el ? getComputedStyle(el).pointerEvents : null, hidden: el ? !el.classList.contains('visible') : null };
    });
    t.ok('#appTooltip element created on init', base.exists);
    t.eq('tooltip is pointer-events:none (cannot block clicks/drag/orbit)', base.pe, 'none');
    t.ok('tooltip hidden initially', base.hidden === true);

    // Static map (T2): applyStaticTooltips stamps data-tip on a static control that had no native title.
    const stamped = await page.evaluate(() => {
      const n = document.getElementById('nodeCount');
      return { hadTitle: n.hasAttribute('title'), tip: n.getAttribute('data-tip') };
    });
    t.ok('static control had no native title (#nodeCount)', stamped.hadTitle === false);
    t.ok('static tooltip stamped from the TOOLTIPS map', !!stamped.tip && stamped.tip.length > 0);

    // 2) A control with a native title → hover shows the custom tooltip and the title is absorbed.
    const had = await page.evaluate(() => { const b = document.getElementById('randomSeedBtn'); return b && b.getAttribute('title'); });
    t.ok('a static control has a native title to absorb (#randomSeedBtn)', !!had);
    await page.hover('#randomSeedBtn');
    await page.waitForTimeout(450);
    const hov = await page.evaluate(() => {
      const el = document.getElementById('appTooltip'), b = document.getElementById('randomSeedBtn');
      return { visible: el.classList.contains('visible'), text: el.textContent, titleNow: b.getAttribute('title'), dataTip: b.getAttribute('data-tip') };
    });
    t.ok('tooltip becomes visible on hover (after the delay)', hov.visible);
    t.ok('tooltip shows the absorbed text', !!hov.text && hov.text.length > 0);
    t.eq('native title removed (no OS double-tooltip)', hov.titleNow, null);
    t.eq('absorbed text moved to data-tip', hov.dataTip, had);

    // 3) mousedown hides it instantly (so dragging/orbit/click is never obscured).
    const down = await page.evaluate(() => {
      const el = document.getElementById('appTooltip');
      el.classList.add('visible');
      document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));   // capture listener should hide it
      const stillVisible = el.classList.contains('visible');
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));        // reset pointer-down flag
      return stillVisible;
    });
    t.ok('mousedown hides the tooltip', down === false);

    // 4) Delegation: a dynamically-added element with data-tip gets a tooltip with NO re-binding.
    await page.evaluate(() => {
      const d = document.createElement('button');
      d.id = '__tipDyn'; d.textContent = 'x'; d.setAttribute('data-tip', 'Dynamic tip works');
      d.style.cssText = 'position:fixed;top:240px;left:240px;z-index:99999;';
      document.body.appendChild(d);
    });
    await page.hover('#__tipDyn');
    await page.waitForTimeout(450);
    const dyn = await page.evaluate(() => ({ visible: document.getElementById('appTooltip').classList.contains('visible'), text: document.getElementById('appTooltip').textContent }));
    t.ok('tooltip shows on a dynamically-added control (delegation)', dyn.visible && dyn.text === 'Dynamic tip works');

    // 5) Keyboard focus shows it too (accessibility). Blur first so focus() actually fires focusin.
    const foc = await page.evaluate(() => {
      const el = document.getElementById('appTooltip');
      const dyn = document.getElementById('__tipDyn'); if (dyn) dyn.remove();
      el.classList.remove('visible');
      const a = document.activeElement; if (a && a.blur) a.blur();
      document.getElementById('randomSeedBtn').focus();   // fires focusin (bubbles) → onTooltipFocusIn shows it
      return el.classList.contains('visible');
    });
    t.ok('tooltip shows on keyboard focus', foc);
  },
};
