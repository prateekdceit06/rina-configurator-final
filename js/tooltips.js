'use strict';
// ============================================================================================
// Uniform custom tooltip system (dark-only).
//
// ONE shared `#appTooltip` div + a single set of DELEGATED document listeners. The trigger for a
// tooltip is the nearest ancestor of the hovered/focused node that carries `data-tip` (preferred)
// or a native `title`. Native `title` is ABSORBED (moved to `data-tip`, the `title` deleted) so:
//   • every pre-existing `title=` and every `.hint-icon` ⓘ badge renders through this one component
//     with NO edits to their call sites, and
//   • the OS's own (unstyled, ~700ms) tooltip never appears.
// Because the tooltip element is `pointer-events:none` and a pointer-down instantly hides it, it can
// NEVER block a click, drag, node/link selection, or orbit. The 3D `<canvas>` carries no `data-tip`,
// so tooltips never appear over the scene. Hover (~350ms) + keyboard focus; no touch handling.
//
// CENTRALIZED TEXT lives here: `TOOLTIPS` (static selector → text, stamped once by
// applyStaticTooltips) + `TIP` (named constants referenced inline by dynamic render functions).
// ============================================================================================

// ---- Centralized tooltip text (filled in T2/T3) -------------------------------------------------
const TOOLTIPS = {     // { '#id' | '.selector' : 'short tip' }  — static configurator/controls (T2)
    // Top configurator
    '#nodeCount': 'How many physical machines form the base network (Level 1).',
    '#linkDensity': 'How many physical cables connect the machines — higher means more links.',
    '#topologySeed': 'Reuse the same seed to regenerate the identical topology.',
    // Unboxing / build seeds
    '#bridgeSeed': 'Reuse the same seed to reproduce the same bridges and app endpoints.',
    '#autoBridgeDensity': 'How aggressively same-machine processes are combined into bridges — about ceil(eligible machines ÷ k) bridges per level. Lower k = more bridges per level; higher k = fewer, deeper levels.',
    '#autoAppCount': 'Minimum number of application endpoints to mark (at least 2).',
    '#unboxSlider': 'Drag to reveal the recursive levels step by step.',
    // Colors
    '#bridgeColor': 'Colour of bridge (relay) processes in the scene.',
    // Attribute management
    '#attributeScope': 'Which object this attribute belongs to (machine, link, process, virtual link).',
    '#attributeName': 'A name for the attribute, e.g. Bandwidth or Latency.',
    '#attributeType': 'The value kind — number, probability, percentage, enum, boolean, or text.',
    '#attributeUnit': 'Unit shown with the value; for Enum, the options separated by "|".',
    '#attributeDefault': 'Value used when none has been assigned.',
    '#addAttributeBtn': 'Create a new attribute from the fields above.',
    '#resetAttributeDefaultsBtn': 'Restore the default attribute set (custom ones are removed).',
    // Saved configurations
    '#configName': 'Name to save the current render settings under.',
    '#savedConfigsSelect': 'Pick a previously saved configuration to load.',
    '#saveConfigBtn': 'Save the current settings as a new named configuration.',
    '#deleteConfigBtn': 'Delete the selected saved configuration.',
    '#exportConfigsBtn': 'Download your saved configs and settings as a JSON file.',
    '#importConfigsBtn': 'Load configurations from a previously exported JSON file.',
    // Visualization top-right controls
    '#zoomInBtn': 'Zoom the camera in.',
    '#zoomOutBtn': 'Zoom the camera out.',
    '#resetViewBtn': 'Recenter the camera to the default view.',
    '#panModeBtn': 'Drag to pan the scene instead of rotating.',
    // Overlays sliders
    '#attributeLabelSizeSlider': 'Size of attribute value labels in overlays.',
    '#ribbonThicknessSlider': 'How thick link attribute ribbons appear.',
    '#ribbonOpacitySlider': 'How see-through link ribbons appear.',
    // Scene panels — Playground / Slicing / Application Level / re-edit (static, untitled)
    '#lockPhysicalBtn': 'Freeze the physical layout so recursive levels can be built on it.',
    '#levelHaloOpacitySlider': 'Opacity of the selection halo around picked processes.',
    '#editLevelSelect': 'Choose a locked level to re-open for editing.',
    '#editLevelBtn': 'Re-open the selected locked level for editing.',
    '#sliceSelectBtn': 'Pick virtual links to reveal their underlying realization down to the wire.',
    '#sliceClearBtn': 'Clear the current slice selection.',
    '#appCommSelectBtn': 'Pick a source and destination machine to test reachability.',
    '#appCommClearBtn': 'Clear the source/destination selection.',
    '#appCommSourceColor': 'Colour of the source endpoint marker.',
    '#appCommDestColor': 'Colour of the destination endpoint marker.',
    // Playground level tools (static [data-leveltool] buttons)
    '[data-leveltool="app"]': 'Mark the selected process(es) as application endpoints.',
    '[data-leveltool="bridge"]': 'Select same-machine processes to combine into one bridge.',
    '[data-leveltool="clear"]': 'Clear the current marks and selection.',
    '#combineBridgeBtn': 'Combine the selected processes into a single bridge.',
    // Configurator manager tabs
    '[data-panel="attributeManager"]': 'Define the attributes that objects can carry.',
    '[data-panel="linkCategoryManager"]': 'Group virtual-link quality into pass/fail SLA bands.',
    '[data-panel="appRequirementManager"]': 'Define the quality an application demands of a path.',
    '[data-panel="profileManager"]': 'Reusable bundles of attribute values to apply quickly.',
    // Profile Management
    '#profileScope': "Which object type this profile's values apply to.",
    '#profileName': 'A name for this preset bundle of values.',
    '#addProfileBtn': 'Create a profile from the values above.',
    // Link SLA Categories
    '#linkCategoryName': 'Name for this SLA category (e.g. Throughput).',
    '#linkCategoryAttribute': 'The virtual-link metric this category grades.',
    '#linkCategoryDirection': 'Whether higher or lower values are better.',
    '#addLinkCategoryBtn': 'Create a new SLA category.',
    // Application Requirements
    '#appRequirementName': 'A name for this requirement (e.g. Min Bandwidth).',
    '#appRequirementType': 'The value kind for this requirement.',
    '#appRequirementUnit': 'Unit shown with the requirement value.',
    '#appRequirementDefault': 'Default required value.',
    '#appRequirementMetric': 'The link metric this requirement is checked against.',
    '#appRequirementDirection': 'Whether the metric must meet or stay under the requirement.',
    '#addAppRequirementBtn': 'Create a new application requirement.',
};
// Referenced inline by render functions for DYNAMICALLY-generated controls (T3). Global by load time.
const TIP = {
    bulkFixed: 'Apply one value to every selected object.',
    bulkRange: 'Give each object a seeded value between the min and max.',
    bulkSeed: 'Seed for the random-in-range values — the same seed always yields the same per-object values. Saved between sessions.',
    bulkSeedRoll: 'Re-roll the range seed for a different set of random values.',
    riEditProcess: 'Open this process in the Edit panel.',
    resetRandom: "Re-roll this object's values from the seed (staged until you save).",
};

