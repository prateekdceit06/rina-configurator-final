        // --- APPLICATION Level COMMUNICATION / REQUIREMENT VALIDATION ---
        // This module owns:
        //   (Phase 1) the Application Requirements panel (definitions + comparison mapping),
        //   (later)   the in-scene Application Level panel, source/destination selection,
        //             the communication link, and pass/fail validation against the lower
        //             virtual links.
        // Application requirement definitions are stored in the shared attribute-definitions
        // array (scope 'applicationRequirement'); each carries `compareMetric` (a virtual-link
        // attribute id) + `direction` ('atLeast' | 'atMost') so validation is fully data-driven.

        // ===== Application Requirements panel =====
        const appRequirementManager = document.getElementById('appRequirementManager');
        const appRequirementPanelToggleBtn = document.getElementById('appRequirementPanelToggleBtn');
        const resetAppRequirementDefaultsBtn = document.getElementById('resetAppRequirementDefaultsBtn');
        const appRequirementNameInput = document.getElementById('appRequirementName');
        const appRequirementTypeInput = document.getElementById('appRequirementType');
        const appRequirementUnitInput = document.getElementById('appRequirementUnit');
        const appRequirementDefaultInput = document.getElementById('appRequirementDefault');
        const appRequirementMetricInput = document.getElementById('appRequirementMetric');
        const appRequirementDirectionInput = document.getElementById('appRequirementDirection');
        const addAppRequirementBtn = document.getElementById('addAppRequirementBtn');
        const appRequirementList = document.getElementById('appRequirementList');

        // The working list (attributeDefinitions) is authoritative now, so a deleted app-requirement stays gone.
        // The removed-set is retained as a redundant safety filter for older data.
        const APP_REQ_REMOVED_KEY = 'rina-app-req-removed-v1';
        const APP_REQ_DEFAULTS_KEY = 'rina-app-requirements-defaults-v1';   // curated "Reset to Defaults" snapshot

        // Curated "Reset to Defaults" snapshot for application requirements (seeded once from the factory defs).
        function getAppRequirementDefaultsSnapshot() {
            try {
                const raw = localStorage.getItem(APP_REQ_DEFAULTS_KEY);
                if (!raw) {
                    const seed = (typeof defaultAppRequirementDefs === 'function') ? defaultAppRequirementDefs() : [];
                    safeLocalSet(APP_REQ_DEFAULTS_KEY, JSON.stringify(seed));
                    return JSON.parse(JSON.stringify(seed));
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return (typeof defaultAppRequirementDefs === 'function') ? defaultAppRequirementDefs() : [];
                return parsed.filter(d => d && d.id && (d.scope || '') === 'applicationRequirement');
            } catch (error) {
                console.warn('Could not read app-requirement defaults snapshot:', error);
                return (typeof defaultAppRequirementDefs === 'function') ? defaultAppRequirementDefs() : [];
            }
        }
        function setAppRequirementDefaultsSnapshot(list) {
            try { safeLocalSet(APP_REQ_DEFAULTS_KEY, JSON.stringify(list || [])); }
            catch (error) { console.warn('Could not write app-requirement defaults snapshot:', error); }
        }
        function appReqIdInDefaults(id) {
            return getAppRequirementDefaultsSnapshot().some(d => d && d.id === id);
        }
        function toggleAppReqDefaultMembership(id) {
            if (!id) return;
            const snap = getAppRequirementDefaultsSnapshot();
            const idx = snap.findIndex(d => d && d.id === id);
            if (idx >= 0) {
                snap.splice(idx, 1);
                setAppRequirementDefaultsSnapshot(snap);
                setStatus('Removed requirement from the Reset-to-Defaults set.');
            } else {
                const req = appRequirementDefs().find(d => d.id === id);
                if (!req) return;
                snap.push(JSON.parse(JSON.stringify(req)));
                setAppRequirementDefaultsSnapshot(snap);
                setStatus('Added requirement to the Reset-to-Defaults set.');
            }
            renderAppRequirements();
        }

        function getRemovedAppRequirementIds() {
            try {
                const raw = localStorage.getItem(APP_REQ_REMOVED_KEY);
                const parsed = raw ? JSON.parse(raw) : [];
                return new Set(Array.isArray(parsed) ? parsed : []);
            } catch (error) {
                return new Set();
            }
        }

        function setRemovedAppRequirementIds(set) {
            try {
                safeLocalSet(APP_REQ_REMOVED_KEY, JSON.stringify(Array.from(set || [])));
            } catch (error) { /* ignore */ }
        }

        // The application requirement definitions currently in effect (excluding removed defaults).
        function appRequirementDefs() {
            const removed = getRemovedAppRequirementIds();
            const defs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            return defs.filter(d => d && (d.scope || '') === 'applicationRequirement' && !removed.has(d.id));
        }

        function defaultAppRequirementDefs() {
            const defs = (typeof defaultAttributeDefinitions !== 'undefined') ? defaultAttributeDefinitions : [];
            return defs.filter(d => d && d.scope === 'applicationRequirement');
        }

        function vlinkMetricOptionsHtml(selectedId) {
            const defs = (typeof virtualLinkAttributeDefs === 'function') ? virtualLinkAttributeDefs() : [];
            const opts = defs.map(d =>
                `<option value="${escapeHtml(d.id)}" ${d.id === selectedId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
            ).join('');
            // Always allow "none" so a requirement can be intentionally unmapped.
            const noneSel = !selectedId || !defs.some(d => d.id === selectedId);
            return `<option value="" ${noneSel ? 'selected' : ''}>— none —</option>` + opts;
        }

        function renderAppRequirementMetricOptions() {
            if (!appRequirementMetricInput) return;
            appRequirementMetricInput.innerHTML = vlinkMetricOptionsHtml(
                appRequirementMetricInput.value || ''
            );
        }

        function renderAppRequirements() {
            if (typeof updateManagerTabCounts === 'function') updateManagerTabCounts();
            if (!appRequirementList) return;
            const reqs = appRequirementDefs();
            if (reqs.length === 0) {
                appRequirementList.innerHTML = '<div class="attribute-empty">No application requirements yet. Add one above or reset defaults.</div>';
                return;
            }

            appRequirementList.innerHTML = reqs.map(req => {
                const dir = req.direction === 'atMost' ? 'atMost' : 'atLeast';
                const defVal = req.defaultValue === undefined || req.defaultValue === null ? '' : String(req.defaultValue);
                const inDef = appReqIdInDefaults(req.id);
                return `
                    <div class="attribute-scope-group category-card">
                        <div class="attribute-scope-title">
                            <span>${escapeHtml(req.name)}</span>
                            <div class="attribute-chip-actions">
                                <button class="attr-default-toggle${inDef ? ' is-on' : ''}" type="button" data-default-id="${escapeHtml(req.id)}" title="${inDef ? 'In Reset-to-Defaults set — click to remove' : 'Add to the Reset-to-Defaults set'}">${inDef ? '−' : '+'}</button>
                                <button class="attribute-delete app-req-delete" type="button" data-req-id="${escapeHtml(req.id)}" title="Delete requirement">×</button>
                            </div>
                        </div>
                        <div class="category-body">
                            <div class="category-meta">
                                <label>Default value
                                    <input type="text" class="app-req-default" data-req-id="${escapeHtml(req.id)}" value="${escapeHtml(defVal)}" placeholder="value">
                                </label>
                                <label>Compare against
                                    <select class="app-req-metric" data-req-id="${escapeHtml(req.id)}">${vlinkMetricOptionsHtml(req.compareMetric || '')}</select>
                                </label>
                                <label>Direction
                                    <select class="app-req-direction" data-req-id="${escapeHtml(req.id)}">
                                        <option value="atLeast" ${dir === 'atLeast' ? 'selected' : ''}>At least (link ≥ requirement)</option>
                                        <option value="atMost" ${dir === 'atMost' ? 'selected' : ''}>At most (link ≤ requirement)</option>
                                    </select>
                                </label>
                            </div>
                            <div class="category-bands-title">type: ${escapeHtml(req.type || 'number')}${req.unit ? ` · unit: ${escapeHtml(req.unit)}` : ''}</div>
                        </div>
                    </div>
                `;
            }).join('');

            bindAppRequirementListEvents();
        }

        function bindAppRequirementListEvents() {
            if (!appRequirementList) return;
            appRequirementList.querySelectorAll('.app-req-delete').forEach(btn =>
                btn.addEventListener('click', () => requestDeleteAppRequirement(btn.dataset.reqId)));
            appRequirementList.querySelectorAll('.attr-default-toggle').forEach(btn =>
                btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleAppReqDefaultMembership(btn.dataset.defaultId); }));
            appRequirementList.querySelectorAll('.app-req-default').forEach(inp =>
                inp.addEventListener('change', () => updateAppRequirementField(inp.dataset.reqId, 'defaultValue', inp.value)));
            appRequirementList.querySelectorAll('.app-req-metric').forEach(sel =>
                sel.addEventListener('change', () => updateAppRequirementField(sel.dataset.reqId, 'compareMetric', sel.value)));
            appRequirementList.querySelectorAll('.app-req-direction').forEach(sel =>
                sel.addEventListener('change', () => updateAppRequirementField(sel.dataset.reqId, 'direction', sel.value)));
        }

        function withAppRequirement(id, mutator) {
            const defs = getAttributeDefinitions();
            const req = defs.find(d => d && d.id === id && (d.scope || '') === 'applicationRequirement');
            if (!req) return;
            mutator(req);
            setAttributeDefinitions(defs);
            renderAppRequirements();
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
        }

        function updateAppRequirementField(id, field, value) {
            // A requirement's default value may never be cleared to empty (it must always be evaluable).
            if (field === 'defaultValue') {
                const sv = String(value == null ? '' : value).trim();
                if (sv === '') {
                    showNotification('Default value required', 'A requirement must keep a default value. Enter a value or delete the requirement.');
                    renderAppRequirements();   // revert the field to the stored value
                    return;
                }
                // Type-check against the requirement's current type/unit.
                const req = (typeof appRequirementDefs === 'function') ? appRequirementDefs().find(r => r.id === id) : null;
                if (req && typeof validateAttributeValue === 'function') {
                    const verdict = validateAttributeValue(sv, { type: req.type, unit: req.unit, name: req.name });
                    if (!verdict.ok) {
                        showNotification('Invalid default value', `Default value for "${req.name}": ${verdict.message}`);
                        renderAppRequirements();   // revert the field to the stored value
                        return;
                    }
                }
            }
            withAppRequirement(id, (req) => { req[field] = value; });
        }

        function makeAppRequirementId(name) {
            let base = 'app-' + String(name || 'req').trim().toLowerCase()
                .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
            if (base === 'app-' || base === 'app') base = 'app-req';
            const ids = new Set(getAttributeDefinitions().map(d => d.id));
            let id = base;
            let i = 2;
            while (ids.has(id)) { id = `${base}-${i}`; i += 1; }
            return id;
        }

        // Unit field for application requirements: for probability the unit IS the scale (0–1 vs percentage), shown
        // as a dropdown; every other type keeps the free-text unit input. Toggled on type change.
        function appReqFixedUnit(type) {
            if (typeof fixedUnitForType === 'function') return fixedUnitForType(type);
            const t = String(type || '').toLowerCase();
            return t === 'probability' ? '0-1' : (t === 'percentage' ? 'Percentage (%)' : null);
        }
        function syncAppRequirementUnitControl() {
            const type = appRequirementTypeInput ? appRequirementTypeInput.value : 'number';
            const scale = document.getElementById('appRequirementUnitScale');
            if (scale) scale.style.display = 'none';   // legacy scale dropdown retired (types are split now)
            if (!appRequirementUnitInput) return;
            appRequirementUnitInput.style.display = '';
            const fixed = appReqFixedUnit(type);
            if (fixed !== null) { appRequirementUnitInput.value = fixed; appRequirementUnitInput.readOnly = true; }
            else { if (appRequirementUnitInput.readOnly) { appRequirementUnitInput.readOnly = false; appRequirementUnitInput.value = ''; } appRequirementUnitInput.placeholder = 'e.g., Mbps, ms'; }
        }
        function readAppRequirementUnit() {
            const type = appRequirementTypeInput ? appRequirementTypeInput.value : 'number';
            const fixed = appReqFixedUnit(type);
            if (fixed !== null) return fixed;
            return appRequirementUnitInput ? appRequirementUnitInput.value.trim() : '';
        }

        let appRequirementAddInProgress = false;

        function addAppRequirement(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (appRequirementAddInProgress) return;
            appRequirementAddInProgress = true;
            setTimeout(() => { appRequirementAddInProgress = false; }, 0);

            const name = (appRequirementNameInput && appRequirementNameInput.value ? appRequirementNameInput.value : '').trim();
            if (!name) {
                showNotification('Requirement name required', 'Please enter a requirement name before adding it.');
                return;
            }
            const existing = appRequirementDefs();
            const normalized = name.toLowerCase();
            if (existing.some(r => String(r.name || '').trim().toLowerCase() === normalized)) {
                showNotification('Duplicate requirement', `A requirement named "${name}" already exists.`);
                return;
            }
            const type = appRequirementTypeInput ? appRequirementTypeInput.value : 'number';
            const unit = readAppRequirementUnit();
            const defaultValue = appRequirementDefaultInput ? appRequirementDefaultInput.value.trim() : '';
            if (defaultValue === '') {
                showNotification('Default value required', 'Please enter a default value for this requirement before adding it.');
                return;
            }
            if (typeof validateAttributeValue === 'function') {
                const verdict = validateAttributeValue(defaultValue, { type, unit, name });
                if (!verdict.ok) {
                    showNotification('Invalid default value', `Default value for "${name}": ${verdict.message}`);
                    if (appRequirementDefaultInput) appRequirementDefaultInput.classList.add('is-invalid');
                    return;
                }
                if (appRequirementDefaultInput) appRequirementDefaultInput.classList.remove('is-invalid');
            }
            const compareMetric = appRequirementMetricInput ? appRequirementMetricInput.value : '';
            const direction = appRequirementDirectionInput ? appRequirementDirectionInput.value : 'atLeast';

            const defs = getAttributeDefinitions();
            defs.push({
                id: makeAppRequirementId(name),
                scope: 'applicationRequirement',
                name,
                type: type || 'number',
                unit,
                defaultValue,
                compareMetric,
                direction: direction === 'atMost' ? 'atMost' : 'atLeast'
            });
            setAttributeDefinitions(defs);

            if (appRequirementNameInput) appRequirementNameInput.value = '';
            if (appRequirementUnitInput) appRequirementUnitInput.value = '';
            if (appRequirementDefaultInput) appRequirementDefaultInput.value = '';
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('appRequirementManager');
            else if (appRequirementManager) appRequirementManager.classList.remove('collapsed');
            updateAppRequirementPanelToggle();
            renderAppRequirements();
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
            setStatus(`Added application requirement: <strong>${escapeHtml(name)}</strong>.`);
        }

        function requestDeleteAppRequirement(id) {
            if (!id) return;
            const req = appRequirementDefs().find(d => d.id === id);
            if (!req) return;
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const msg = `Delete application requirement <strong>${esc(req.name || id)}</strong>? This cannot be undone.`;
            if (typeof showConfirm === 'function') showConfirm('Delete requirement?', msg, () => deleteAppRequirement(id), 'Delete', { html: true });
            else deleteAppRequirement(id);
        }

        function deleteAppRequirement(id) {
            if (!id) return;
            const wasDefault = defaultAppRequirementDefs().some(d => d.id === id);
            const before = getAttributeDefinitions();
            const next = before.filter(d => d.id !== id);
            setAttributeDefinitions(next);
            if (wasDefault) {
                const removed = getRemovedAppRequirementIds();
                removed.add(id);
                setRemovedAppRequirementIds(removed);
            }
            renderAppRequirements();
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
            setStatus('Deleted application requirement.');
        }

        function resetAppRequirementsToDefaults(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            setRemovedAppRequirementIds(new Set());
            const others = getAttributeDefinitions().filter(d => (d.scope || '') !== 'applicationRequirement');
            const appDefaults = JSON.parse(JSON.stringify(getAppRequirementDefaultsSnapshot()));
            setAttributeDefinitions(others.concat(appDefaults));
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('appRequirementManager');
            else if (appRequirementManager) appRequirementManager.classList.remove('collapsed');
            updateAppRequirementPanelToggle();
            renderAppRequirements();
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
            setStatus('Reset application requirements to your curated default set.');
        }

        function updateAppRequirementPanelToggle() {
            if (typeof syncManagerTabs === 'function') syncManagerTabs();
        }

        function toggleAppRequirementPanel(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (!appRequirementManager) return;
            const isOpen = !appRequirementManager.classList.contains('collapsed');
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(isOpen ? null : 'appRequirementManager');
            else appRequirementManager.classList.toggle('collapsed');
        }

        function initAppRequirementManager() {
            renderAppRequirementMetricOptions();
            renderAppRequirements();
            if (appRequirementManager) appRequirementManager.classList.add('collapsed');
            updateAppRequirementPanelToggle();
        }

        // The Application Level controls live in an always-present collapsible viz-group panel
        // (#application-level-panel). Its header collapse is handled by the generic .viz-group-header
        // binder; the inner buttons gate themselves on readiness (see updateAppCommControls /
        // updateApplicationLevelButton).
        function appLevelReady() {
            // Level-model path: ready as soon as the architecture is CLOSED (appCommLevelActive) — boxed or not;
            // opening the panel snaps it to expanded (revealClosedArchitectureInstant). Legacy path keeps its
            // original "fully unboxed" requirement (it's the deprecated build; don't change its behavior).
            if (!currentRenderState) return false;
            if (appCommLevelActive()) return true;
            return !!(recursiveOverlaysBuilt && currentUnboxProgress >= 0.999);
        }
        // The Application Level panel is usable only on a fully-unboxed architecture AND not while the Playground is
        // open (mirrors the Slicing panel). Otherwise the panel is disabled + collapsed with a relabeled title.
        function appLevelAvailable() {
            if (typeof playgroundOpen !== 'undefined' && playgroundOpen) return false;
            return appLevelReady();
        }

        // ===== Application Plane (machine-level layer above the top RINA level) =====
        // A render-only plane (NOT part of recursion) shown above the top band while the Application Level panel is
        // OPEN. It carries one node per machine that has a top-band endpoint (application/stray); SRC/DST selection
        // picks these machine nodes. appPlaneVisible is the single source of truth (= panel expanded && available).
        let appPlaneVisible = false;
        function applicationPanelExpanded() {
            const panel = document.getElementById('application-level-panel');
            return !!(panel && !panel.classList.contains('viz-collapsed'));
        }
        function appPlaneBandNumber() {
            const lm = appCommLevelModel();
            return ((lm && lm.topBand) || 1) + 1;   // one band above the top RINA level
        }
        // Machines that own a top-band endpoint (the only nodes drawn / selectable on the Application Plane).
        function appPlaneMachineIds() {
            const ids = new Set();
            levelAppProcesses().forEach(p => ids.add(Number(p.machineId)));
            return Array.from(ids).sort((a, b) => a - b);
        }
        // Recompute appPlaneVisible from (panel expanded && available); on change, redraw the level scene (to add/
        // remove the plane) and the app-comm overlay. Guarded so re-entry via refreshAppCommunication is a no-op.
        function syncApplicationPlane() {
            const next = applicationPanelExpanded() && appLevelAvailable();
            if (next === appPlaneVisible) return;
            appPlaneVisible = next;
            if (!appPlaneVisible) appCommSelectModeEnabled = false;   // no plane → can't be in select mode
            if (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked && typeof renderLevelModelScene === 'function') {
                renderLevelModelScene();
            }
            if (typeof renderLevelGridList === 'function') renderLevelGridList();   // show/hide the "App Plane" grid item
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
        }

        // 1c-4 — when the Recursive Level Model is the active architecture (closed + unboxed, outside the
        // playground), the Application Level panel operates on IT instead of the legacy build: the app nodes are the
        // top (appBand) level processes, the lower service links are the appBand level layers (their R3 realization-
        // composed QoS), and SRC/DST markers + the bezier + green highlights draw on the level scene.
        function appCommLevelActive() {
            return (typeof levelUnboxViewActive === 'function') && levelUnboxViewActive();
        }
        function appCommLevelModel() {
            return appCommLevelActive() && (typeof getLevelModel === 'function') ? getLevelModel() : null;
        }
        // The Application Level workflow needs the application level shown. `isApplicationLevelVisible()` is level-aware
        // (level mode → the top-band shown flag; legacy → the app-level group toggle), so it works for both.
        function appLevelNodesVisible() {
            return (typeof isApplicationLevelVisible === 'function') ? isApplicationLevelVisible() : false;
        }
        // The level-model app endpoints: top-band processes with role application/stray, keyed by machine id.
        function levelAppProcesses() {
            const lm = appCommLevelModel();
            if (!lm) return [];
            const band = lm.appBand || lm.topBand;
            return Object.values(lm.processes || {}).filter(p => p.band === band && (p.role === 'application' || p.role === 'stray'));
        }

        // ===== Source / destination selection + communication link visuals =====
        const appCommSelectBtn = document.getElementById('appCommSelectBtn');
        const appCommReadout = document.getElementById('appCommReadout');
        const appCommExportBtn = document.getElementById('appCommExportBtn');
        const appCommClearBtn = document.getElementById('appCommClearBtn');
        const appCommSourceColorInput = document.getElementById('appCommSourceColor');
        const appCommDestColorInput = document.getElementById('appCommDestColor');
        const appCommLabelSizeSlider = document.getElementById('appCommLabelSize');
        const appCommLabelSizeValue = document.getElementById('appCommLabelSizeValue');

        let pendingAppCommSource = null;
        let pendingAppCommDestination = null;
        let appCommSelectedLinkKey = null;   // the underlying link row the user clicked in the list (detail + 3D emphasis)
        let lastAppCommEvaluation = null;     // cached so the list row click handler can re-render without recomputing
        let appCommExcludedKeys = new Set();  // underlying-link ids the user ✕-removed from this communication (kept = candidates − excluded)

        // Visual settings (source/dest colors + label scale). Global preference, like SLA colors.
        const APPLEVEL_VIZ_KEY = 'rina-applevel-viz-v1';
        const defaultAppLevelViz = { sourceColor: '#22d3ee', destColor: '#f472b6', labelScale: 1.2 };
        let appLevelViz = Object.assign({}, defaultAppLevelViz);

        function loadAppLevelViz() {
            try {
                const raw = localStorage.getItem(APPLEVEL_VIZ_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') appLevelViz = Object.assign({}, defaultAppLevelViz, parsed);
                }
            } catch (error) { /* ignore */ }
        }

        function saveAppLevelViz() {
            try { safeLocalSet(APPLEVEL_VIZ_KEY, JSON.stringify(appLevelViz)); } catch (error) { /* ignore */ }
        }

        function getAppLevelViz() { return Object.assign({}, appLevelViz); }

        function applyImportedAppLevelViz(obj) {
            if (!obj || typeof obj !== 'object') return;
            appLevelViz = Object.assign({}, defaultAppLevelViz, obj);
            saveAppLevelViz();
            syncAppLevelVizInputs();
            if (typeof refreshAppCommunication === 'function') refreshAppCommunication();
        }

        function syncAppLevelVizInputs() {
            if (appCommSourceColorInput) appCommSourceColorInput.value = appLevelViz.sourceColor;
            if (appCommDestColorInput) appCommDestColorInput.value = appLevelViz.destColor;
            if (appCommLabelSizeSlider) appCommLabelSizeSlider.value = String(Math.round(appLevelViz.labelScale * 100));
            if (appCommLabelSizeValue) appCommLabelSizeValue.textContent = `${Math.round(appLevelViz.labelScale * 100)}%`;
        }

        function getAppCommunication() {
            return (baseTopology && baseTopology.attributes && baseTopology.attributes.appCommunication) || null;
        }

        function clearAppCommObjects() {
            if (!currentRenderState || !currentRenderState.appCommObjects) return;
            currentRenderState.appCommObjects.forEach(obj => {
                if (obj && obj.parent) obj.parent.remove(obj);
                if (obj && obj.geometry) obj.geometry.dispose();
                if (obj && obj.material) {
                    if (obj.material.map) obj.material.map.dispose();
                    obj.material.dispose();
                }
            });
            currentRenderState.appCommObjects = [];
        }

        function findAppNodeMesh(id) {
            if (id === null || id === undefined) return null;
            // Level mode: the app node is the Application Plane machine node for machine `id`.
            const lm = appCommLevelModel();
            if (lm) {
                let found = null;
                if (typeof levelModelGroup !== 'undefined' && levelModelGroup) {
                    levelModelGroup.traverse(o => {
                        if (found || !o.isMesh || !o.userData) return;
                        if (o.userData.lmKind !== 'appNode') return;
                        if (Number(o.userData.machineId) !== Number(id)) return;
                        found = o;
                    });
                }
                return found;
            }
            const ad = currentRenderState && currentRenderState.applicationLevel;
            if (!ad || !ad.group) return null;
            let found = null;
            ad.group.traverse(o => {
                if (!found && o.isMesh && o.userData && o.userData.role === 'application' && Number(o.userData.nodeId) === Number(id)) found = o;
            });
            return found;
        }

        function addAppCommObject(obj) {
            if (!obj) return;
            obj.userData = obj.userData || {};
            obj.userData.appCommObject = true;
            scene.add(obj);
            if (currentRenderState) {
                currentRenderState.appCommObjects = currentRenderState.appCommObjects || [];
                currentRenderState.appCommObjects.push(obj);
            }
        }

        function drawAppNodeMarker(id, colorHex, labelText) {
            const mesh = findAppNodeMesh(id);
            if (!mesh) return null;
            const pos = mesh.getWorldPosition(new THREE.Vector3());
            const color = hexToThreeColor(colorHex);
            // Glow halo around the node.
            const haloMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false });
            const halo = new THREE.Mesh(new THREE.SphereGeometry(0.72, 20, 20), haloMat);
            halo.position.copy(pos);
            addAppCommObject(halo);
            // Label sprite above the node.
            if (typeof createTextSprite === 'function') {
                const label = createTextSprite(labelText, colorHex, 0.99, appLevelViz.labelScale);
                label.position.set(pos.x, pos.y + 1.7, pos.z);
                addAppCommObject(label);
            }
            return pos;
        }

        // verdictColor: optional override (Phase 4 colors the curve by pass/fail).
        function drawAppCommunicationLink(verdictColor) {
            clearAppCommObjects();
            if (!currentRenderState) return;
            if (!appCommLevelActive() && !currentRenderState.applicationLevel) return; // legacy needs its app-level group
            if (!appLevelNodesVisible()) return;

            const comm = getAppCommunication();
            const src = (pendingAppCommSource !== null) ? pendingAppCommSource : (comm ? comm.source : null);
            const dst = (pendingAppCommDestination !== null) ? pendingAppCommDestination : (comm ? comm.destination : null);

            const srcPos = (src !== null && src !== undefined) ? drawAppNodeMarker(src, appLevelViz.sourceColor, 'SRC') : null;
            const dstPos = (dst !== null && dst !== undefined) ? drawAppNodeMarker(dst, appLevelViz.destColor, 'DST') : null;

            if (srcPos && dstPos) {
                const mid = new THREE.Vector3().lerpVectors(srcPos, dstPos, 0.5);
                mid.y += 2.2 + srcPos.distanceTo(dstPos) * 0.05;
                const curve = new THREE.QuadraticBezierCurve3(srcPos, mid, dstPos);
                const colorHex = verdictColor || '#e2e8f0';
                const mat = new THREE.LineBasicMaterial({ color: hexToThreeColor(colorHex), transparent: true, opacity: 0.95 });
                const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(36)), mat);
                line.userData.appCommLink = true;
                addAppCommObject(line);
            }
        }

        // Re-draw the communication overlay, validate it, and refresh the panel.
        function refreshAppCommunication() {
            const evaluation = computeAppCommEvaluation();
            lastAppCommEvaluation = evaluation;
            // Keep the clicked-link selection only if it still exists among the candidates.
            if (appCommSelectedLinkKey && !(evaluation.candidates || []).some(c => c.key === appCommSelectedLinkKey)) {
                appCommSelectedLinkKey = null;
            }
            const verdictColor = evaluation.verdict === 'allpass' ? APP_COMM_PASS_COLOR
                : evaluation.verdict === 'somepass' ? '#fbbf24'
                : evaluation.verdict === 'fail' ? APP_COMM_FAIL_COLOR
                : null;
            drawAppCommunicationLink(verdictColor);
            if (evaluation.verdict && evaluation.verdict !== 'none') highlightAppCommLinks(evaluation, appCommSelectedLinkKey);
            renderAppCommResult(evaluation);
            renderAppCommLinkList(evaluation);
            renderAppCommLinkDetail(evaluation);
            renderAppCommRequirementInputs();
            updateAppCommControls();
            refreshAppCommReadout();
        }

        function refreshAppCommReadout() {
            if (!appCommReadout) return;
            const comm = getAppCommunication();
            if (appCommSelectModeEnabled) {
                if (pendingAppCommSource === null) appCommReadout.textContent = 'Selecting… click the SOURCE machine on the Application Plane.';
                else if (pendingAppCommDestination === null) appCommReadout.textContent = `Source = Machine ${pendingAppCommSource}. Now click the DESTINATION machine.`;
                else appCommReadout.textContent = `Source = Machine ${pendingAppCommSource}, Destination = Machine ${pendingAppCommDestination}. Click “Create Link”.`;
            } else if (comm) {
                appCommReadout.textContent = `Communication: Machine ${comm.source} → Machine ${comm.destination}.`;
            } else {
                appCommReadout.textContent = 'Enable SRC/DST selection, then click a source and a destination machine on the Application Plane.';
            }
        }

        function updateAppCommControls() {
            const available = appLevelAvailable();   // OPERATIONS (closed && not in the Playground)
            // The panel is CLICKABLE/enabled whenever the architecture is closed — even while the Playground is open
            // — so the user can jump straight Playground → Application Level (the active-workspace controller handles
            // the switch). Uses levelUnboxActive() (closed, IGNORING the Playground) not appLevelReady() (which
            // excludes the Playground). Legacy path keeps its fully-unboxed clause. Only operations stay gated on `available`.
            const enabled = ((typeof levelUnboxActive === 'function') && levelUnboxActive())
                || (typeof recursiveOverlaysBuilt !== 'undefined' && recursiveOverlaysBuilt
                    && typeof currentUnboxProgress !== 'undefined' && currentUnboxProgress >= 0.999);
            const panel = document.getElementById('application-level-panel');
            if (panel) {
                panel.classList.toggle('viz-disabled', !enabled);
                const titleEl = panel.querySelector('.viz-group-title');
                if (titleEl) titleEl.textContent = enabled ? 'Application Level' : 'Application Level (Initialize first)';
                const header = panel.querySelector('.viz-group-header');
                if (header) header.title = enabled
                    ? (panel.classList.contains('viz-collapsed') ? 'Expand Application Level panel' : 'Collapse Application Level panel')
                    : 'Build & close the architecture first (Initialize, or Lock → Close Recursion). Opening this then reveals the architecture.';
                if (!enabled && !panel.classList.contains('viz-collapsed') && typeof setVizGroupCollapsed === 'function') {
                    setVizGroupCollapsed(panel, true);
                }
            }
            // The Application Plane exists only while the panel is open + available; keep it in sync (this may
            // re-render the scene + re-enter via refreshAppCommunication, but syncApplicationPlane is guarded).
            syncApplicationPlane();
            // "Enable SRC/DST selection" is a TOGGLE (like Move Nodes): stable caption, active styling when on, never
            // relabeled per pick. Enabled only while the Application Plane is shown.
            if (appCommSelectBtn) {
                const active = appCommSelectModeEnabled && appPlaneVisible;
                appCommSelectBtn.disabled = !appPlaneVisible;
                appCommSelectBtn.classList.toggle('move-active', active);   // visible active style, like Move Nodes
                appCommSelectBtn.textContent = active ? 'Enabled SRC/DST selection' : 'Enable SRC/DST selection';
                // "Next action" highlight: glow when the panel is usable but the user hasn't started selecting yet
                // (no mode entered, no communication). Turns off on click (mode entered) or once a comm exists.
                appCommSelectBtn.classList.toggle('mini-primary', appPlaneVisible && !appCommSelectModeEnabled && !getAppCommunication());
            }
            const comm = getAppCommunication();
            const haveComm = !!comm;
            // Export to Slice once a communication exists with ≥1 kept underlying link.
            const keptCount = lastAppCommEvaluation ? (lastAppCommEvaluation.total || 0) : 0;
            if (appCommExportBtn) appCommExportBtn.disabled = !appPlaneVisible || !haveComm || keptCount < 1;
            // Clear is usable as soon as ANYTHING is selected — a SRC pick, a DST pick, or a created link.
            const haveAnySelection = (pendingAppCommSource !== null) || (pendingAppCommDestination !== null) || haveComm;
            if (appCommClearBtn) appCommClearBtn.disabled = !appPlaneVisible || !haveAnySelection;

            // Warn (amber box, like the Playground bridge warning) when the two chosen endpoints aren't connected by a
            // virtual link on the application level. Resolve src/dst from the pending picks, else the created link.
            const msgEl = document.getElementById('appCommMsg');
            if (msgEl) {
                const s = (pendingAppCommSource !== null) ? pendingAppCommSource : (comm ? comm.source : null);
                const d = (pendingAppCommDestination !== null) ? pendingAppCommDestination : (comm ? comm.destination : null);
                let notConnected = false;
                if (available && s !== null && s !== undefined && d !== null && d !== undefined) {
                    const info = getLowerVirtualLinkCandidates(s, d);
                    notConnected = !info || info.scope !== 'sd';
                }
                if (notConnected) {
                    msgEl.textContent = 'These application endpoints aren’t connected by a virtual link on the application level.';
                    msgEl.style.display = '';
                } else {
                    msgEl.style.display = 'none';
                }
            }
        }

        function setAppCommSelectMode(enabled) {
            if (enabled && !appLevelReady()) {
                if (typeof setStatus === 'function') setStatus('Finish unboxing first.', false);
                return;
            }
            if (enabled) {
                // The application level shows automatically at full unbox (no toggle); just enter select mode.
                if (typeof setDetailsMode === 'function') setDetailsMode(false);
                if (typeof setEditAttributesMode === 'function') setEditAttributesMode(false);
                if (typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) {
                    moveNodesModeEnabled = false;
                    if (typeof updateMoveNodesButtonLabel === 'function') updateMoveNodesButtonLabel();
                }
                appCommSelectModeEnabled = true;
                pendingAppCommSource = null;
                pendingAppCommDestination = null;
                if (typeof setStatus === 'function') setStatus('Select mode on. Click the SOURCE application node, then the DESTINATION.');
            } else {
                appCommSelectModeEnabled = false;
            }
            refreshAppCommunication();
        }

        function exitAppCommSelectMode() {
            if (!appCommSelectModeEnabled) return;
            appCommSelectModeEnabled = false;
            pendingAppCommSource = null;
            pendingAppCommDestination = null;
            updateAppCommControls();
            refreshAppCommReadout();
        }

        function handleAppCommSelectClick(event) {
            if (!appCommSelectModeEnabled) return false;
            if (typeof pickInspectableObjectFromEvent !== 'function') return false;
            const picked = pickInspectableObjectFromEvent(event);
            if (!picked || !picked.meta) return false;
            const meta = picked.meta;
            let id = null;
            if (appCommLevelActive()) {
                // Level mode: pick a MACHINE node on the Application Plane.
                if (meta.lmKind !== 'appNode' || meta.machineId === undefined || meta.machineId === null) {
                    if (typeof setStatus === 'function') setStatus('Click a machine on the Application Plane.', false);
                    return false;
                }
                id = Number(meta.machineId);
            } else {
                if (meta.role !== 'application') return false;
                id = Number(meta.nodeId);
            }
            event.preventDefault();
            event.stopPropagation();
            if (pendingAppCommSource === null) {
                pendingAppCommSource = id;
                pendingAppCommDestination = null;
                refreshAppCommunication();
            } else if (id === pendingAppCommSource) {
                if (typeof setStatus === 'function') setStatus('Source and destination must be different machines.', false);
            } else {
                // DST chosen → auto-create the communication (no separate Create step).
                pendingAppCommDestination = id;
                createAppCommLink();
            }
            return true;
        }

        function createAppCommLink() {
            if (pendingAppCommSource === null || pendingAppCommDestination === null) {
                if (typeof setStatus === 'function') setStatus('Pick a source and a destination node first.', false);
                return;
            }
            if (!baseTopology || !baseTopology.attributes) return;
            const reqs = {};
            appRequirementDefs().forEach(def => { reqs[def.id] = (def.defaultValue === undefined || def.defaultValue === null) ? '' : def.defaultValue; });
            baseTopology.attributes.appCommunication = {
                source: pendingAppCommSource,
                destination: pendingAppCommDestination,
                requirements: reqs
            };
            pendingAppCommSource = null;
            pendingAppCommDestination = null;
            appCommSelectModeEnabled = false;
            appCommExcludedKeys = new Set();   // a fresh communication keeps all its underlying links
            appCommSelectedLinkKey = null;
            renderAppCommRequirementInputs();
            refreshAppCommunication();
            if (typeof setStatus === 'function') setStatus('Application communication created — all underlying links kept.');
        }

        // Export the communication's KEPT underlying links to the Slicing panel: they become the selected slice
        // (pass/fail tagged), the Slicing panel opens in "app-import" mode, and the Application Level panel collapses.
        function exportAppCommToSlice() {
            const ev = lastAppCommEvaluation || computeAppCommEvaluation();
            const cands = ((ev && ev.candidates) || []).filter(c => !c.excluded);   // only the kept (non-excluded) links
            if (!cands.length) { if (typeof setStatus === 'function') setStatus('No kept links to export — re-include at least one link.', false); return; }
            const layerIds = cands.map(c => c.key);
            const passIds = cands.filter(c => c.allPass).map(c => c.key);
            const failIds = cands.filter(c => !c.allPass).map(c => c.key);
            // Carry each link's requirement evaluation so the Slicing detail can show the app-requirement chips.
            const reqByLayer = {};
            cands.forEach(c => { reqByLayer[c.key] = { allPass: c.allPass, passCount: c.passCount, evaluableCount: c.evaluableCount, rows: c.rows || [] }; });
            const comm = getAppCommunication();
            if (typeof sliceImportFromAppLevel === 'function') {
                sliceImportFromAppLevel({ layerIds, passIds, failIds, reqByLayer, src: comm ? comm.source : null, dst: comm ? comm.destination : null });
            }
            // Hand off to the Slicing workspace via the active-workspace controller: it collapses the Application
            // Level panel (App Level state is REMEMBERED — appCommunication isn't cleared) and opens Slicing with
            // the just-imported selection. Falls back to a manual collapse/open if the controller isn't present.
            if (typeof setActiveWorkspace === 'function') {
                setActiveWorkspace('slicing');
            } else {
                const appPanel = document.getElementById('application-level-panel');
                if (appPanel && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(appPanel, true);
                if (typeof syncApplicationPlane === 'function') syncApplicationPlane();
                const slPanel = document.getElementById('slicing-panel');
                if (slPanel && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(slPanel, false);
            }
            if (typeof renderSlicingPanel === 'function') renderSlicingPanel();
            if (typeof setStatus === 'function') setStatus(`Exported ${layerIds.length} link(s) to the Slicing panel — ${passIds.length} pass / ${failIds.length} fail. Use the Passing/Failing toggles to filter; Clear to exit.`);
        }

        // "Clear" fully resets the panel at ANY stage — 1 picked, 2 picked, in select mode, or a created link —
        // AND removes the SRC/DST markers + link from the scene (via refreshAppCommunication → redraw). Pass
        // silent=true to skip the status toast (used when leaving the unboxed view: Playground / Restart Unboxing).
        function clearAppCommLink(silent) {
            if (baseTopology && baseTopology.attributes && baseTopology.attributes.appCommunication) {
                delete baseTopology.attributes.appCommunication;
            }
            pendingAppCommSource = null;
            pendingAppCommDestination = null;
            appCommSelectedLinkKey = null;
            appCommExcludedKeys = new Set();
            appCommSelectModeEnabled = false;
            renderAppCommRequirementInputs();
            refreshAppCommunication();
            if (!silent && typeof setStatus === 'function') setStatus('Cleared the application communication selection.');
        }

        function handleAppCommColorChange() {
            if (appCommSourceColorInput) appLevelViz.sourceColor = appCommSourceColorInput.value;
            if (appCommDestColorInput) appLevelViz.destColor = appCommDestColorInput.value;
            saveAppLevelViz();
            refreshAppCommunication();
        }

        function handleAppCommLabelSizeChange() {
            if (!appCommLabelSizeSlider) return;
            const raw = Number(appCommLabelSizeSlider.value);
            appLevelViz.labelScale = Number.isFinite(raw) ? raw / 100 : 1.2;
            if (appCommLabelSizeValue) appCommLabelSizeValue.textContent = `${Math.round(appLevelViz.labelScale * 100)}%`;
            saveAppLevelViz();
            refreshAppCommunication();
        }

        // Clear pending picks + select mode (used when the network is torn down / rebuilt).
        function resetAppCommSelectionState() {
            pendingAppCommSource = null;
            pendingAppCommDestination = null;
            appCommSelectedLinkKey = null;
            appCommSelectModeEnabled = false;
        }

        // Re-render the panel (inputs / result / readout / controls) from the current state.
        // Called after Render Topology and playground rebuilds so nothing stale lingers.
        function refreshAppCommPanel() {
            renderAppCommRequirementInputs();
            renderAppCommResult(null);
            renderAppCommLinkList(null);
            renderAppCommLinkDetail(null);
            refreshAppCommReadout();
            updateAppCommControls();
        }

        function initAppCommunication() {
            loadAppLevelViz();
            syncAppLevelVizInputs();
            updateAppCommControls();
            refreshAppCommReadout();
        }

        // ===== Validation engine =====
        // Resolve a requirement's comparison mapping: explicit fields win, else a name heuristic.
        function appRequirementMapping(def) {
            const vdefs = (typeof virtualLinkAttributeDefs === 'function') ? virtualLinkAttributeDefs() : [];
            const vids = new Set(vdefs.map(d => d.id));
            let metricId = def.compareMetric;
            let direction = def.direction;
            if (!metricId || !vids.has(metricId)) {
                const name = String(def.name || '').toLowerCase();
                const pick = (kw) => vdefs.find(d => String(d.name || '').toLowerCase().includes(kw) || String(d.id || '').includes(kw));
                let m = null;
                if (name.includes('bandwidth') || name.includes('throughput')) m = pick('bandwidth');
                else if (name.includes('latency') || name.includes('delay')) m = pick('latency');
                else if (name.includes('reliab')) m = pick('reliab');
                else if (name.includes('loss')) m = pick('loss');
                else if (name.includes('error')) m = pick('error');
                metricId = m ? m.id : null;
            }
            if (!direction) {
                const name = String(def.name || '').toLowerCase();
                if (name.includes('min') || name.includes('at least')) direction = 'atLeast';
                else if (name.includes('max') || name.includes('at most')) direction = 'atMost';
                else {
                    const mid = String(metricId || '');
                    direction = (mid.includes('latency') || mid.includes('loss') || mid.includes('error')) ? 'atMost' : 'atLeast';
                }
            }
            return metricId ? { metricId, direction } : null;
        }

        // The lower virtual links to validate against: the S–D link first, else all links
        // on the highest recursive plane (the one directly below the Application Level).
        function getLowerVirtualLinkCandidates(src, dst) {
            // Level mode: the service links are the top-band (appBand) LEVEL layers between machines src↔dst; their
            // attributes are R3 realization-composed (deriveLevelLayerAttributes), so the demand is validated
            // against the EXACT cables realizing each route. Parallel routes are separate candidates (any passes ⇒ pass).
            const lm = appCommLevelModel();
            if (lm) {
                const band = lm.appBand || lm.topBand;
                const machinesOf = (layer) => {
                    const a = lm.processes[layer.endA], b = lm.processes[layer.endB];
                    return a && b ? [Number(a.machineId), Number(b.machineId)] : null;
                };
                const bandLayers = Object.values(lm.layers || {}).filter(l => (l.band || 0) === band);
                const between = bandLayers.filter(l => { const m = machinesOf(l); return m && ((m[0] === Number(src) && m[1] === Number(dst)) || (m[0] === Number(dst) && m[1] === Number(src))); });
                const toCand = (l) => ({ key: l.id, attrs: (typeof deriveLevelLayerAttributes === 'function') ? deriveLevelLayerAttributes(l) : null });
                if (between.length) return { layer: band, candidates: between.map(toCand), scope: 'sd' };
                if (bandLayers.length) return { layer: band, candidates: bandLayers.map(toCand), scope: 'any' };
                return { layer: band, candidates: [], scope: 'none' };
            }
            const vlinks = baseTopology && baseTopology.attributes && baseTopology.attributes.virtualLinks;
            if (!vlinks) return { layer: null, candidates: [], scope: 'none' };
            const layers = Object.keys(vlinks).map(Number).filter(n => !Number.isNaN(n));
            if (!layers.length) return { layer: null, candidates: [], scope: 'none' };
            const layer = Math.max.apply(null, layers);
            const map = vlinks[layer] || {};
            const sdKey = (typeof pairKey === 'function') ? pairKey(src, dst) : `${Math.min(src, dst)}_${Math.max(src, dst)}`;
            if (map[sdKey]) return { layer, candidates: [{ key: sdKey, attrs: map[sdKey] }], scope: 'sd' };
            const all = Object.keys(map).map(k => ({ key: k, attrs: map[k] }));
            return { layer, candidates: all, scope: all.length ? 'any' : 'none' };
        }

        // Evaluate every requirement against one candidate virtual link.
        function evaluateOneCandidate(reqValues, candidateAttrs) {
            const defs = appRequirementDefs();
            const rows = [];
            let anyFail = false;
            defs.forEach(def => {
                const map = appRequirementMapping(def);
                const reqRaw = (reqValues && reqValues[def.id] !== undefined && reqValues[def.id] !== null && reqValues[def.id] !== '')
                    ? reqValues[def.id] : def.defaultValue;
                let status = 'skip';
                let reqVal = null;
                let linkVal = null;
                let metricName = map ? (vlinkMetricName(map.metricId) || map.metricId) : null;
                if (!map) {
                    status = 'skip';
                } else if (isUnassignedAttributeValue(reqRaw)) {
                    status = 'skip';
                } else {
                    const linkRec = candidateAttrs ? candidateAttrs[map.metricId] : null;
                    const linkRaw = linkRec ? linkRec.value : undefined;
                    if (!linkRec || isUnassignedAttributeValue(linkRaw)) {
                        status = 'skip';
                    } else {
                        reqVal = parseAttributeNumber(reqRaw, NaN);
                        linkVal = parseAttributeNumber(linkRaw, NaN);
                        if (!Number.isFinite(reqVal) || !Number.isFinite(linkVal)) {
                            status = 'skip';
                        } else {
                            const pass = map.direction === 'atMost' ? (linkVal <= reqVal) : (linkVal >= reqVal);
                            status = pass ? 'pass' : 'fail';
                            if (!pass) anyFail = true;
                        }
                    }
                }
                rows.push({ id: def.id, name: def.name, unit: def.unit, direction: map ? map.direction : null, metricName, reqVal, linkVal, status });
            });
            // Skip-as-don't-care: a link PASSES iff every *evaluable* (non-skip) requirement passes and there is
            // at least one evaluable requirement. Unmapped / unassigned / blank requirements are ignored, not
            // counted against the link. A link with zero evaluable requirements is NOT a pass.
            const passCount = rows.filter(r => r.status === 'pass').length;
            const failCount = rows.filter(r => r.status === 'fail').length;
            const evaluableCount = passCount + failCount;
            const allPass = evaluableCount > 0 && failCount === 0;
            return { rows, allPass, anyFail, passCount, failCount, evaluableCount };
        }

        function vlinkMetricName(metricId) {
            const vdefs = (typeof virtualLinkAttributeDefs === 'function') ? virtualLinkAttributeDefs() : [];
            const d = vdefs.find(x => x.id === metricId);
            return d ? d.name : metricId;
        }

        // Human label for one candidate (underlying) link, e.g. "Level 4 · Machine 0 – Machine 4".
        function appCommCandidateLabel(key) {
            const lm = (typeof appCommLevelModel === 'function') ? appCommLevelModel() : null;
            if (lm && lm.layers && lm.layers[key]) {
                const l = lm.layers[key];
                const a = lm.processes[l.endA], b = lm.processes[l.endB];
                const am = a ? a.machineId : '?', bm = b ? b.machineId : '?';
                return `Level ${l.band || lm.topBand} · Machine ${am} – Machine ${bm}`;
            }
            const parts = String(key).split('_');
            if (parts.length === 2) return `Link Machine ${parts[0]} – Machine ${parts[1]}`;
            return `Link ${key}`;
        }

        // Top-level evaluation for the current communication link. Verdict is counted over the underlying links:
        //   allpass  — EVERY candidate link meets all (evaluable) requirements
        //   somepass — SOME (≥1, not all) candidate links meet all requirements
        //   fail     — NO candidate link meets the requirements
        //   none     — there are no candidate links between the endpoints
        function computeAppCommEvaluation() {
            const comm = getAppCommunication();
            if (!comm || comm.source === undefined || comm.destination === undefined) {
                return { verdict: null, candidates: [], passingKeys: [], failingKeys: [], layer: null, repRows: [], scope: 'none' };
            }
            const reqValues = comm.requirements || {};
            const { layer, candidates, scope } = getLowerVirtualLinkCandidates(comm.source, comm.destination);
            // Only the DIRECT source→destination links (scope 'sd') are genuine "links between the two endpoints".
            // When scope is 'any'/'none' the endpoints aren't connected — show no link list (the connectivity
            // warning, #appCommMsg, already explains it) rather than listing every unrelated lower link.
            // Links the user ✕-removed are dropped from the kept set, so the verdict recomputes over what remains.
            // ALL sd candidates stay in the list (so a ✕-/−-excluded link is shown greyed, not dropped). Each is
            // tagged `excluded`; the verdict, counts, highlight and export use only the INCLUDED (kept) ones.
            const sdCandidates = (scope === 'sd') ? candidates : [];
            const allEvals = sdCandidates.map(c => Object.assign(
                { key: c.key, attrs: c.attrs, label: appCommCandidateLabel(c.key), excluded: appCommExcludedKeys.has(c.key) },
                evaluateOneCandidate(reqValues, c.attrs)
            ));
            const evals = allEvals.filter(e => !e.excluded);   // kept set
            const passing = evals.filter(e => e.allPass);
            const failing = evals.filter(e => !e.allPass);
            const anyEvaluable = evals.some(e => e.evaluableCount > 0);
            let verdict, noneReason = null;
            if (sdCandidates.length === 0) { verdict = 'none'; noneReason = 'nolinks'; }
            else if (evals.length === 0) { verdict = 'none'; noneReason = 'allexcluded'; }   // every link is excluded
            else if (!anyEvaluable) { verdict = 'none'; noneReason = 'noreq'; }              // links exist but no requirement is evaluable
            else if (passing.length === evals.length) verdict = 'allpass';
            else if (passing.length > 0) verdict = 'somepass';
            else verdict = 'fail';
            // Representative rows (kept for back-compat / summary): a passing candidate, else the one with most passes.
            let rep = passing[0];
            if (!rep && evals.length) {
                rep = evals.slice().sort((a, b) => b.passCount - a.passCount)[0];
            }
            return {
                verdict,
                noneReason,
                candidates: allEvals,   // ALL (incl. excluded, greyed in the list); verdict/keys/counts use the kept subset
                passingKeys: passing.map(e => e.key),
                failingKeys: failing.map(e => e.key),
                passCount: passing.length,
                total: evals.length,
                layer,
                repRows: rep ? rep.rows : [],
                scope
            };
        }

        // Overlay the candidate links: passing links green, failing links red. `emphasisKey` (optional) is the
        // link clicked in the list — drawn brighter/thicker so the user can spot it in the scene.
        const APP_COMM_PASS_COLOR = '#34d399';
        const APP_COMM_FAIL_COLOR = '#fb7185';
        function highlightAppCommLinks(evaluation, emphasisKey) {
            if (typeof appPlaneVisible !== 'undefined' && !appPlaneVisible) return;  // app-level highlight only while the Application Plane is shown (no double-highlight after Export to Slice)
            if (!evaluation || evaluation.layer === null || !currentRenderState) return;
            const passKeys = new Set(evaluation.passingKeys || []);
            const failKeys = new Set(evaluation.failingKeys || []);
            const colorFor = (key) => passKeys.has(key) ? APP_COMM_PASS_COLOR : (failKeys.has(key) ? APP_COMM_FAIL_COLOR : null);
            const addLine = (geom, color, emphasized) => {
                const mat = new THREE.LineBasicMaterial({ color: hexToThreeColor(color), transparent: true, opacity: emphasized ? 1 : 0.92 });
                const line = new THREE.Line(geom, mat);
                line.userData.appCommObject = true;
                return line;
            };
            // Level mode: keys are level-LAYER ids — clone the matching level-link lines, colored by verdict.
            if (appCommLevelActive()) {
                if (typeof levelModelGroup === 'undefined' || !levelModelGroup) return;
                const targets = [];
                levelModelGroup.traverse(obj => {
                    if (!obj.userData || obj.userData.inspectType !== 'levelLink' || !obj.visible || !obj.geometry) return;
                    if (colorFor(obj.userData.levelLayerId)) targets.push(obj);
                });
                targets.forEach(obj => {
                    const key = obj.userData.levelLayerId;
                    const color = colorFor(key);
                    obj.updateWorldMatrix(true, false);
                    const geom = obj.geometry.clone();
                    geom.applyMatrix4(obj.matrixWorld);          // bake world transform → overlay in scene at identity
                    const line = addLine(geom, color, emphasisKey && key === emphasisKey);
                    scene.add(line);
                    currentRenderState.appCommObjects = currentRenderState.appCommObjects || [];
                    currentRenderState.appCommObjects.push(line);
                });
                return;
            }
            const plane = evaluation.layer + 1;
            const list = currentRenderState.linkVisuals && currentRenderState.linkVisuals[plane];
            if (!list) return;
            list.forEach(item => {
                const obj = item && item.object;
                if (!obj || !obj.userData || !obj.geometry) return;
                const color = colorFor(obj.userData.linkKey);
                if (!color) return;
                const line = addLine(obj.geometry.clone ? obj.geometry.clone() : obj.geometry, color, emphasisKey && obj.userData.linkKey === emphasisKey);
                line.position.copy(obj.position);
                line.quaternion.copy(obj.quaternion);
                line.scale.copy(obj.scale);
                const parent = obj.parent || scene;
                parent.add(line);
                currentRenderState.appCommObjects = currentRenderState.appCommObjects || [];
                currentRenderState.appCommObjects.push(line);
            });
        }

        function renderAppCommResult(evaluation) {
            const el = document.getElementById('appCommResult');
            if (!el) return;
            const comm = getAppCommunication();
            if (!comm || !appLevelReady()) { el.innerHTML = ''; return; }
            evaluation = evaluation || computeAppCommEvaluation();
            const verdict = evaluation.verdict;
            const verdictClass = verdict === 'allpass' ? 'allpass' : verdict === 'somepass' ? 'somepass' : verdict === 'fail' ? 'fail' : 'unknown';
            const verdictText = verdict === 'allpass' ? 'ALL PASS' : verdict === 'somepass' ? 'SOME PASS' : verdict === 'fail' ? 'FAIL'
                : (evaluation.noneReason === 'noreq' ? 'NO REQUIREMENTS' : evaluation.noneReason === 'allexcluded' ? 'NO LINKS KEPT' : 'NO LINKS');
            let scopeNote;
            if (verdict === 'none') {
                scopeNote = evaluation.noneReason === 'noreq'
                    ? 'No requirements to evaluate — define a requirement (with a value) above.'
                    : evaluation.noneReason === 'allexcluded'
                        ? 'All underlying links are excluded — re-include one (+) to evaluate.'
                        : 'No underlying virtual links between these endpoints to check.';
            } else {
                scopeNote = `${evaluation.passCount} of ${evaluation.total} underlying link(s) meet all requirements.`;
                if (evaluation.scope === 'any') scopeNote += ' (No direct source → destination link; checked the lower virtual links.)';
            }
            el.innerHTML = `
                <div class="app-level-verdict ${verdictClass}">${verdictText}</div>
                <div class="app-level-readout">${escapeHtml(scopeNote)}</div>
            `;
        }

        // The links between the two endpoints, mirroring the Slicing panel's list. Passing links green, failing
        // links red; clicking one reveals its composed attributes + per-requirement comparison (and emphasizes it
        // in 3D).
        function renderAppCommLinkList(evaluation) {
            const el = document.getElementById('appCommLinkList');
            if (!el) return;
            const title = document.getElementById('appCommLinkListTitle');
            const comm = getAppCommunication();
            evaluation = evaluation || lastAppCommEvaluation;
            if (!comm || !appLevelReady() || !(evaluation && (evaluation.candidates || []).length)) {
                el.innerHTML = '';
                if (title) title.style.display = 'none';
                return;
            }
            if (title) title.style.display = '';
            el.innerHTML = evaluation.candidates.map(c => {
                const excl = !!c.excluded;
                const cls = (excl ? 'excluded' : (c.allPass ? 'pass' : 'fail'));
                const sel = (!excl && c.key === appCommSelectedLinkKey) ? ' selected' : '';
                const badge = `${c.passCount}/${c.evaluableCount} met`;
                const key = escapeHtml(String(c.key));
                // "−" excludes a link (kept in the list, greyed, not counted/highlighted/exported); "+" re-includes it.
                const toggleSym = excl ? '+' : '−';
                const toggleTitle = excl ? 'Include this link in the communication' : 'Exclude this link (kept in the list, greyed)';
                return `<div class="app-link-row ${cls}${sel}" data-link-key="${key}" role="button" tabindex="0" title="Click to see the attributes used to judge this link">` +
                    `<span class="app-link-label">${escapeHtml(c.label)}</span>` +
                    `<span class="app-link-badge">${badge}</span>` +
                    `<button class="app-link-remove" type="button" data-appcomm-toggle="${key}" title="${toggleTitle}" aria-label="${toggleTitle}">${toggleSym}</button></div>`;
            }).join('');
            el.querySelectorAll('.app-link-row').forEach(row => {
                const open = () => {
                    const k = row.getAttribute('data-link-key');
                    appCommSelectedLinkKey = (appCommSelectedLinkKey === k) ? null : k;
                    refreshAppCommunication();   // re-render list selection + detail + 3D emphasis
                };
                row.addEventListener('click', open);
                row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
            });
            el.querySelectorAll('[data-appcomm-toggle]').forEach(btn => {
                btn.addEventListener('click', (e) => {
                    e.preventDefault(); e.stopPropagation();
                    const k = btn.getAttribute('data-appcomm-toggle');
                    if (appCommExcludedKeys.has(k)) appCommExcludedKeys.delete(k);
                    else { appCommExcludedKeys.add(k); if (appCommSelectedLinkKey === k) appCommSelectedLinkKey = null; }
                    refreshAppCommunication();   // verdict + counts + highlight recompute over the kept links
                });
            });
        }

        // Detail for the link clicked in the list: the composed attribute values that decided its fate + the
        // per-requirement comparison chips.
        function renderAppCommLinkDetail(evaluation) {
            const el = document.getElementById('appCommLinkDetail');
            if (!el) return;
            evaluation = evaluation || lastAppCommEvaluation;
            const link = (evaluation && appCommSelectedLinkKey)
                ? (evaluation.candidates || []).find(c => c.key === appCommSelectedLinkKey) : null;
            if (!link) { el.innerHTML = ''; el.style.display = 'none'; return; }
            el.style.display = '';
            const statusClass = link.allPass ? 'pass' : 'fail';
            const statusText = link.allPass ? 'meets all requirements' : 'does not meet all requirements';
            const attrRows = Object.values(link.attrs || {}).map(rec => {
                const u = appCommDisplayUnit(rec.unit);
                return `<div class="app-link-attr"><span>${escapeHtml(rec.name)}</span><span>${appCommFormatAttrValue(rec)}${u ? ' ' + escapeHtml(u) : ''}</span></div>`;
            }).join('');
            const chips = (link.rows || []).map(buildReqChip).join('');
            el.innerHTML = `<div class="app-link-detail-head ${statusClass}">${escapeHtml(link.label)} — ${statusText}</div>` +
                `<div class="app-link-detail-attrs">${attrRows || '<div class="app-level-readout">No composed attributes.</div>'}</div>` +
                chips;
        }

        // One requirement comparison chip (shared by the per-link detail). Skips show as "not compared".
        function buildReqChip(r) {
            const op = r.direction === 'atMost' ? '≤' : '≥';
            let detail;
            if (r.status === 'skip') {
                detail = 'not compared';
            } else {
                const u = appCommDisplayUnit(r.unit);
                detail = `${formatNum(r.linkVal)} ${op} ${formatNum(r.reqVal)}${u ? ' ' + escapeHtml(u) : ''}`;
            }
            const sym = r.status === 'pass' ? '✓' : r.status === 'fail' ? '✗' : '—';
            return `<div class="app-level-chip ${r.status}"><span class="chip-name">${escapeHtml(r.name)}</span><span class="chip-detail">${detail}</span><span class="chip-status">${sym}</span></div>`;
        }

        // Probability values use a '0-1' / 'probability' unit internally; never show that label.
        function appCommDisplayUnit(unit) {
            const u = String(unit || '').toLowerCase();
            if (u === '0-1' || u === 'probability') return '';
            return unit || '';
        }

        function appCommFormatAttrValue(rec) {
            if (!rec || isUnassignedAttributeValue(rec.value)) return '—';
            const n = Number(rec.value);
            return Number.isFinite(n) ? formatNum(n) : String(rec.value);
        }

        function formatNum(v) {
            if (v === null || v === undefined || !Number.isFinite(v)) return '—';
            if (v !== 0 && (Math.abs(v) < 1e-3 || Math.abs(v) >= 1e6)) return v.toExponential(2);
            return (Math.round(v * 1000) / 1000).toString();
        }

        // Editable requirement values for the current communication link.
        function renderAppCommRequirementInputs() {
            const el = document.getElementById('appCommRequirementInputs');
            if (!el) return;
            const comm = getAppCommunication();
            if (!comm) {
                el.innerHTML = '<div class="app-level-readout">Create a communication link to set its requirement values.</div>';
                return;
            }
            comm.requirements = comm.requirements || {};
            const defs = appRequirementDefs();
            if (!defs.length) {
                el.innerHTML = '<div class="app-level-readout">No application requirements defined.</div>';
                return;
            }
            el.innerHTML = defs.map(def => {
                const val = (comm.requirements[def.id] !== undefined && comm.requirements[def.id] !== null)
                    ? comm.requirements[def.id] : (def.defaultValue ?? '');
                return `
                    <div class="app-level-req-row">
                        <span>${escapeHtml(def.name)}${def.unit ? ` <small>(${escapeHtml(def.unit)})</small>` : ''}</span>
                        <input type="text" class="app-comm-req-input" data-req-id="${escapeHtml(def.id)}" value="${escapeHtml(String(val))}">
                    </div>
                `;
            }).join('');
            el.querySelectorAll('.app-comm-req-input').forEach(inp => {
                inp.addEventListener('change', () => {
                    const c = getAppCommunication();
                    if (!c) return;
                    c.requirements = c.requirements || {};
                    c.requirements[inp.dataset.reqId] = inp.value;
                    refreshAppCommunication();
                });
            });
        }
