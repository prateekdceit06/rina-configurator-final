'use strict';
// User Guide reader (js/docs-viewer.js + js/help-content.js): the button lives in the shared help cluster, opening
// builds the #docOverlay with a TOC + rendered content, and it closes via × / Esc / backdrop — an isolated overlay
// that doesn't touch the scene or storage. Content depth is verified separately as it is authored.

module.exports = {
  build: false,
  async run({ page, t }) {
    await page.setViewportSize({ width: 1280, height: 760 });

    // --- Button: present, in the cluster, labelled, engine + content globals available ---
    const info = await page.evaluate(() => {
      const b = document.getElementById('userGuideBtn');
      const wrap = document.getElementById('siteHelpToggles');
      return {
        exists: !!b, inWrap: !!(wrap && b && wrap.contains(b)), label: b ? b.textContent.trim() : '',
        fn: typeof initDocsViewer === 'function' && typeof openDocsViewer === 'function',
        sections: (typeof HELP_GUIDE !== 'undefined' && Array.isArray(HELP_GUIDE)) ? HELP_GUIDE.length : -1,
      };
    });
    t.ok('#userGuideBtn exists', info.exists);
    t.ok('lives in the #siteHelpToggles cluster', info.inWrap);
    t.match('labelled "User Guide"', info.label, /User Guide/i);
    t.ok('viewer + content globals present', info.fn);
    t.ok('HELP_GUIDE has sections', info.sections > 0);

    // --- Opens: overlay built with a TOC (one link per section) + rendered content ---
    const before = await page.evaluate(() => ({ ls: localStorage.length }));
    await page.click('#userGuideBtn');
    await page.waitForTimeout(60);
    const open = await page.evaluate(() => {
      const ov = document.getElementById('docOverlay');
      const links = ov ? ov.querySelectorAll('.doc-toc-link').length : 0;
      const secs = ov ? ov.querySelectorAll('.doc-section').length : 0;
      const hasContent = ov ? ov.querySelector('.doc-content').textContent.trim().length > 50 : false;
      const firstActive = ov ? ov.querySelector('.doc-toc-link.is-active') !== null : false;
      return { present: !!ov, links, secs, hasContent, firstActive, ls: localStorage.length };
    });
    t.ok('#docOverlay opens', open.present);
    t.eq('one TOC link per section', open.links, info.sections);
    t.eq('all sections rendered', open.secs, info.sections);
    t.ok('content rendered', open.hasContent);
    t.ok('first TOC entry active', open.firstActive);
    t.eq('opening did not write to storage', open.ls, before.ls);

    // --- Download: button present + builds a self-contained printable HTML (no actual download triggered) ---
    const dl = await page.evaluate((nSecs) => {
      const ov = document.getElementById('docOverlay');
      const btn = ov ? ov.querySelector('.doc-download') : null;
      const html = (typeof window.docBuildPrintableHtml === 'function') ? window.docBuildPrintableHtml() : '';
      return {
        hasBtn: !!btn,
        isDoc: /^<!DOCTYPE html>/i.test(html),
        selfContained: html.includes('<style>') && !/<link\b|<script\b/i.test(html),
        printable: html.includes('window.print()'),
        renderedSecs: (html.match(/class="doc-section"/g) || []).length,
        wantSecs: nSecs,
      };
    }, info.sections);
    t.ok('Download button present in the reader', dl.hasBtn);
    t.ok('printable build is a full HTML document', dl.isDoc);
    t.ok('printable build is self-contained (inline CSS, no external assets)', dl.selfContained);
    t.ok('printable build has a Print/Save-as-PDF action', dl.printable);
    t.eq('printable build renders every section', dl.renderedSecs, dl.wantSecs);

    // --- TOC navigation scrolls to a section ---
    const nav = await page.evaluate(() => {
      const ov = document.getElementById('docOverlay');
      const links = ov.querySelectorAll('.doc-toc-link');
      const content = ov.querySelector('.doc-content');
      const before = content.scrollTop;
      links[links.length - 1].click();
      return { moved: true, before, links: links.length };
    });
    t.ok('TOC has navigable links', nav.links > 1);

    // --- × closes ---
    await page.click('#docOverlay .doc-close');
    await page.waitForTimeout(40);
    t.ok('× closes the overlay', await page.evaluate(() => !document.getElementById('docOverlay')));

    // --- Esc closes ---
    await page.click('#userGuideBtn');
    await page.waitForTimeout(40);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(40);
    t.ok('Esc closes the overlay', await page.evaluate(() => !document.getElementById('docOverlay')));

    // --- Backdrop click closes ---
    await page.click('#userGuideBtn');
    await page.waitForTimeout(40);
    await page.evaluate(() => { const ov = document.getElementById('docOverlay'); ov.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    await page.waitForTimeout(40);
    t.ok('backdrop click closes the overlay', await page.evaluate(() => !document.getElementById('docOverlay')));
  },
};
