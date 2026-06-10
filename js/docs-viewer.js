'use strict';
// ============================================================================================
// User Guide reader — a self-contained, isolated overlay that renders HELP_GUIDE (js/help-content.js)
// into a readable, dark-themed document with a table-of-contents sidebar. Opened by #userGuideBtn.
//
// It NEVER touches the 3D scene, the control panels, or browser storage — it's purely an overlay on
// top, so it works the same after rendering / unboxing / loading / importing, and closing returns
// the user exactly where they were.
//
// The "Download" button generates a self-contained, LIGHT-themed printable HTML (embedded CSS, no
// external assets) from the SAME HELP_GUIDE source, so users can read it offline or Print → Save-as-PDF.
// ============================================================================================

let docOverlayEl = null;
let docLastFocus = null;       // element to restore focus to on close
let docScrollRaf = 0;

// ---- Inline + block rendering (HELP_GUIDE → HTML) ------------------------------------------------
function docEsc(s) {
    return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}
// Escape FIRST (so content can't inject HTML), then apply the tiny inline markup the authors use.
function docInline(s) {
    return docEsc(s)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
        .replace(/_([^_]+)_/g, '<em>$1</em>');
}
const DOC_CALLOUT_ICON = { tip: '💡', note: 'ℹ️', warn: '⚠️', example: '🧭' };
const DOC_CALLOUT_LABEL = { tip: 'Tip', note: 'Note', warn: 'Watch out', example: 'Example' };

function docRenderBlock(b) {
    if (!b || !b.t) return '';
    switch (b.t) {
        case 'p': return `<p>${docInline(b.text)}</p>`;
        case 'h': return `<h3>${docInline(b.text)}</h3>`;
        case 'steps': return `<ol class="doc-steps">${(b.items || []).map(i => `<li>${docInline(i)}</li>`).join('')}</ol>`;
        case 'list': return `<ul class="doc-list">${(b.items || []).map(i => `<li>${docInline(i)}</li>`).join('')}</ul>`;
        case 'callout': {
            const kind = DOC_CALLOUT_ICON[b.kind] ? b.kind : 'note';
            const title = b.title ? docEsc(b.title) : DOC_CALLOUT_LABEL[kind];
            return `<div class="doc-callout doc-callout-${kind}"><div class="doc-callout-head"><span class="doc-callout-icon" aria-hidden="true">${DOC_CALLOUT_ICON[kind]}</span><span class="doc-callout-title">${title}</span></div><div class="doc-callout-body">${docInline(b.text)}</div></div>`;
        }
        case 'table': {
            const head = `<tr>${(b.headers || []).map(h => `<th>${docInline(h)}</th>`).join('')}</tr>`;
            const body = (b.rows || []).map(r => `<tr>${r.map(c => `<td>${docInline(c)}</td>`).join('')}</tr>`).join('');
            return `<div class="doc-table-wrap"><table class="doc-table"><thead>${head}</thead><tbody>${body}</tbody></table></div>`;
        }
        case 'diagram': // authored, trusted inline SVG/markup
            return `<figure class="doc-diagram">${b.svg || ''}${b.title ? `<figcaption>${docEsc(b.title)}</figcaption>` : ''}</figure>`;
        case 'divider': return '<hr class="doc-divider">';
        default: return '';
    }
}
function docSections() { return (typeof HELP_GUIDE !== 'undefined' && Array.isArray(HELP_GUIDE)) ? HELP_GUIDE : []; }
function docRenderContent() {
    return docSections().map(sec =>
        `<section class="doc-section" id="doc-sec-${docEsc(sec.id)}">` +
        `<h2 class="doc-section-title">${sec.icon ? `<span class="doc-section-icon" aria-hidden="true">${docEsc(sec.icon)}</span>` : ''}${docInline(sec.title)}</h2>` +
        (sec.blocks || []).map(docRenderBlock).join('') +
        `</section>`
    ).join('');
}
function docRenderToc() {
    return docSections().map((sec, i) =>
        `<a class="doc-toc-link${i === 0 ? ' is-active' : ''}" href="#doc-sec-${docEsc(sec.id)}" data-target="doc-sec-${docEsc(sec.id)}">${docInline(sec.title)}</a>`
    ).join('');
}

