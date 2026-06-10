'use strict';
// Dark-only (light theme was removed in B2): the app skins consistently, the toggle is gone, and the level scene
// renders. (The strict computed-style baseline lives in 19-css-baseline; the 0-error gate is automatic.)

module.exports = {
  build: true,
  async run({ page, t, h }) {
    const info = await page.evaluate(() => {
      const cs = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e) : null; };
      const body = cs('body'), vg = cs('.viz-group');
      return {
        bodyColor: body && body.color,
        vgBg: vg && vg.backgroundColor,
        toggleGone: !document.getElementById('themeToggleBtn'),
        notLight: document.body.getAttribute('data-theme') !== 'light',
      };
    });
    t.ok('theme toggle button removed', info.toggleGone);
    t.ok('body is not in light theme', info.notLight);
    t.ok('body text colour is set', !!info.bodyColor);
    t.ok('viz-group has a solid (dark) background', !!info.vgBg && info.vgBg !== 'rgba(0, 0, 0, 0)', `bg=${info.vgBg}`);

    // The level scene re-renders without throwing.
    const ok = await page.evaluate(() => { try { renderLevelModelScene(); return true; } catch (e) { return false; } });
    t.ok('renderLevelModelScene runs', ok);
  },
};
