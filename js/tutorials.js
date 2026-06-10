'use strict';
// ============================================================================================
// Interactive tutorials ("Tutorials" button, next to "Start Tour").
//
// Unlike the passive guided tour (js/tour.js), these are HANDS-ON: each step spotlights a control
// and advances ONLY when the user performs the requested action (click / change / a polled state
// predicate). The page is dimmed and clicks are BLOCKED except on the highlighted control, the 3D
// canvas, the tutorial card, and any confirm/notification dialog (guided focus).
//
// The #tutorialsBtn opens a MENU of tutorials (grouped, with a ✓ for completed ones). Tutorials that
// need a built model auto-prepare one on a TEMPORARY snapshot; on finish/exit the user's pre-tutorial work
// is RESTORED (no progress lost). Content lives in the data-driven TUTORIALS array — adding a tutorial is data.
//
// Engine is in this file; T1 ships the engine + the "Unboxing & the build" tutorial. Further tutorials
// are added to TUTORIALS in later tasks. Keep TUTORIALS in sync when panels/buttons change.
// ============================================================================================

// ---- Reveal helpers (side-effect-free: expand a panel so its target is visible) -----------------
function tutRevealVizGroup(id) {
    const g = document.getElementById(id);
    if (g && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(g, false);
}
function tutRevealManager(id) {
    if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(id);
}
// Open a mutually-exclusive WORKSPACE (Playground / Slicing / Application Level). Idempotent: only switch when it
// isn't already the active one (setActiveWorkspace toggles the active one closed), so step reveals don't collapse it.
function tutRevealWorkspace(ws) {
    if (typeof activeWorkspace === 'function' && activeWorkspace() === ws) return;
    if (typeof setActiveWorkspace === 'function') setActiveWorkspace(ws);
}

// ---- View-chrome snapshot/restore (covers what collectCurrentConfig/applyConfig do NOT) -----------
// Two kinds of leftover state the config snapshot misses:
//  (a) control VALUES — the View-Controls sliders + line styles (own localStorage key, not the config) and the
//      selection color. Snapshot the values, replay them (firing input/change) after the config restore.
//  (b) level-model BAND STATE — Grid planes (levelGridBands), Dim Levels (levelDimSelection/levelDimLockedMode)
//      and Show Possible Paths (levelExpandOn/levelExpandBands). These are GLOBAL Sets/flags that PERSIST across
//      applyConfig()+renderRINA(), so e.g. a grid switched on during the tutorial stays on. Replaying checkboxes
//      is unreliable (the lists are regenerated for a different model), so we snapshot + restore the Sets directly.
const TUT_VIEW_VALUE_IDS = [
    'levelGapSlider', 'levelSpacingSlider', 'pathSpreadSlider', 'unboxSpeedSlider',
    'levelDimOpacitySlider', 'levelGridOpacitySlider', 'levelHaloOpacitySlider',
    'levelLinkStyleSelect', 'levelStrutStyleSelect', 'selectionColor',
];
function tutCaptureViewState() {
    const vals = {};
    TUT_VIEW_VALUE_IDS.forEach(id => { const el = document.getElementById(id); if (el) vals[id] = el.value; });
    const snap = { vals };
    try { if (typeof levelGridBands !== 'undefined' && levelGridBands) snap.grid = Array.from(levelGridBands); } catch (e) { /* not loaded */ }
    try { if (typeof levelDimSelection !== 'undefined' && levelDimSelection) snap.dim = Array.from(levelDimSelection); } catch (e) { /* */ }
    try { if (typeof levelDimLockedMode !== 'undefined') snap.dimLocked = !!levelDimLockedMode; } catch (e) { /* */ }
    try { if (typeof levelExpandOn !== 'undefined') snap.expandOn = !!levelExpandOn; } catch (e) { /* */ }
    try { if (typeof levelExpandBands !== 'undefined' && levelExpandBands) snap.expandBands = Array.from(levelExpandBands); } catch (e) { /* */ }
    // Camera & view chrome (Camera tutorial): Pan Mode, the camera view-lock, and the hidden-panels state.
    try { if (typeof panModeEnabled !== 'undefined') snap.panMode = !!panModeEnabled; } catch (e) { /* */ }
    try { if (typeof cameraViewMode !== 'undefined') snap.viewMode = cameraViewMode; } catch (e) { /* */ }
    try { const stk = document.getElementById('visualization-panel-stack'); if (stk) snap.panelsHidden = stk.classList.contains('stack-hidden'); } catch (e) { /* */ }
    return snap;
}
function tutRestoreViewState(s) {
    if (!s) return;
    // (a) Replay the slider / select / color values so their setters re-run.
    Object.keys(s.vals || {}).forEach(id => {
        const el = document.getElementById(id);
        if (el && el.value !== s.vals[id]) {
            el.value = s.vals[id];
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }
    });
    // (b) Restore the persistent band-state Sets/flags, then re-render so the model + the control lists match.
    try {
        if (typeof setLevelDimLockedMode === 'function' && s.dimLocked !== undefined) setLevelDimLockedMode(!!s.dimLocked);
        if (!s.dimLocked && s.dim && typeof levelDimSelection !== 'undefined' && levelDimSelection) {
            levelDimSelection.clear(); s.dim.forEach(b => levelDimSelection.add(b));
        }
        if (s.grid && typeof levelGridBands !== 'undefined' && levelGridBands) {
            levelGridBands.clear(); s.grid.forEach(b => levelGridBands.add(b));
        }
        if (typeof setLevelExpandOn === 'function' && s.expandOn !== undefined) setLevelExpandOn(!!s.expandOn);
        if (s.expandBands && typeof levelExpandBands !== 'undefined' && levelExpandBands) {
            levelExpandBands.clear(); s.expandBands.forEach(b => levelExpandBands.add(b));
        }
        if (typeof applyWireGrid === 'function') applyWireGrid();
        if (typeof renderLevelGridList === 'function') renderLevelGridList();
        if (typeof renderLevelVisibilityList === 'function') renderLevelVisibilityList();
        if (typeof renderLevelExpandList === 'function') renderLevelExpandList();
        if (typeof renderLevelModelScene === 'function') renderLevelModelScene();
        if (typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();
    } catch (e) { /* best-effort */ }
    // (c) Camera & view toggles — restore only if the tutorial changed them (safe for every tutorial).
    try {
        const stk = document.getElementById('visualization-panel-stack');
        if (s.panelsHidden !== undefined && stk && stk.classList.contains('stack-hidden') !== s.panelsHidden && typeof setPanelsHidden === 'function') setPanelsHidden(s.panelsHidden);
        if (s.panMode !== undefined && typeof panModeEnabled !== 'undefined' && panModeEnabled !== s.panMode && typeof setPanMode === 'function') setPanMode(s.panMode);
        if (s.viewMode !== undefined && typeof cameraViewMode !== 'undefined' && cameraViewMode !== s.viewMode && typeof setCameraViewMode === 'function') setCameraViewMode(s.viewMode);
    } catch (e) { /* best-effort */ }
}

// ---- Global-config snapshot/restore (manager-panel tutorials) -------------------------------------
// The manager tutorials (Attributes / SLA / App Requirements / Profiles) are hands-on — the user really
// adds / edits / resets definitions. Those are GLOBAL config (their own localStorage keys), NOT part of
// the per-architecture config snapshot, so applyConfig() wouldn't restore them. We snapshot the relevant
// localStorage keys at start (only for tutorials with restoresGlobals) and write them back + re-render on
// finish, so the user's attribute defs / SLA categories / app requirements / profiles return untouched.
const TUT_GLOBAL_KEYS = [
    'rina-attribute-definitions-v1', 'rina-attribute-defaults-v1', 'rina-attribute-recycle-v1',
    'rina-link-categories-v1', 'rina-link-categories-defaults-v1',
    'rina-attribute-profiles-v1', 'rina-attribute-profiles-defaults-v1',
    'rina-app-requirements-defaults-v1', 'rina-app-req-removed-v1',
    'rinaTopologySavedConfigsV1',   // saved configurations (the Saving & sharing tutorial saves a sample)
];
function tutCaptureGlobals() {
    const snap = {};
    TUT_GLOBAL_KEYS.forEach(k => { try { snap[k] = localStorage.getItem(k); } catch (e) { snap[k] = null; } });
    return snap;
}
function tutRestoreGlobals(snap) {
    if (!snap) return;
    TUT_GLOBAL_KEYS.forEach(k => {
        try { const v = snap[k]; if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* */ }
    });
    try { if (typeof renderAttributeDefinitions === 'function') renderAttributeDefinitions(); } catch (e) { /* */ }
    try { if (typeof renderAttributeProfiles === 'function') renderAttributeProfiles(); } catch (e) { /* */ }
    try { if (typeof refreshAttributeDependentUI === 'function') refreshAttributeDependentUI(); } catch (e) { /* */ }
    try { if (typeof refreshSavedConfigsSelect === 'function') refreshSavedConfigsSelect(); } catch (e) { /* */ }
    try { if (typeof updateManagerTabCounts === 'function') updateManagerTabCounts(); } catch (e) { /* */ }
}

// Manager-panel tutorial helpers: count entries per kind so an "Add it" step advances only on a real add.
let tutMgrBaseline = 0;
function tutMgrCount(kind) {
    try {
        const defs = (typeof getAttributeDefinitions === 'function') ? (getAttributeDefinitions() || []) : [];
        if (kind === 'attr') return defs.filter(d => (d.scope || '') !== 'applicationRequirement').length;
        if (kind === 'appreq') return defs.filter(d => (d.scope || '') === 'applicationRequirement').length;
        if (kind === 'sla') return (typeof getLinkCategories === 'function' ? (getLinkCategories() || []) : []).length;
        if (kind === 'profile') return (typeof getAttributeProfiles === 'function' ? (getAttributeProfiles() || []) : []).length;
        if (kind === 'saved') return (typeof getSavedConfigs === 'function') ? Object.keys(getSavedConfigs() || {}).length : 0;
    } catch (e) { /* */ }
    return 0;
}
function tutMgrBaselineSet(kind) { tutMgrBaseline = tutMgrCount(kind); }
function tutMgrAdded(kind) { return tutMgrCount(kind) > tutMgrBaseline; }
// Set the Attribute add-form scope (so the derivation/constraint builder shows) — fires change to re-render.
function tutSetAttrScope(scope) {
    const el = document.getElementById('attributeScope');
    if (el) { el.value = scope; el.dispatchEvent(new Event('change', { bubbles: true })); }
}

// ---- Completion store (✓ in the menu) -----------------------------------------------------------
const TUT_DONE_KEY = 'rina-tutorials-done-v1';
function tutLoadDone() {
    try { return new Set(JSON.parse(localStorage.getItem(TUT_DONE_KEY) || '[]')); } catch (e) { return new Set(); }
}
function tutSaveDone(set) {
    const json = JSON.stringify(Array.from(set));
    try { if (typeof safeLocalSet === 'function') safeLocalSet(TUT_DONE_KEY, json); else localStorage.setItem(TUT_DONE_KEY, json); } catch (e) { /* best-effort */ }
}
function tutMarkDone(id) {
    if (!id) return;
    const s = tutLoadDone(); s.add(id); tutSaveDone(s);
}
// Manual menu control: clear every ✓ (marking specific tutorials done is handled by the menu's mark mode).
function tutResetAllDone() { tutSaveDone(new Set()); }

// ---- Centralized tutorial data ------------------------------------------------------------------
// Tutorial: { id, title, desc, section, needsModel?, steps:[ step ] }
// Step: { title, body, target?(selector|fn→el), reveal?(fn), available?(fn→bool), advanceWhen }
//   advanceWhen: { manual:true }            → informational; card shows Next (also for destructive/optional buttons)
//                { click:'#sel' }           → advance on click of that element
//                { change:'#sel' }          → advance on input/change of that element
//                { when: () => predicate }  → advance when the (polled) predicate becomes true (scene actions / flags)
// Keep copy to a heading + ≤2 short sentences. Destructive buttons are EXPLAINED (manual), never force-clicked.
const TUTORIALS = [
    {
        id: 'unboxing', section: 'Getting started', title: 'Unboxing & the build',
        desc: 'Set up a topology, then build and reveal the recursive model.', needsModel: false,
        steps: [
            { title: 'Build & reveal a model', body: 'This hands-on tutorial walks the Unboxing workflow. Do the highlighted action to continue; use Skip or Exit (Esc) anytime.', advanceWhen: { manual: true } },
            { title: 'Configure the topology', body: 'Set how many machines (Physical Nodes) and how dense the links are (Wire Link Density). The Topology Seed makes the layout reproducible — ↻ re-rolls it.', target: '.config-grid', advanceWhen: { manual: true } },
            { title: 'Render Topology', body: 'Render (re)builds the base network from these inputs. It reloads to a clean state, so we won’t click it now — the Wire is already rendered for you.', target: '#renderBtn', advanceWhen: { manual: true } },
            { title: 'The Unboxing panel', body: 'This panel builds the recursive model from the seeds and reveals it. Bridge Density (k) sets how many relays form per level (about ceil(eligible machines ÷ k)).', target: '#autoBridgeDensity', reveal: () => tutRevealVizGroup('animation-panel'), advanceWhen: { manual: true } },
            { title: 'Application endpoints', body: 'App Endpoints is the minimum number of application endpoints to place (≥2), spread across distinct machines. The Bridge Seed (with ↻) makes the random choices reproducible.', target: '#autoAppCount', advanceWhen: { manual: true } },
            { title: 'Initialize the architecture', body: 'Click Initialize to build the whole recursive model from the seeds. A confirm dialog appears — accept it. The model starts collapsed onto the Wire.', target: '#initializeBtn', advanceWhen: { click: '#initializeBtn' } },
            { title: 'Unbox the model', body: 'Click Unbox to reveal the levels rising out of the Wire, one band at a time. The same button becomes Pause / Continue while it plays, and Restart once fully revealed.', target: '#unboxBtn', advanceWhen: { click: '#unboxBtn' } },
            { title: 'Scrub the reveal', body: 'Drag this slider back and forth to move the reveal by hand — collapsed at 0, fully unboxed at 100. Take a moment to explore it, then click Next.', target: '#unboxSlider', advanceWhen: { manual: true } },
            { title: 'Collapse instantly', body: 'Collapse snaps the whole model back down onto the Wire instantly (no animation).', target: '#collapseArchBtn', advanceWhen: { click: '#collapseArchBtn' } },
            { title: 'Expand instantly', body: 'Expand snaps it fully open instantly — handy when you just want the result, not the animation.', target: '#expandArchBtn', advanceWhen: { click: '#expandArchBtn' } },
            { title: 'Move Nodes', body: 'Click Move Nodes to enter move mode — the button becomes “Done Moving” while it’s active. This lets you reposition machines without opening the Playground.', target: '#moveNodesBtn', advanceWhen: { when: () => !!(typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) } },
            { title: 'Arrange the machines', body: 'Drag any machine cube in the 3D view to reposition it and its whole stack. Take your time and rearrange as many as you like — then click “Done Moving” to finish.', target: () => document.getElementById('scene-container'), alsoAllow: '#moveNodesBtn', advanceWhen: { when: () => !(typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) } },
            { title: 'That’s the build workflow', body: 'You configured, initialized, unboxed, and rearranged a model — the core build flow. Closing this tutorial returns you to your own work, untouched.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'playground', section: 'Getting started', title: 'Playground — build by hand',
        desc: 'Construct the recursive model manually: lock the Wire, mark, bridge, lock levels, close.',
        prepare: tutEnsureEditableWire,
        steps: [
            { title: 'Build a model by hand', body: 'In this tutorial you’ll construct a small recursive model yourself — clear the Wire, place machines, link them, then lock and recurse. Just read this step and click Next; nothing else is clickable yet.', advanceWhen: { manual: true } },
            { title: 'Clear the topology', body: 'Click “Clear Topology” and confirm in the dialog. This empties the plane so we can build a fresh one from scratch.', target: '#clearTopologyBtn', reveal: () => tutRevealVizGroup('playground-panel'), advanceWhen: { when: () => !((typeof baseTopology !== 'undefined' && baseTopology && baseTopology.positions) ? baseTopology.positions.length : 0) } },
            { title: 'Pick the Add Node tool', body: 'Click “Add Node”. With it active, every click on empty space drops a new machine.', target: '.pg-tool[data-mode="addNode"]', advanceWhen: { when: () => typeof playgroundMode !== 'undefined' && playgroundMode === 'addNode' } },
            { title: 'Place five machines', body: 'Five glowing spots appear in a row. With the Add Node tool active, click near each spot to drop a machine — it snaps neatly onto the spot. Fill all five.', target: () => document.getElementById('scene-container'), reveal: () => tutSetupPlacement(), advanceWhen: { when: () => ((typeof baseTopology !== 'undefined' && baseTopology && baseTopology.positions) ? baseTopology.positions.length : 0) >= 5 } },
            { title: 'Meet the Delete Node tool', body: 'Click “Delete Node”. With it active, clicking a machine removes it. We want to keep all five, so just select the tool — don’t click the scene.', target: '.pg-tool[data-mode="deleteNode"]', advanceWhen: { when: () => typeof playgroundMode !== 'undefined' && playgroundMode === 'deleteNode' } },
            { title: 'Pick the Add Link tool', body: 'Click “Add Link”. With it active, clicking one machine and then a neighbour connects them with a link.', target: '.pg-tool[data-mode="addLink"]', advanceWhen: { when: () => typeof playgroundMode !== 'undefined' && playgroundMode === 'addLink' } },
            { title: 'Connect them into a chain', body: 'Now wire the machines into one straight line. The next two machines to connect are ringed in teal — with the Add Link tool, click one then the other. If you link the wrong pair it’s removed automatically, so just follow the rings until all four links are made.', target: () => document.getElementById('scene-container'), reveal: () => tutSetupChainGuide(), advanceWhen: { when: () => tutChainWatcher() } },
            { title: 'Meet the Delete Link tool', body: 'Click “Delete Link”. With it active, clicking a link removes it. Keep our chain intact — just select the tool, don’t click the scene.', target: '.pg-tool[data-mode="deleteLink"]', advanceWhen: { when: () => typeof playgroundMode !== 'undefined' && playgroundMode === 'deleteLink' } },
            { title: 'Move Nodes', body: 'Click “Move Nodes” to enter move mode — the button reads “Done Moving” while it’s active.', target: '.pg-tool[data-mode="move"]', advanceWhen: { when: () => !!(typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) } },
            { title: 'Rearrange, then finish', body: 'Drag the machines to lay the chain out neatly. When you’re happy, click “Done Moving” to continue.', target: () => document.getElementById('scene-container'), alsoAllow: '.pg-tool[data-mode="move"]', advanceWhen: { when: () => !(typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) } },
            { title: 'Lock the physical plane', body: 'Click “Lock Physical Plane” to freeze the Wire and generate Level 1 (a 1:1 mirror) plus an editable Level 2. The button then becomes “Reset Physical Plane”.', target: '#lockPhysicalBtn', advanceWhen: { when: () => !!(typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked) } },
            { title: 'Mark the top level', body: 'On the editable Level 2 you mark processes: Application endpoints, or Select Bridge to combine same-machine processes. Anything left unmarked stays an ingress/egress port.', target: '#level-mark-tools', advanceWhen: { manual: true } },
            { title: 'Pick the Application tool', body: 'Click “Application” to switch to application-marking mode.', target: '[data-leveltool="app"]', advanceWhen: { when: () => typeof levelToolMode !== 'undefined' && levelToolMode === 'app' } },
            { title: 'Mark an application endpoint', body: 'Click a process sphere on the top level in the 3D view — it turns into an application-endpoint cube.', target: () => document.getElementById('scene-container'), advanceWhen: { when: () => { const m = (typeof getLevelModel === 'function') ? getLevelModel() : null; return !!(m && Object.values(m.processes || {}).some(p => p.band === m.topBand && p.marks && p.marks.appMarked)); } } },
            { title: 'Meet Clear marks', body: 'Click “Clear marks”. With it active, clicking a marked process removes its mark. Keep our endpoint — just select the tool, don’t click the scene.', target: '[data-leveltool="clear"]', advanceWhen: { when: () => typeof levelToolMode !== 'undefined' && levelToolMode === 'clear' } },
            { title: 'Pick the Bridge tool', body: 'Click “Select Bridge” to switch to bridge-selection mode.', target: '[data-leveltool="bridge"]', advanceWhen: { when: () => typeof levelToolMode !== 'undefined' && levelToolMode === 'bridge' } },
            { title: 'Select two processes on one machine', body: 'Click two processes that sit on the SAME machine — pick a machine in the middle of the chain (it has two links, so two processes). They highlight as you select them.', target: () => document.getElementById('scene-container'), advanceWhen: { when: () => typeof levelSelection !== 'undefined' && levelSelection.size >= 2 } },
            { title: 'Combine into a bridge', body: 'Click “Combine → Bridge” and confirm. The selected processes merge into one relay (a bridge) on this level.', target: '#combineBridgeBtn', advanceWhen: { when: () => { const m = (typeof getLevelModel === 'function') ? getLevelModel() : null; return !!(m && Object.keys(m.bridges || {}).length > 0); } } },
            { title: 'Lock the level', body: 'Click “Lock Level → Next” and confirm. The bridge contracts and a new level rises above; unchanged links carry up.', target: '#lockLevelBtn', advanceWhen: { when: () => { const m = (typeof getLevelModel === 'function') ? getLevelModel() : null; return !!(m && (m.topBand || 0) > 2); } } },
            { title: 'Close the recursion', body: 'Click “Close Recursion” and confirm — it builds the final top level of application endpoints, finishing the model.', target: '#closeRecursionBtn', advanceWhen: { when: () => { const m = (typeof getLevelModel === 'function') ? getLevelModel() : null; return !!(m && m.closed); } } },
            { title: 'Focus the current level', body: 'Click “Focus current level” to recenter and frame the camera on the level you’re editing.', target: '#focusLevelBtn', advanceWhen: { click: '#focusLevelBtn' } },
            { title: 'Re-edit a locked level', body: 'To change an earlier level later, pick it in this dropdown and click “Edit level”. That discards all higher levels and re-opens the chosen one — re-lock to rebuild upward.', target: '#level-edit-older', advanceWhen: { manual: true } },
            { title: 'Dim & halo while editing', body: 'Dim Locked Levels fades everything except the level you’re on; the Halo slider sets the selection-halo opacity. Both just make editing clearer.', target: '#levelHaloDimRow', advanceWhen: { manual: true } },
            { title: 'Reset Physical Plane', body: 'The Lock button now reads “Reset Physical Plane” — clicking it unlocks and discards the model so you can edit the Wire again. We’ll leave it for now.', target: '#lockPhysicalBtn', advanceWhen: { manual: true } },
            { title: 'You built it by hand', body: 'You cleared the Wire, placed and linked machines, locked, marked, bridged, lifted a level and closed the recursion — the same model Initialize makes automatically. This was a practice run: closing the tutorial returns you to your own work, untouched.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'inspect-details', section: 'Reading the model', title: 'Inspect — Show Details',
        desc: 'Click any process, link or machine to read its attributes and how they’re derived.', needsModel: true,
        steps: [
            { title: 'Inspect the model', body: 'Show Details lets you click any object to read its attributes and a plain-language explanation. A model has been built and unboxed for you. Read this, then Next.', advanceWhen: { manual: true } },
            { title: 'Turn on Show Details', body: 'In the Inspect & Edit panel, click “Show Details” to enter inspect mode.', target: '#detailsModeBtn', reveal: () => tutRevealVizGroup('inspect-panel'), advanceWhen: { when: () => !!(typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) } },
            { title: 'Click an object', body: 'Click any process sphere, link, or machine cube in the 3D view. The camera focuses it and a panel opens.', target: () => document.getElementById('scene-container'), advanceWhen: { when: () => typeof currentInspection !== 'undefined' && !!currentInspection } },
            { title: 'Read its details', body: 'The panel lists the object’s attributes, and under “Details” explains how each value is derived — for a virtual link, the formula and the exact cables that realize it. Click another object anytime to inspect it instead.', target: '#inspectionPanel', advanceWhen: { manual: true } },
            { title: 'Close the panel', body: 'Click the highlighted “Cancel” button to close the inspection panel.', target: '#detailsCancelBtn', advanceWhen: { when: () => { const p = document.getElementById('inspectionPanel'); return !!p && p.classList.contains('is-hidden'); } } },
            { title: 'That’s Show Details', body: 'You can inspect any object this way. The separate “Edit attribute values” tutorial changes values.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'inspect-edit', section: 'Reading the model', title: 'Edit attribute values',
        desc: 'Change an object’s attributes, with a live machine-budget check.', needsModel: true,
        steps: [
            { title: 'Edit values', body: 'Edit mode lets you click an object and change its attribute values, with a live machine-budget readout. A model has been built for you.', advanceWhen: { manual: true } },
            { title: 'Turn on Edit', body: 'In the Inspect & Edit panel, click “Edit”.', target: '#editAttributesBtn', reveal: () => tutRevealVizGroup('inspect-panel'), advanceWhen: { when: () => !!(typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled) } },
            { title: 'Click an object to edit', body: 'Click a process, link, or machine in the 3D view to open its editable attributes.', target: () => document.getElementById('scene-container'), advanceWhen: { when: () => typeof currentAttributeEditTarget !== 'undefined' && !!currentAttributeEditTarget } },
            { title: 'Change a value', body: 'Edit any value in the form. For a machine or process the capacity box updates live and warns if you exceed the budget; read-only / derived values are greyed out.', target: '#inspectionPanel', advanceWhen: { manual: true } },
            { title: 'Save your change', body: 'Click “Save Changes” to apply (Cancel discards). Invalid values are blocked with a message.', target: '#saveAttrEditBtn', advanceWhen: { click: '#saveAttrEditBtn' } },
            { title: 'That’s editing', body: 'Your value is saved and any dependent values recompute. Next, Bulk Edit changes many objects at once.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'inspect-bulk', section: 'Reading the model', title: 'Bulk Edit',
        desc: 'Set an attribute on many objects at once — by category or by picking in the scene.', needsModel: true,
        steps: [
            { title: 'Edit in bulk', body: 'Bulk Edit changes an attribute across many objects at once. A model has been built for you.', advanceWhen: { manual: true } },
            { title: 'Open Bulk Edit', body: 'In the Inspect & Edit panel, click “Bulk Edit”.', target: '#bulkEditBtn', reveal: () => tutRevealVizGroup('inspect-panel'), advanceWhen: { when: () => !!(typeof bulkEditPanelOpen !== 'undefined' && bulkEditPanelOpen) } },
            { title: 'Choose what to change', body: 'Pick a target category — e.g. all machines, all physical links, or processes on a level. The panel shows how many objects it will affect. (“Pick in scene” lets you click objects to select them instead.)', target: '#bulkCategorySelect', advanceWhen: { change: '#bulkCategorySelect' } },
            { title: 'Set a value and apply', body: 'Tick an attribute and set a value (or switch to “Random in range” with a seed). Then click “Apply to all” and confirm.', target: '#inspectionPanel', advanceWhen: { click: '#bulkApplyBtn' } },
            { title: 'Undo if needed', body: '“Undo last” reverts the whole bulk change in one click. Bulk Edit can also set SLA targets and copy values from one object onto many.', target: '#bulkUndoBtn', advanceWhen: { manual: true } },
            { title: 'That’s Bulk Edit', body: 'You changed many objects at once. Next: the Resource Inspector.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'inspect-resource', section: 'Reading the model', title: 'Resource Inspector',
        desc: 'Find — and fix — a process that over-uses a machine’s compute budget.',
        prepare: tutPrepareOverBudget,
        steps: [
            { title: 'Find an over-budget process', body: 'The Resource Inspector shows, per machine, how each process uses compute / buffer. We’ve set up a model where ONE process is allocated far too much compute — you’ll find it and fix it. Read this, then Next.', advanceWhen: { manual: true } },
            { title: 'Open the Resource Inspector', body: 'In the Inspect & Edit panel, click “Resource Inspector”. It opens scoped to the machine that’s over budget.', target: '#capacityInspectorBtn', reveal: () => tutRevealVizGroup('inspect-panel'), advanceWhen: { when: () => !!(typeof capacityInspectorOpen !== 'undefined' && capacityInspectorOpen) } },
            { title: 'Spot the over-allocation', body: 'The compute chip is RED and its “free” is negative — this machine’s processes ask for more compute than it has. (The over-budget overview lets you jump between over machines, and “Over-budget only” filters to them.)', target: '#inspectionPanel', advanceWhen: { manual: true } },
            { title: 'Drill in, then edit the culprit', body: 'Click the process row using the most compute to expand its breakdown — allocated · machine total · free (it goes negative). Then click “Edit this process”.', target: '#inspectionPanel', advanceWhen: { when: () => !!(typeof editFromInspector !== 'undefined' && editFromInspector) } },
            { title: 'Lower it, then SAVE', body: 'Reduce its “Allocated Compute” to a sensible value, then click “Save Changes”. Save WRITES the value and returns you to the inspector. Note: “← Back to Inspector” returns WITHOUT saving — so you must click Save to keep your fix.', target: '#inspectionPanel', advanceWhen: { when: () => tutOverBudgetFixed() } },
            { title: 'Fixed — back within budget', body: 'The compute chip is no longer red — the over-allocation is corrected. That’s how you pinpoint and fix resource over-allocation. Closing this tutorial returns you to your own work, untouched.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'view-controls', section: 'Tuning the view', title: 'View Controls',
        desc: 'Tune how the model is drawn — spacing, multipath fans, line styles, dimming and grids.',
        prepare: tutPrepareViewControls,
        steps: [
            { title: 'View Controls', body: 'We’ve built a denser model with several paths between machines so you can SEE each control’s effect. Everything here is purely visual — it never changes the data. The 3D view stays lit: drag to rotate, Alt/Shift+scroll to zoom, so you can watch each effect from any angle. Click Next to begin.', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Process gap', body: 'Drag this to spread or tighten the split processes sitting on each machine. Watch them move in the 3D view, then Next.', target: '#levelGapSlider', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Level spacing', body: 'This sets the vertical gap between levels — drag it down to 0 to flatten the whole stack onto the Wire, then back up. Try it, then Next.', target: '#levelSpacingSlider', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Show Possible Paths', body: 'A single virtual link can stand for SEVERAL physical routes. This is toggled On for you, so you can see the multipath fan each link expands into. Toggle it off and on to compare, and tick the per-level checkboxes to choose which levels show the fan. Then Next.', target: '#levelExpandRow', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Path spread', body: 'Now that the fan is showing, drag this to fan those parallel routes apart in 3D (and back together at 0%). This is how you separate overlapping multipath. Explore it, then Next.', target: '#pathSpreadSlider', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Max paths / pair', body: 'A live DISPLAY cap: how many routes are kept between each machine pair. Lower it and watch the fan thin out, raise it to show more. Try it, then Next.', target: '#maxPathsPerPair', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Max lanes / link', body: 'A live DISPLAY cap on how many parallel lanes are drawn per link. Drag it and watch the lanes appear/disappear. Then Next.', target: '#maxLanesPerLink', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Max routes / level', body: 'Unlike the two caps above, this is a BUILD cap — the maximum number of virtual links each level may CREATE. It only takes effect on the next Lock Level / Initialize (a “rebuild to apply” note appears), so we won’t change the view with it here. Read this, then Next.', target: '#maxRoutesPerLevel', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Virtual link line', body: 'Change the line style of the virtual (level) links — Solid / Dashed / Dotted, or Remove to hide them entirely. Try each and watch the links, then Next.', target: '#levelLinkStyleSelect', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Strut line', body: 'Same for the vertical risers/struts between bands — Remove hides them too. Explore, then Next.', target: '#levelStrutStyleSelect', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Animation speed', body: 'This controls how fast the unbox reveal and level-rise animations play. It applies to the next animation (try Collapse then Unbox after the tutorial to feel it). Adjust it, then Next.', target: '#unboxSpeedSlider', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Dim Levels', body: 'Tick a level (or the Wire) here to FADE it in the 3D view — great for focusing on one band. Watch it dim, and use the “Dim opacity” slider to set how faint dimmed levels get (0 hides them). Tick a few, then Next.', target: '#levelVisibilityRow', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Grid planes', body: 'Tick which bands (and the Wire) show a reference grid plane, and set their strength with the “Grid opacity” slider. Try one and watch a grid appear under that band, then Next.', target: '#levelGridRow', reveal: () => tutRevealVizGroup('view-controls-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'That’s View Controls', body: 'You’ve shaped spacing, the multipath fan and its caps, line styles, dimming and grids — all purely visual. Closing this tutorial restores YOUR model and your own view settings exactly.', keepSceneVisible: true, advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'overlays', section: 'Tuning the view', title: 'Overlays',
        desc: 'Draw attribute values onto the model — ribbons, halos, name labels and SLA badges.',
        needsModel: true,
        steps: [
            { title: 'Overlays', body: 'Overlays paint attribute values onto the model: ribbons on links, halos on processes, name labels, and pass/fail SLA badges. The 3D view stays lit (drag to rotate, Alt/Shift+scroll to zoom) so you can read them. Tick things to try them, then Next — your overlays are restored when you finish.', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Link Views', body: 'Tick a metric here to ribbon every virtual link by its value (e.g. bandwidth, latency) — thicker/colored means a higher value. Try one and look at the links, then Next.', target: '#linkViewChecks', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Link name & ×count badges', body: '“Link name” labels each link’s endpoint machines; “×count” shows the route count on clubbed links (when Show Possible Paths is off). Toggle them and watch the labels appear, then Next.', target: '#linkBadgeChecks', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Process/Machine Views', body: 'Tick a process (or machine) attribute to draw a halo on each process sized by its value. Try one and look at the spheres, then Next.', target: '#processViewChecks', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Machine & Level name badges', body: '“Machine name” labels each node; “Level name” labels each band at its left edge. Toggle them and watch the labels, then Next.', target: () => document.querySelector('.badge-view-check[value="machineName"]'), reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'SLA Categories', body: 'These draw a pass/fail badge per link against your SLA targets (needs a fully unboxed model — which we have). Tick one and look for the ✓/✗ badges, then Next.', target: '#slaCategoryChecks', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Label size', body: 'Now the appearance controls. So you can SEE them work, we’ve switched on a sample overlay in each category — a link ribbon, a process halo and an SLA badge. This slider scales all overlay text labels: drag it and watch the labels grow/shrink, then Next.', target: '#attributeLabelSizeSlider', reveal: () => { tutRevealVizGroup('attribute-view-panel'); tutEnableSampleOverlays(); }, keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Ribbon thickness', body: 'Scales the link ribbons — thickness encodes relative value. Adjust it and watch the ribbons, then Next.', target: '#ribbonThicknessSlider', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Ribbon opacity', body: 'Sets how solid the ribbons are. Try it, then Next.', target: '#ribbonOpacitySlider', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Process halo size', body: 'Scales the process halos — the smallest value hugs the sphere; this grows the larger ones relative to it. Drag it and watch the halos, then Next.', target: '#processHaloSlider', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'The legend', body: 'The legend shows each active overlay’s scale. Click a swatch to recolor that overlay. Explore it, then Next.', target: '#attributeViewLegend', reveal: () => tutRevealVizGroup('attribute-view-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'That’s Overlays', body: 'You can stack link, process, badge and SLA overlays and tune their look. Closing this tutorial restores whatever overlays you had on before.', keepSceneVisible: true, advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'colors', section: 'Tuning the view', title: 'Colors',
        desc: 'Recolor the selection highlight, bridges, app endpoints and each level.',
        needsModel: true,
        steps: [
            { title: 'Colors', body: 'This panel recolors the model, and each picker updates the 3D view live. The view stays lit (drag to rotate, Alt/Shift+scroll to zoom) so you can see the change. Open a picker, choose a color, then Next — your original colors return when you finish.', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Selection Highlight', body: 'The color used to highlight objects you select in Show Details, Edit, Bulk Edit and Slicing. Note: the effect only shows once you actually select an object in one of those modes — not on the model right now. Pick a color, then Next.', target: '#selectionColor', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Bridging Process', body: 'The color of bridge (scope-combining) processes — the diamond-shaped nodes. Change it and spot them in the view, then Next.', target: '#bridgeColor', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Application Plane', body: 'The color of the machine nodes on the Application Plane — the machine layer shown above the top level when the Application Level panel is open. Note: that plane isn’t shown right now, so the change won’t appear on the current view — open the Application Level panel to see it. Pick a color, then Next.', target: '#appLevelColor', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Auto-selected Endpoint', body: 'The color of endpoints the build classifies automatically (the never-bridged survivors), shown at the application level. Note: depending on this model there may be none on the current view, so the change may not be visible here. Try it, then Next.', target: '#autoEndpointColor', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Per-level colors', body: 'One swatch per level plus the Wire — recolor any band to tell levels apart. Change a couple and watch the bands, then Next.', target: '#plane-color-list', reveal: () => tutRevealVizGroup('plane-color-panel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'That’s Colors', body: 'Selection, bridges, app endpoints and every level are all recolorable. Closing this tutorial restores your original palette exactly.', keepSceneVisible: true, advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'attributes', section: 'Defining the model', title: 'Attribute Management',
        desc: 'Define the properties every object carries — types, defaults, derivations and constraints.',
        restoresGlobals: true,
        steps: [
            { title: 'Attribute Management', body: 'Attributes are the properties every object carries — a machine’s compute, a link’s bandwidth, a virtual link’s latency. This panel defines them. You’ll add a sample one; everything you change here is restored when you finish.', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Choose a scope', body: 'The scope says WHAT the attribute describes — a Machine / Node, a Physical Link, a Process, or a Virtual Link. Pick one, then Next.', target: '#attributeScope', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Name it', body: 'Give the attribute a name (e.g. “GPU cores”). Type one, then Next.', target: '#attributeName', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Pick a type', body: 'Choose its type — number, probability, percentage, enum, boolean or text. The type decides how values are validated and which default control appears. Pick one, then Next.', target: '#attributeType', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Unit', body: 'Add a unit label (e.g. Mbps, ms, cores) shown beside the value. Some types fix the unit for you — probability and percentage. Set it, then Next.', target: '#attributeUnit', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Default value', body: 'Every object gets this value until you override it. The input adapts to the type you chose (a dropdown for boolean/enum, a number box otherwise). Set a default, then Next.', target: '#attributeDefaultHost', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Derivation (virtual-link attributes)', body: 'For a VIRTUAL-LINK attribute you can define a derivation rule — how it’s computed from a physical attribute along the realizing path (e.g. bottleneck bandwidth, summed latency). We’ve set the scope to Virtual Link so the builder shows. Read it, then Next.', target: '#attributeDerivationHost', reveal: () => { tutRevealManager('attributeManager'); tutSetAttrScope('virtualLink'); }, advanceWhen: { manual: true } },
            { title: 'Constraint (process attributes)', body: 'For a PROCESS attribute you can add an aggregate machine→process capacity constraint (Σ over a machine ≤ its budget) — exactly how built-in compute / buffer work. We’ve set the scope to Process so the builder shows. Read it, then Next.', target: '#attributeConstraintHost', reveal: () => { tutRevealManager('attributeManager'); tutSetAttrScope('higherPlaneNode'); }, advanceWhen: { manual: true } },
            { title: 'Add the attribute', body: 'Make sure a name and default are filled, then click “Add attribute”. It appears in the list below and is seeded onto every object of its scope. (We reset the scope to Machine for you.)', target: '#addAttributeBtn', reveal: () => { tutRevealManager('attributeManager'); tutSetAttrScope('physicalNode'); tutMgrBaselineSet('attr'); }, advanceWhen: { when: () => tutMgrAdded('attr') } },
            { title: 'The attribute list', body: 'Each row shows an attribute. ✎ edits it, the trash icon deletes it (deleted ones go to a recycle bin you can restore from), and the +/− toggle controls whether “Reset defaults” brings it back. Structural attributes are locked. Explore, then Next.', target: '#attributeList', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'Reset to defaults', body: '“Reset defaults” restores the curated default attribute set (after a confirm) — handy if you’ve experimented. Read this, then Next.', target: '#resetAttributeDefaultsBtn', reveal: () => tutRevealManager('attributeManager'), advanceWhen: { manual: true } },
            { title: 'That’s Attribute Management', body: 'You defined an attribute’s scope, type, default, and saw derivations and constraints. Closing this tutorial restores your original attribute set exactly.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'sla-categories', section: 'Defining the model', title: 'Link SLA Categories',
        desc: 'Define pass/fail SLA thresholds on a virtual-link metric, shown as Overlay badges.',
        restoresGlobals: true,
        steps: [
            { title: 'Link SLA Categories', body: 'An SLA category grades each virtual link pass/fail against a target on one metric — shown as the SLA badges in Overlays. You’ll add a sample one; it’s restored when you finish.', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'Name the category', body: 'Give the category a name (e.g. “Throughput SLA”). Type one, then Next.', target: '#linkCategoryName', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'Pick the metric', body: 'Choose which virtual-link metric it grades — Effective Bandwidth, Latency, Reliability, and so on (these come from your virtual-link attributes). Pick one, then Next.', target: '#linkCategoryAttribute', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'Direction', body: '“Higher is better” (e.g. bandwidth) or “lower is better” (e.g. latency) decides which side of the threshold passes. Choose one, then Next.', target: '#linkCategoryDirection', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'Add the category', body: 'Click “Add category”. It appears in the list below with editable threshold bands.', target: '#addLinkCategoryBtn', reveal: () => { tutRevealManager('linkCategoryManager'); tutMgrBaselineSet('sla'); }, advanceWhen: { when: () => tutMgrAdded('sla') } },
            { title: 'Tune the bands', body: 'Each category lists per-band threshold inputs — set the pass/fail target for each level band. ✎ edits the name/metric, the trash icon deletes it. Explore, then Next.', target: '#linkCategoryList', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'Reset to defaults', body: '“Reset defaults” restores the curated SLA categories (after a confirm). Read this, then Next.', target: '#resetLinkCategoryDefaultsBtn', reveal: () => tutRevealManager('linkCategoryManager'), advanceWhen: { manual: true } },
            { title: 'That’s Link SLA Categories', body: 'You graded a metric with a pass/fail target — turn it on in Overlays to see the badges. Closing this tutorial restores your original categories.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'app-requirements', section: 'Defining the model', title: 'Application Requirements',
        desc: 'Define global rules an application connection must meet (e.g. minimum bandwidth).',
        restoresGlobals: true,
        steps: [
            { title: 'Application Requirements', body: 'These are global rules an application connection must satisfy — a minimum bandwidth, a maximum latency — checked on the Application Level. You’ll add a sample one; it’s restored when you finish.', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Name the requirement', body: 'Name it (e.g. “Min Bandwidth”). Type one, then Next.', target: '#appRequirementName', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Pick a type', body: 'Choose the value kind — number, probability, or percentage. Pick one, then Next.', target: '#appRequirementType', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Unit', body: 'Add a unit label (e.g. Mbps, ms) shown beside the value. Set it, then Next.', target: '#appRequirementUnit', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Default value', body: 'Set the default target value an application connection must meet for this requirement. Enter one, then Next.', target: '#appRequirementDefault', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Compare against', body: 'Choose which virtual-link metric the requirement is checked against (e.g. Effective Bandwidth). Pick one, then Next.', target: '#appRequirementMetric', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Direction', body: '“At least” means the link must meet or exceed the value; “at most” means it must stay under it. Choose one, then Next.', target: '#appRequirementDirection', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Add the requirement', body: 'Click “Add requirement”. It appears in the list and is evaluated for application connections on the Application Level.', target: '#addAppRequirementBtn', reveal: () => { tutRevealManager('appRequirementManager'); tutMgrBaselineSet('appreq'); }, advanceWhen: { when: () => tutMgrAdded('appreq') } },
            { title: 'The requirements list', body: 'Each row is a requirement; ✎ edits it and the trash icon deletes it. Explore, then Next.', target: '#appRequirementList', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'Reset to defaults', body: '“Reset defaults” restores the curated requirements (after a confirm). Read this, then Next.', target: '#resetAppRequirementDefaultsBtn', reveal: () => tutRevealManager('appRequirementManager'), advanceWhen: { manual: true } },
            { title: 'That’s Application Requirements', body: 'You defined a rule an application connection must meet — the Application Level checks it. Closing this tutorial restores your original requirements.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'profiles', section: 'Defining the model', title: 'Profile Management',
        desc: 'Build reusable value presets you can apply to objects of a given scope.',
        restoresGlobals: true,
        steps: [
            { title: 'Profile Management', body: 'A profile is a reusable preset of attribute values you can apply to objects in one click — e.g. a “High-bandwidth link” preset. You’ll build a sample one; it’s restored when you finish.', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'Choose a scope', body: 'Pick the object kind the profile is for — Machine / Node, Physical Link, or Process. The value inputs below adapt to that scope’s attributes. Choose one, then Next.', target: '#profileScope', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'Name the profile', body: 'Give it a name (e.g. “Fast link”). Type one, then Next.', target: '#profileName', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'Set the values', body: 'Fill the value for each attribute the profile should set — leave the rest as-is. These are the values it will stamp onto objects. Set a couple, then Next.', target: '#profileValueInputs', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'Add the profile', body: 'With a scope and name set, click “Add profile”. It appears in the list below.', target: '#addProfileBtn', reveal: () => { tutRevealManager('profileManager'); tutMgrBaselineSet('profile'); }, advanceWhen: { when: () => tutMgrAdded('profile') } },
            { title: 'Apply, edit, delete', body: 'Each profile row has Apply (stamps its values onto the selected objects of that scope), ✎ to edit, the trash icon to delete, and a +/− toggle for whether “Reset defaults” keeps it. Explore, then Next.', target: '#profileList', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'Reset to defaults', body: '“Reset defaults” restores the curated profile set (after a confirm). Read this, then Next.', target: '#resetProfileDefaultsBtn', reveal: () => tutRevealManager('profileManager'), advanceWhen: { manual: true } },
            { title: 'That’s Profile Management', body: 'You built a reusable value preset and saw how to apply it. Closing this tutorial restores your original profiles exactly.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'saving', section: 'Saving & sharing', title: 'Saving & sharing',
        desc: 'Store a setup in this browser, reload it, and export / import it as a JSON file.',
        restoresGlobals: true,
        steps: [
            { title: 'Saving & sharing', body: 'You can store a setup in THIS browser, reload it later, and export/import it as a file to share. We’ll save a sample and open the export dialog — anything you change here is restored when you finish.', target: '#configName', advanceWhen: { manual: true } },
            { title: 'Name this render', body: 'Type a name for the current setup, or leave the auto-name (it tracks node count / density / seed). Then Next.', target: '#configName', advanceWhen: { manual: true } },
            { title: 'Save it', body: 'Click “Save as New” to store this setup in your browser. It appears in the Load dropdown below.', target: '#saveConfigBtn', reveal: () => tutMgrBaselineSet('saved'), advanceWhen: { when: () => tutMgrAdded('saved') } },
            { title: 'Load a saved setup', body: 'Every setup you save shows up in this dropdown. Pick one here, then Next.', target: '#savedConfigsSelect', advanceWhen: { manual: true } },
            { title: 'Load & Render', body: '“Load Saved Config & Render” reloads the page to the selected setup — that’s how you bring a saved one back. Since it reloads, we won’t click it now. Then Next.', target: '#loadConfigBtn', advanceWhen: { manual: true } },
            { title: 'Export JSON', body: 'Click “Export JSON” to share your work as a file. A checklist dialog opens so you can pick exactly what to include.', target: '#exportConfigsBtn', advanceWhen: { when: () => { const d = document.getElementById('configSelectDialog'); return !!(d && !d.classList.contains('is-hidden')); } } },
            { title: 'Pick what to export', body: 'The checklist separates your “Global configuration” (attribute definitions, SLA categories, application requirements and profiles) from each saved Architecture. “Select all” grabs everything. Confirm downloads a .json; Cancel just closes — do either to continue.', target: '#configSelectDialog', advanceWhen: { when: () => { const d = document.getElementById('configSelectDialog'); return !!(d && d.classList.contains('is-hidden')); } } },
            { title: 'Import JSON', body: 'To load a shared file, click “Import JSON” and choose a .json — a matching checklist appears so you pick what to bring in. We’ll just explain it here so you keep your current setup. Then Next.', target: '#importConfigsBtn', advanceWhen: { manual: true } },
            { title: 'Importing the global configuration', body: 'The checklist’s “Global configuration” rows MERGE BY ID with your attribute definitions, SLA categories, application requirements and profiles. Per id: an imported entry whose id matches one of yours replaces yours; your entries not in the file are kept; new ids are added — so it never wipes your setup.', target: '#importConfigsBtn', advanceWhen: { manual: true } },
            { title: 'Choosing what gets overwritten', body: 'You stay in control of the replacements. When you tick one of those four blocks, it expands to list exactly WHICH of your entries the file would replace, each as a checkbox — checked means take the imported version, untick to KEEP your own. The “➕ N new will be added” entries come in regardless. The lighter blocks (defaults sets, recycle bin, view settings) show just a count and are all-or-nothing. Architectures import as separate saved configs.', target: '#importConfigsBtn', advanceWhen: { manual: true } },
            { title: 'That’s saving & sharing', body: 'Save into this browser, reload from the dropdown, and export/import as a file — with global definitions merged by id. Closing this tutorial restores your original saved configs and global setup.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'app-level', section: 'Analyzing the model', title: 'Application Level',
        desc: 'Check whether an application connection between two machines meets your requirements.',
        needsModel: true,
        steps: [
            { title: 'Application Level', body: 'The Application Level checks an application connection between two machines against your requirements, across every underlying link. We’ll create one and send it to Slicing. Read this, then Next.', reveal: () => tutRevealWorkspace('appLevel'), advanceWhen: { manual: true } },
            { title: 'The Application Plane', body: 'Opening this panel reveals the Application Plane — a layer of machine nodes above the top level. Your source and destination are picked here. Then Next.', target: '#application-level-panel', reveal: () => tutRevealWorkspace('appLevel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Enable SRC/DST selection', body: 'Click “Enable SRC/DST selection” to start picking the two endpoint machines.', target: '#appCommSelectBtn', reveal: () => tutRevealWorkspace('appLevel'), advanceWhen: { when: () => !!(typeof appCommSelectModeEnabled !== 'undefined' && appCommSelectModeEnabled) } },
            { title: 'Pick source, then destination', body: 'On the Application Plane in the 3D view, click a SOURCE machine, then a DESTINATION machine. The connection is created automatically and checked against your application requirements.', target: () => document.getElementById('scene-container'), keepSceneVisible: true, advanceWhen: { when: () => !!(typeof getAppCommunication === 'function' && getAppCommunication()) } },
            { title: 'Read the verdict', body: 'The result shows whether the connection passes — All / Some / Fail — counted over its underlying links. Read it, then Next.', target: '#appCommResult', reveal: () => tutRevealWorkspace('appLevel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Per-connection requirements', body: 'Set the requirement targets THIS connection must meet here — the verdict updates live as you change them. Try one, then Next.', target: '#appCommRequirementInputs', reveal: () => tutRevealWorkspace('appLevel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'The underlying links', body: 'Every link the connection rides is listed pass/fail; click a row for its detail. You can EXCLUDE a link to drop it from the connection (and the verdict). Explore, then Next.', target: '#appCommLinkList', reveal: () => tutRevealWorkspace('appLevel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Colors & labels', body: 'Recolor the source and destination markers and scale their labels here. Try them, then Next.', target: '#appCommSourceColor', reveal: () => tutRevealWorkspace('appLevel'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Export to Slice', body: 'Click “Export to Slice” to send this connection’s KEPT underlying links to the Slicing panel — a cross-panel handoff. The Slicing panel opens with those links pre-selected and pass/fail tagged.', target: '#appCommExportBtn', reveal: () => tutRevealWorkspace('appLevel'), advanceWhen: { when: () => !!(typeof sliceImport !== 'undefined' && sliceImport) } },
            { title: 'That’s the Application Level', body: 'You created a connection, read its verdict, tuned requirements, and handed its links to Slicing. The Slicing tutorial picks up from here. Closing this returns you to your own work.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'slicing', section: 'Analyzing the model', title: 'Slicing',
        desc: 'Isolate a virtual link’s full realization down to the Wire, then extract or save it.',
        needsModel: true,
        steps: [
            { title: 'Slicing', body: 'Slicing isolates a virtual (level) link’s full realization — the chain of lower-level links it’s built from, down to the physical Wire — so you can study, extract, or save just that. Read this, then Next.', reveal: () => tutRevealWorkspace('slicing'), advanceWhen: { manual: true } },
            { title: 'Select links', body: 'Click “Select links” to enter selection mode. The button highlights while it’s active.', target: '#sliceSelectBtn', reveal: () => tutRevealWorkspace('slicing'), advanceWhen: { when: () => !!(typeof slicingMode !== 'undefined' && slicingMode) } },
            { title: 'Pick a link in the scene', body: 'Click a virtual (level) link in the 3D view — its realization all the way down to the Wire lights up, and it’s added to the slice. Pick at least one.', target: () => document.getElementById('scene-container'), keepSceneVisible: true, advanceWhen: { when: () => !!(typeof sliceSelectedLayerIds !== 'undefined' && sliceSelectedLayerIds.size > 0) } },
            { title: 'Dim others / show physical', body: 'Fade everything outside the slice with “Dim others”, or keep the whole physical Wire visible with the “Physical” toggle. Try them, then Next.', target: '#sliceDimRow', reveal: () => tutRevealWorkspace('slicing'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Extract the slice', body: 'Click “Extract Slice” to lift the selected slice out on its own (the rest drops away). Clicking it again — or Clear — merges it back.', target: '#sliceExtractBtn', reveal: () => tutRevealWorkspace('slicing'), keepSceneVisible: true, advanceWhen: { when: () => !!(typeof sliceExtracted !== 'undefined' && sliceExtracted) } },
            { title: 'The “Viewing a slice” badge', body: 'While extracted, a draggable “Viewing a slice” badge marks the scene — show/hide, recolor and resize it here. Explore, then Next.', target: '#sliceBadgeRow', reveal: () => tutRevealWorkspace('slicing'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Save the slice', body: '“Save Slice” downloads JUST this slice as a standalone JSON you can load on its own later (Import). Read this, then Next.', target: '#sliceSaveOnlyBtn', reveal: () => tutRevealWorkspace('slicing'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'That’s Slicing', body: 'You isolated a link’s realization, extracted it, and saw how to save it standalone. Closing this tutorial restores your own work exactly.', advanceWhen: { manual: true } },
        ],
    },
    {
        id: 'camera', section: 'Camera & view', title: 'Camera & view',
        desc: 'Get around the 3D view — orbit, pan, zoom, lock, reset, snapshot, and hide the panels.',
        needsModel: true, restoresCamera: true,
        steps: [
            { title: 'Camera & view', body: 'These controls move you around the 3D model — orbit, pan, zoom, lock to a plane, reset, snapshot, and hide the panels. The view stays lit so you can try each. Read this, then Next.', keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Orbit & zoom', body: 'Drag on the model to ORBIT around it; Alt/Shift+scroll to ZOOM toward the pointer (a plain scroll just scrolls the page). Try both, then Next.', target: () => document.getElementById('scene-container'), keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Pan Mode', body: 'Toggle “Pan Mode”, then dragging SLIDES the whole scene sideways instead of orbiting (the button becomes “Rotate Mode” to switch back). Try it, then Next.', target: '#panModeBtn', keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Lock the view', body: 'Lock the camera to a fixed plane — top, front or side — for a clean orthographic read (pan, zoom and Move Nodes still work). Pick one, then Next.', target: '#viewLockSelect', keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Reset View', body: '“Reset View” snaps the camera back to the default framing and unlocks the view — click it whenever you’ve lost your bearings. Try it, then Next.', target: '#resetViewBtn', keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'Save a snapshot', body: 'Click “Save image” to export the current view as a PNG. A small dialog opens with options.', target: '#exportImageBtn', keepSceneVisible: true, advanceWhen: { when: () => { const d = document.getElementById('exportImageDialog'); return !!(d && !d.classList.contains('is-hidden')); } } },
            { title: 'Snapshot options', body: 'Choose whether to include the overlay layer, use a transparent background, and the quality — then “Save PNG” downloads it, or Cancel to close. Do either to continue.', target: '#exportImageDialog', advanceWhen: { when: () => { const d = document.getElementById('exportImageDialog'); return !!(d && d.classList.contains('is-hidden')); } } },
            { title: 'Hide the control panels', body: '“Hide Control Panels” slides the whole panel column off-screen for an unobstructed view — every panel keeps its exact state — and the tab becomes “Show Control Panels”. Toggle it, then Next.', target: '#controlsTab', keepSceneVisible: true, advanceWhen: { manual: true } },
            { title: 'That’s Camera & view', body: 'Orbit, pan, zoom, lock, reset, snapshot, and hide the panels — everything you need to get around. Closing this tutorial restores your own view and resets the camera to the default framing.', keepSceneVisible: true, advanceWhen: { manual: true } },
        ],
    },
];

// ---- Engine state -------------------------------------------------------------------------------
let tutActive = false;
let tutIndex = 0;
let tutSteps = [];
let tutCurrentId = null;
let tutOverlayEl = null;
let tutCardEl = null;
let tutMenuEl = null;
let tutMenuMode = 'browse';      // 'browse' (pick a walkthrough) | 'mark' (tick tutorials to mark done)
let tutMarkSel = new Set();       // selected ids while in 'mark' mode
let tutPollRaf = 0;        // rAF id for a `when` predicate poll
let tutStepCleanup = null; // teardown for the current step's gate watcher
let tutSavedConfig = null; // snapshot of the user's work, captured at start, restored on finish (no progress lost)
let tutSavedViewState = null; // view-chrome NOT covered by collectCurrentConfig (View-Control sliders, line styles,
                              // selection color, Show-Possible-Paths + Dim/Grid toggles) — captured + restored so the
                              // View Controls / Overlays / Colors tutorials can't leave the user's view changed.
let tutSavedGlobals = null; // global-config snapshot (manager-panel tutorials with restoresGlobals) — see above
let tutResetCameraOnEnd = false; // the Camera tutorial resets the camera to default framing on finish
let tutOverBudgetMachine = null; // machine deliberately over-allocated for the Resource Inspector tutorial

const tutEsc = (s) => (typeof escapeHtml === 'function') ? escapeHtml(String(s))
    : String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

function tutStepAvailable(step) {
    if (!step) return false;
    if (typeof step.available === 'function') { try { return !!step.available(); } catch (e) { return false; } }
    return true;
}
function tutNextAvailable(from, dir) {
    for (let i = from; i >= 0 && i < tutSteps.length; i += dir) if (tutStepAvailable(tutSteps[i])) return i;
    return -1;
}
function resolveTutTarget(target) {
    let el = null;
    try { el = (typeof target === 'function') ? target() : (target ? document.querySelector(target) : null); } catch (e) { el = null; }
    if (!el) return null;
    if (el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null; // hidden → centered card
    return el;
}

// ---- Guided-focus blocker: allow clicks only on the target / card / canvas / dialog --------------
function tutClickAllowed(target) {
    if (!target || !target.closest) return false;
    if (tutCardEl && tutCardEl.contains(target)) return true;
    const dlg = document.getElementById('appNotification');           // confirm / notification dialogs
    if (dlg && !dlg.classList.contains('is-hidden') && dlg.contains(target)) return true;
    // NOTE: the 3D canvas is allowed ONLY when a step targets it (target → '#scene-container'); a step with no
    // target (e.g. an intro) leaves nothing but the card clickable.
    const step = tutSteps[tutIndex];
    // keepSceneVisible steps let the user rotate / pan / zoom the model to observe an effect from any angle.
    if (step && step.keepSceneVisible) {
        const sc = document.getElementById('scene-container');
        if (sc && (sc === target || sc.contains(target))) return true;
    }
    const el = step ? resolveTutTarget(step.target) : null;
    if (el && (el === target || el.contains(target))) return true;
    // Optional extra-allowed controls for a step (e.g. a "Done" button while the spotlight is on the scene).
    const also = step && step.alsoAllow;
    if (also) {
        const sels = Array.isArray(also) ? also : [also];
        for (let i = 0; i < sels.length; i++) { const a = document.querySelector(sels[i]); if (a && (a === target || a.contains(target))) return true; }
    }
    return false;
}
function onTutBlockerCapture(e) {
    if (!tutActive) return;
    if (tutClickAllowed(e.target)) return;
    e.preventDefault(); e.stopPropagation();
}

// ---- DOM (mask spotlight + card), mirrors the tour -----------------------------------------------
function buildTutDom() {
    tutOverlayEl = document.createElement('div');
    tutOverlayEl.id = 'tutorialOverlay';
    tutOverlayEl.innerHTML =
        '<svg id="tutorialSvg" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs><mask id="tutorialMask">' +
        '<rect x="0" y="0" width="100%" height="100%" fill="white"/>' +
        '<rect id="tutorialMaskHole" x="-9999" y="-9999" width="0" height="0" rx="12" ry="12" fill="black"/>' +
        // Second hole: keeps the 3D scene un-dimmed on steps with keepSceneVisible, so the user can SEE the effect.
        '<rect id="tutorialSceneHole" x="-9999" y="-9999" width="0" height="0" rx="10" ry="10" fill="black"/>' +
        '</mask></defs>' +
        '<rect x="0" y="0" width="100%" height="100%" fill="rgba(2,6,18,0.66)" mask="url(#tutorialMask)"/></svg>';
    document.body.appendChild(tutOverlayEl);
    tutCardEl = document.createElement('div');
    tutCardEl.id = 'tutorialCard';
    tutCardEl.setAttribute('role', 'dialog');
    tutCardEl.setAttribute('aria-modal', 'true');
    tutCardEl.setAttribute('aria-labelledby', 'tutorialCardTitle');
    tutCardEl.tabIndex = -1;
    document.body.appendChild(tutCardEl);
}

function renderTutCard(step, i, n) {
    const last = i === n - 1;
    const manual = !!(step.advanceWhen && step.advanceWhen.manual) || !step.advanceWhen;
    const primary = manual
        ? '<button class="tut-next mini-primary" type="button">' + (last ? 'Finish' : 'Next') + '</button>'
        : '<button class="tut-skip-step" type="button">Skip</button>';
    const hint = manual ? '' : '<div class="tut-hint" aria-live="polite">↳ Do the highlighted action to continue.</div>';
    tutCardEl.innerHTML =
        '<div class="tut-card-top"><span class="tut-step-counter" aria-live="polite">Step ' + (i + 1) + ' of ' + n + '</span>' +
        '<button class="tut-x" type="button" aria-label="Exit tutorial">×</button></div>' +
        '<div class="tut-card-title" id="tutorialCardTitle">' + tutEsc(step.title) + '</div>' +
        '<div class="tut-card-body">' + tutEsc(step.body) + '</div>' + hint +
        '<div class="tut-card-actions"><button class="tut-exit" type="button">Exit</button>' +
        '<div class="tut-nav"><button class="tut-back" type="button"' + (i === 0 ? ' disabled' : '') + '>Back</button>' +
        primary + '</div></div>';
    tutCardEl.querySelector('.tut-x').addEventListener('click', () => endTutorial(false));
    tutCardEl.querySelector('.tut-exit').addEventListener('click', () => endTutorial(false));
    tutCardEl.querySelector('.tut-back').addEventListener('click', tutBack);
    const nextBtn = tutCardEl.querySelector('.tut-next');
    if (nextBtn) nextBtn.addEventListener('click', tutAdvance);
    const skipBtn = tutCardEl.querySelector('.tut-skip-step');
    if (skipBtn) skipBtn.addEventListener('click', tutAdvance);
}

function positionTutSpotlight(rect) {
    const hole = document.getElementById('tutorialMaskHole');
    if (!hole) return;
    if (!rect) { hole.setAttribute('x', '-9999'); hole.setAttribute('y', '-9999'); hole.setAttribute('width', '0'); hole.setAttribute('height', '0'); return; }
    const pad = 8;
    hole.setAttribute('x', Math.round(rect.left - pad));
    hole.setAttribute('y', Math.round(rect.top - pad));
    hole.setAttribute('width', Math.round(rect.width + pad * 2));
    hole.setAttribute('height', Math.round(rect.height + pad * 2));
}
function positionTutCard(rect) {
    if (!tutCardEl) return;
    const gap = 14, vw = window.innerWidth, vh = window.innerHeight;
    const cw = tutCardEl.offsetWidth, ch = tutCardEl.offsetHeight;
    let left, top;
    if (!rect) { left = (vw - cw) / 2; top = (vh - ch) / 2; }
    else {
        left = Math.min(Math.max(12, rect.left), vw - cw - 12);
        top = rect.bottom + gap;
        if (top + ch > vh - 12) top = rect.top - ch - gap;       // flip above if no room below
        if (top < 12) top = Math.max(12, Math.min(vh - ch - 12, rect.bottom + gap));
    }
    tutCardEl.style.left = Math.round(left) + 'px';
    tutCardEl.style.top = Math.round(top) + 'px';
}
function positionTutSceneHole(on) {
    const hole = document.getElementById('tutorialSceneHole');
    if (!hole) return;
    const sc = on ? document.getElementById('scene-container') : null;
    const r = sc ? sc.getBoundingClientRect() : null;
    if (!r || r.width < 2 || r.height < 2) { hole.setAttribute('x', '-9999'); hole.setAttribute('y', '-9999'); hole.setAttribute('width', '0'); hole.setAttribute('height', '0'); return; }
    hole.setAttribute('x', Math.round(r.left));
    hole.setAttribute('y', Math.round(r.top));
    hole.setAttribute('width', Math.round(r.width));
    hole.setAttribute('height', Math.round(r.height));
}
function repositionTutStep() {
    if (!tutActive) return;
    const step = tutSteps[tutIndex];
    const el = resolveTutTarget(step && step.target);
    const r = el ? el.getBoundingClientRect() : null;
    positionTutSpotlight(r);
    positionTutSceneHole(!!(step && step.keepSceneVisible));
    positionTutCard(r);
}

// ---- Gate (advance-on-action) --------------------------------------------------------------------
function armTutGate(step) {
    disarmTutGate();
    const adv = step.advanceWhen || { manual: true };
    if (adv.manual) return;                                 // Next button advances
    if (adv.click) {
        const el = document.querySelector(adv.click);
        if (!el) return;                                    // missing target → only Skip/Next works
        const h = () => tutAdvance();
        el.addEventListener('click', h);
        tutStepCleanup = () => el.removeEventListener('click', h);
        return;
    }
    if (adv.change) {
        const el = document.querySelector(adv.change);
        if (!el) return;
        const h = () => tutAdvance();
        el.addEventListener('change', h);
        el.addEventListener('input', h);
        tutStepCleanup = () => { el.removeEventListener('change', h); el.removeEventListener('input', h); };
        return;
    }
    if (typeof adv.when === 'function') {
        const poll = () => {
            if (!tutActive) { tutPollRaf = 0; return; }
            let ok = false; try { ok = !!adv.when(); } catch (e) { ok = false; }
            if (ok) { tutPollRaf = 0; tutAdvance(); return; }
            tutPollRaf = requestAnimationFrame(poll);
        };
        tutPollRaf = requestAnimationFrame(poll);
        tutStepCleanup = () => { if (tutPollRaf) { cancelAnimationFrame(tutPollRaf); tutPollRaf = 0; } };
    }
}
function disarmTutGate() {
    if (tutStepCleanup) { try { tutStepCleanup(); } catch (e) { /* ignore */ } tutStepCleanup = null; }
    if (tutPollRaf) { cancelAnimationFrame(tutPollRaf); tutPollRaf = 0; }
}

function showTutStep(i) {
    disarmTutGate();
    tutClearSceneGuides();   // clear any placement markers / chain rings from the previous step
    tutIndex = i;
    const step = tutSteps[i];
    if (step.reveal) { try { step.reveal(); } catch (e) { /* best-effort */ } }
    renderTutCard(step, i, tutSteps.length);
    requestAnimationFrame(() => { if (tutCardEl) tutCardEl.classList.add('visible'); });
    try { tutCardEl.focus({ preventScroll: true }); } catch (e) { /* best-effort */ }
    const el = resolveTutTarget(step.target);
    if (el) {
        try { el.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (e) { /* ignore */ }
        requestAnimationFrame(repositionTutStep);
        setTimeout(repositionTutStep, 220);
    } else {
        positionTutSpotlight(null);
        requestAnimationFrame(() => positionTutCard(null));
    }
    positionTutSceneHole(!!step.keepSceneVisible);
    armTutGate(step);
}

function tutAdvance() {
    if (!tutActive) return;
    disarmTutGate();
    const i = tutNextAvailable(tutIndex + 1, 1);
    if (i === -1) endTutorial(true); else showTutStep(i);
}
function tutBack() {
    const i = tutNextAvailable(tutIndex - 1, -1);
    if (i !== -1) showTutStep(i);
}
function onTutKey(e) {
    if (!tutActive) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endTutorial(false); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); tutBack(); }
}

// ---- Auto-prepare a model ------------------------------------------------------------------------
function tutEnsureModel() {
    try {
        const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
        if (!lm || !lm.closed) { if (typeof autoBuildLevelModel === 'function') autoBuildLevelModel(); }
        if (typeof setUnboxProgress === 'function') setUnboxProgress(1, true);
    } catch (e) { /* best-effort; tutorial still runs */ }
}
// View Controls tutorial: build a denser topology with REDUNDANT ROUTES so the multipath visuals (Show Possible
// Paths fan, Path spread, the per-pair / per-link caps) are clearly visible, then unbox and turn the fan on.
function tutPrepareViewControls() {
    try {
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
        setVal('nodeCount', 6);
        setVal('linkDensity', 3);          // each node wires to its 3 nearest → meshy graph, multiple paths per pair
        setVal('topologySeed', 11);        // fixed → reproducible multipath shape
        setVal('bridgeSeed', 3);
        setVal('autoBridgeDensity', 2);
        setVal('autoAppCount', 2);
        if (typeof renderRINA === 'function') renderRINA();             // regenerate the denser Wire in place (no reload)
        if (typeof autoBuildLevelModel === 'function') autoBuildLevelModel();
        if (typeof setUnboxProgress === 'function') setUnboxProgress(1, true);
        const exp = document.getElementById('levelExpandToggle');       // Show Possible Paths ON so the fan is visible
        if (exp && exp.getAttribute('aria-pressed') !== 'true') exp.click();
    } catch (e) { /* best-effort; tutorial still runs */ }
}
// Overlays tutorial: switch ON one overlay in each category (link / process / SLA) — but only if that category
// has none active yet, so the user's own ticks are respected — so the appearance sliders + legend swatches that
// follow have something visible to act on.
function tutEnableSampleOverlays() {
    try {
        const enableOnePer = (sel) => {
            const boxes = document.querySelectorAll(sel + ' input[type="checkbox"]');
            if (!boxes.length || Array.from(boxes).some(b => b.checked)) return;
            boxes[0].checked = true;
            boxes[0].dispatchEvent(new Event('change', { bubbles: true }));
        };
        enableOnePer('#linkViewChecks');      // one link ribbon
        enableOnePer('#processViewChecks');   // one process halo
        enableOnePer('#slaCategoryChecks');   // one SLA pass/fail badge
    } catch (e) { /* best-effort */ }
}
// ---- Playground guided build: 5 placement markers + a self-correcting chain-link guide -----------
// scene / camera / THREE / currentRenderState / baseTopology are shared globals (used bare elsewhere).
let tutPlaceTargets = null;   // [{pos, marker, filled}] while "place machines" is active — snap targets for Add Node
let tutChainOrder = null;     // node ids sorted left→right = the intended straight-line chain
let tutChainRings = null;     // [ring, ring] meshes highlighting the next pair to connect
function tutDisposeMesh(m) { try { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); } catch (e) { /* */ } }
function tutSceneAdd(m) { try { if (typeof scene !== 'undefined' && scene) scene.add(m); } catch (e) { /* */ } }
function tutSceneRemove(m) { if (!m) return; try { if (typeof scene !== 'undefined' && scene) scene.remove(m); } catch (e) { /* */ } tutDisposeMesh(m); }
function tutFlatRing(x, z, inner, outer, hex, opacity) {
    const ring = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 40),
        new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, side: THREE.DoubleSide, depthTest: false })
    );
    ring.position.set(x, 0.2, z);
    ring.rotation.x = -Math.PI / 2;   // lie flat on the y=0 ground
    ring.renderOrder = 999;           // draw over the grid / cubes
    return ring;
}
function tutSetupPlacement() {
    tutClearSceneGuides();
    const xs = [-24, -12, 0, 12, 24];   // a row across the visible ground (generated topo spans ~±35)
    tutPlaceTargets = xs.map(x => {
        const marker = tutFlatRing(x, 0, 1.6, 2.6, 0xff48c4, 0.9);
        tutSceneAdd(marker);
        return { pos: new THREE.Vector3(x, 0, 0), marker, filled: false };
    });
}
// Called from the Add Node click handler: snap a placement to the nearest unfilled marker (null = not guiding).
function tutSnapPlacementPoint(pt) {
    if (!tutPlaceTargets || !pt) return null;
    let best = null, bestD = Infinity;
    tutPlaceTargets.forEach(t => {
        if (t.filled) return;
        const dx = t.pos.x - pt.x, dz = t.pos.z - pt.z, d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = t; }
    });
    if (!best) return null;
    best.filled = true;
    if (best.marker) { tutSceneRemove(best.marker); best.marker = null; }
    return best.pos.clone();
}
function tutSetupChainGuide() {
    tutClearSceneGuides();
    const pos = (typeof baseTopology !== 'undefined' && baseTopology && baseTopology.positions) || [];
    tutChainOrder = pos.map((p, i) => i).sort((a, b) => pos[a].x - pos[b].x);
    tutChainRings = [tutFlatRing(0, 0, 2.0, 3.0, 0x00f5d4, 0.95), tutFlatRing(0, 0, 2.0, 3.0, 0x00f5d4, 0.95)];
    tutChainRings.forEach(r => { r.visible = false; tutSceneAdd(r); });
}
function tutLinkKey(a, b) { return a < b ? a + '|' + b : b + '|' + a; }
function tutLinkExists(a, b) {
    const adj = (typeof baseTopology !== 'undefined' && baseTopology && baseTopology.adjacency) || [];
    return !!(adj[a] && adj[a].includes(b));
}
// The link step's gate: highlight the next pair, auto-remove any non-chain link (+ warn), true when the chain is done.
function tutChainWatcher() {
    if (!tutChainOrder || tutChainOrder.length < 2) return false;
    const expected = [];
    for (let i = 0; i + 1 < tutChainOrder.length; i++) expected.push([tutChainOrder[i], tutChainOrder[i + 1]]);
    const okSet = new Set(expected.map(([a, b]) => tutLinkKey(a, b)));
    const adj = (typeof baseTopology !== 'undefined' && baseTopology && baseTopology.adjacency) || [];
    let removed = false;
    for (let i = 0; i < adj.length; i++) (adj[i] || []).forEach(j => {
        if (i < j && !okSet.has(tutLinkKey(i, j))) { if (typeof removePhysicalLink === 'function') removePhysicalLink(i, j); removed = true; }
    });
    if (removed && typeof rebuildPlane1FromBaseTopology === 'function')
        rebuildPlane1FromBaseTopology('That isn’t part of the chain — link removed. Connect the two highlighted machines.');
    let next = null;
    for (const [a, b] of expected) if (!tutLinkExists(a, b)) { next = [a, b]; break; }
    const cubes = (typeof currentRenderState !== 'undefined' && currentRenderState && currentRenderState.plane1) ? currentRenderState.plane1.cubes : null;
    if (tutChainRings) tutChainRings.forEach((ring, k) => {
        const id = next ? next[k] : null;
        const c = (id != null && cubes) ? cubes[id] : null;
        if (c && ring) { ring.position.set(c.position.x, 0.2, c.position.z); ring.visible = true; }
        else if (ring) ring.visible = false;
    });
    return !next;
}
function tutClearSceneGuides() {
    if (tutPlaceTargets) { tutPlaceTargets.forEach(t => { if (t.marker) tutSceneRemove(t.marker); }); tutPlaceTargets = null; }
    if (tutChainRings) { tutChainRings.forEach(r => tutSceneRemove(r)); tutChainRings = null; }
    tutChainOrder = null;
}

// Reset to an EDITABLE, unlocked Wire (so a manual build can be shown from scratch) and open the Playground.
function tutEnsureEditableWire() {
    try {
        if (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked && typeof unlockPhysicalPlane === 'function') unlockPhysicalPlane();
        if (typeof setActiveWorkspace === 'function') setActiveWorkspace('playground');
        else if (typeof setPlaygroundOpen === 'function') setPlaygroundOpen(true);
    } catch (e) { /* best-effort */ }
}
// Build + unbox a model, then deliberately OVER-ALLOCATE one process's compute so a machine is over budget — the
// Resource Inspector tutorial has the user find and fix it. Opens the inspector pre-scoped to that machine.
function tutPrepareOverBudget() {
    tutEnsureModel();
    tutOverBudgetMachine = null;
    try {
        const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
        if (!lm) return;
        const candidates = Object.values(lm.processes || {}).filter(p =>
            p && p.attributes && p.attributes['process-allocated-compute'] && !(p.marks && p.marks.bridgeGroupId));
        for (let i = 0; i < candidates.length; i++) {
            const proc = candidates[i];
            const mid = proc.machineId;
            let total = 8;
            try {
                const rec = baseTopology.attributes.physicalNodes[mid] && baseTopology.attributes.physicalNodes[mid]['machine-compute'];
                if (rec && Number.isFinite(Number(rec.value))) total = Number(rec.value);
            } catch (e) { /* default 8 cores */ }
            // One process alone asking for MORE than the machine's whole compute → guaranteed over budget.
            proc.attributes['process-allocated-compute'].value = total + 6;
            proc.attributes['process-allocated-compute'].manual = true;
            proc.manual = true;
            if (typeof recomputeDerivedAttributesAfterManualEdit === 'function') recomputeDerivedAttributesAfterManualEdit();
            let over = false;
            try { over = ((computeMachineBudget(mid).rows) || []).some(r => r.over); } catch (e) { over = false; }
            if (over) {   // VERIFIED over → lock it in and pre-scope the inspector to it
                tutOverBudgetMachine = mid;
                if (typeof inspectorScope !== 'undefined' && inspectorScope) { inspectorScope.mode = 'machine'; inspectorScope.machineId = mid; inspectorScope.overOnly = false; }
                return;
            }
        }
    } catch (e) { /* best-effort */ }
}
// True ONLY when an over-budget was established AND that machine is now back within its compute budget. Returns false
// if no over-budget exists (so the Resource Inspector tutorial NEVER advances unless the user actually resolves it).
function tutOverBudgetFixed() {
    if (typeof tutOverBudgetMachine === 'undefined' || tutOverBudgetMachine == null) return false;
    try { const rows = (computeMachineBudget(tutOverBudgetMachine).rows) || []; return !rows.some(r => r.over); }
    catch (e) { return false; }
}

// ---- Start / end ---------------------------------------------------------------------------------
function startTutorial(id) {
    if (tutActive) return;
    const t = TUTORIALS.find(x => x.id === id);
    if (!t || !t.steps || !t.steps.length) return;
    closeTutMenu();
    // Snapshot the user's current work BEFORE any prepare/auto-build, so finishing the tutorial restores it.
    try { tutSavedConfig = (typeof collectCurrentConfig === 'function') ? collectCurrentConfig() : null; } catch (e) { tutSavedConfig = null; }
    try { tutSavedViewState = tutCaptureViewState(); } catch (e) { tutSavedViewState = null; }
    tutSavedGlobals = t.restoresGlobals ? tutCaptureGlobals() : null;
    tutResetCameraOnEnd = !!t.restoresCamera;
    if (typeof t.prepare === 'function') { try { t.prepare(); } catch (e) { /* best-effort */ } }
    else if (t.needsModel) tutEnsureModel();
    tutActive = true;
    tutCurrentId = id;
    tutSteps = t.steps.slice();
    document.documentElement.style.scrollBehavior = 'auto';
    buildTutDom();
    document.addEventListener('keydown', onTutKey, true);
    document.addEventListener('pointerdown', onTutBlockerCapture, true);
    document.addEventListener('mousedown', onTutBlockerCapture, true);
    document.addEventListener('click', onTutBlockerCapture, true);
    window.addEventListener('resize', repositionTutStep);
    window.addEventListener('scroll', repositionTutStep, { passive: true, capture: true });
    const first = tutNextAvailable(0, 1);
    if (first === -1) { endTutorial(false); return; }
    showTutStep(first);
}

function endTutorial(completed) {
    if (!tutActive) return;
    tutActive = false;
    disarmTutGate();
    tutClearSceneGuides();   // remove any placement markers / chain rings left in the scene
    document.removeEventListener('keydown', onTutKey, true);
    document.removeEventListener('pointerdown', onTutBlockerCapture, true);
    document.removeEventListener('mousedown', onTutBlockerCapture, true);
    document.removeEventListener('click', onTutBlockerCapture, true);
    window.removeEventListener('resize', repositionTutStep);
    window.removeEventListener('scroll', repositionTutStep, true);
    if (completed) tutMarkDone(tutCurrentId);   // persisted BEFORE the reset reload
    tutCurrentId = null;
    if (tutOverlayEl) { tutOverlayEl.remove(); tutOverlayEl = null; }
    if (tutCardEl) { tutCardEl.remove(); tutCardEl = null; }
    document.documentElement.style.scrollBehavior = '';
    // RESTORE the user's pre-tutorial work (snapshot taken at start) so they don't lose progress. The auto-prepare /
    // their tutorial actions ran on a temporary state; this puts their own model + edits + config back exactly.
    if (tutSavedConfig) {
        try {
            if (typeof applyConfig === 'function') applyConfig(tutSavedConfig);
            if (typeof renderRINA === 'function') renderRINA();
            if (typeof applySlicingConfigAfterRender === 'function') applySlicingConfigAfterRender();
        } catch (e) { /* best-effort — restore is no-op if it can't */ }
    }
    // Replay the view-chrome the config snapshot doesn't cover (View-Control sliders, line styles, selection
    // color, Show-Possible-Paths / Dim / Grid toggles) AFTER the render so the regenerated lists exist.
    try { tutRestoreViewState(tutSavedViewState); } catch (e) { /* best-effort */ }
    try { if (tutSavedGlobals) tutRestoreGlobals(tutSavedGlobals); } catch (e) { /* best-effort */ }
    try { if (tutResetCameraOnEnd && typeof resetCameraView === 'function') resetCameraView(false); } catch (e) { /* best-effort */ }
    tutResetCameraOnEnd = false;
    tutSavedViewState = null;
    tutSavedGlobals = null;
    tutSavedConfig = null;
}

// ---- Menu ----------------------------------------------------------------------------------------
function tutMenuInnerHtml() {
    const mark = (tutMenuMode === 'mark');
    const done = tutLoadDone();
    const sections = [];
    TUTORIALS.forEach(t => { if (!sections.includes(t.section)) sections.push(t.section); });
    let html = '<div id="tutorialMenu" role="dialog" aria-modal="true" aria-label="Interactive tutorials">' +
        '<div class="tut-menu-head"><span>' + (mark ? 'Mark tutorials as done' : 'Interactive tutorials') +
        '</span><button class="tut-menu-x" type="button" aria-label="Close">×</button></div>' +
        '<div class="tut-menu-sub">' + (mark
            ? 'Tick the tutorials to mark as done, then apply.'
            : 'Pick a hands-on walkthrough. Each advances as you do the actions.') + '</div>' +
        '<div class="tut-menu-list">';
    if (mark) {
        const allSel = TUTORIALS.length > 0 && TUTORIALS.every(t => tutMarkSel.has(t.id));
        html += '<button class="tut-menu-row tut-mark-row" type="button" data-tut-action="selectall">' +
            '<span class="tut-menu-check tut-cb' + (allSel ? ' on' : '') + '">' + (allSel ? '✓' : '') + '</span>' +
            '<span class="tut-menu-text"><span class="tut-menu-title">Select all</span></span></button>';
    }
    sections.forEach(sec => {
        html += '<div class="tut-menu-section">' + tutEsc(sec) + '</div>';
        TUTORIALS.filter(t => t.section === sec).forEach(t => {
            if (mark) {
                const on = tutMarkSel.has(t.id);
                html += '<button class="tut-menu-row tut-mark-row" type="button" data-mark="' + tutEsc(t.id) + '">' +
                    '<span class="tut-menu-check tut-cb' + (on ? ' on' : '') + '">' + (on ? '✓' : '') + '</span>' +
                    '<span class="tut-menu-text"><span class="tut-menu-title">' + tutEsc(t.title) +
                    (done.has(t.id) ? ' <span class="tut-done-tag">done</span>' : '') + '</span>' +
                    '<span class="tut-menu-desc">' + tutEsc(t.desc) + '</span></span></button>';
            } else {
                html += '<button class="tut-menu-row" type="button" data-tut="' + tutEsc(t.id) + '">' +
                    '<span class="tut-menu-check">' + (done.has(t.id) ? '✓' : '') + '</span>' +
                    '<span class="tut-menu-text"><span class="tut-menu-title">' + tutEsc(t.title) + '</span>' +
                    '<span class="tut-menu-desc">' + tutEsc(t.desc) + '</span></span></button>';
            }
        });
    });
    html += '</div><div class="tut-menu-foot">';
    if (mark) {
        html += '<button class="tut-menu-foot-btn" type="button" data-tut-action="cancelmark">Cancel</button>' +
            '<button class="tut-menu-foot-btn primary" type="button" data-tut-action="applymark"' +
            (tutMarkSel.size ? '' : ' disabled') + '>Mark selected (' + tutMarkSel.size + ')</button>';
    } else {
        html += '<button class="tut-menu-foot-btn" type="button" data-tut-action="reset" title="Clear every ✓ so all tutorials show as not done.">Reset progress</button>' +
            '<button class="tut-menu-foot-btn" type="button" data-tut-action="markpick" title="Select tutorials and mark them done without walking through them.">Mark as done…</button>';
    }
    html += '</div></div>';
    return html;
}
function renderTutMenu() { if (tutMenuEl) tutMenuEl.innerHTML = tutMenuInnerHtml(); }
function openTutMenu() {
    if (tutActive || tutMenuEl) return;
    tutMenuMode = 'browse';
    tutMarkSel = new Set();
    tutMenuEl = document.createElement('div');
    tutMenuEl.id = 'tutorialMenuOverlay';
    tutMenuEl.innerHTML = tutMenuInnerHtml();
    document.body.appendChild(tutMenuEl);
    tutMenuEl.addEventListener('click', (e) => {
        if (e.target === tutMenuEl || (e.target.closest && e.target.closest('.tut-menu-x'))) { closeTutMenu(); return; }
        const action = e.target.closest && e.target.closest('[data-tut-action]');
        if (action) {
            const a = action.getAttribute('data-tut-action');
            if (a === 'reset') { tutResetAllDone(); }
            else if (a === 'markpick') { tutMenuMode = 'mark'; tutMarkSel = new Set(); }
            else if (a === 'cancelmark') { tutMenuMode = 'browse'; tutMarkSel = new Set(); }
            else if (a === 'selectall') {
                if (TUTORIALS.every(t => tutMarkSel.has(t.id))) tutMarkSel.clear();
                else TUTORIALS.forEach(t => tutMarkSel.add(t.id));
            } else if (a === 'applymark') {
                if (tutMarkSel.size) { const s = tutLoadDone(); tutMarkSel.forEach(id => s.add(id)); tutSaveDone(s); }
                tutMenuMode = 'browse'; tutMarkSel = new Set();
            }
            renderTutMenu();
            return;
        }
        const markRow = e.target.closest && e.target.closest('[data-mark]');
        if (markRow) {
            const id = markRow.getAttribute('data-mark');
            if (tutMarkSel.has(id)) tutMarkSel.delete(id); else tutMarkSel.add(id);
            renderTutMenu();
            return;
        }
        const row = e.target.closest && e.target.closest('.tut-menu-row[data-tut]');
        if (row) { const id = row.getAttribute('data-tut'); startTutorial(id); }
    });
    document.addEventListener('keydown', onTutMenuKey, true);
}
function onTutMenuKey(e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeTutMenu(); } }
function closeTutMenu() {
    if (tutMenuEl) { tutMenuEl.remove(); tutMenuEl = null; }
    tutMenuMode = 'browse'; tutMarkSel = new Set();
    document.removeEventListener('keydown', onTutMenuKey, true);
}

function initTutorials() {
    const btn = document.getElementById('tutorialsBtn');
    if (btn) btn.addEventListener('click', openTutMenu);
    // Button visibility (.scene-hidden over the viz) is handled by tour.js via the shared #siteHelpToggles wrapper.
}
