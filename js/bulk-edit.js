        // ============================================================================================
        // Bulk Edit — edit attribute values across a whole group of objects at once (+ scene multi-select,
        // copy-from-object, range/seed, bulk SLA targets, undo). EXTRACTED from interaction-inspection.js on
        // 2026-06-08 (B1 god-file split). PURE RELOCATION — behavior unchanged. Still global scope (no module
        // system): references shared globals that stay in interaction-inspection.js / elsewhere (createHaloFor,
        // pickInspectableObjectFromEvent, propagateMachineReliability, recomputeDerivedAttributesAfterManualEdit,
        // applyAttributeViewOverlay, editControlForAttribute, roundAttributeValueTyped, hideInspectionPanel,
        // inspectionPanel/Content, getEditTarget, computeMachineBudget, getLevelModel, setStatus, showConfirm,
        // updateCapacityInspectorButtonLabel, …) which resolve at call time. Loaded after interaction-inspection.js,
        // before main.js (main.js's animate loop calls pulseBulkCopySourceHalo at runtime).
        // ============================================================================================

        let bulkEditPanelOpen = false;   // Bulk Edit drawer is showing (vs. single-object edit / details)
        let bulkUndoSnapshot = null;     // prior values of the LAST applied bulk edit (single-step undo)
        let bulkValueMode = 'fixed';     // 'fixed' = one value for all · 'range' = per-object seeded value in [min,max]

        // Range-mode seed — persisted across sessions (its own localStorage key, like the topology/bridge seeds).
        const BULK_RANGE_SEED_KEY = 'rina-bulk-range-seed-v1';
        function loadBulkRangeSeed() {
            try { const n = parseInt(localStorage.getItem(BULK_RANGE_SEED_KEY), 10); return (Number.isFinite(n) && n > 0) ? n : 1; }
            catch (e) { return 1; }
        }
        // Persist the current #bulkRangeSeed value. Call this after ANY programmatic write to the field (the ↻ knob),
        // not just on user 'input', so a re-rolled seed is retained (avoids the silent programmatic-overwrite gap).
        function persistBulkRangeSeed() {
            const el = document.getElementById('bulkRangeSeed');
            if (el && typeof safeLocalSet === 'function') safeLocalSet(BULK_RANGE_SEED_KEY, String(el.value || ''));
        }
        let bulkSelectModeEnabled = false;       // shift/click-to-pick objects in the 3D scene for bulk edit
        let bulkCopyMode = false;                // "copy from object" source-pick mode (targets already chosen)
        let bulkCopySourceHalo = null;           // distinct (bigger/fainter) halo marking the copy SOURCE object
        let bulkCategoryHalos = [];              // preview halos for the objects a chosen CATEGORY would modify
        let bulkSelectScope = null;              // scope locked by the first pick (mixed scopes rejected)
        const bulkSelection = new Map();         // key → { object, descriptor, halo } for manually picked targets
        let lastBulkSlaPick = null;              // { key, levelLayerId, band } of the most recently picked SLA link
        const BULK_SELECTION_CAT = '__selection__';

        // The categories a user can bulk-edit. `derived:true` entries are shown but DISABLED — virtual /
        // level links are computed from the underlying physical links + process attributes, so editing them
        // directly would make the recursive explanations inconsistent (mirrors getEditTarget readOnly).
        const BULK_EDIT_CATEGORIES = [
            { id: 'physicalLinks', label: 'All physical links', scope: 'physicalLink', levelAware: false },
            { id: 'machines', label: 'All machines', scope: 'physicalNode', levelAware: false },
            { id: 'processes', label: 'In-/E-gress Processes', scope: 'higherPlaneNode', levelAware: true },
            { id: 'bridges', label: 'Bridge processes', scope: 'higherPlaneNode', levelAware: true },
            { id: 'appEndpoints', label: 'Application-endpoint processes', scope: 'higherPlaneNode', levelAware: true },
            { id: 'slaTargets', label: 'SLA targets (virtual links)', kind: 'sla', levelAware: true },
            { id: 'virtualLinks', label: 'Virtual / level link attributes', scope: 'virtualLink', derived: true,
              reason: 'Derived from the underlying physical links & process attributes — edit those (or set SLA targets above).' }
        ];

        function bulkCategoryById(id) {
            if (id === BULK_SELECTION_CAT) {
                // Synthetic category backed by the manual multi-select set (its scope = the picked scope).
                if (!bulkSelectScope || bulkSelection.size === 0) return null;
                return { id: BULK_SELECTION_CAT, label: `${bulkSelection.size} selected`, scope: bulkSelectScope,
                         kind: bulkSelectScope === 'sla' ? 'sla' : undefined, levelAware: false };
            }
            return BULK_EDIT_CATEGORIES.find(c => c.id === id) || null;
        }

        // Does a standalone level process render as an application-endpoint CUBE (vs an in-/e-gress port sphere)?
        // Mirrors the renderer's cube test (level-model.js renderLevelModelScene) so the "Application-endpoint
        // processes" and "In-/E-gress Processes" bulk categories are disjoint and match exactly what the user
        // sees in the scene: an endpoint cube = appMarked OR endpointCube OR role application/stray; everything
        // else standalone is an ingress/egress port. Bridge members are excluded by the callers.
        function bulkProcIsAppEndpoint(p) {
            if (!p) return false;
            const t = levelProcRoleToken(p);   // single source of truth → bulk + Process Type can't drift
            return t === 'application' || t === 'stray';
        }
        // Should this standalone process be enumerated for `catId` ('processes' = in-/e-gress, 'appEndpoints')?
        function bulkProcMatchesCategory(catId, p) {
            const isApp = bulkProcIsAppEndpoint(p);
            if (catId === 'appEndpoints') return isApp;
            if (catId === 'processes') return !isApp;     // In-/E-gress = everything standalone that isn't an endpoint
            return true;
        }

        // Is the recursive Level Model rendered (its processes/bridges are selectable & editable)? This is the
        // same gate getEditTarget/pickInspectableObjectFromEvent use for level processes — true in the
        // Playground once the physical plane is locked, and in the fully-unboxed closed view.
        function levelModelEditableForBulk() {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm || !lm.processes) return false;
            const hasProcs = Object.keys(lm.processes).length > 0;
            const rendered = (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel)
                && (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked);
            return !!(hasProcs && rendered);
        }

        // Which categories are offered right now. Machines + physical links are ALWAYS editable once a topology
        // is rendered (the Wire is inspectable in every state, Task J); level processes/bridges/app-endpoints
        // require the Level Model to be rendered. Derived categories are always listed (but disabled).
        function bulkCategoryAvailability(cat) {
            if (cat.derived) return { available: false, disabled: true, reason: cat.reason };
            if (cat.kind === 'sla') {
                // SLA classifies Level flows → available once the architecture is CLOSED (unboxable). Selecting it
                // auto-expands the view (see the category-change handler), so unboxing isn't required up front.
                const ready = (typeof levelUnboxActive === 'function' && levelUnboxActive())
                    || (typeof isSlaOverlayReady === 'function' && isSlaOverlayReady());
                const hasCats = (typeof getLinkCategories === 'function') && getLinkCategories().length > 0;
                return { available: ready && hasCats, disabled: !(ready && hasCats),
                         reason: !ready ? 'Build & close the architecture first (Initialize).' : (!hasCats ? 'Define an SLA category first.' : '') };
            }
            if (cat.id === 'machines' || cat.id === 'physicalLinks') {
                return { available: inspectionReady(), disabled: !inspectionReady() };
            }
            // processes / bridges / appEndpoints
            return { available: levelModelEditableForBulk(), disabled: !levelModelEditableForBulk(),
                     reason: levelModelEditableForBulk() ? '' : 'Lock the physical plane (Playground) or finish unboxing first.' };
        }

        // The Level Model bands that actually contain targets for a level-aware category (for the level picker).
        // SLA-targetable links (Level flows) in the rendered scene: levelLink (level model) or legacy
        // virtual/application links, deduped by their SLA ref. Wire physical links are excluded (A7).
        function enumerateSlaTargets(level) {
            const out = []; const seen = new Set();
            if (typeof networkGroup === 'undefined' || !networkGroup) return out;
            const matchBand = (b) => (level === undefined || level === null || level === 'all') ? true : Number(b) === Number(level);
            networkGroup.traverse(obj => {
                const m = obj.userData;
                if (!m || !obj.visible) return;
                if (!['levelLink', 'virtualLink', 'applicationLink'].includes(m.inspectType)) return;
                const band = (m.lmBand != null) ? m.lmBand : (m.dataLayer != null ? m.dataLayer : null);
                if (!matchBand(band)) return;
                const ref = (typeof slaLinkRef === 'function') ? slaLinkRef(m) : null;
                if (!ref || seen.has(ref)) return;
                seen.add(ref);
                out.push({ scope: 'sla', ref, band });
            });
            return out;
        }

        function bulkLevelsForCategory(catId) {
            if (catId === 'slaTargets') {
                // Collect EVERY band a Level-flow link appears at (no ref-dedup): SLA refs are realization-keyed and
                // can repeat across bands, so a deduped scan would silently drop a band (e.g. Level 2) from the list.
                const bands = new Set();
                if (typeof networkGroup !== 'undefined' && networkGroup) {
                    networkGroup.traverse(obj => {
                        const m = obj.userData;
                        if (!m || !obj.visible) return;
                        if (!['levelLink', 'virtualLink', 'applicationLink'].includes(m.inspectType)) return;
                        const b = (m.lmBand != null) ? m.lmBand : (m.dataLayer != null ? m.dataLayer : null);
                        if (b != null) bands.add(Number(b));
                    });
                }
                return [...bands].sort((a, b) => a - b);
            }
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm) return [];
            const bands = new Set();
            if (catId === 'bridges') {
                Object.values(lm.bridges || {}).forEach(b => { if (b && b.band != null) bands.add(Number(b.band)); });
            } else {
                Object.values(lm.processes || {}).forEach(p => {
                    if (!p || (p.marks && p.marks.bridgeGroupId)) return;          // merged into a bridge sphere
                    if (!bulkProcMatchesCategory(catId, p)) return;
                    if (p.band != null) bands.add(Number(p.band));
                });
            }
            return [...bands].sort((a, b) => a - b);
        }

        // Enumerate the actual target records for a category (+ optional level). Returns an array of
        // { scope, key, attrs, kind } descriptors. attrs is the live per-object attribute map that later
        // tasks will write into. `level` may be 'all' or a band number; ignored for non-level-aware categories.
        function enumerateBulkTargets(catId, level) {
            const data = baseTopology && baseTopology.attributes;
            const out = [];
            if (!data) return out;

            if (catId === BULK_SELECTION_CAT) {
                bulkSelection.forEach(entry => { if (entry && entry.descriptor) out.push(entry.descriptor); });
                return out;
            }
            if (catId === 'slaTargets') {
                return enumerateSlaTargets(level);
            }
            if (catId === 'physicalLinks') {
                Object.keys(data.physicalLinks || {}).forEach(k =>
                    out.push({ scope: 'physicalLink', key: k, attrs: data.physicalLinks[k] }));
                return out;
            }
            if (catId === 'machines') {
                Object.keys(data.physicalNodes || {}).forEach(k =>
                    out.push({ scope: 'physicalNode', key: k, attrs: data.physicalNodes[k], machineId: Number(k) }));
                return out;
            }

            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm) return out;
            if (typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);
            const matchBand = (b) => (level === undefined || level === null || level === 'all')
                ? true : Number(b) === Number(level);

            if (catId === 'bridges') {
                Object.values(lm.bridges || {}).forEach(br => {
                    if (!br || !matchBand(br.band)) return;
                    if (!br.attributes) br.attributes = {};
                    out.push({ scope: 'higherPlaneNode', kind: 'bridge', key: br.id, attrs: br.attributes, host: br, machineId: br.machineId });
                });
                return out;
            }
            // processes / appEndpoints: standalone processes (not merged into a bridge sphere).
            Object.values(lm.processes || {}).forEach(p => {
                if (!p || !matchBand(p.band)) return;
                if (p.marks && p.marks.bridgeGroupId) return;
                if (!bulkProcMatchesCategory(catId, p)) return;
                if (!p.attributes) p.attributes = {};
                out.push({ scope: 'higherPlaneNode', kind: 'process', key: p.id, attrs: p.attributes, host: p, machineId: p.machineId });
            });
            return out;
        }

        function updateBulkEditButtonLabel() {
            if (typeof bulkEditBtn === 'undefined' || !bulkEditBtn) return;
            const ready = (typeof inspectionReady === 'function') ? inspectionReady() : !!currentRenderState;
            if (!ready && bulkEditPanelOpen) { hideInspectionPanel(); }
            bulkEditBtn.disabled = !ready;
            bulkEditBtn.textContent = bulkEditPanelOpen ? 'Hide Bulk' : 'Bulk Edit';
            bulkEditBtn.title = ready
                ? (bulkEditPanelOpen ? 'Close the bulk-edit panel' : 'Bulk-edit attributes across a group of objects')
                : 'Open the Playground or finish unboxing first';
            bulkEditBtn.classList.toggle('edit-active', bulkEditPanelOpen);
        }

        // Read the current category/level selection from the rendered panel and refresh the affected-count
        // (and show/hide the level field). Read-only — never mutates any object.
        function refreshBulkEditPreview() {
            const catSel = document.getElementById('bulkCategorySelect');
            const levelField = document.getElementById('bulkLevelField');
            const levelSel = document.getElementById('bulkLevelSelect');
            const countBox = document.getElementById('bulkAffectedCount');
            if (!catSel || !countBox) return;
            const cat = bulkCategoryById(catSel.value);
            if (!cat) return;

            // Level field only for level-aware categories; repopulate its options for the chosen category.
            if (levelField) levelField.style.display = cat.levelAware ? '' : 'none';
            if (cat.levelAware && levelSel) {
                const prev = levelSel.value;
                const bands = bulkLevelsForCategory(cat.id);
                levelSel.innerHTML = `<option value="all">All levels</option>` +
                    bands.map(b => `<option value="${b}">Level ${b}</option>`).join('');
                levelSel.value = bands.map(String).includes(prev) || prev === 'all' ? prev : 'all';
            }

            const level = (cat.levelAware && levelSel) ? levelSel.value : null;
            const n = enumerateBulkTargets(cat.id, level).length;
            const scopeWord = cat.kind === 'sla' ? (n === 1 ? 'link' : 'links')
                : cat.scope === 'physicalLink' ? (n === 1 ? 'physical link' : 'physical links')
                : cat.scope === 'physicalNode' ? (n === 1 ? 'machine' : 'machines')
                : (n === 1 ? 'object' : 'objects');
            countBox.textContent = `Affects ${n} ${scopeWord}`;
            countBox.classList.toggle('bulk-empty', n === 0);
            updateBulkApplyButton();      // target count changed → re-evaluate whether Apply is allowed
            updateBulkSelectControls();   // category/target changed → re-evaluate Copy-from eligibility
            refreshCategoryHighlight();   // preview-highlight the objects this category would modify
        }

        // The editable attribute DEFINITIONS for a category's scope (same source single-edit uses). Role / plane
        // Read-only structural attributes (Process Type / Plane, and any derived) are EXCLUDED from the bulk
        // form: a bulk selection has no single type/plane to show (they vary per object) and they can't be
        // bulk-applied — showing them would only mislead. They change via the Playground structure, not editing.
        function bulkScopeAttributeRows(cat) {
            if (!cat || cat.derived || typeof getAttributeDefinitions !== 'function') return [];
            return getAttributeDefinitions()
                .filter(def => def.scope === cat.scope)
                .map(def => ({ def, attr: makeAttributeRecord(def, '', false) }))
                .filter(({ attr }) => !isReadOnlyEditAttribute(attr, { readOnly: false }));
        }

        // Render the "Values to apply" form for the current category into #bulkValuesSection. Each editable
        // attribute gets an include checkbox + a fixed-value control (reusing editControlForAttribute, so number/
        // probability/enum/boolean controls + their validation come for free). Read-only structural attrs
        // (role/plane/derived) are excluded entirely (see bulkScopeAttributeRows). Task 2: NO commit.
        // Is this attribute a numeric/probability type (eligible for "random in range")?
        function bulkAttrIsNumeric(attr) {
            const t = String(attr && attr.type || '').toLowerCase();
            return t.includes('number') || t.includes('probability') || t.includes('percentage');
        }

        function renderBulkValuesSection() {
            const host = document.getElementById('bulkValuesSection');
            const catSel = document.getElementById('bulkCategorySelect');
            if (!host || !catSel) return;
            const cat = bulkCategoryById(catSel.value);
            if (cat && cat.kind === 'sla') { renderBulkSlaForm(host); return; }
            const rows = bulkScopeAttributeRows(cat);
            if (!cat || cat.derived || rows.length === 0) {
                host.innerHTML = `<div class="attribute-edit-note">No bulk-editable attributes for this category.</div>`;
                return;
            }
            const rangeMode = bulkValueMode === 'range';
            const numericRows = rows.filter(r => bulkAttrIsNumeric(r.attr)).length;
            const rowsHtml = rows.map(({ def, attr }) => {
                const unitText = shouldShowAttributeUnit(attr) ? ` · ${escapeHtml(attr.unit)}` : '';
                const safeId = escapeHtml(def.id);
                const isProb = String(attr.type || '').toLowerCase().includes('probability');
                const step = isProb ? ' step="0.000001" min="0" max="1"' : ' step="any"';
                // In range mode, numeric/probability attrs get min/max inputs; enum/boolean keep their single control.
                const control = (rangeMode && bulkAttrIsNumeric(attr))
                    ? `<div class="bulk-range-inputs"><input type="number" class="bulk-range-min" data-range-for="${safeId}" placeholder="min"${step} disabled><span>–</span><input type="number" class="bulk-range-max" data-range-for="${safeId}" placeholder="max"${step} disabled></div>`
                    : editControlForAttribute(attr, false);
                return `
                    <div class="attribute-edit-row bulk-attr-row">
                        <div class="attribute-edit-label">
                            <label class="bulk-attr-toggle"><input type="checkbox" class="bulk-attr-include" data-include-for="${safeId}"><strong>${escapeHtml(displayAttributeName(attr))}</strong></label>
                            <small>${escapeHtml(attr.type || 'value')}${unitText} · editable</small>
                        </div>
                        ${control}
                    </div>`;
            }).join('');
            const modeRow = `
                <div class="bulk-mode-row">
                    <label data-tip="${TIP.bulkFixed}"><input type="radio" name="bulkValueMode" value="fixed" ${rangeMode ? '' : 'checked'}> Fixed value</label>
                    <label data-tip="${TIP.bulkRange}"><input type="radio" name="bulkValueMode" value="range" ${rangeMode ? 'checked' : ''} ${numericRows ? '' : 'disabled'}> Random in range</label>
                </div>
                <div class="bulk-seed-row" ${rangeMode ? '' : 'hidden'}>
                    <label class="bulk-seed-label" for="bulkRangeSeed" data-tip="${TIP.bulkSeed}">Seed</label>
                    <div class="bulk-seed-controls">
                        <input type="number" id="bulkRangeSeed" value="${loadBulkRangeSeed()}" min="1" max="999999999" step="1" data-tip="${TIP.bulkSeed}">
                        <button type="button" class="tiny-button seed-knob" id="bulkRangeSeedBtn" title="Re-roll the range seed" data-tip="${TIP.bulkSeedRoll}">↻</button>
                    </div>
                </div>`;
            host.innerHTML = `
                <div class="inspection-section-title">Values to apply</div>
                <div class="attribute-edit-note">Tick an attribute to include it, then ${rangeMode ? 'enter a min–max range — each object gets a seeded value in that range' : 'enter the value to apply to every targeted object'}. Unticked attributes are left unchanged.</div>
                ${modeRow}
                <div class="attribute-edit-form bulk-attr-form">${rowsHtml}</div>
                <div class="bulk-validation" id="bulkValidation"></div>
            `;

            // Mode radios → switch fixed/range (re-renders the value controls).
            host.querySelectorAll('input[name="bulkValueMode"]').forEach(r => r.addEventListener('change', () => {
                bulkValueMode = r.value; renderBulkValuesSection();
            }));
            const seedInput = document.getElementById('bulkRangeSeed');
            if (seedInput) seedInput.addEventListener('input', () => { persistBulkRangeSeed(); validateBulkForm(); });
            const seedBtn = document.getElementById('bulkRangeSeedBtn');
            if (seedBtn) seedBtn.addEventListener('click', () => {
                const el = document.getElementById('bulkRangeSeed');
                if (!el) return;
                el.value = Math.floor(1 + Math.random() * 999999999);   // programmatic write → persist explicitly
                persistBulkRangeSeed();
                validateBulkForm();
            });

            // Wire include checkboxes → enable/disable their value control(s) + revalidate.
            host.querySelectorAll('.bulk-attr-include').forEach(chk => {
                const id = chk.getAttribute('data-include-for');
                const ctrls = host.querySelectorAll(`[data-attr-id="${cssEscapeAttr(id)}"], [data-range-for="${cssEscapeAttr(id)}"]`);
                ctrls.forEach(c => { c.disabled = !chk.checked; });
                chk.addEventListener('change', () => {
                    ctrls.forEach(c => { c.disabled = !chk.checked; });
                    if (chk.checked && ctrls[0]) ctrls[0].focus();
                    validateBulkForm();
                });
            });
            host.querySelectorAll('.bulk-attr-form [data-attr-id], .bulk-attr-form [data-range-for]').forEach(inp => {
                inp.addEventListener('input', validateBulkForm);
                inp.addEventListener('change', validateBulkForm);
            });
            validateBulkForm();
        }

        // SLA targets form: one row per SLA category (include checkbox + target-band select). Reuses the
        // bulk-attr-row styling. Ticked categories' bands are applied to every matched link on Apply.
        function renderBulkSlaForm(host) {
            const cats = (typeof getLinkCategories === 'function') ? getLinkCategories() : [];
            if (!cats.length) {
                host.innerHTML = `<div class="attribute-edit-note">No SLA categories defined — add one in the Link Categories panel first.</div>`;
                return;
            }
            const rowsHtml = cats.map(c => {
                const safeId = escapeHtml(c.id);
                const bandOpts = ['<option value="">— choose band —</option>'].concat((c.bands || []).map(b => {
                    const range = (typeof bandRangeLabel === 'function') ? bandRangeLabel(c, b.name) : '';
                    return `<option value="${escapeHtml(b.name)}">${escapeHtml(b.name)}${range ? ` (${escapeHtml(range)})` : ''}</option>`;
                })).join('');
                return `
                    <div class="attribute-edit-row bulk-attr-row">
                        <div class="attribute-edit-label">
                            <label class="bulk-attr-toggle"><input type="checkbox" class="bulk-sla-include" data-sla-cat="${safeId}"><strong>${escapeHtml(c.name)}</strong></label>
                            <small>SLA target band</small>
                        </div>
                        <select class="bulk-sla-band" data-sla-band="${safeId}" disabled>${bandOpts}</select>
                    </div>`;
            }).join('');
            host.innerHTML = `
                <div class="inspection-section-title">SLA targets to apply</div>
                <div class="attribute-edit-note">Tick an SLA category and choose the target band to set on every matched link. Unticked categories are left unchanged.</div>
                <div class="attribute-edit-form bulk-attr-form">${rowsHtml}</div>
                <div class="bulk-validation" id="bulkValidation"></div>
            `;
            host.querySelectorAll('.bulk-sla-include').forEach(chk => {
                const id = chk.getAttribute('data-sla-cat');
                const band = host.querySelector(`.bulk-sla-band[data-sla-band="${cssEscapeAttr(id)}"]`);
                if (band) band.disabled = !chk.checked;
                chk.addEventListener('change', () => { if (band) band.disabled = !chk.checked; validateBulkForm(); });
            });
            host.querySelectorAll('.bulk-sla-band').forEach(sel => sel.addEventListener('change', validateBulkForm));
            validateBulkForm();
        }

        // CSS.escape fallback for attribute-id selectors (ids are simple kebab-case, but be safe).
        function cssEscapeAttr(s) {
            return String(s == null ? '' : s).replace(/["\\]/g, '\\$&');
        }

        // Validate the SLA-target form: each ticked category must have a band chosen. Returns {valid:[{catId,band}], errors}.
        function validateBulkSlaForm() {
            const host = document.getElementById('bulkValuesSection');
            const summary = document.getElementById('bulkValidation');
            const edits = []; const errors = [];
            if (host) host.querySelectorAll('.bulk-sla-include').forEach(chk => {
                const id = chk.getAttribute('data-sla-cat');
                const sel = host.querySelector(`.bulk-sla-band[data-sla-band="${cssEscapeAttr(id)}"]`);
                if (sel) sel.classList.remove('is-invalid');
                if (!chk.checked) return;
                const band = sel ? sel.value : '';
                if (!band) { if (sel) sel.classList.add('is-invalid'); errors.push(`${id}: choose a band`); return; }
                edits.push({ catId: id, band });
            });
            if (summary) {
                if (errors.length) {
                    summary.textContent = `⚠ ${errors.length} categor${errors.length === 1 ? 'y needs' : 'ies need'} a band chosen.`;
                    summary.classList.add('bulk-validation-error');
                } else {
                    const n = edits.length;
                    summary.textContent = n ? `${n} SLA target${n === 1 ? '' : 's'} ready to apply.` : 'Tick at least one SLA category to apply.';
                    summary.classList.remove('bulk-validation-error');
                }
            }
            const result = { valid: edits, errors };
            updateBulkApplyButton(result);
            return result;
        }

        // Validate the included bulk inputs. Returns the list of valid {attrId, value(rounded)} edits; flags
        // invalid ones in-place (red border + summary). Numbers must be finite; probabilities 0–1; an included
        // field can't be blank. No mutation of any topology object.
        function validateBulkForm() {
            const sel = currentBulkSelection();
            if (sel && sel.cat && sel.cat.kind === 'sla') return validateBulkSlaForm();
            const host = document.getElementById('bulkValuesSection');
            const summary = document.getElementById('bulkValidation');
            if (!host) return { valid: [], errors: ['no-form'] };
            const edits = [];
            const errors = [];
            host.querySelectorAll('.bulk-attr-include').forEach(chk => {
                const id = chk.getAttribute('data-include-for');
                if (!chk.checked) {
                    host.querySelectorAll(`[data-attr-id="${cssEscapeAttr(id)}"], [data-range-for="${cssEscapeAttr(id)}"]`).forEach(c => c.classList.remove('is-invalid'));
                    return;
                }
                // The attribute def gives type/unit so the shared validator can enforce %≤100 and integer cores too.
                const def = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions().find(d => d.id === id) : null;
                const rmin = host.querySelector(`.bulk-range-min[data-range-for="${cssEscapeAttr(id)}"]`);
                const rmax = host.querySelector(`.bulk-range-max[data-range-for="${cssEscapeAttr(id)}"]`);
                if (rmin && rmax) {
                    // Range row (numeric/probability): need a valid min ≤ max (probabilities within 0–1).
                    rmin.classList.remove('is-invalid'); rmax.classList.remove('is-invalid');
                    const lo = Number(rmin.value), hi = Number(rmax.value);
                    const isProb = rmin.getAttribute('max') === '1' && rmin.getAttribute('min') === '0';
                    let bad = false;
                    if (rmin.value === '' || !Number.isFinite(lo)) { rmin.classList.add('is-invalid'); bad = true; }
                    if (rmax.value === '' || !Number.isFinite(hi)) { rmax.classList.add('is-invalid'); bad = true; }
                    if (!bad && lo > hi) { rmin.classList.add('is-invalid'); rmax.classList.add('is-invalid'); errors.push(`${id}: min must be ≤ max`); return; }
                    if (!bad && isProb && (lo < 0 || hi > 1)) { rmin.classList.add('is-invalid'); rmax.classList.add('is-invalid'); errors.push(`${id}: probability must be 0–1`); return; }
                    // Shared rules for the bounds too (percentage 0–100, cores integer ≥1, etc.).
                    if (!bad && def && typeof validateAttributeValue === 'function') {
                        const vlo = validateAttributeValue(rmin.value, def), vhi = validateAttributeValue(rmax.value, def);
                        if (!vlo.ok || !vhi.ok) { rmin.classList.add('is-invalid'); rmax.classList.add('is-invalid'); errors.push(`${id}: ${vlo.ok ? vhi.message : vlo.message}`); return; }
                    }
                    if (bad) { errors.push(`${id}: enter min and max`); return; }
                    edits.push({ attrId: id, mode: 'range', min: lo, max: hi, isProb });
                    return;
                }
                const input = host.querySelector(`[data-attr-id="${cssEscapeAttr(id)}"]`);
                if (!input) return;
                input.classList.remove('is-invalid');
                const typeLc = String(input.getAttribute('type') === 'number' ? 'number' : (input.tagName === 'SELECT' ? 'enum' : 'text')).toLowerCase();
                const raw = input.value;
                if (raw === '' || raw === null) {
                    input.classList.add('is-invalid'); errors.push(`${id}: enter a value`); return;
                }
                if (typeLc === 'number') {
                    if (def && typeof validateAttributeValue === 'function') {
                        const verdict = validateAttributeValue(raw, def);
                        if (!verdict.ok) { input.classList.add('is-invalid'); errors.push(`${id}: ${verdict.message}`); return; }
                        edits.push({ attrId: id, mode: 'fixed', value: verdict.normalized, isProb: String(def.type || '').toLowerCase().includes('probability') });
                        return;
                    }
                    const num = Number(raw);
                    if (!Number.isFinite(num)) { input.classList.add('is-invalid'); errors.push(`${id}: not a number`); return; }
                    const isProb = input.getAttribute('max') === '1' && input.getAttribute('min') === '0';
                    if (isProb && (num < 0 || num > 1)) { input.classList.add('is-invalid'); errors.push(`${id}: probability must be 0–1`); return; }
                    edits.push({ attrId: id, mode: 'fixed', value: num, isProb });
                } else {
                    edits.push({ attrId: id, mode: 'fixed', value: raw });
                }
            });
            if (summary) {
                if (errors.length) {
                    summary.textContent = `⚠ ${errors.length} field${errors.length === 1 ? '' : 's'} need attention: ${errors.join('; ')}`;
                    summary.classList.add('bulk-validation-error');
                } else {
                    const n = edits.length;
                    summary.textContent = n ? `${n} attribute${n === 1 ? '' : 's'} ready to apply.` : 'Tick at least one attribute to apply.';
                    summary.classList.remove('bulk-validation-error');
                }
            }
            const result = { valid: edits, errors };
            updateBulkApplyButton(result);   // enable Apply only when there's something valid to apply
            return result;
        }

        function openBulkEditPanel() {
            if (!inspectionReady()) { setStatus('Open the Playground or finish unboxing first.', false); return; }
            if (!inspectionPanel) return;
            // Bulk edit owns the drawer — turn off the click-to-edit/inspect modes so a stray scene click
            // doesn't replace this panel with a single-object form.
            if (typeof setEditAttributesMode === 'function' && typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled) setEditAttributesMode(false);
            if (typeof setDetailsMode === 'function' && typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) setDetailsMode(false);
            currentAttributeEditTarget = null;

            const options = BULK_EDIT_CATEGORIES.map(cat => {
                const a = bulkCategoryAvailability(cat);
                const label = cat.label + (cat.derived ? ' (derived — read-only)' : (a.disabled ? ' (unavailable here)' : ''));
                return `<option value="${escapeHtml(cat.id)}" ${a.disabled ? 'disabled' : ''}>${escapeHtml(label)}</option>`;
            }).join('');

            inspectionTitle.textContent = 'Bulk Edit Attributes';
            inspectionMeta.textContent = 'Apply attribute values to a whole group of objects at once.';
            inspectionContent.innerHTML = `
                <div class="inspection-section-title">Choose targets</div>
                <div class="attribute-edit-note">Pick a category (and level, where relevant), or click <strong>Pick in scene</strong> to select individual objects in the 3D view. Then tick the attributes to change and enter their values. Derived/read-only values can't be bulk-edited.</div>
                <div class="bulk-select-row">
                    <button class="mini-action" id="bulkPickBtn" type="button">Pick in scene</button>
                    <button class="mini-action" id="bulkClearSelBtn" type="button" disabled>Clear selection</button>
                    <button class="mini-action" id="bulkRealizationBtn" type="button" disabled title="Also select the lower-level virtual links that realize the LAST-selected higher-level link">+ realizing links</button>
                    <button class="mini-action" id="bulkCopyPeerBtn" type="button" disabled title="Select targets first, then click this and pick a source object to copy its values onto the targets">Copy from object</button>
                </div>
                <div class="attribute-edit-form">
                    <div class="attribute-edit-row">
                        <div class="attribute-edit-label"><strong>Target category</strong><small>which group to edit</small></div>
                        <select id="bulkCategorySelect">${options}</select>
                    </div>
                    <div class="attribute-edit-row" id="bulkLevelField" style="display:none;">
                        <div class="attribute-edit-label"><strong>Level</strong><small>restrict to one band</small></div>
                        <select id="bulkLevelSelect"><option value="all">All levels</option></select>
                    </div>
                </div>
                <div class="bulk-affected" id="bulkAffectedCount">Affects 0 objects</div>
                <div id="bulkValuesSection"></div>
                <div class="attribute-edit-actions">
                    <button class="mini-action mini-primary" id="bulkApplyBtn" type="button" disabled>Apply to all</button>
                    <button class="mini-action" id="bulkUndoBtn" type="button" disabled>Undo last</button>
                    <button class="mini-action" id="bulkCloseBtn" type="button">Close</button>
                </div>
                <div class="bulk-apply-result" id="bulkApplyResult" hidden></div>
            `;

            const catSel = document.getElementById('bulkCategorySelect');
            const levelSel = document.getElementById('bulkLevelSelect');
            const closeBtn = document.getElementById('bulkCloseBtn');
            const applyBtn = document.getElementById('bulkApplyBtn');
            const undoBtn = document.getElementById('bulkUndoBtn');
            const pickBtn = document.getElementById('bulkPickBtn');
            const clearSelBtn = document.getElementById('bulkClearSelBtn');
            if (applyBtn) applyBtn.addEventListener('click', applyBulkEdit);
            if (undoBtn) undoBtn.addEventListener('click', undoBulkEdit);
            if (pickBtn) pickBtn.addEventListener('click', () => setBulkSelectMode(!bulkSelectModeEnabled));
            if (clearSelBtn) clearSelBtn.addEventListener('click', () => { clearBulkSelection(); onBulkSelectionChanged(); });
            const realizationBtn = document.getElementById('bulkRealizationBtn');
            if (realizationBtn) realizationBtn.addEventListener('click', addRealizationLinksToSelection);
            const copyPeerBtn = document.getElementById('bulkCopyPeerBtn');
            if (copyPeerBtn) copyPeerBtn.addEventListener('click', () => { if (bulkCopyMode) exitBulkCopyMode(); else enterBulkCopyMode(); });
            // Default to the first ENABLED category so the preview is meaningful on open.
            if (catSel) {
                const firstEnabled = BULK_EDIT_CATEGORIES.find(c => !bulkCategoryAvailability(c).disabled);
                if (firstEnabled) catSel.value = firstEnabled.id;
                catSel.addEventListener('change', () => {
                    const c = bulkCategoryById(catSel.value);
                    // Selecting a level-dependent category (processes/bridges/app-endpoints/SLA) reveals the expanded
                    // (unboxed) architecture instantly — no animation, like the Playground — so its objects are visible
                    // to preview-highlight and target. (Machines/physical links live on the always-visible Wire.)
                    if (c && (c.levelAware || c.kind === 'sla') && typeof levelUnboxActive === 'function' && levelUnboxActive()
                        && typeof currentUnboxProgress !== 'undefined' && currentUnboxProgress < 0.999
                        && typeof setUnboxProgress === 'function') {
                        setUnboxProgress(1, true);
                    }
                    clearBulkApplyResult(); renderBulkValuesSection(); refreshBulkEditPreview();
                });
            }
            if (levelSel) levelSel.addEventListener('change', refreshBulkEditPreview);
            if (closeBtn) closeBtn.addEventListener('click', hideInspectionPanel);
            renderBulkValuesSection();

            bulkEditPanelOpen = true;
            capacityInspectorOpen = false;   // the two share the drawer
            inspectionPanel.classList.remove('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'false');
            if (bulkSelection.size > 0) onBulkSelectionChanged();   // restore a live scene-selection into the reopened panel
            refreshBulkEditPreview();
            updateBulkUndoButton();   // restore Undo visibility if a prior bulk edit is still undoable
            updateBulkSelectControls();
            updateBulkEditButtonLabel();
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();   // drop the (now-closed) Inspector highlight
            setStatus('Bulk Edit: choose a category, or Pick in scene to select objects.');
        }

        function toggleBulkEditPanel() {
            if (bulkEditPanelOpen) { hideInspectionPanel(); return; }
            openBulkEditPanel();
        }


        // In-panel apply result line (so feedback — incl. the budget warning — is visible right where the user
        // is working, not only in the far-away configurator status line).
        function showBulkApplyResult(message, isWarn) {
            const el = document.getElementById('bulkApplyResult');
            if (!el) return;
            el.textContent = message;
            el.hidden = false;
            el.classList.toggle('bulk-apply-warn', !!isWarn);
        }
        function clearBulkApplyResult() {
            const el = document.getElementById('bulkApplyResult');
            if (el) { el.hidden = true; el.textContent = ''; el.classList.remove('bulk-apply-warn'); }
        }

        // Update the category <select> option enabled-states + labels in place (selection & typed values kept).
        function syncBulkCategoryOptions() {
            const catSel = document.getElementById('bulkCategorySelect');
            if (!catSel) return;
            BULK_EDIT_CATEGORIES.forEach(cat => {
                const opt = catSel.querySelector(`option[value="${cssEscapeAttr(cat.id)}"]`);
                if (!opt) return;
                const a = bulkCategoryAvailability(cat);
                opt.disabled = a.disabled;
                opt.textContent = cat.label + (cat.derived ? ' (derived — read-only)' : (a.disabled ? ' (unavailable here)' : ''));
            });
        }

        // Keep an OPEN bulk panel live after the architecture changes (e.g. Initialize builds the level model →
        // the Processes/Bridges/App-endpoint categories must become selectable, and the affected-count refreshed).
        // Called from updateLevelModelControls() (the universal post-structural-change hook). Only the dropdown +
        // count are refreshed — the current selection and any typed "Values to apply" are preserved; if the page
        // is no longer inspect-ready the panel closes.
        function refreshBulkEditPanelIfOpen() {
            // A structural change (build/lock/close/render) makes the last bulk edit's undo snapshot AND any manual
            // scene-selection stale — their level-model host/mesh references may have been rebuilt — so drop both.
            invalidateBulkUndo();
            const hadSelection = bulkSelection.size > 0;
            clearBulkSelection();
            if (!bulkEditPanelOpen) return;
            if (!inspectionReady()) { hideInspectionPanel(); return; }
            if (hadSelection) onBulkSelectionChanged();   // remove the now-stale "Selected in scene" option + reset
            syncBulkCategoryOptions();
            refreshBulkEditPreview();
        }


        // ---- Task 5: manual multi-select picking in the 3D scene -------------------------------------------------
        // A "Pick in scene" toggle lets the user click compatible-scope objects; each pick is haloed and added to
        // `bulkSelection`, which surfaces as a synthetic "Selected in scene (N)" category feeding the SAME form /
        // apply / undo pipeline. Mixed scopes are rejected (the first pick locks the scope).

        // Build a bulk target descriptor + unique selection key from a picked object's userData (null if the object
        // is derived/read-only, i.e. not bulk-editable). Mirrors enumerateBulkTargets' per-object shape.
        function bulkTargetFromMeta(meta) {
            const data = baseTopology && baseTopology.attributes;
            if (!meta || !data) return null;
            if (meta.inspectType === 'machine') {
                const k = meta.nodeId;
                if (!data.physicalNodes || !data.physicalNodes[k]) return null;
                return { scope: 'physicalNode', key: 'm:' + k, attrs: data.physicalNodes[k], machineId: Number(k) };
            }
            if (meta.inspectType === 'physicalLink') {
                const lk = physicalLaneAttrKey(meta.linkKey, meta.laneIndex);
                if (!data.physicalLinks || !data.physicalLinks[lk]) return null;
                return { scope: 'physicalLink', key: 'pl:' + lk, attrs: data.physicalLinks[lk] };
            }
            if (meta.inspectType === 'levelProcess' && typeof getLevelModel === 'function') {
                const lm = getLevelModel();
                if (!lm) return null;
                if (typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);
                const id = meta.levelProcId;
                const host = (lm.bridges && lm.bridges[id]) || (lm.processes && lm.processes[id]);
                if (!host) return null;
                if (!host.attributes) host.attributes = {};
                return { scope: 'higherPlaneNode', key: 'lp:' + id, attrs: host.attributes, host, machineId: host.machineId };
            }
            // Virtual / level / application links: their ATTRIBUTES are derived, but their SLA TARGETS are editable
            // → selectable into an 'sla'-scope bulk selection. The selection KEY is the link's VISUAL identity (its
            // layer), NOT its SLA ref — because a 'lift' chain shares one ref across bands, but the user selects each
            // band's link independently. The ref is carried for the actual target write (deduped at apply time).
            if (['levelLink', 'virtualLink', 'applicationLink'].includes(meta.inspectType)) {
                const ref = (typeof slaLinkRef === 'function') ? slaLinkRef(meta) : null;
                if (!ref) return null;
                const band = (meta.lmBand != null) ? meta.lmBand : (meta.dataLayer != null ? meta.dataLayer : null);
                const vid = (meta.levelLayerId != null) ? ('L' + meta.levelLayerId)
                    : (meta.inspectType === 'applicationLink' ? ('app:' + meta.linkKey) : ('v' + meta.dataLayer + '_' + meta.linkKey));
                return { scope: 'sla', key: 'sla:' + vid, ref, band, levelLayerId: meta.levelLayerId };
            }
            return null;
        }

        function scopeWordFor(scope, n) {
            if (scope === 'physicalLink') return n === 1 ? 'physical link' : 'physical links';
            if (scope === 'physicalNode') return n === 1 ? 'machine' : 'machines';
            if (scope === 'sla') return n === 1 ? 'link' : 'links';
            return n === 1 ? 'process' : 'processes';
        }

        function clearBulkSelection() {
            clearBulkCopySourceHalo();
            if (bulkSelection.size === 0 && !bulkSelectScope) return;
            bulkSelection.forEach(entry => {
                const h = entry && entry.halo;
                if (h) { if (h.parent) h.parent.remove(h); if (h.geometry && h.geometry.dispose) h.geometry.dispose(); if (h.material && h.material.dispose) h.material.dispose(); }
            });
            bulkSelection.clear();
            bulkSelectScope = null;
            lastBulkSlaPick = null;
            bulkCopyMode = false;
            clearBulkCopySourceHalo();
        }

        // Pointer-dispatch handler (runs only while "Pick in scene" is on). Toggles the clicked object in/out of the
        // selection. Returns true when it consumed the click.
        function handleBulkSelectClick(event) {
            if (!bulkSelectModeEnabled) return false;
            const picked = pickInspectableObjectFromEvent(event);
            if (!picked) return false;   // empty space → let orbit/controls handle it
            event.preventDefault(); event.stopPropagation();
            const desc = bulkTargetFromMeta(picked.meta);
            if (!desc) { setStatus('That object can\'t be bulk-edited — pick machines, physical links, processes, or virtual links.', false); return true; }
            const key = desc.key;
            if (bulkSelection.has(key)) {
                const entry = bulkSelection.get(key);
                if (entry.halo) { if (entry.halo.parent) entry.halo.parent.remove(entry.halo); if (entry.halo.geometry) entry.halo.geometry.dispose(); if (entry.halo.material) entry.halo.material.dispose(); }
                bulkSelection.delete(key);
                if (lastBulkSlaPick && lastBulkSlaPick.key === key) lastBulkSlaPick = null;   // last pick was just removed
                if (bulkSelection.size === 0) bulkSelectScope = null;
            } else {
                if (bulkSelectScope && desc.scope !== bulkSelectScope) {
                    setStatus(`Selection is locked to ${scopeWordFor(bulkSelectScope, 2)} — clear it to pick a different type.`, false);
                    return true;
                }
                bulkSelectScope = desc.scope;
                const halo = createHaloFor(picked.object);
                bulkSelection.set(key, { object: picked.object, descriptor: desc, halo });
                // Track the most recently picked SLA link so "+ realizing links" acts on IT only.
                lastBulkSlaPick = (desc.scope === 'sla') ? { key, levelLayerId: desc.levelLayerId, band: desc.band } : null;
            }
            onBulkSelectionChanged();
            return true;
        }

        // Reflect the current selection in the panel: ensure the synthetic category exists + is selected, refresh
        // the form/count, and update the Pick/Clear controls + status.
        function onBulkSelectionChanged() {
            const catSel = document.getElementById('bulkCategorySelect');
            if (catSel) {
                let opt = catSel.querySelector(`option[value="${BULK_SELECTION_CAT}"]`);
                if (bulkSelection.size > 0) {
                    const label = `Selected in scene (${bulkSelection.size} ${scopeWordFor(bulkSelectScope, bulkSelection.size)})`;
                    if (!opt) { opt = document.createElement('option'); opt.value = BULK_SELECTION_CAT; catSel.insertBefore(opt, catSel.firstChild); }
                    opt.textContent = label;
                    catSel.value = BULK_SELECTION_CAT;   // selection drives the form while it's non-empty
                } else if (opt) {
                    opt.remove();
                    const firstEnabled = BULK_EDIT_CATEGORIES.find(c => !bulkCategoryAvailability(c).disabled);
                    if (firstEnabled) catSel.value = firstEnabled.id;
                }
            }
            renderBulkValuesSection();
            refreshBulkEditPreview();
            updateBulkSelectControls();
            if (bulkSelection.size > 0) setStatus(`Selected ${bulkSelection.size} ${scopeWordFor(bulkSelectScope, bulkSelection.size)}. Enter values and Apply, or keep picking.`);
        }

        function setBulkSelectMode(on) {
            bulkSelectModeEnabled = !!on && inspectionReady();
            if (bulkSelectModeEnabled) {
                // Bulk picking owns scene clicks — turn off the other click modes.
                if (typeof setEditAttributesMode === 'function' && typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled) setEditAttributesMode(false);
                if (typeof setDetailsMode === 'function' && typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) setDetailsMode(false);
                // Reveal the expanded (unboxed) architecture instantly — no animation — so level processes/links are
                // pickable (they're only selectable when unboxed), just like opening the Playground.
                if (typeof levelUnboxActive === 'function' && levelUnboxActive() && typeof currentUnboxProgress !== 'undefined'
                    && currentUnboxProgress < 0.999 && typeof setUnboxProgress === 'function') {
                    setUnboxProgress(1, true);
                }
                setStatus('Pick in scene: click machines, physical links, processes, or virtual links to select; click again to deselect.');
            }
            updateBulkSelectControls();
            refreshCategoryHighlight();   // clear category preview while picking; restore it when picking ends with no selection
        }

        // True when the MOST RECENTLY PICKED SLA link is above Level 1 (so it has realizing lower-level links and is
        // still in the selection). "+ realizing links" acts on that last pick only.
        function lastPickIsHigherLink() {
            return !!(lastBulkSlaPick && lastBulkSlaPick.levelLayerId != null && Number(lastBulkSlaPick.band) > 1
                && bulkSelection.has(lastBulkSlaPick.key));
        }

        // Add the lower-level virtual links that REALIZE the LAST-picked higher-level link (R3 realization tree, all
        // lower bands) to the selection. Acts on the last pick only — pick another higher link to realize it too;
        // results accumulate (this only ever adds). Reuses the same halo/selection machinery as picking.
        function addRealizationLinksToSelection() {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm || typeof levelLayerRealizationTree !== 'function' || !lastPickIsHigherLink()) return;
            const wantLayerIds = new Set();
            const layer = lm.layers && lm.layers[lastBulkSlaPick.levelLayerId];
            if (layer) {
                const tree = levelLayerRealizationTree(layer);
                Object.values((tree && tree.perBand) || {}).forEach(ids => (ids || []).forEach(id => wantLayerIds.add(id)));
            }
            if (wantLayerIds.size === 0) { setStatus('No lower-level realizing links found for the last-selected link.', false); return; }
            let added = 0;
            if (typeof networkGroup !== 'undefined' && networkGroup) {
                networkGroup.traverse(obj => {
                    const m = obj.userData;
                    if (!m || !obj.visible || m.inspectType !== 'levelLink') return;
                    if (!wantLayerIds.has(m.levelLayerId)) return;
                    const desc = bulkTargetFromMeta(m);
                    if (!desc || bulkSelection.has(desc.key)) return;
                    bulkSelection.set(desc.key, { object: obj, descriptor: desc, halo: createHaloFor(obj) });
                    added++;
                });
            }
            onBulkSelectionChanged();
            setStatus(added ? `Added ${added} realizing link${added === 1 ? '' : 's'} to the selection.` : 'Realizing links are already in the selection.');
        }

        // ---- Copy from object (inverted flow) -----------------------------------------------------------------
        // The user first chooses the TARGETS (a scene multi-selection OR a writable category/level), then clicks
        // "Copy from object" to enter source-pick mode and clicks one SOURCE object; the source's editable values
        // pre-fill the form (targets unchanged), ready to Apply.

        // The scope of the current bulk TARGET (selection if any, else the chosen category). 'sla' for virtual-link
        // SLA targets; null if not copy-able (e.g. a derived/disabled category).
        function currentTargetScope() {
            if (bulkSelection.size > 0) return bulkSelectScope;
            const catSel = document.getElementById('bulkCategorySelect');
            const cat = catSel ? bulkCategoryById(catSel.value) : null;
            if (!cat || cat.derived) return null;
            if (cat.kind === 'sla') return 'sla';
            return cat.scope || null;
        }
        function bulkCopyEligible() {
            const sc = currentTargetScope();
            return sc === 'physicalNode' || sc === 'physicalLink' || sc === 'higherPlaneNode' || sc === 'sla';
        }

        // The VISIBLE scene objects a category (+level) would modify — used to preview-highlight them. Mirrors the
        // classification in enumerateBulkTargets but returns the THREE objects so we can halo them.
        function categorySceneObjects(catId, level) {
            const out = [];
            if (typeof networkGroup === 'undefined' || !networkGroup) return out;
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const matchBand = (b) => (level === undefined || level === null || level === 'all') ? true : Number(b) === Number(level);
            networkGroup.traverse(obj => {
                const m = obj.userData;
                if (!m || !obj.visible || !m.inspectable || m.selectionHighlight) return;
                if (catId === 'physicalLinks') { if (m.inspectType === 'physicalLink') out.push(obj); return; }
                if (catId === 'machines') { if (m.inspectType === 'machine') out.push(obj); return; }
                if (catId === 'slaTargets') {
                    if (['levelLink', 'virtualLink', 'applicationLink'].includes(m.inspectType)) {
                        const band = (m.lmBand != null) ? m.lmBand : (m.dataLayer != null ? m.dataLayer : null);
                        if (matchBand(band)) out.push(obj);
                    }
                    return;
                }
                // processes / bridges / appEndpoints → levelProcess scene objects, classified via the level model
                if (m.inspectType === 'levelProcess' && lm) {
                    const id = m.levelProcId;
                    const br = lm.bridges && lm.bridges[id];
                    const p = lm.processes && lm.processes[id];
                    if (catId === 'bridges') { if (br && matchBand(br.band)) out.push(obj); return; }
                    if (p) {
                        if (p.marks && p.marks.bridgeGroupId) return;
                        if (!matchBand(p.band)) return;
                        if (!bulkProcMatchesCategory(catId, p)) return;
                        out.push(obj);
                    }
                }
            });
            return out;
        }

        function clearBulkCategoryHalos() {
            bulkCategoryHalos.forEach(h => { if (h.parent) h.parent.remove(h); if (h.geometry && h.geometry.dispose) h.geometry.dispose(); if (h.material && h.material.dispose) h.material.dispose(); });
            bulkCategoryHalos = [];
        }

        // Preview-highlight the objects the CURRENT category (+level) would modify — only in plain category mode
        // (not while manually multi-selecting, copy-picking, or with a multi-selection active).
        function refreshCategoryHighlight() {
            clearBulkCategoryHalos();
            if (!bulkEditPanelOpen || bulkSelectModeEnabled || bulkCopyMode || bulkSelection.size > 0) return;
            const catSel = document.getElementById('bulkCategorySelect');
            const cat = catSel ? bulkCategoryById(catSel.value) : null;
            if (!cat || cat.derived || cat.id === BULK_SELECTION_CAT) return;
            const level = cat.levelAware ? (document.getElementById('bulkLevelSelect') || {}).value : null;
            categorySceneObjects(cat.id, level).forEach(o => { const h = createHaloFor(o); if (h) bulkCategoryHalos.push(h); });
        }

        function clearBulkCopySourceHalo() {
            const h = bulkCopySourceHalo;
            if (h) { if (h.parent) h.parent.remove(h); if (h.geometry && h.geometry.dispose) h.geometry.dispose(); if (h.material && h.material.dispose) h.material.dispose(); }
            bulkCopySourceHalo = null;
        }

        // Per-frame pulse for the copy-SOURCE halo (called from the main animation loop). Oscillates its opacity
        // (and a gentle scale on mesh halos) so the source object stands out from the static target halos by motion.
        function pulseBulkCopySourceHalo(now) {
            const h = bulkCopySourceHalo;
            if (!h || !h.material) return;
            const tnow = (typeof now === 'number') ? now : (typeof performance !== 'undefined' && performance.now ? performance.now() : 0);
            const t = 0.5 - 0.5 * Math.cos((tnow % 1100) / 1100 * Math.PI * 2);   // 0→1→0 every 1.1s
            h.material.opacity = 0.18 + 0.62 * t;
            if (h.userData && h.userData.baseScale && h.scale) {
                const s = 1 + 0.2 * t;
                h.scale.set(h.userData.baseScale.x * s, h.userData.baseScale.y * s, h.userData.baseScale.z * s);
            }
        }

        function enterBulkCopyMode() {
            if (!bulkCopyEligible()) return;
            if (bulkSelectModeEnabled) setBulkSelectMode(false);   // leave target-pick mode
            clearBulkCopySourceHalo();
            bulkCopyMode = true;
            // Hide the target halos so the user has a clean view to click the source (restored once a source is picked).
            bulkSelection.forEach(e => { if (e.halo) e.halo.visible = false; });
            updateBulkSelectControls();
            refreshCategoryHighlight();   // clear any category preview for a clean source-pick view
            setStatus('Copy mode: click the object whose values you want to copy onto the selected targets.');
        }
        function exitBulkCopyMode() {
            bulkCopyMode = false;
            bulkSelection.forEach(e => { if (e.halo) e.halo.visible = true; });   // restore target halos
            updateBulkSelectControls();
            refreshCategoryHighlight();
        }

        // Source-pick click handler (runs only in copy mode). Reads the clicked object's values into the form and
        // marks it with a distinct (bigger/fainter) halo alongside the restored target halos.
        function handleBulkCopySourceClick(event) {
            if (!bulkCopyMode) return false;
            const picked = pickInspectableObjectFromEvent(event);
            if (!picked) return false;   // empty space → let orbit handle it
            event.preventDefault(); event.stopPropagation();
            const d = bulkTargetFromMeta(picked.meta);
            const targetScope = currentTargetScope();
            if (!d) { setStatus('Pick a machine, physical link, process, or virtual link as the copy source.', false); return true; }
            if (targetScope === 'sla') {
                if (d.scope !== 'sla') { setStatus('The source must be a virtual link (same as the selected targets).', false); return true; }
                fillSlaFormFromSource(d.ref);
            } else {
                if (d.scope === 'sla' || !d.attrs) { setStatus('Pick a machine, physical link, or process as the copy source.', false); return true; }
                if (targetScope && d.scope !== targetScope) { setStatus(`The source must be the same type as the targets (${scopeWordFor(targetScope, 2)}). Clear the selection to copy a different type.`, false); return true; }
                fillFormFromSourceAttrs(d.attrs);
            }
            exitBulkCopyMode();   // restores target halos
            // Distinct SOURCE halo: same colour as the targets, but bigger AND PULSING (animated) so it stands out
            // from the static target halos by motion — works for both spheres (mesh) and links (lines).
            clearBulkCopySourceHalo();
            bulkCopySourceHalo = createHaloFor(picked.object, undefined, { meshScale: 1.6, meshOpacity: 0.5, lineOpacity: 0.7 });
            if (bulkCopySourceHalo) {
                bulkCopySourceHalo.userData.baseScale = bulkCopySourceHalo.scale ? bulkCopySourceHalo.scale.clone() : null;
            }
            setStatus('Copied the source values into the form — the pulsing halo marks the source. Review and Apply.');
            return true;
        }

        // Pre-fill + tick the (fixed-mode) form from a source object's editable attribute values. Targets unchanged.
        function fillFormFromSourceAttrs(attrs) {
            bulkValueMode = 'fixed';
            clearBulkApplyResult();
            renderBulkValuesSection();
            refreshBulkEditPreview();
            const host = document.getElementById('bulkValuesSection');
            if (host) {
                host.querySelectorAll('.bulk-attr-include').forEach(chk => {
                    const id = chk.getAttribute('data-include-for');
                    const src = attrs[id];
                    if (!src || src.value === undefined || src.value === null || src.value === '') return;
                    chk.checked = true;
                    const input = host.querySelector(`[data-attr-id="${cssEscapeAttr(id)}"]`);
                    if (input) { input.disabled = false; input.value = String(src.value); }
                });
            }
            validateBulkForm();
        }

        // Pre-fill + tick the SLA form from a source virtual link's EFFECTIVE SLA targets — the per-link override
        // if set, else the category's default target (matching what the SLA card shows). Targets unchanged.
        function fillSlaFormFromSource(ref) {
            clearBulkApplyResult();
            renderBulkValuesSection();   // renders the SLA band form (target scope is 'sla')
            refreshBulkEditPreview();
            const data = baseTopology && baseTopology.attributes;
            const overrides = (data && data.linkSlaTargets && data.linkSlaTargets[ref]) || {};
            const cats = (typeof getLinkCategories === 'function') ? getLinkCategories() : [];
            const host = document.getElementById('bulkValuesSection');
            let filled = 0;
            if (host) {
                host.querySelectorAll('.bulk-sla-include').forEach(chk => {
                    const id = chk.getAttribute('data-sla-cat');
                    const cat = cats.find(c => c.id === id);
                    const band = overrides[id] || (cat && cat.defaultTarget) || '';   // effective target = override ?? default
                    if (!band) return;
                    chk.checked = true;
                    const sel = host.querySelector(`.bulk-sla-band[data-sla-band="${cssEscapeAttr(id)}"]`);
                    if (sel) { sel.disabled = false; sel.value = band; filled++; }
                });
            }
            validateBulkForm();
            return filled;
        }

        function updateBulkSelectControls() {
            const pickBtn = document.getElementById('bulkPickBtn');
            const clearBtn = document.getElementById('bulkClearSelBtn');
            const realizationBtn = document.getElementById('bulkRealizationBtn');
            const copyPeerBtn = document.getElementById('bulkCopyPeerBtn');
            if (pickBtn) {
                pickBtn.textContent = bulkSelectModeEnabled ? 'Done picking' : 'Pick in scene';
                pickBtn.classList.toggle('move-active', bulkSelectModeEnabled);   // same highlight as "Done Moving"
            }
            if (clearBtn) clearBtn.disabled = bulkSelection.size === 0;
            if (realizationBtn) realizationBtn.disabled = !lastPickIsHigherLink();   // active only when the LAST pick is ≥L2
            if (copyPeerBtn) {
                copyPeerBtn.textContent = bulkCopyMode ? 'Pick source…' : 'Copy from object';
                copyPeerBtn.classList.toggle('move-active', bulkCopyMode);          // highlighted like "Done Moving" while picking
                copyPeerBtn.disabled = !bulkCopyMode && !bulkCopyEligible();        // active with a writable target, or to cancel
            }
        }

        // Lightweight refresh of the open panel's category dropdown + count when availability changes WITHOUT a
        // structural rebuild — e.g. unboxing enables the SLA-targets category. Unlike refreshBulkEditPanelIfOpen,
        // this does NOT drop the undo snapshot or scene-selection (unbox repositions meshes, it doesn't rebuild them).
        function syncBulkEditPanelAvailability() {
            if (!bulkEditPanelOpen || !inspectionReady()) return;
            syncBulkCategoryOptions();
            refreshBulkEditPreview();
        }

        function updateBulkUndoButton() {
            const btn = document.getElementById('bulkUndoBtn');
            if (!btn) return;
            btn.disabled = !bulkUndoSnapshot;   // inactive when there's nothing to undo
            btn.textContent = bulkUndoSnapshot ? `Undo last (${bulkUndoSnapshot.count})` : 'Undo last';
        }

        // Enable "Apply to all" only when the form has ≥1 valid edit, no validation errors, and ≥1 target.
        function updateBulkApplyButton(validResult) {
            const btn = document.getElementById('bulkApplyBtn');
            if (!btn) return;
            const sel = currentBulkSelection();
            const res = validResult || validateBulkForm();
            const targetsN = sel ? enumerateBulkTargets(sel.cat.id, sel.level).length : 0;
            btn.disabled = !(res && res.valid.length > 0 && res.errors.length === 0 && targetsN > 0);
        }

        function invalidateBulkUndo() {
            if (!bulkUndoSnapshot) return;
            bulkUndoSnapshot = null;
            updateBulkUndoButton();
        }

        function undoBulkEdit() {
            const snap = bulkUndoSnapshot;
            if (!snap) return;
            const doUndo = () => {
                snap.records.forEach(e => {
                    if (!e.map) return;
                    if (e.prev === null || e.prev === undefined) delete e.map[e.key];
                    else e.map[e.key] = e.prev;
                });
                snap.hosts.forEach(h => { if (h.host) h.host.manual = h.prevManual; });
                recomputeDerivedAttributesAfterManualEdit();
                applyAttributeViewOverlay();
                bulkUndoSnapshot = null;
                updateBulkUndoButton();
                renderBulkValuesSection();
                refreshBulkEditPreview();
                showBulkApplyResult(`Reverted the last bulk edit (${snap.count} object${snap.count === 1 ? '' : 's'}).`, false);
                setStatus(`Reverted the last bulk edit (${snap.count} object${snap.count === 1 ? '' : 's'}).`);
            };
            if (typeof showConfirm === 'function') {
                showConfirm('Undo last bulk edit?', `Restore the previous values on ${snap.count} object${snap.count === 1 ? '' : 's'} (${snap.label})? This reverts only the most recent bulk edit.`, doUndo, 'Undo');
            } else {
                doUndo();
            }
        }

        // ---- Task 3: apply a bulk edit ------------------------------------------------------------------------
        // Validate → confirm with the affected count → write value+manual to every matched object → propagate
        // machine reliability → recompute derived values once → refresh overlay → aggregate budget warning.

        // Read the current category + level + validated edits the panel describes (shared by apply).
        function currentBulkSelection() {
            const catSel = document.getElementById('bulkCategorySelect');
            const levelSel = document.getElementById('bulkLevelSelect');
            const cat = catSel ? bulkCategoryById(catSel.value) : null;
            if (!cat || cat.derived) return null;
            const level = (cat.levelAware && levelSel) ? levelSel.value : null;
            return { cat, level };
        }

        function applyBulkEdit() {
            const sel = currentBulkSelection();
            if (!sel) { setStatus('Pick a writable category first.', false); return; }
            const { valid, errors } = validateBulkForm();
            if (errors.length) { setStatus('Fix the highlighted fields before applying.', false); return; }
            if (!valid.length) { setStatus('Tick at least one attribute and enter a value to apply.', false); return; }
            const targets = enumerateBulkTargets(sel.cat.id, sel.level);
            if (!targets.length) { setStatus('No objects match the selected category/level — nothing to apply.', false); return; }
            const lvlNote = (sel.cat.levelAware && sel.level && sel.level !== 'all') ? ` on Level ${sel.level}` : '';

            // SLA targets have their own value model (band-per-category) and commit path.
            if (sel.cat.kind === 'sla') {
                const cats = (typeof getLinkCategories === 'function') ? getLinkCategories() : [];
                const labels = valid.map(e => { const c = cats.find(x => x.id === e.catId); return `${c ? c.name : e.catId} = ${e.band}`; }).join(', ');
                const msg = `Set SLA targets (${labels}) on ${targets.length} link${targets.length === 1 ? '' : 's'}${lvlNote}? Unticked categories are left unchanged.`;
                if (typeof showConfirm === 'function') showConfirm('Apply SLA targets?', msg, () => commitBulkSla(sel.cat, valid, targets), `Apply to ${targets.length}`);
                else commitBulkSla(sel.cat, valid, targets);
                return;
            }

            const defById = {};
            getAttributeDefinitions().forEach(d => { defById[d.id] = d; });
            const attrLabels = valid.map(e => (defById[e.attrId] ? displayAttributeName(defById[e.attrId]) : e.attrId)).join(', ');
            const msg = `Set ${attrLabels} on ${targets.length} ${sel.cat.label.toLowerCase()}${lvlNote}? This overwrites the current value on every matched object and marks it manually assigned.`;
            if (typeof showConfirm === 'function') {
                showConfirm('Apply bulk edit?', msg, () => commitBulkEdit(sel.cat, valid, targets, defById), `Apply to ${targets.length}`);
            } else {
                commitBulkEdit(sel.cat, valid, targets, defById);
            }
        }

        // Commit bulk SLA targets: for each matched link ref, set linkSlaTargets[ref][catId] = band for every
        // ticked category (snapshotting the prior per-ref map for Undo). Refreshes the SLA overlay.
        function commitBulkSla(cat, valid, targets) {
            const data = baseTopology && baseTopology.attributes;
            if (!data) return;
            if (!data.linkSlaTargets) data.linkSlaTargets = {};
            const all = data.linkSlaTargets;
            const snap = { records: [], hosts: [], count: targets.length, label: 'SLA targets' };
            // Several selected links can share one realization-keyed ref → write/snapshot each ref ONCE.
            const seenRefs = new Set();
            targets.forEach(t => {
                if (!t.ref || seenRefs.has(t.ref)) return;
                seenRefs.add(t.ref);
                const prior = all[t.ref];
                snap.records.push({ map: all, key: t.ref, prev: prior ? JSON.parse(JSON.stringify(prior)) : null });
                const cur = prior ? { ...prior } : {};
                valid.forEach(e => { if (e.band) cur[e.catId] = e.band; else delete cur[e.catId]; });
                if (Object.keys(cur).length) all[t.ref] = cur; else delete all[t.ref];
            });
            bulkUndoSnapshot = snap;
            updateBulkUndoButton();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
            const hadSelection = bulkSelection.size > 0;
            clearBulkSelection();   // clear scene highlights (targets + copy-source) now the edit is applied
            if (hadSelection) onBulkSelectionChanged(); else { renderBulkValuesSection(); refreshBulkEditPreview(); }
            const summary = `Applied SLA targets to ${targets.length} link${targets.length === 1 ? '' : 's'}.`;
            showBulkApplyResult(summary, false);
            setStatus(`Bulk edit ${summary}`);
        }

        function commitBulkEdit(cat, valid, targets, defById) {
            if (!baseTopology || !baseTopology.attributes) return;
            const affectedMachines = new Set();
            // Snapshot the prior state of every record we touch, for single-step Undo (Task 4).
            const snap = { records: [], hosts: [], count: targets.length, label: cat.label.toLowerCase() };
            const cloneRec = (r) => (r === undefined || r === null) ? null : JSON.parse(JSON.stringify(r));

            // Range mode: a seed (combined with attr + object identity) → a deterministic per-object value in [min,max].
            const seed = (() => { const el = document.getElementById('bulkRangeSeed'); const n = el ? Number(el.value) : 1; return Number.isFinite(n) ? n : 1; })();
            const valueForEdit = (edit, targetKey, rec) => {
                let raw;
                if (edit.mode === 'range') {
                    const rng = (typeof createSeededRandom === 'function')
                        ? createSeededRandom(hashStringToSeed(`${seed}|${edit.attrId}|${targetKey}`)) : Math.random;
                    raw = edit.min + rng() * (edit.max - edit.min);
                } else {
                    raw = edit.value;
                }
                return (typeof roundAttributeValueTyped === 'function') ? roundAttributeValueTyped(raw, rec) : raw;
            };
            // Reliability is inherited by a machine's processes; track the value written per machine to propagate it.
            const relAttrId = (cat.scope === 'physicalNode')
                ? (valid.find(e => /reliability/.test(String((defById[e.attrId] || {}).name || e.attrId).toLowerCase())) || {}).attrId
                : null;
            const machineRel = {};

            targets.forEach(t => {
                const attrs = t.attrs;
                if (!attrs) return;
                valid.forEach(edit => {
                    const def = defById[edit.attrId];
                    snap.records.push({ map: attrs, key: edit.attrId, prev: cloneRec(attrs[edit.attrId]) });
                    let rec = attrs[edit.attrId];
                    if (!rec) {
                        if (!def) return;
                        rec = makeAttributeRecord(def, 0, false);
                        attrs[edit.attrId] = rec;
                    }
                    const val = valueForEdit(edit, t.key, rec);
                    rec.value = val;
                    rec.derived = false;
                    rec.manual = true;
                    rec.unassigned = false;
                    if (relAttrId && edit.attrId === relAttrId && t.machineId != null) machineRel[Number(t.machineId)] = val;
                });
                // Level processes/bridges: flag the host so the auto-allocator won't overwrite these resources.
                if (t.host) { snap.hosts.push({ host: t.host, prevManual: t.host.manual }); t.host.manual = true; }
                if (t.machineId !== undefined && t.machineId !== null) affectedMachines.add(Number(t.machineId));
            });

            Object.keys(machineRel).forEach(mid => propagateMachineReliability(Number(mid), machineRel[mid], snap));

            bulkUndoSnapshot = snap;
            updateBulkUndoButton();

            recomputeDerivedAttributesAfterManualEdit();
            applyAttributeViewOverlay();

            // Aggregate, soft budget warning (no clamp/block) — driven by the per-constraint budget rows so any
            // configured capacity constraint (compute/buffer or a custom resource) that goes over capacity is counted.
            let overCount = 0;
            if (typeof computeMachineBudget === 'function') {
                affectedMachines.forEach(mid => {
                    const b = computeMachineBudget(mid);
                    const overRows = Array.isArray(b.rows) ? b.rows.filter(r => r.over) : null;
                    const isOver = overRows ? overRows.length > 0 : (b.freeCompute < -1e-9 || b.freeBuffer < -1e-9);
                    if (isOver) overCount++;
                });
            }
            const budgetMsg = overCount > 0 ? ` ⚠ ${overCount} machine${overCount === 1 ? '' : 's'} now over budget — lower an allocation or raise the machine total.` : '';

            // Clear the scene highlights now that the edit is applied (target halos + any copy-source halo), then
            // reset the value form (prevents accidental re-apply) and refresh.
            const hadSelection = bulkSelection.size > 0;
            clearBulkSelection();
            if (hadSelection) onBulkSelectionChanged(); else { renderBulkValuesSection(); refreshBulkEditPreview(); }
            const summary = `Applied to ${targets.length} object${targets.length === 1 ? '' : 's'}.${budgetMsg}`;
            showBulkApplyResult(summary, overCount > 0);   // visible IN the panel
            setStatus(`Bulk edit ${summary}`, overCount === 0);
        }