// ---- Open / close --------------------------------------------------------------------------------
function buildDocsOverlay() {
    docOverlayEl = document.createElement('div');
    docOverlayEl.id = 'docOverlay';
    docOverlayEl.setAttribute('role', 'dialog');
    docOverlayEl.setAttribute('aria-modal', 'true');
    docOverlayEl.setAttribute('aria-label', 'User Guide');
    docOverlayEl.innerHTML =
        '<div class="doc-modal">' +
        '<header class="doc-header">' +
        '<div class="doc-header-title"><span class="doc-header-icon" aria-hidden="true">📖</span><span>User Guide</span></div>' +
        '<div class="doc-header-actions"><button class="doc-download" type="button" aria-label="Download a printable copy of the User Guide" title="Download a printable copy (HTML — Print to save as PDF)"><span aria-hidden="true">⬇</span> Download</button><button class="doc-close" type="button" aria-label="Close the User Guide">×</button></div>' +
        '</header>' +
        '<div class="doc-body">' +
        '<nav class="doc-toc" aria-label="Contents"><div class="doc-toc-head">Contents</div>' + docRenderToc() + '</nav>' +
        '<main class="doc-content" tabindex="-1">' + docRenderContent() + '</main>' +
        '</div></div>';
    document.body.appendChild(docOverlayEl);

    // Backdrop click closes; clicks inside the modal don't.
    docOverlayEl.addEventListener('click', (e) => { if (e.target === docOverlayEl) closeDocsViewer(); });
    docOverlayEl.querySelector('.doc-close').addEventListener('click', closeDocsViewer);
    const dl = docOverlayEl.querySelector('.doc-download');
    if (dl) dl.addEventListener('click', docDownloadGuide);

    // TOC navigation (smooth scroll within the content area).
    const content = docOverlayEl.querySelector('.doc-content');
    docOverlayEl.querySelectorAll('.doc-toc-link').forEach(link => {
        link.addEventListener('click', (e) => {
            e.preventDefault();
            const target = document.getElementById(link.getAttribute('data-target'));
            // Position is measured by rect (NOT offsetTop — the section's offsetParent is the fixed #docOverlay, not
            // the scroll container), so the section title lands just below the top of the visible content area.
            if (target && content) {
                const top = content.scrollTop + target.getBoundingClientRect().top - content.getBoundingClientRect().top - 12;
                content.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
            }
        });
    });
    // Scroll-spy: highlight the TOC link of the section currently in view.
    if (content) content.addEventListener('scroll', () => {
        if (docScrollRaf) return;
        docScrollRaf = requestAnimationFrame(() => { docScrollRaf = 0; docSyncToc(); });
    }, { passive: true });
}
function docSyncToc() {
    if (!docOverlayEl) return;
    const content = docOverlayEl.querySelector('.doc-content');
    if (!content) return;
    // The active section = the last one whose top has scrolled to (or above) the top of the content viewport.
    // Use rects, not offsetTop (the section's offsetParent is the fixed overlay, not the scroll container).
    const cTop = content.getBoundingClientRect().top;
    const secs = Array.from(content.querySelectorAll('.doc-section'));
    let activeId = secs.length ? secs[0].id : null;
    for (const s of secs) { if (s.getBoundingClientRect().top - cTop <= 64) activeId = s.id; else break; }
    docOverlayEl.querySelectorAll('.doc-toc-link').forEach(l => l.classList.toggle('is-active', l.getAttribute('data-target') === activeId));
}
function onDocKeydown(e) {
    if (!docOverlayEl) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDocsViewer(); return; }
    if (e.key === 'Tab') {
        // Focus trap inside the modal.
        const f = docOverlayEl.querySelectorAll('a[href], button, [tabindex]:not([tabindex="-1"])');
        if (!f.length) return;
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
}
function openDocsViewer() {
    if (docOverlayEl) return;
    docLastFocus = document.activeElement;
    buildDocsOverlay();
    document.addEventListener('keydown', onDocKeydown, true);
    requestAnimationFrame(() => { if (docOverlayEl) docOverlayEl.classList.add('visible'); });
    try { docOverlayEl.querySelector('.doc-close').focus(); } catch (e) { /* */ }
    docSyncToc();
}
function closeDocsViewer() {
    if (!docOverlayEl) return;
    document.removeEventListener('keydown', onDocKeydown, true);
    if (docScrollRaf) { cancelAnimationFrame(docScrollRaf); docScrollRaf = 0; }
    docOverlayEl.remove();
    docOverlayEl = null;
    try { if (docLastFocus && docLastFocus.focus) docLastFocus.focus(); } catch (e) { /* */ }
    docLastFocus = null;
}