// ---- Engine state -------------------------------------------------------------------------------
let appTooltipEl = null;
let tooltipShowTimer = 0;
let tooltipCurrentTarget = null;
let tooltipPointerDown = false;
const TOOLTIP_DELAY_MS = 350;

function ensureAppTooltipEl() {
    if (appTooltipEl) return appTooltipEl;
    appTooltipEl = document.createElement('div');
    appTooltipEl.id = 'appTooltip';
    appTooltipEl.setAttribute('role', 'tooltip');
    appTooltipEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(appTooltipEl);
    return appTooltipEl;
}

// Nearest ancestor (incl. self) that has a tip source.
function tooltipTriggerFor(node) {
    if (node && node.nodeType !== 1) node = node.parentElement;
    return (node && node.closest) ? node.closest('[data-tip],[title]') : null;
}

// Accessibility (do-no-harm): absorbing a native `title` removes a possible accessible name. Only when an
// element would otherwise be NAMELESS (no aria-label/labelledby, no visible text, not wrapped by a <label>)
// do we set aria-label from the tip — so icon-only / bare inputs keep a screen-reader name; labeled controls
// are left untouched.
function ensureAccessibleName(el, text) {
    if (!el || !text) return;
    if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return;
    if ((el.textContent || '').trim()) return;
    if (el.closest && el.closest('label')) return;
    el.setAttribute('aria-label', text);
}

