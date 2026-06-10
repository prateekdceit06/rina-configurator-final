'use strict';
// ============================================================================================
// Guided product tour ("Start Tour").
//
// A standalone top-right button opens a MODAL spotlight walkthrough of the main workflow. The tour
// REVEALS each step's panel (side-effect-free) and, on end, RESTORES the view-chrome it touched
// (panel collapse states, the active manager tab, scroll) to its pre-tour state — without a full
// reset, so a user who tours mid-build keeps their work. Dark-only. Targets are DOM controls (never
// 3D scene objects); a missing or unavailable target is skipped gracefully.
//
// T1 (this commit): the button + its scene-hidden visibility (re-creates the removed theme button's
// behavior) + initTour() wiring. The overlay/spotlight engine (T2) and step content (T3) follow.
// ============================================================================================

// ---- Reveal helpers (side-effect-free: expand a panel to show its target; the end re-render resets all) ----
function revealVizGroup(id) {
    const g = document.getElementById(id);
    if (g && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(g, false);
}
function revealManager(id) {
    if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(id);
}

// ---- View-chrome snapshot / restore (so ending the tour never discards the user's work) ----------
// The tour is PASSIVE: it never changes the model, build, edits, or selection — its only side effects
// are expanding panels (revealVizGroup), switching the active manager tab (revealManager), and
// scrolling. So on end we restore exactly those three things to their pre-tour state, instead of a full
// renderTopologyReset() (which would reload the page and discard any unsaved build/edits — losing work
// if the user toured mid-build). Mirrors the tutorials.js snapshot/restore principle: no progress lost.
const TOUR_MANAGER_PANEL_IDS = ['attributeManager', 'linkCategoryManager', 'appRequirementManager', 'profileManager'];
let tourViewSnapshot = null;

function captureTourViewState() {
    const groups = Array.from(document.querySelectorAll('.viz-group'))
        .map(g => ({ group: g, collapsed: g.classList.contains('viz-collapsed') }));
    let activeManager = null;
    for (const id of TOUR_MANAGER_PANEL_IDS) {
        const sec = document.getElementById(id);
        if (sec && !sec.classList.contains('collapsed')) { activeManager = id; break; }
    }
    return { groups, activeManager, scrollX: window.scrollX, scrollY: window.scrollY };
}

function restoreTourViewState(s) {
    if (!s) return;
    s.groups.forEach(({ group, collapsed }) => {
        if (group && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(group, collapsed);
    });
    if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(s.activeManager);
    try { window.scrollTo(s.scrollX, s.scrollY); } catch (e) { /* best-effort */ }
}

// ---- Centralized step data ----------------------------------------------------------------------
// Each step: { title, body, target?(selector|fn→el), reveal?(fn run before showing), available?(fn→bool; false=skip) }
// A step with no target shows a centered card (full dim). Targets are DOM controls/panels (never 3D objects);
// a missing/hidden target degrades to a centered card. Keep copy to one heading + ≤2 short sentences.
const TOUR_STEPS = [
    { title: 'Welcome to RINA Configurator', body: 'A quick tour of the main workflow. Use Next / Back (or the arrow keys); press Esc to exit anytime.' },
    { title: 'Configure the topology', body: 'Choose how many machines and how dense the links are. The same seed always recreates the same layout.', target: '.config-grid' },
    { title: 'Render Topology', body: 'Builds the base network (the Wire) and prepares the 3D visualization.', target: '#renderBtn' },
    { title: 'Saved configurations', body: 'Save the current setup to reload later, or export and import it as a JSON file.', target: '#savedConfigsSelect' },
    { title: 'Define your model', body: 'These tabs define attributes, link SLA categories, application requirements, and reusable value profiles.', target: '.manager-tabs', reveal: () => revealManager('attributeManager') },
    { title: 'Playground', body: 'Mark application endpoints, move nodes, edit links, and combine same-machine processes into bridges.', target: '#playground-panel', reveal: () => revealVizGroup('playground-panel') },
    { title: 'Build & Unbox', body: 'Rather than building it by hand in the Playground, Initialize generates a random recursive hierarchy. Unbox then reveals it level by level.', target: '#animation-panel', reveal: () => revealVizGroup('animation-panel') },
    { title: 'Inspect & Edit', body: 'Show Details inspects a process or link; Edit changes its attributes. Bulk Edit and the Resource Inspector go further.', target: '#inspect-panel', reveal: () => revealVizGroup('inspect-panel') },
    { title: 'Overlays', body: 'Visualize chosen attributes as ribbons, halos, labels, and colours over the model.', target: '#attribute-view-panel', reveal: () => revealVizGroup('attribute-view-panel') },
    { title: 'Colors', body: 'Recolour each level plus the selection and bridge highlights.', target: '#plane-color-panel', reveal: () => revealVizGroup('plane-color-panel') },
    { title: 'Application Level', body: 'Pick source and destination machines to check whether the application’s demands are met across the path.', target: '#application-level-panel', reveal: () => revealVizGroup('application-level-panel') },
    { title: 'Slicing', body: 'Select a virtual link to reveal and extract its full realization down to the physical wire.', target: '#slicing-panel', reveal: () => revealVizGroup('slicing-panel') },
];

// ---- Start-Tour button visibility (mirror the old theme button: hide when the scene fills the view) ----
let tourBtnVisRaf = 0;
function updateStartTourBtnVisibility() {
    // Toggle the shared #siteHelpToggles wrapper so the Tutorials + Start Tour buttons hide together over the viz.
    const wrap = document.getElementById('siteHelpToggles') || document.getElementById('startTourBtn');
    const viz = document.getElementById('visualization-section');
    if (!wrap || !viz) return;
    const rect = viz.getBoundingClientRect();
    // Hide a little EARLIER (top within ~96px) so the buttons fade out before the scene reaches them,
    // rather than vanishing the instant the viz pins to the top. The CSS handles the smooth fade.
    const visualizationDominant = rect.top <= 96 && rect.bottom >= window.innerHeight * 0.7;
    wrap.classList.toggle('scene-hidden', visualizationDominant);
}
function requestStartTourBtnVisibility() {
    if (tourBtnVisRaf) return;
    tourBtnVisRaf = requestAnimationFrame(() => { tourBtnVisRaf = 0; updateStartTourBtnVisibility(); });
}

// ---- Tour engine -------------------------------------------------------------------------------
let tourActive = false;
let tourIndex = 0;
let tourSteps = [];
let tourOverlayEl = null;
let tourCardEl = null;

const tourEsc = (s) => (typeof escapeHtml === 'function') ? escapeHtml(String(s))
    : String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function tourStepAvailable(step) {
    if (!step) return false;
    if (typeof step.available === 'function') { try { return !!step.available(); } catch (e) { return false; } }
    return true;
}
function tourNextAvailable(from, dir) {
    for (let i = from; i >= 0 && i < tourSteps.length; i += dir) if (tourStepAvailable(tourSteps[i])) return i;
    return -1;
}
function resolveTourTarget(target) {
    let el = null;
    try { el = (typeof target === 'function') ? target() : (target ? document.querySelector(target) : null); } catch (e) { el = null; }
    if (!el) return null;
    // Treat hidden elements as "no target" → centered card.
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null;
    return el;
}

function buildTourDom() {
    tourOverlayEl = document.createElement('div');
    tourOverlayEl.id = 'tourOverlay';
    tourOverlayEl.innerHTML =
        '<svg id="tourSvg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><mask id="tourMask">' +
        '<rect x="0" y="0" width="100%" height="100%" fill="white"/>' +
        '<rect id="tourMaskHole" x="-9999" y="-9999" width="0" height="0" rx="12" ry="12" fill="black"/>' +
        '</mask></defs>' +
        '<rect x="0" y="0" width="100%" height="100%" fill="rgba(2,6,18,0.66)" mask="url(#tourMask)"/></svg>';
    document.body.appendChild(tourOverlayEl);
    tourCardEl = document.createElement('div');
    tourCardEl.id = 'tourCard';
    tourCardEl.setAttribute('role', 'dialog');
    tourCardEl.setAttribute('aria-modal', 'true');
    tourCardEl.setAttribute('aria-labelledby', 'tourCardTitle');
    tourCardEl.tabIndex = -1;
    document.body.appendChild(tourCardEl);
}

function renderTourCard(step, i, n) {
    const last = i === n - 1;
    tourCardEl.innerHTML =
        '<div class="tour-card-top"><span class="tour-step-counter" aria-live="polite">Step ' + (i + 1) + ' of ' + n + '</span>' +
        '<button class="tour-x" type="button" aria-label="Close tour">×</button></div>' +
        '<div class="tour-card-title" id="tourCardTitle">' + tourEsc(step.title) + '</div>' +
        '<div class="tour-card-body">' + tourEsc(step.body) + '</div>' +
        '<div class="tour-card-actions"><button class="tour-skip" type="button">Skip</button>' +
        '<div class="tour-nav"><button class="tour-back" type="button"' + (i === 0 ? ' disabled' : '') + '>Back</button>' +
        '<button class="tour-next mini-primary" type="button">' + (last ? 'Finish' : 'Next') + '</button></div></div>';
    tourCardEl.querySelector('.tour-x').addEventListener('click', endTour);
    tourCardEl.querySelector('.tour-skip').addEventListener('click', endTour);
    tourCardEl.querySelector('.tour-back').addEventListener('click', tourBack);
    tourCardEl.querySelector('.tour-next').addEventListener('click', tourNext);
}

function positionTourSpotlight(rect) {
    const hole = document.getElementById('tourMaskHole');
    if (!hole) return;
    if (!rect) { hole.setAttribute('x', '-9999'); hole.setAttribute('y', '-9999'); hole.setAttribute('width', '0'); hole.setAttribute('height', '0'); return; }
    const pad = 8;
    hole.setAttribute('x', Math.round(rect.left - pad));
    hole.setAttribute('y', Math.round(rect.top - pad));
    hole.setAttribute('width', Math.round(rect.width + pad * 2));
    hole.setAttribute('height', Math.round(rect.height + pad * 2));
}
function positionTourCard(rect) {
    if (!tourCardEl) return;
    const gap = 14, vw = window.innerWidth, vh = window.innerHeight;
    const cw = tourCardEl.offsetWidth, ch = tourCardEl.offsetHeight;
    let left, top;
    if (!rect) { left = (vw - cw) / 2; top = (vh - ch) / 2; }
    else {
        left = Math.min(Math.max(12, rect.left), vw - cw - 12);
        top = rect.bottom + gap;
        if (top + ch > vh - 12) top = rect.top - ch - gap;       // flip above if no room below
        if (top < 12) top = Math.max(12, Math.min(vh - ch - 12, rect.bottom + gap));
    }
    tourCardEl.style.left = Math.round(left) + 'px';
    tourCardEl.style.top = Math.round(top) + 'px';
}

function repositionTourStep() {
    if (!tourActive) return;
    const step = tourSteps[tourIndex];
    const el = resolveTourTarget(step && step.target);
    const r = el ? el.getBoundingClientRect() : null;
    positionTourSpotlight(r);
    positionTourCard(r);
}

function showTourStep(i) {
    tourIndex = i;
    const step = tourSteps[i];
    if (step.reveal) { try { step.reveal(); } catch (e) { /* reveal is best-effort */ } }
    renderTourCard(step, i, tourSteps.length);
    requestAnimationFrame(() => { if (tourCardEl) tourCardEl.classList.add('visible'); });
    try { tourCardEl.focus({ preventScroll: true }); } catch (e) { /* focus is best-effort */ }
    const el = resolveTourTarget(step.target);
    if (el) {
        try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
        // Position now, then again after any (smooth) scroll settles.
        requestAnimationFrame(repositionTourStep);
        setTimeout(repositionTourStep, 220);
    } else {
        positionTourSpotlight(null);
        requestAnimationFrame(() => positionTourCard(null));
    }
}

function tourNext() {
    const i = tourNextAvailable(tourIndex + 1, 1);
    if (i === -1) endTour(); else showTourStep(i);
}
function tourBack() {
    const i = tourNextAvailable(tourIndex - 1, -1);
    if (i !== -1) showTourStep(i);
}
function onTourKey(e) {
    if (!tourActive) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endTour(); }
    else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); tourNext(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); tourBack(); }
}