// ---- Printable HTML download (light theme, self-contained) ---------------------------------------
// Reuses the SAME block renderer (docRenderContent / docRenderToc) so the file never drifts from the
// in-app reader. The diagrams stroke with `currentColor`, so they read as dark-on-white here.
const DOC_PRINT_CSS =
`*{box-sizing:border-box}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;background:#f4f6f9;color:#1f2933;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.62;font-size:16px}
.doc-wrap{max-width:840px;margin:0 auto;background:#fff;padding:52px 56px 90px;box-shadow:0 1px 40px rgba(15,23,42,.08)}
.doc-cover h1{font-size:2rem;margin:0 0 6px;letter-spacing:-.01em}
.doc-cover p{margin:0;color:#52606d}
.doc-toolbar{margin:18px 0 6px}
.doc-print-btn{font:inherit;font-size:.9rem;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;border-radius:8px;padding:8px 14px;cursor:pointer}
.doc-print-btn:hover{background:#eef2f7}
.doc-toc-print{margin:26px 0 8px;padding:18px 22px;border:1px solid #e3e8ef;border-radius:12px;background:#fafbfc}
.doc-toc-print .doc-toc-head{font-weight:700;font-size:.78rem;text-transform:uppercase;letter-spacing:.08em;color:#52606d;margin-bottom:10px}
.doc-toc-print ol{margin:0;padding-left:22px;columns:2;column-gap:34px}
.doc-toc-print li{margin:3px 0;break-inside:avoid}
.doc-toc-print a{color:#0f766e;text-decoration:none}
.doc-toc-print a:hover{text-decoration:underline}
.doc-section{padding-top:10px}
.doc-section-title{font-size:1.5rem;margin:34px 0 14px;padding-bottom:8px;border-bottom:2px solid #e3e8ef;letter-spacing:-.01em}
.doc-section-icon{margin-right:8px}
.doc-content h3{font-size:1.06rem;margin:22px 0 8px;color:#0b1220}
.doc-content p{margin:10px 0}
.doc-content strong{font-weight:650}
.doc-content code{background:#eef2f7;border:1px solid #e0e6ee;border-radius:5px;padding:.08em .36em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.88em}
.doc-steps,.doc-list{margin:10px 0;padding-left:24px}
.doc-steps li,.doc-list li{margin:5px 0}
.doc-callout{margin:16px 0;padding:13px 16px;border-left:4px solid #94a3b8;border-radius:8px;background:#f5f7fa;break-inside:avoid;page-break-inside:avoid}
.doc-callout-head{display:flex;align-items:center;gap:8px;font-weight:700;font-size:.92rem;margin-bottom:4px}
.doc-callout-body{font-size:.96rem}
.doc-callout-tip{border-left-color:#0d9488;background:#ecfdf5}
.doc-callout-note{border-left-color:#2563eb;background:#eff6ff}
.doc-callout-warn{border-left-color:#d97706;background:#fffbeb}
.doc-callout-example{border-left-color:#7c3aed;background:#f5f3ff}
.doc-table-wrap{overflow-x:auto;margin:16px 0}
.doc-table{border-collapse:collapse;width:100%;font-size:.94rem}
.doc-table th,.doc-table td{border:1px solid #dce3ea;padding:8px 11px;text-align:left;vertical-align:top}
.doc-table th{background:#f1f5f9;font-weight:650}
.doc-table tbody tr:nth-child(even){background:#fafbfc}
.doc-diagram{margin:20px 0;text-align:center;color:#334155;break-inside:avoid;page-break-inside:avoid}
.doc-diagram figcaption{margin-top:8px;font-size:.86rem;color:#52606d}
.doc-divider{border:0;border-top:1px solid #e3e8ef;margin:24px 0}
@media print{
  body{background:#fff}
  .doc-wrap{box-shadow:none;max-width:none;padding:0 8px}
  .doc-toolbar{display:none}
  .doc-toc-print a,.doc-content a{color:inherit}
  .doc-section-title{break-after:avoid}
}`;

function docRenderTocPrint() {
    return '<nav class="doc-toc-print"><div class="doc-toc-head">Contents</div><ol>' +
        docSections().map(sec => `<li><a href="#doc-sec-${docEsc(sec.id)}">${docInline(sec.title)}</a></li>`).join('') +
        '</ol></nav>';
}
function docBuildPrintableHtml() {
    return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">' +
        '<meta name="viewport" content="width=device-width, initial-scale=1">' +
        '<title>RINA Visualizer — User Guide</title><style>' + DOC_PRINT_CSS + '</style></head>' +
        '<body><div class="doc-wrap">' +
        '<header class="doc-cover"><h1>📖 RINA Visualizer — User Guide</h1>' +
        '<p>The reference manual for the RINA Recursive Level Model visualizer.</p>' +
        '<div class="doc-toolbar"><button class="doc-print-btn" type="button" onclick="window.print()">🖨️ Print / Save as PDF</button></div>' +
        '</header>' +
        docRenderTocPrint() +
        '<div class="doc-content">' + docRenderContent() + '</div>' +
        '</div></body></html>';
}
function docDownloadGuide() {
    try {
        const html = docBuildPrintableHtml();
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'RINA-User-Guide.html';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { /* */ } }, 0);
    } catch (e) { /* download is best-effort; never throw into the UI */ }
}

function initDocsViewer() {
    const btn = document.getElementById('userGuideBtn');
    if (btn) btn.addEventListener('click', openDocsViewer);
}

// Expose for the docs/user mirror generator + headless tests (read-only; never auto-runs).
if (typeof window !== 'undefined') {
    window.openDocsViewer = openDocsViewer;
    window.closeDocsViewer = closeDocsViewer;
    window.docBuildPrintableHtml = docBuildPrintableHtml;
}
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { docBuildPrintableHtml, docRenderContent, docRenderBlock };
}
