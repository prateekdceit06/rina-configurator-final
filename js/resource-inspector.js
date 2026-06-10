        // ============================================================================================
        // Resource Inspector — read-only process-budget diagnostic.
        // EXTRACTED from interaction-inspection.js on 2026-06-08 (B1 god-file split). PURE RELOCATION —
        // behavior unchanged. Still global scope (no module system): references shared globals defined in
        // interaction-inspection.js / level-model.js / topology-attributes.js (hideInspectionPanel,
        // showAttributeEditPanel, getEditTarget, focusInspectionObject, makeSelectionHighlight,
        // clearSelectionHighlight, inspectionPanel/Content/Title, currentInspection, currentAttributeEditTarget,
        // networkGroup, computeMachineBudget, activeProcessConstraints, budgetRowPlainLabel, escapeHtml,
        // setStatus, updateBulkEditButtonLabel, …) which resolve at call time. Loaded AFTER
        // interaction-inspection.js and before main.js.
        // ============================================================================================

        let capacityInspectorOpen = false;   // Capacity Inspector (read-only process-budget diagnostic) is showing
        // Inspector scope: by a single machine, or by one/more levels (grouped by machine); `overOnly` filters to over-budget machines.
        let inspectorScope = { mode: 'machine', machineId: null, levels: null, overOnly: false };
        // Sort for the process tables: key = a constraint's processAttrId (the clicked column); null = AUTO (each
        // machine sorts by its first over-budget category, descending, so the biggest contributors surface on top).
        let inspectorSort = { key: null, dir: 'desc' };
        // Capacity Inspector drill-down: the process id whose row is expanded (per-category allocation detail) and
        // highlighted/focused in the 3D scene; null = none expanded.
        let inspectorExpanded = null;
        // Resource Inspector → Edit handoff: when a process is edited FROM the inspector, remember the inspector's
        // scope/sort/expanded so Save/Cancel/Back return to the exact same list instead of fully closing (× closes).
        let editFromInspector = false;
        let inspectorReturnState = null;

        // ============================================================================================
        // CAPACITY INSPECTOR — read-only diagnostic: list processes (by machine OR by level[s]) with each
        // process's per-category allocation, flag which machine categories are over budget, drill into a
        // process, jump+highlight it in the scene, and edit it without losing the list. Works for custom
        // (machine→process constraint) attributes, not just compute/buffer. Renders into the shared
        // #inspectionPanel like Bulk Edit. (Tasks T2–T4 add overview/sort, drill-down/highlight, edit-return.)
        // ============================================================================================
        function ciActiveConstraints() {
            return (typeof activeProcessConstraints === 'function') ? activeProcessConstraints() : [];
        }
        // Consumers that count against a machine's budget = its non-member processes + bridges (members are
        // subsumed by their bridge). Returns [{id, host, kind:'process'|'bridge', band, machineId}].
        function ciConsumersForMachine(mid) {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm) return [];
            const out = [];
            Object.values(lm.processes || {}).forEach(pr => {
                if (Number(pr.machineId) !== Number(mid)) return;
                if (pr.role === 'bridge-member' || (pr.marks && pr.marks.bridgeGroupId)) return;
                out.push({ id: pr.id, host: pr, kind: 'process', band: pr.band, machineId: Number(pr.machineId) });
            });
            Object.values(lm.bridges || {}).forEach(br => {
                if (Number(br.machineId) !== Number(mid)) return;
                out.push({ id: br.id, host: br, kind: 'bridge', band: br.band, machineId: Number(br.machineId) });
            });
            return out;
        }
        function ciAllMachineIds() {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const ids = new Set();
            if (lm) {
                Object.values(lm.processes || {}).forEach(p => { if (!(p.role === 'bridge-member' || (p.marks && p.marks.bridgeGroupId))) ids.add(Number(p.machineId)); });
                Object.values(lm.bridges || {}).forEach(b => ids.add(Number(b.machineId)));
            }
            // Include the physical machines too, so the machine list populates BEFORE the level model is built
            // (pre-init those machines simply have no processes yet → an empty process table + their capacity totals).
            if (baseTopology && baseTopology.attributes && baseTopology.attributes.physicalNodes) {
                Object.keys(baseTopology.attributes.physicalNodes).forEach(k => ids.add(Number(k)));
            }
            return [...ids].sort((a, b) => a - b);
        }
        function ciAllBands() {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const bands = new Set();
            if (lm) { Object.values(lm.processes || {}).forEach(p => bands.add(p.band)); Object.values(lm.bridges || {}).forEach(b => bands.add(b.band)); }
            return [...bands].sort((a, b) => a - b);
        }
        function ciProcAllocation(host, processDef) {
            const rec = host && host.attributes && host.attributes[processDef.id];
            return (rec && Number.isFinite(Number(rec.value))) ? Number(rec.value) : null;
        }
        // Find the 3D scene mesh for a level process/bridge id (for drill-down highlight + focus). Mirrors the
        // levelModelGroup traversal used elsewhere — picks the visible inspectable levelProcess mesh with this id.
        function ciSceneObjectForProc(procId) {
            if (typeof networkGroup === 'undefined' || !networkGroup) return null;
            let found = null;
            networkGroup.traverse(obj => {
                if (found) return;
                const m = obj.userData;
                if (!m || !obj.visible || m.selectionHighlight) return;
                if (m.inspectType === 'levelProcess' && String(m.levelProcId) === String(procId) && obj.geometry) found = obj;
            });
            return found;
        }
        function ciProcType(host, kind) {
            if (kind === 'bridge') return 'Bridging Process';
            return (typeof canonicalProcessRole === 'function' && typeof levelProcRoleToken === 'function')
                ? canonicalProcessRole(levelProcRoleToken(host)) : (host.role || 'Process');
        }
        // The machines currently in scope (mode + over-only filter).
        function ciScopedMachineIds() {
            let ids;
            if (inspectorScope.mode === 'machine') {
                ids = (inspectorScope.machineId != null) ? [Number(inspectorScope.machineId)] : ciAllMachineIds().slice(0, 1);
            } else {
                const bands = inspectorScope.levels;
                if (bands == null) {
                    // null = initial "all levels" → every machine that hosts a consumer.
                    ids = ciAllMachineIds().filter(mid => ciConsumersForMachine(mid).length);
                } else if (bands.size === 0) {
                    // The user unticked every level → nothing in scope (don't fall back to showing all).
                    ids = [];
                } else {
                    ids = ciAllMachineIds().filter(mid => ciConsumersForMachine(mid).some(c => bands.has(c.band)));
                }
            }
            if (inspectorScope.overOnly) ids = ids.filter(mid => ((computeMachineBudget(mid).rows) || []).some(r => r.over));
            return ids;
        }

        function renderCapacityInspectorHeader() {
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const machineIds = ciAllMachineIds();
            const bands = ciAllBands();
            const noBands = bands.length === 0;               // "By level(s)" is disabled until the model is initialized
            if (noBands) inspectorScope.mode = 'machine';
            const mode = inspectorScope.mode;
            const machineOpts = machineIds.map(mid => `<option value="${mid}" ${Number(inspectorScope.machineId) === mid ? 'selected' : ''}>Machine ${mid}</option>`).join('');
            const bandPills = bands.map(bd => `<label class="pill-toggle ci-band"><input type="checkbox" class="ci-band-cb" value="${bd}" ${(!inspectorScope.levels || inspectorScope.levels.has(bd)) ? 'checked' : ''}><span class="toggle-checkmark" aria-hidden="true"></span><span>Level ${bd}</span></label>`).join('');
            const picker = (mode === 'machine')
                ? `<select id="ciMachineSelect" class="ci-machine-select">${machineOpts || '<option>(none)</option>'}</select>`
                : `<div class="ci-level-pills">${bandPills || '(no levels)'}</div>`;
            return `
                <div class="ci-scope">
                    <div class="ci-mode">
                        <label><input type="radio" name="ci-mode" value="machine" ${mode === 'machine' ? 'checked' : ''}> By machine</label>
                        <label class="${noBands ? 'ci-mode-disabled' : ''}" title="${noBands ? 'Initialize the architecture first' : ''}"><input type="radio" name="ci-mode" value="levels" ${mode === 'levels' ? 'checked' : ''} ${noBands ? 'disabled' : ''}> By level(s)</label>
                    </div>
                    <label class="pill-toggle ci-overonly"><input type="checkbox" id="ciOverOnly" ${inspectorScope.overOnly ? 'checked' : ''}><span class="toggle-checkmark" aria-hidden="true"></span><span>Over-budget only</span></label>
                </div>
                <div class="ci-pick">${picker}</div>`;
        }

        // Top "over budget" overview: every machine with any over category, each a button that jumps scope to it.
        function renderCapacityInspectorOverview() {
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            if (!ciActiveConstraints().length) return '';
            const over = ciAllMachineIds().filter(mid => ((computeMachineBudget(mid).rows) || []).some(r => r.over));
            if (!over.length) return '<div class="ci-overview ci-overview-ok">✓ No machine is over budget.</div>';
            const items = over.map(mid => {
                const summary = (typeof overCapacitySummary === 'function') ? overCapacitySummary(computeMachineBudget(mid)) : '';
                return `<button class="ci-overview-item" type="button" data-ci-jump="${mid}">Machine ${mid}<span class="ci-overview-detail">${esc(summary)}</span></button>`;
            }).join('');
            return `<div class="ci-overview"><div class="ci-overview-title">⚠ Over budget (${over.length}) — click to inspect</div><div class="ci-overview-list">${items}</div></div>`;
        }

        function renderCapacityInspectorBody() {
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const constraints = ciActiveConstraints();
            if (!constraints.length) return '<div class="inspection-empty">No capacity constraints are configured.</div>';
            const machineIds = ciScopedMachineIds();
            if (!machineIds.length) return '<div class="inspection-empty">No processes in scope.</div>';
            const fmt = (typeof formatBudgetNumber === 'function') ? formatBudgetNumber : (v) => String(v);
            const bandFilter = (inspectorScope.mode === 'levels' && inspectorScope.levels && inspectorScope.levels.size) ? inspectorScope.levels : null;
            return machineIds.map(mid => {
                const budget = computeMachineBudget(mid);
                const rows = (budget.rows) || [];
                const anyOver = rows.some(r => r.over);
                const chips = rows.map(r => `<span class="ci-chip ${r.over ? 'ci-over' : ''}">${esc(budgetRowPlainLabel(r))}: ${fmt(r.used)}/${fmt(r.total)}${r.over ? ' ⚠' : ''}</span>`).join('');
                let consumers = ciConsumersForMachine(mid);
                if (bandFilter) consumers = consumers.filter(c => bandFilter.has(c.band));
                // The "hot" column: an explicit clicked sort key, else this machine's first over-budget category.
                const overRow = rows.find(r => r.over);
                const hotKey = inspectorSort.key || (overRow ? overRow.processAttrId : null);
                const hotCon = hotKey ? constraints.find(c => c.processDef.id === hotKey) : null;
                if (hotCon) {
                    const dir = inspectorSort.key ? inspectorSort.dir : 'desc';   // auto mode is always desc (culprits first)
                    consumers = consumers.slice().sort((a, b) => {
                        const va = ciProcAllocation(a.host, hotCon.processDef), vb = ciProcAllocation(b.host, hotCon.processDef);
                        if (va == null && vb == null) return 0;
                        if (va == null) return 1; if (vb == null) return -1;   // unset values sink to the bottom
                        return dir === 'asc' ? va - vb : vb - va;
                    });
                }
                const head = `<tr><th>Process</th><th>Lvl</th>${constraints.map(c => {
                    const isHot = hotCon && c.processDef.id === hotCon.processDef.id;
                    const arrow = (inspectorSort.key === c.processDef.id) ? (inspectorSort.dir === 'asc' ? ' ▲' : ' ▼') : '';
                    return `<th class="ci-sortable${isHot ? ' ci-cell-hot' : ''}" data-ci-sort="${esc(c.processDef.id)}" title="Sort by this column">${esc(c.machineDef.name)}${arrow}</th>`;
                }).join('')}</tr>`;
                const colspan = 2 + constraints.length;
                const body = consumers.length ? consumers.map(c => {
                    const cells = constraints.map(con => {
                        const v = ciProcAllocation(c.host, con.processDef);
                        const isHot = hotCon && con.processDef.id === hotCon.processDef.id;
                        return `<td class="${isHot ? 'ci-cell-hot' : ''}">${v == null ? '—' : esc(fmt(v))}</td>`;
                    }).join('');
                    const expanded = String(inspectorExpanded) === String(c.id);
                    const rowHtml = `<tr class="ci-proc-row${expanded ? ' ci-row-active' : ''}" data-ci-proc="${esc(c.id)}" data-ci-machine="${mid}"><td>${esc(ciProcType(c.host, c.kind))}</td><td>${c.band}</td>${cells}</tr>`;
                    if (!expanded) return rowHtml;
                    // Drill-down: per category show this process's allocation vs the machine's total/free, flagging
                    // the categories where the MACHINE is over budget. (A single process is never "over" alone.)
                    const cards = constraints.map(con => {
                        const r = rows.find(x => x.processAttrId === con.processDef.id);
                        const a = ciProcAllocation(c.host, con.processDef);
                        const unit = (r && r.unit) ? ` ${esc(r.unit)}` : '';
                        const total = r ? fmt(r.total) : '—', free = r ? fmt(r.free) : '—';
                        const over = !!(r && r.over);
                        return `<div class="ci-drill-card${over ? ' ci-over' : ''}">
                            <div class="ci-drill-cat">${esc(con.machineDef.name)}${over ? ' <span class="ci-over-flag">⚠ machine over</span>' : ''}</div>
                            <div class="ci-drill-stats"><span>allocated <b>${a == null ? '—' : esc(fmt(a))}${a == null ? '' : unit}</b></span><span>machine total <b>${esc(total)}${unit}</b></span><span>free <b>${esc(free)}${unit}</b></span></div>
                        </div>`;
                    }).join('');
                    const editBtn = `<div class="ci-drill-actions"><button class="mini-action ci-edit-btn" type="button" data-tip="${TIP.riEditProcess}" data-ci-edit="${esc(c.id)}" data-ci-edit-machine="${mid}">Edit this process</button></div>`;
                    const drill = `<tr class="ci-drill-row"><td colspan="${colspan}"><div class="ci-drill">${cards}<div class="ci-drill-note">Over-budget is a machine total (Σ over all its processes), not this process alone — sort a column to find the biggest contributors.</div>${editBtn}</div></td></tr>`;
                    return rowHtml + drill;
                }).join('') : `<tr><td colspan="${colspan}" class="ci-empty-row">No processes on this machine in scope</td></tr>`;
                return `
                    <div class="ci-machine">
                        <div class="ci-machine-title">Machine ${mid}${anyOver ? ' <span class="ci-over-flag">⚠ over budget</span>' : ''}</div>
                        <div class="ci-chips">${chips}</div>
                        <table class="ci-table"><thead>${head}</thead><tbody>${body}</tbody></table>
                    </div>`;
            }).join('');
        }

        function renderCapacityInspector() {
            if (!inspectionPanel) return;
            inspectionTitle.textContent = 'Resource Inspector';
            inspectionMeta.textContent = 'Per-process resource allocation vs each machine’s budget (read-only).';
            inspectionContent.innerHTML = `
                ${renderCapacityInspectorHeader()}
                ${renderCapacityInspectorOverview()}
                <div class="ci-body">${renderCapacityInspectorBody()}</div>
                <div class="attribute-edit-actions"><button class="mini-action" id="ciCloseBtn" type="button">Close</button></div>
            `;
            // A scope change may remove the drilled-into row from view → collapse the drill-down + drop its highlight.
            const resetDrill = () => { inspectorExpanded = null; focusedInspectionObject = null; if (typeof clearSelectionHighlight === 'function') clearSelectionHighlight(); };
            inspectionContent.querySelectorAll('input[name="ci-mode"]').forEach(rb => rb.addEventListener('change', () => {
                resetDrill();
                inspectorScope.mode = rb.value;
                // Selecting "By level(s)" reveals the expanded (unboxed) architecture instantly (no animation).
                if (rb.value === 'levels' && typeof levelUnboxActive === 'function' && levelUnboxActive()
                    && typeof currentUnboxProgress !== 'undefined' && currentUnboxProgress < 0.999 && typeof setUnboxProgress === 'function') {
                    setUnboxProgress(1, true);
                }
                renderCapacityInspector();
            }));
            const msel = document.getElementById('ciMachineSelect');
            if (msel) msel.addEventListener('change', () => { resetDrill(); inspectorScope.machineId = Number(msel.value); renderCapacityInspector(); });
            inspectionContent.querySelectorAll('.ci-band-cb').forEach(cb => cb.addEventListener('change', () => {
                resetDrill();
                const bands = new Set();
                inspectionContent.querySelectorAll('.ci-band-cb:checked').forEach(x => bands.add(Number(x.value)));
                inspectorScope.levels = bands;
                renderCapacityInspector();
            }));
            const oo = document.getElementById('ciOverOnly');
            if (oo) oo.addEventListener('change', () => { resetDrill(); inspectorScope.overOnly = oo.checked; renderCapacityInspector(); });
            // Sort by a clicked category column (toggle direction on the same column). Keeps the drill-down (same rows).
            inspectionContent.querySelectorAll('[data-ci-sort]').forEach(th => th.addEventListener('click', () => {
                const k = th.getAttribute('data-ci-sort');
                if (inspectorSort.key === k) inspectorSort.dir = (inspectorSort.dir === 'asc') ? 'desc' : 'asc';
                else { inspectorSort.key = k; inspectorSort.dir = 'desc'; }
                renderCapacityInspector();
            }));
            // Overview chip → jump scope to that (over-budget) machine.
            inspectionContent.querySelectorAll('[data-ci-jump]').forEach(btn => btn.addEventListener('click', () => {
                resetDrill();
                inspectorScope.mode = 'machine';
                inspectorScope.machineId = Number(btn.getAttribute('data-ci-jump'));
                inspectorScope.overOnly = false;
                renderCapacityInspector();
            }));
            // Click a process row → toggle its drill-down + highlight/focus it in the 3D scene (selection colour).
            inspectionContent.querySelectorAll('tr.ci-proc-row[data-ci-proc]').forEach(tr => tr.addEventListener('click', () => {
                const id = tr.getAttribute('data-ci-proc');
                if (String(inspectorExpanded) === String(id)) {
                    inspectorExpanded = null;
                    focusedInspectionObject = null;
                    if (typeof clearSelectionHighlight === 'function') clearSelectionHighlight();
                } else {
                    inspectorExpanded = id;
                    const obj = ciSceneObjectForProc(id);
                    if (obj && typeof focusInspectionObject === 'function') focusInspectionObject(obj);
                    else if (typeof clearSelectionHighlight === 'function') clearSelectionHighlight();
                }
                renderCapacityInspector();
            }));
            // "Edit this process" (in a row's drill-down) → open the normal Edit panel WITH a "← Back to Inspector"
            // return that preserves the inspector's scope/sort/expanded. (stopPropagation so it doesn't toggle the row.)
            inspectionContent.querySelectorAll('.ci-edit-btn[data-ci-edit]').forEach(btn => btn.addEventListener('click', (ev) => {
                ev.stopPropagation();
                openProcessEditFromInspector(btn.getAttribute('data-ci-edit'));
            }));
            const cl = document.getElementById('ciCloseBtn');
            if (cl) cl.addEventListener('click', hideInspectionPanel);
        }

        function openCapacityInspectorPanel() {
            if (!inspectionReady()) { setStatus('Open the Playground or finish unboxing first.', false); return; }
            if (!inspectionPanel) return;
            // Own the drawer — turn off click-to-edit/inspect modes so a stray scene click can't replace this panel.
            if (typeof setEditAttributesMode === 'function' && typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled) setEditAttributesMode(false);
            if (typeof setDetailsMode === 'function' && typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) setDetailsMode(false);
            currentAttributeEditTarget = null;
            bulkEditPanelOpen = false;
            // Reveal the expanded (unboxed) architecture instantly so per-process objects exist for later highlight (T3).
            if (typeof levelUnboxActive === 'function' && levelUnboxActive() && typeof currentUnboxProgress !== 'undefined'
                && currentUnboxProgress < 0.999 && typeof setUnboxProgress === 'function') {
                setUnboxProgress(1, true);
            }
            if (inspectorScope.machineId == null) { const ids = ciAllMachineIds(); inspectorScope.machineId = ids.length ? ids[0] : null; }
            inspectorExpanded = null;
            capacityInspectorOpen = true;
            renderCapacityInspector();
            inspectionPanel.classList.remove('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'false');
            updateCapacityInspectorButtonLabel();
            if (typeof updateBulkEditButtonLabel === 'function') updateBulkEditButtonLabel();   // drop the (now-closed) Bulk highlight
            setStatus('Resource Inspector: pick a machine or levels to see process allocations vs budget.');
        }

        function toggleCapacityInspectorPanel() {
            if (capacityInspectorOpen) { hideInspectionPanel(); return; }
            openCapacityInspectorPanel();
        }

        function updateCapacityInspectorButtonLabel() {
            if (typeof capacityInspectorBtn === 'undefined' || !capacityInspectorBtn) return;
            const ready = (typeof inspectionReady === 'function') ? inspectionReady() : !!currentRenderState;
            if (!ready && capacityInspectorOpen) hideInspectionPanel();
            capacityInspectorBtn.disabled = !ready;
            capacityInspectorBtn.textContent = capacityInspectorOpen ? 'Hide Inspector' : 'Resource Inspector';
            capacityInspectorBtn.title = ready
                ? (capacityInspectorOpen ? 'Close the Resource Inspector' : 'Inspect per-process resource allocation vs each machine’s budget')
                : 'Open the Playground or finish unboxing first';
            capacityInspectorBtn.classList.toggle('edit-active', capacityInspectorOpen);
        }

        // Keep an OPEN Resource Inspector live across structural changes — e.g. Initialize builds the level model, so
        // "By level(s)" must enable (it was disabled pre-init) and the process tables must populate, WITHOUT closing
        // and reopening the panel. The drilled-into row's host/mesh may have been rebuilt → drop the drill + highlight.
        function refreshCapacityInspectorIfOpen() {
            if (!capacityInspectorOpen) return;
            if (typeof inspectionReady === 'function' && !inspectionReady()) { hideInspectionPanel(); return; }
            inspectorExpanded = null;
            focusedInspectionObject = null;
            if (typeof clearSelectionHighlight === 'function') clearSelectionHighlight();
            renderCapacityInspector();
        }

        // Open the single-object Edit panel for a process from the Resource Inspector, remembering enough state to
        // return to the same list. The edit panel takes the shared drawer (capacityInspectorOpen → false meanwhile).
        function openProcessEditFromInspector(procId) {
            if (procId == null) return;
            const meta = { inspectType: 'levelProcess', levelProcId: procId };
            const object = ciSceneObjectForProc(procId);
            inspectorReturnState = {
                mode: inspectorScope.mode,
                machineId: inspectorScope.machineId,
                levels: inspectorScope.levels ? new Set(inspectorScope.levels) : null,
                overOnly: inspectorScope.overOnly,
                sortKey: inspectorSort.key,
                sortDir: inspectorSort.dir,
                expanded: inspectorExpanded
            };
            editFromInspector = true;
            capacityInspectorOpen = false;   // the edit panel owns the drawer now (return restores the inspector)
            showAttributeEditPanel(meta, object, false);   // no re-zoom — the row already focused this process
            decorateEditPanelForInspectorReturn();
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();
        }

        // Add a "← Back to Inspector" button to the edit panel and re-route its Cancel to the inspector (instead of a
        // full close), but ONLY when the edit was launched from the inspector.
        function decorateEditPanelForInspectorReturn() {
            if (!editFromInspector) return;
            const actions = inspectionContent.querySelector('.attribute-edit-actions');
            if (actions && !document.getElementById('backToInspectorBtn')) {
                const back = document.createElement('button');
                back.className = 'mini-action';
                back.id = 'backToInspectorBtn';
                back.type = 'button';
                back.textContent = '← Back to Inspector';
                back.addEventListener('click', returnToInspectorFromEdit);
                actions.insertBefore(back, actions.firstChild);
            }
            // Re-wire Cancel: replace the node to drop its hideInspectionPanel listener, then return to the inspector.
            const cancel = document.getElementById('cancelAttrEditBtn');
            if (cancel) {
                const clone = cancel.cloneNode(true);
                cancel.parentNode.replaceChild(clone, cancel);
                clone.addEventListener('click', returnToInspectorFromEdit);
            }
        }

        // Restore the inspector after an edit (Save / Cancel / Back), re-rendering the same scope/sort/expanded list
        // and re-highlighting the previously-drilled process. Falls back to a full close if the state is gone.
        function returnToInspectorFromEdit() {
            const s = inspectorReturnState;
            editFromInspector = false;
            inspectorReturnState = null;
            if (typeof clearSlaStaging === 'function') clearSlaStaging();
            currentAttributeEditTarget = null;
            if (!s || !inspectionPanel || (typeof inspectionReady === 'function' && !inspectionReady())) { hideInspectionPanel(); return; }
            inspectorScope.mode = s.mode;
            inspectorScope.machineId = s.machineId;
            inspectorScope.levels = s.levels ? new Set(s.levels) : null;
            inspectorScope.overOnly = s.overOnly;
            inspectorSort.key = s.sortKey;
            inspectorSort.dir = s.sortDir;
            inspectorExpanded = s.expanded;
            capacityInspectorOpen = true;
            renderCapacityInspector();
            // Re-highlight + focus the row that was open when Edit was clicked.
            if (inspectorExpanded != null) {
                const obj = ciSceneObjectForProc(inspectorExpanded);
                focusedInspectionObject = null;
                if (obj && typeof focusInspectionObject === 'function') focusInspectionObject(obj);
            }
            inspectionPanel.classList.remove('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'false');
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();
            if (typeof updateBulkEditButtonLabel === 'function') updateBulkEditButtonLabel();
        }
