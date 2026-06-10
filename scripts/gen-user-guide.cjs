#!/usr/bin/env node
'use strict';
// ============================================================================================
// Generate docs/user/user-guide.html — a committed, in-repo browsable copy of the User Guide.
//
// It is the SAME self-contained, light-themed printable HTML the in-app "Download" button
// produces (js/docs-viewer.js → docBuildPrintableHtml), generated from the SAME single source
// (js/help-content.js → HELP_GUIDE). Inline SVG diagrams survive (unlike a Markdown mirror, where
// GitHub would strip them), so the committed file is a faithful, diagram-complete copy.
//
// Usage:
//   node scripts/gen-user-guide.cjs          # (re)write docs/user/user-guide.html
//   node scripts/gen-user-guide.cjs --check   # exit 1 if the committed file is stale (drift guard)
//
// The --check mode is wired into `npm run check`, so editing HELP_GUIDE without regenerating the
// mirror fails the check — the keep-the-guide-in-sync rule, enforced.
// ============================================================================================

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'user', 'user-guide.html');

// Load the single source, then the renderer (which reads HELP_GUIDE as a global, browser-style).
global.HELP_GUIDE = require(path.join(ROOT, 'js', 'help-content.js')).HELP_GUIDE;
const { docBuildPrintableHtml } = require(path.join(ROOT, 'js', 'docs-viewer.js'));

if (!Array.isArray(global.HELP_GUIDE) || global.HELP_GUIDE.length === 0) {
    console.error('gen-user-guide: HELP_GUIDE is empty — aborting.');
    process.exit(2);
}
const html = docBuildPrintableHtml();

const checkMode = process.argv.includes('--check');
if (checkMode) {
    let current = null;
    try { current = fs.readFileSync(OUT, 'utf8'); } catch (e) { /* missing */ }
    if (current === html) {
        console.log('gen-user-guide: docs/user/user-guide.html is up to date (' + global.HELP_GUIDE.length + ' sections).');
        process.exit(0);
    }
    console.error('gen-user-guide: docs/user/user-guide.html is STALE. Run `npm run gen:guide` and commit the result.');
    process.exit(1);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, html);
console.log('gen-user-guide: wrote docs/user/user-guide.html (' + global.HELP_GUIDE.length + ' sections, ' + html.length + ' bytes).');