function startTour() {
    if (tourActive) return;
    tourSteps = TOUR_STEPS.slice();
    const first = tourNextAvailable(0, 1);
    if (first === -1) return;
    tourActive = true;
    tourViewSnapshot = captureTourViewState();                 // snapshot the view-chrome to restore on end (no work lost)
    document.documentElement.style.scrollBehavior = 'auto';   // crisp scrollIntoView while touring (restored on end)
    buildTourDom();
    document.addEventListener('keydown', onTourKey, true);
    window.addEventListener('resize', repositionTourStep);
    window.addEventListener('scroll', repositionTourStep, { passive: true, capture: true });
    showTourStep(first);
}

function endTour() {
    if (!tourActive) return;
    tourActive = false;
    document.removeEventListener('keydown', onTourKey, true);
    window.removeEventListener('resize', repositionTourStep);
    window.removeEventListener('scroll', repositionTourStep, true);
    if (tourOverlayEl) { tourOverlayEl.remove(); tourOverlayEl = null; }
    if (tourCardEl) { tourCardEl.remove(); tourCardEl = null; }
    // Cleanup strategy (chosen design): the tour is PASSIVE — it never changes the model/build/edits, only
    // expands panels, switches the manager tab, and scrolls. So restore exactly that view-chrome to its
    // pre-tour state — NOT a full renderTopologyReset(), which reloads the page and would discard the user's
    // unsaved build, losing their work if they toured mid-build. (Restore scroll while scrollBehavior is still
    // 'auto' so it's instant, then re-enable CSS smooth-scroll.)
    restoreTourViewState(tourViewSnapshot);
    tourViewSnapshot = null;
    document.documentElement.style.scrollBehavior = '';        // restore CSS smooth-scroll
}

function initTour() {
    const btn = document.getElementById('startTourBtn');
    if (btn) btn.addEventListener('click', startTour);
    window.addEventListener('scroll', requestStartTourBtnVisibility, { passive: true });
    window.addEventListener('resize', requestStartTourBtnVisibility);
    requestStartTourBtnVisibility();
}
