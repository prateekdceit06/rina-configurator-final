'use strict';
// Interactive tutorials (js/tutorials.js): the Tutorials button + menu, the action-gated engine, the guided-focus
// click blocker, auto-prepare, and reset-on-finish. Mirrors the tour spec's stubbing of the reset reload.

module.exports = {
  build: false,
  async run({ page, t }) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; });

    // --- Button + shared wrapper + scene-hidden visibility ---
    const info = await page.evaluate(() => {
      const b = document.getElementById('tutorialsBtn');
      const wrap = document.getElementById('siteHelpToggles');
      return { exists: !!b, inWrap: !!(wrap && b && wrap.contains(b)), label: b ? b.textContent.trim() : '',
               tourInWrap: !!(wrap && wrap.contains(document.getElementById('startTourBtn'))),
               fn: typeof initTutorials === 'function' && typeof startTutorial === 'function' };
    });
    t.ok('#tutorialsBtn exists', info.exists);
    t.match('labelled "Tutorials"', info.label, /Tutorials/i);
    t.ok('both help buttons live in #siteHelpToggles', info.inWrap && info.tourInWrap);
    t.ok('engine globals present', info.fn);

    const hiddenAt = (where) => page.evaluate((w) => {
      window.scrollTo(0, w === 'bottom' ? document.body.scrollHeight : 0);
      updateStartTourBtnVisibility();
      return document.getElementById('siteHelpToggles').classList.contains('scene-hidden');
    }, where);
    t.ok('cluster visible while configurator is in view', (await hiddenAt('top')) === false);
    t.ok('cluster hidden when the visualization dominates', (await hiddenAt('bottom')) === true);
    await page.evaluate(() => window.scrollTo(0, 0));

    // On finish the tutorial RESTORES the user's pre-tutorial work (snapshot via collectCurrentConfig → applyConfig
    // → renderRINA). Spy on applyConfig + no-op renderRINA so the spec verifies the restore without a real re-render.
    await page.evaluate(() => { window.__tutRestored = 0; window.applyConfig = () => { window.__tutRestored++; }; window.renderRINA = () => {}; });

    // --- Menu opens and lists tutorials ---
    await page.click('#tutorialsBtn');
    await page.waitForTimeout(40);
    const menu = await page.evaluate(() => {
      const m = document.getElementById('tutorialMenu');
      return { open: !!m, rows: document.querySelectorAll('.tut-menu-row').length,
               hasUnboxing: !!document.querySelector('.tut-menu-row[data-tut="unboxing"]') };
    });
    t.ok('menu opens on button click', menu.open);
    t.ge('menu lists tutorials', menu.rows, 1);
    t.ok('menu has the Unboxing tutorial', menu.hasUnboxing);

    // --- Start the Unboxing tutorial → card + spotlight ---
    await page.click('.tut-menu-row[data-tut="unboxing"]');
    await page.waitForTimeout(60);
    const s1 = await page.evaluate(() => ({
      menuGone: !document.getElementById('tutorialMenu'),
      overlay: !!document.getElementById('tutorialOverlay'),
      card: !!document.getElementById('tutorialCard'),
      counter: (document.querySelector('.tut-step-counter') || {}).textContent || '',
      role: (document.getElementById('tutorialCard') || {}).getAttribute && document.getElementById('tutorialCard').getAttribute('role'),
      backDisabled: (document.querySelector('.tut-back') || {}).disabled,
      hasNext: !!document.querySelector('.tut-next'),
    }));
    t.ok('menu closes when a tutorial starts', s1.menuGone);
    t.ok('overlay + card appear', s1.overlay && s1.card);
    t.eq('card is role=dialog', s1.role, 'dialog');
    t.match('starts at step 1', s1.counter, /^Step 1 of \d+$/);
    t.ok('Back disabled on first step', s1.backDisabled === true);
    t.ok('first (info) step shows Next', s1.hasNext);

    // --- Manual step advances on Next ---
    await page.evaluate(() => document.querySelector('.tut-next').click());
    await page.waitForTimeout(40);
    t.match('Next advances to step 2', await page.evaluate(() => document.querySelector('.tut-step-counter').textContent), /^Step 2 of \d+$/);

    // --- Guided-focus blocker: at the config step (target .config-grid), a click outside is blocked, inside is allowed ---
    const block = await page.evaluate(() => {
      const fire = (el) => el ? !el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })) : null; // true = preventDefault (blocked)
      const blockedOutside = fire(document.getElementById('unboxBtn'));        // not the target → blocked
      const blockedInside = fire(document.getElementById('nodeCount'));        // inside .config-grid (the target) → allowed
      return { blockedOutside, blockedInside };
    });
    t.ok('click outside the spotlight is blocked', block.blockedOutside === true);
    t.ok('click on the highlighted target is allowed', block.blockedInside === false);

    // --- Walk (Next) to the Initialize step, then the click-gate advances on a real click (stub Initialize to avoid the confirm) ---
    await page.evaluate(() => { window.initializeLevelModel = () => {}; });
    let guard = 0;
    while (guard++ < 12) {
      const onInit = await page.evaluate(() => /Initialize/i.test((document.querySelector('.tut-card-title') || {}).textContent || ''));
      if (onInit) break;
      await page.evaluate(() => { const n = document.querySelector('.tut-next'); if (n) n.click(); });
      await page.waitForTimeout(30);
    }
    const beforeInit = await page.evaluate(() => (document.querySelector('.tut-step-counter') || {}).textContent || '');
    t.match('reached the Initialize step', await page.evaluate(() => document.querySelector('.tut-card-title').textContent), /Initialize/i);
    t.ok('Initialize step is gated (no Next button)', await page.evaluate(() => !document.querySelector('.tut-next')));
    // A blocked outside click must NOT advance the gate.
    await page.evaluate(() => document.getElementById('renderBtn').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    await page.waitForTimeout(30);
    t.eq('blocked click does not advance the gate', await page.evaluate(() => (document.querySelector('.tut-step-counter') || {}).textContent || ''), beforeInit);
    // The real action (click Initialize) advances.
    await page.evaluate(() => document.getElementById('initializeBtn').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
    await page.waitForTimeout(40);
    t.ok('clicking the gated control advances', await page.evaluate(() => (document.querySelector('.tut-step-counter') || {}).textContent || '') !== beforeInit);

    // --- Exit removes overlay + card and triggers the reset ---
    await page.keyboard.press('Escape');
    await page.waitForTimeout(40);
    const ended = await page.evaluate(() => ({ overlay: !!document.getElementById('tutorialOverlay'), card: !!document.getElementById('tutorialCard'), restored: window.__tutRestored }));
    t.ok('Escape removes overlay + card', !ended.overlay && !ended.card);
    t.ok('exit restores the user’s pre-tutorial work', ended.restored >= 1);

    // --- Auto-prepare helper builds + unboxes a model ---
    const prep = await page.evaluate(() => {
      tutEnsureModel();
      const m = (typeof getLevelModel === 'function') ? getLevelModel() : null;
      return { closed: !!(m && m.closed), up: (typeof currentUnboxProgress !== 'undefined') ? currentUnboxProgress : 0 };
    });
    t.ok('tutEnsureModel builds a closed model', prep.closed);
    t.ok('tutEnsureModel unboxes it', prep.up >= 0.999);
  },
};
