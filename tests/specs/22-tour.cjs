'use strict';
// Guided tour — T1: the standalone "Start Tour" button + its scene-hidden visibility (hides when the 3D
// visualization fills the viewport, like the old theme button). Engine/steps arrive in later tasks.

module.exports = {
  build: false,
  async run({ page, t, h }) {
    await page.setViewportSize({ width: 1280, height: 720 });
    // Disable CSS smooth-scroll so programmatic scrollTo is instant in headless (the feature itself is unaffected).
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });

    // Button present + styled like the other top controls.
    const info = await page.evaluate(() => {
      const b = document.getElementById('startTourBtn');
      return { exists: !!b, cls: b ? b.className : '', label: b ? b.textContent.trim() : '', fn: typeof startTour === 'function' };
    });
    t.ok('#startTourBtn exists', info.exists);
    t.match('uses .mini-action styling', info.cls, /mini-action/);
    t.match('is the standalone .site-tour-toggle', info.cls, /site-tour-toggle/);
    t.match('labelled "Start Tour"', info.label, /Start Tour/i);
    t.ok('startTour() is defined', info.fn);

    // Visibility logic (call the global updater directly after each scroll — deterministic, no rAF race).
    const hiddenAt = (scrollExpr) => page.evaluate((expr) => {
      window.scrollTo(0, expr === 'bottom' ? document.body.scrollHeight : 0);
      updateStartTourBtnVisibility();
      // .scene-hidden now lives on the shared #siteHelpToggles wrapper (hides Tutorials + Start Tour together).
      return document.getElementById('siteHelpToggles').classList.contains('scene-hidden');
    }, scrollExpr);

    t.ok('visible while the configurator is in view', (await hiddenAt('top')) === false);
    t.ok('hidden when the visualization dominates the viewport', (await hiddenAt('bottom')) === true);
    t.ok('visible again after scrolling back up', (await hiddenAt('top')) === false);

    // --- T2/T3: engine + curated steps. Stub renderTopologyReset to PROVE it is never called on end:
    // the tour restores the view-chrome it touched instead of resetting (so mid-build work is preserved). ---
    await page.evaluate(() => { window.__resetCount = 0; window.renderTopologyReset = () => { window.__resetCount++; }; });

    const counter = () => page.evaluate(() => (document.querySelector('.tour-step-counter') || {}).textContent || '');
    const nextLabel = () => page.evaluate(() => (document.querySelector('.tour-next') || {}).textContent || '');

    // Force a known pre-tour panel state so restore-on-end is verifiable: collapse the two panels the tour
    // expands during the walk, then confirm they return to collapsed once the tour ends.
    await page.evaluate(() => {
      ['playground-panel', 'attribute-view-panel'].forEach(id => {
        const g = document.getElementById(id);
        if (g && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(g, true);
      });
    });
    const pre = await page.evaluate(() => ({
      playgroundCollapsed: document.getElementById('playground-panel').classList.contains('viz-collapsed'),
      overlaysCollapsed: document.getElementById('attribute-view-panel').classList.contains('viz-collapsed'),
    }));
    t.ok('pre-tour: Playground + Overlays panels collapsed', pre.playgroundCollapsed && pre.overlaysCollapsed);

    // Clicking Start Tour opens the overlay + card on step 1 (Welcome).
    await page.click('#startTourBtn');
    await page.waitForTimeout(60);
    const s1 = await page.evaluate(() => ({
      overlay: !!document.getElementById('tourOverlay'), card: !!document.getElementById('tourCard'),
      counter: (document.querySelector('.tour-step-counter') || {}).textContent,
      backDisabled: (document.querySelector('.tour-back') || {}).disabled,
    }));
    const total = Number((s1.counter.match(/of (\d+)/) || [])[1] || 0);
    t.ok('overlay + card appear on start', s1.overlay && s1.card);
    // Accessibility: the card is a labelled modal dialog and receives focus.
    const a11y = await page.evaluate(() => {
      const c = document.getElementById('tourCard');
      return { role: c.getAttribute('role'), modal: c.getAttribute('aria-modal'), labelled: c.getAttribute('aria-labelledby'),
               titleId: !!document.getElementById('tourCardTitle'), focused: document.activeElement === c };
    });
    t.eq('card is role=dialog', a11y.role, 'dialog');
    t.eq('card is aria-modal', a11y.modal, 'true');
    t.ok('card is labelled by its title', a11y.labelled === 'tourCardTitle' && a11y.titleId);
    t.ok('card receives focus on open (keyboard accessible)', a11y.focused);
    t.match('starts at step 1', s1.counter, /^Step 1 of \d+$/);
    t.ge('curated step set is substantial', total, 8);
    t.ok('Back disabled on first step', s1.backDisabled === true);

    // Step 2 (config-grid) → spotlight hole sized + Back enabled.
    await page.evaluate(() => document.querySelector('.tour-next').click());
    await page.waitForTimeout(260);
    const s2 = await page.evaluate(() => ({
      counter: (document.querySelector('.tour-step-counter') || {}).textContent,
      holeW: Number(document.getElementById('tourMaskHole').getAttribute('width')),
      backEnabled: !(document.querySelector('.tour-back') || {}).disabled,
    }));
    t.eq('Next advances to step 2', s2.counter, 'Step 2 of ' + total);
    t.ok('spotlight hole sized around the target', s2.holeW > 0);
    t.ok('Back enabled after first step', s2.backEnabled);

    // Walk to the last step; the Next button becomes "Finish".
    let guard = 0;
    while ((await nextLabel()) !== 'Finish' && guard++ < 30) {
      await page.evaluate(() => document.querySelector('.tour-next').click());
      await page.waitForTimeout(40);
    }
    t.match('reached the last step', await counter(), new RegExp('^Step ' + total + ' of ' + total + '$'));
    t.eq('last step shows Finish', await nextLabel(), 'Finish');

    // Reveal worked: panels opened during the walk are no longer collapsed.
    const revealed = await page.evaluate(() => ({
      playground: !document.getElementById('playground-panel').classList.contains('viz-collapsed'),
      overlays: !document.getElementById('attribute-view-panel').classList.contains('viz-collapsed'),
    }));
    t.ok('Playground panel was revealed', revealed.playground);
    t.ok('Overlays panel was revealed', revealed.overlays);

    // Back steps the counter down.
    await page.evaluate(() => document.querySelector('.tour-back').click());
    await page.waitForTimeout(40);
    t.eq('Back returns to the previous step', await counter(), 'Step ' + (total - 1) + ' of ' + total);

    // Escape ends the tour → overlay/card removed; panels restored to their pre-tour state; NO page reset
    // (so a user who toured mid-build keeps their work).
    await page.keyboard.press('Escape');
    await page.waitForTimeout(60);
    const ended = await page.evaluate(() => ({
      overlay: !!document.getElementById('tourOverlay'), card: !!document.getElementById('tourCard'),
      resets: window.__resetCount,
      playgroundCollapsed: document.getElementById('playground-panel').classList.contains('viz-collapsed'),
      overlaysCollapsed: document.getElementById('attribute-view-panel').classList.contains('viz-collapsed'),
    }));
    t.ok('Escape removes the overlay + card', !ended.overlay && !ended.card);
    t.ok('end does NOT reset the page (mid-build work preserved)', ended.resets === 0);
    t.eq('Playground panel restored to its pre-tour state', ended.playgroundCollapsed, pre.playgroundCollapsed);
    t.eq('Overlays panel restored to its pre-tour state', ended.overlaysCollapsed, pre.overlaysCollapsed);

    // Finish path: re-open, walk to last, Finish → teardown, again with no reset.
    await page.evaluate(() => { window.__resetCount = 0; startTour(); });
    await page.waitForTimeout(40);
    guard = 0;
    while ((await nextLabel()) !== 'Finish' && guard++ < 30) { await page.evaluate(() => document.querySelector('.tour-next').click()); await page.waitForTimeout(30); }
    await page.evaluate(() => document.querySelector('.tour-next').click()); // Finish
    await page.waitForTimeout(40);
    const fin = await page.evaluate(() => ({ overlay: !!document.getElementById('tourOverlay'), resets: window.__resetCount }));
    t.ok('Finish removes the overlay', !fin.overlay);
    t.ok('Finish does NOT reset the page (work preserved)', fin.resets === 0);
  },
};