// Resolve the current tip text for an element, absorbing a native `title` (refreshes on every read so
// dynamically-re-set titles — e.g. the Unbox button — stay current; an explicit empty title clears it).
function tooltipTextOf(el) {
    if (!el) return '';
    if (el.hasAttribute('title')) {
        const t = el.getAttribute('title');
        el.removeAttribute('title');               // kill the OS tooltip + absorb
        if (t) { el.setAttribute('data-tip', t); ensureAccessibleName(el, t); } else el.removeAttribute('data-tip');
    }
    return el.getAttribute('data-tip') || '';
}

function positionAppTooltip(el) {
    const tip = appTooltipEl;
    const r = el.getBoundingClientRect();
    const gap = 8;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight;
    // Below-right: drop below the control, nudged right of its left edge.
    let left = r.left + Math.min(14, r.width * 0.25);
    let top = r.bottom + gap;
    if (left + tw > vw - 6) left = vw - tw - 6;
    if (left < 6) left = 6;
    if (top + th > vh - 6) top = r.top - th - gap;   // flip above if no room below
    if (top < 6) top = 6;
    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
}

function showAppTooltip(el) {
    const text = tooltipTextOf(el);
    if (!text) return;
    const tip = ensureAppTooltipEl();
    tip.textContent = text;
    tip.setAttribute('aria-hidden', 'false');
    positionAppTooltip(el);
    tip.classList.add('visible');
}

function hideAppTooltip() {
    if (tooltipShowTimer) { clearTimeout(tooltipShowTimer); tooltipShowTimer = 0; }
    tooltipCurrentTarget = null;
    if (appTooltipEl) { appTooltipEl.classList.remove('visible'); appTooltipEl.setAttribute('aria-hidden', 'true'); }
}

function scheduleAppTooltip(el) {
    if (el === tooltipCurrentTarget) return;
    hideAppTooltip();
    if (!tooltipTextOf(el)) return;                 // also absorbs the title on enter (kills OS tooltip immediately)
    tooltipCurrentTarget = el;
    tooltipShowTimer = setTimeout(() => {
        tooltipShowTimer = 0;
        if (tooltipCurrentTarget === el && el.isConnected) showAppTooltip(el);
    }, TOOLTIP_DELAY_MS);
}

function onTooltipOver(e) {
    if (tooltipPointerDown) return;                 // no tooltips mid-drag / mid-orbit
    const el = tooltipTriggerFor(e.target);
    if (el) scheduleAppTooltip(el);
}
function onTooltipOut(e) {
    const el = tooltipCurrentTarget;
    if (!el) return;
    if (e.relatedTarget && el.contains(e.relatedTarget)) return;  // moved within the trigger
    hideAppTooltip();
}
function onTooltipFocusIn(e) {
    const el = tooltipTriggerFor(e.target);
    if (!el || !tooltipTextOf(el)) return;
    tooltipCurrentTarget = el;
    showAppTooltip(el);                             // keyboard focus → show without the hover delay
}
function onTooltipPointerDown() { tooltipPointerDown = true; hideAppTooltip(); }
function onTooltipPointerUp() { tooltipPointerDown = false; }

// Stamp `data-tip` on the static controls named in TOOLTIPS (idempotent; static elements persist so
// one call at init is enough — delegated listeners cover everything created later, no re-bind needed).
function applyStaticTooltips() {
    Object.keys(TOOLTIPS).forEach(sel => {
        let els;
        try { els = document.querySelectorAll(sel); } catch (_) { return; }
        els.forEach(el => { if (!el.getAttribute('data-tip')) { el.setAttribute('data-tip', TOOLTIPS[sel]); ensureAccessibleName(el, TOOLTIPS[sel]); } });
    });
}

function initTooltips() {
    ensureAppTooltipEl();
    document.addEventListener('mouseover', onTooltipOver);
    document.addEventListener('mouseout', onTooltipOut);
    document.addEventListener('focusin', onTooltipFocusIn);
    document.addEventListener('focusout', hideAppTooltip);
    document.addEventListener('mousedown', onTooltipPointerDown, true);   // capture: dismiss before any handler runs
    window.addEventListener('mouseup', onTooltipPointerUp);
    document.addEventListener('scroll', hideAppTooltip, true);
    window.addEventListener('blur', hideAppTooltip);
    applyStaticTooltips();
}
