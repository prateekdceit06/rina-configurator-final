        let pendingConfirmAction = null;
        let pendingCancelAction = null;  // optional callback when a confirm dialog is dismissed (showConfirm opts.onCancel)
        let currentInspection = null;    // {meta, object} of the object shown in Show Details (drives the "Edit" button)

        function showNotification(title, message, opts) {
            if (!appNotification) return;
            pendingConfirmAction = null;
            pendingCancelAction = null;
            if (notificationActions) notificationActions.classList.add('is-hidden');
            if (notificationCloseBtn) notificationCloseBtn.style.display = '';
            if (notificationTitle) notificationTitle.textContent = title || 'Notice';
            if (notificationMessage) {
                if (opts && opts.html) notificationMessage.innerHTML = message || '';
                else notificationMessage.textContent = message || '';
            }
            appNotification.classList.remove('is-hidden');
            appNotification.setAttribute('aria-hidden', 'false');
        }

        // Styled confirm dialog (matches the page) with Confirm / Cancel buttons.
        // Pass opts.html=true to render `message` as HTML (callers MUST escape any user text themselves).
        function showConfirm(title, message, onConfirm, confirmLabel, opts) {
            if (!appNotification) {
                if (typeof onConfirm === 'function') onConfirm();
                return;
            }
            pendingConfirmAction = (typeof onConfirm === 'function') ? onConfirm : null;
            pendingCancelAction = (opts && typeof opts.onCancel === 'function') ? opts.onCancel : null;
            if (notificationTitle) notificationTitle.textContent = title || 'Please confirm';
            if (notificationMessage) {
                if (opts && opts.html) notificationMessage.innerHTML = message || '';
                else notificationMessage.textContent = message || '';
            }
            if (notificationConfirmBtn) notificationConfirmBtn.textContent = confirmLabel || 'Reset';
            if (notificationCancelBtn) notificationCancelBtn.textContent = (opts && opts.cancelLabel) ? opts.cancelLabel : 'Cancel';
            if (notificationActions) notificationActions.classList.remove('is-hidden');
            if (notificationCloseBtn) notificationCloseBtn.style.display = '';
            appNotification.classList.remove('is-hidden');
            appNotification.setAttribute('aria-hidden', 'false');
        }

        // Build the HTML body for a "Reset to Defaults" confirm: what will be removed (working items not in the
        // snapshot) and restored (snapshot items not currently present). `working`/`snapshot` are arrays of
        // {id,name}. Names are HTML-escaped here (the caller passes opts.html=true to showConfirm).
        function buildResetConfirmHtml(label, working, snapshot) {
            const wIds = new Set((working || []).map(x => x && x.id));
            const sIds = new Set((snapshot || []).map(x => x && x.id));
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const removed = (working || []).filter(x => x && !sIds.has(x.id)).map(x => x.name || x.id);
            const restored = (snapshot || []).filter(x => x && !wIds.has(x.id)).map(x => x.name || x.id);
            const list = arr => arr.map(esc).join(', ');
            let html = `Reset ${esc(label)} to your curated default set. <strong>This cannot be undone.</strong><br><br>`;
            html += removed.length
                ? `<strong>Will be removed (${removed.length}):</strong> ${list(removed)}<br><br>`
                : `<strong>Nothing will be removed.</strong><br><br>`;
            if (restored.length) html += `<strong>Will be restored (${restored.length}):</strong> ${list(restored)}<br><br>`;
            html += `Tip: to keep any of the removed items, Cancel and click its <strong>+</strong> to add it to the defaults first.`;
            return html;
        }

        function hideNotification(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            // A dismiss (×/Cancel/Escape) fires the optional onCancel (e.g. "Create new" for the restore hint).
            // The confirm handler clears pendingCancelAction BEFORE calling this, so confirming never fires cancel.
            const cancel = pendingCancelAction;
            pendingConfirmAction = null;
            pendingCancelAction = null;
            if (notificationActions) notificationActions.classList.add('is-hidden');
            if (appNotification) {
                appNotification.classList.add('is-hidden');
                appNotification.setAttribute('aria-hidden', 'true');
            }
            if (typeof cancel === 'function') cancel();
        }

        window.hideRINANotification = hideNotification;

        if (moveNodesBtn) {
            moveNodesBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                toggleMoveNodesMode();
            });
        }
        if (detailsModeBtn) {
            detailsModeBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                toggleDetailsMode();
            });
        }
        if (editAttributesBtn) {
            editAttributesBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                toggleEditAttributesMode();
            });
        }
        if (bulkEditBtn) {
            bulkEditBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                toggleBulkEditPanel();
            });
        }
        if (capacityInspectorBtn) {
            capacityInspectorBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                toggleCapacityInspectorPanel();
            });
        }
        // Overlays are now the "Overlays" viz-group (collapses inline via the generic
        // .viz-group-header binder); driven entirely by the view checkboxes + SLA categories.
        // No opener/close button; `attributeViewPanelOpen` is retired (stays false) — Split is
        // disabled whenever any overlay view is active (activeAttributeViews.size > 0).
        if (typeof appCommSelectBtn !== 'undefined' && appCommSelectBtn) {
            appCommSelectBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                setAppCommSelectMode(!appCommSelectModeEnabled);
            });
        }
        if (typeof appCommExportBtn !== 'undefined' && appCommExportBtn) {
            appCommExportBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                // Export to Slice replaces the Slicing panel's current selection — warn only if there's one to lose.
                const sliceHasSelection = (typeof sliceSelectedLayerIds !== 'undefined' && sliceSelectedLayerIds && sliceSelectedLayerIds.size > 0);
                if (sliceHasSelection && typeof showConfirm === 'function') {
                    showConfirm('Replace the current slice?',
                        'Export to Slice will replace your current Slicing selection — the links you selected there will be lost. Continue?',
                        () => exportAppCommToSlice(), 'Export to Slice');
                } else {
                    exportAppCommToSlice();
                }
            });
        }
        if (typeof appCommClearBtn !== 'undefined' && appCommClearBtn) {
            appCommClearBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                clearAppCommLink();
            });
        }
        if (typeof appCommSourceColorInput !== 'undefined' && appCommSourceColorInput) appCommSourceColorInput.addEventListener('input', handleAppCommColorChange);
        if (typeof appCommDestColorInput !== 'undefined' && appCommDestColorInput) appCommDestColorInput.addEventListener('input', handleAppCommColorChange);
        if (typeof appCommLabelSizeSlider !== 'undefined' && appCommLabelSizeSlider) appCommLabelSizeSlider.addEventListener('input', handleAppCommLabelSizeChange);

        if (attributeViewPanel) {
            attributeViewPanel.addEventListener('change', handleAttributeViewCheckboxChange);
            attributeViewPanel.addEventListener('input', handleAttributeViewColorChange);
        }
        if (attributeLabelSizeSlider) {
            attributeLabelSizeSlider.addEventListener('input', updateAttributeLabelSizeFromSlider);
        }
        if (ribbonThicknessSlider) {
            ribbonThicknessSlider.addEventListener('input', updateRibbonThicknessFromSlider);
        }
        if (ribbonOpacitySlider) {
            ribbonOpacitySlider.addEventListener('input', updateRibbonOpacityFromSlider);
        }
        if (processHaloSlider) {
            processHaloSlider.addEventListener('input', updateProcessHaloFromSlider);
        }
        applyAttributeViewSettings(getStoredAttributeViewSettings(), { persist: false, applyOverlay: false });

        if (notificationCloseBtn) {
            notificationCloseBtn.addEventListener('click', hideNotification);
            notificationCloseBtn.addEventListener('pointerdown', (event) => {
                event.preventDefault();
                event.stopPropagation();
            });
        }
        if (notificationCancelBtn) {
            notificationCancelBtn.addEventListener('click', hideNotification);
        }
        if (notificationConfirmBtn) {
            notificationConfirmBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                const action = pendingConfirmAction;
                pendingCancelAction = null;   // confirm chosen → don't fire the cancel/onCancel path
                hideNotification();
                if (typeof action === 'function') action();
            });
        }
        if (inspectionCloseBtn) {
            inspectionCloseBtn.addEventListener('click', hideInspectionPanel);
        }
        if (attributePanelToggleBtn) attributePanelToggleBtn.addEventListener('click', toggleAttributePanel);
        if (addAttributeBtn) addAttributeBtn.addEventListener('click', addAttributeDefinition);
        // Boolean → default dropdown; probability → unit becomes a 0–1/% scale dropdown. Re-sync on type change.
        if (attributeTypeInput) attributeTypeInput.addEventListener('change', () => {
            if (typeof renderAttributeDefaultControl === 'function') renderAttributeDefaultControl(true);
            if (typeof syncAttributeUnitControl === 'function') syncAttributeUnitControl();
        });
        if (typeof renderAttributeDefaultControl === 'function') renderAttributeDefaultControl(false);
        if (typeof syncAttributeUnitControl === 'function') syncAttributeUnitControl();
        // Show the virtual-link derivation builder in the add form only when scope = Virtual Link.
        if (attributeScopeInput) attributeScopeInput.addEventListener('change', () => { if (typeof updateAttributeAddFormForScope === 'function') updateAttributeAddFormForScope(); });
        if (typeof updateAttributeAddFormForScope === 'function') updateAttributeAddFormForScope();
        if (resetAttributeDefaultsBtn) resetAttributeDefaultsBtn.addEventListener('click', (event) => {
            event.preventDefault(); event.stopPropagation();
            const working = getAttributeDefinitions().filter(d => (d.scope || '') !== 'applicationRequirement');
            const snapshot = getAttributeDefaultsSnapshot();
            showConfirm('Reset attribute definitions?', buildResetConfirmHtml('attribute definitions', working, snapshot),
                () => resetAttributeDefinitionsToDefaults(), 'Reset Defaults', { html: true });
        });
        [attributeNameInput, attributeUnitInput, attributeDefaultInput].forEach(input => {
            if (!input) return;
            input.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') addAttributeDefinition(event);
            });
        });
        if (typeof profilePanelToggleBtn !== 'undefined' && profilePanelToggleBtn) profilePanelToggleBtn.addEventListener('click', toggleProfilePanel);
        if (typeof addProfileBtn !== 'undefined' && addProfileBtn) addProfileBtn.addEventListener('click', addAttributeProfile);
        if (typeof resetProfileDefaultsBtn !== 'undefined' && resetProfileDefaultsBtn) resetProfileDefaultsBtn.addEventListener('click', (event) => {
            event.preventDefault(); event.stopPropagation();
            showConfirm('Reset preset profiles?', buildResetConfirmHtml('preset profiles', getAttributeProfiles(), getAttributeProfilesSnapshot()),
                () => resetAttributeProfilesToDefaults(), 'Reset Defaults', { html: true });
        });
        if (typeof profileScopeInput !== 'undefined' && profileScopeInput) profileScopeInput.addEventListener('change', () => renderProfileValueInputs(profileScopeInput.value));
        if (typeof profileNameInput !== 'undefined' && profileNameInput) {
            profileNameInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') addAttributeProfile(event);
            });
        }
        if (typeof linkCategoryPanelToggleBtn !== 'undefined' && linkCategoryPanelToggleBtn) linkCategoryPanelToggleBtn.addEventListener('click', toggleLinkCategoryPanel);
        if (typeof resetLinkCategoryDefaultsBtn !== 'undefined' && resetLinkCategoryDefaultsBtn) resetLinkCategoryDefaultsBtn.addEventListener('click', (event) => {
            event.preventDefault(); event.stopPropagation();
            showConfirm('Reset link SLA categories?', buildResetConfirmHtml('link SLA categories', getLinkCategories(), getLinkCategoriesSnapshot()),
                () => resetLinkCategoriesToDefaults(), 'Reset Defaults', { html: true });
        });
        if (typeof addLinkCategoryBtn !== 'undefined' && addLinkCategoryBtn) addLinkCategoryBtn.addEventListener('click', addLinkCategory);
        if (typeof linkCategoryNameInput !== 'undefined' && linkCategoryNameInput) {
            linkCategoryNameInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') addLinkCategory(event);
            });
        }
        if (typeof appRequirementPanelToggleBtn !== 'undefined' && appRequirementPanelToggleBtn) appRequirementPanelToggleBtn.addEventListener('click', toggleAppRequirementPanel);
        if (typeof resetAppRequirementDefaultsBtn !== 'undefined' && resetAppRequirementDefaultsBtn) resetAppRequirementDefaultsBtn.addEventListener('click', (event) => {
            event.preventDefault(); event.stopPropagation();
            const working = (typeof appRequirementDefs === 'function') ? appRequirementDefs() : [];
            const snapshot = (typeof getAppRequirementDefaultsSnapshot === 'function') ? getAppRequirementDefaultsSnapshot() : [];
            showConfirm('Reset application requirements?', buildResetConfirmHtml('application requirements', working, snapshot),
                () => resetAppRequirementsToDefaults(), 'Reset Defaults', { html: true });
        });
        if (typeof addAppRequirementBtn !== 'undefined' && addAppRequirementBtn) addAppRequirementBtn.addEventListener('click', addAppRequirement);
        if (typeof appRequirementTypeInput !== 'undefined' && appRequirementTypeInput) appRequirementTypeInput.addEventListener('change', () => { if (typeof syncAppRequirementUnitControl === 'function') syncAppRequirementUnitControl(); });
        if (typeof syncAppRequirementUnitControl === 'function') syncAppRequirementUnitControl();
        if (typeof appRequirementNameInput !== 'undefined' && appRequirementNameInput) {
            appRequirementNameInput.addEventListener('keydown', (event) => {
                if (event.key === 'Enter') addAppRequirement(event);
            });
        }
        // Manager tab bar: bind the tab row + set all panels closed (one-open controller). Runs after each panel's
        // own init so it overrides their individual collapsed state to the unified "all closed" default.
        if (typeof initManagerTabs === 'function') initManagerTabs();

        // "Details" link inside the Initialize summary (#unboxInitMsg) → open the full per-machine/route report.
        const unboxInitMsgEl = document.getElementById('unboxInitMsg');
        if (unboxInitMsgEl) {
            unboxInitMsgEl.addEventListener('click', (e) => {
                const link = e.target && e.target.closest ? e.target.closest('.unbox-init-details') : null;
                if (!link) return;
                e.preventDefault();
                const html = (typeof getInitDetailsHtml === 'function') ? getInitDetailsHtml() : '';
                showNotification('Initialize — resource & route details', html || 'No additional details.', { html: true });
            });
        }

        if (appNotification) {
            appNotification.addEventListener('click', (event) => {
                if (event.target === appNotification) hideNotification(event);
            });
        }
        window.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                hideNotification(event);
                hideInspectionPanel(event);
            }
        });

        // Nodes reachable from a marked app endpoint over a Level's virtual-link adjacency. Used to
        // detect "strays" — non-app survivors that have fallen off the app structure (task: stray
        // finalization). adjacency may be an array (mirror) or an object (nextAdjacency).
        function computeAppConnectedSet(adjacency, members, appSet) {
            const memberSet = members instanceof Set ? members : new Set(members);
            const connected = new Set();
            const queue = [];
            appSet.forEach(id => { if (memberSet.has(id)) { connected.add(id); queue.push(id); } });
            while (queue.length) {
                const n = queue.shift();
                (adjacency[n] || []).forEach(m => {
                    if (memberSet.has(m) && !connected.has(m)) { connected.add(m); queue.push(m); }
                });
            }
            return connected;
        }



        // Canonical, user-facing process-type label — the SINGLE source of truth used by Show Details, Edit
        // (read-only "Process Type" row) and, by matching the same vocabulary, the Bulk Edit categories. Four
        // types only: In-/E-gress Process, Bridging Process, Application Endpoint, Application Endpoint (Stray).
        function canonicalProcessRole(rawRole, nodeId = null) {
            const role = String(rawRole || '').toLowerCase();
            const isSelectedAppEndpoint = nodeId !== null && selectedAppEndpoints && selectedAppEndpoints.has(Number(nodeId));

            if (role.includes('stray')) return 'Application Endpoint (Stray)';
            if (role.includes('application') || isSelectedAppEndpoint) return 'Application Endpoint';
            if (role.includes('bridg')) return 'Bridging Process';
            return 'In-/E-gress Process';
        }
        // The live role TOKEN for a level-model process (what canonicalProcessRole consumes). The stored
        // process-role attribute can be stale ('endpoint' for both ingress/egress AND strays — strays only get
        // their role at close), so the read-only Process Type is always derived from the live process here.
        function levelProcRoleToken(p) {
            if (!p) return 'endpoint';
            const m = p.marks || {};
            // App takes priority over stray (an app endpoint's lineage is appMarked all the way down). A stray's
            // lineage carries `endpointCube` (set at close) rather than `role` below the top band, so detect that
            // too — otherwise lower copies of a stray endpoint read as "In-/E-gress Process".
            if (p.role === 'application' || m.appMarked) return 'application';
            if (p.role === 'stray' || m.endpointCube) return 'stray';
            if (p.role === 'bridge-member' || m.bridgeGroupId) return 'bridging';
            return 'endpoint';
        }
        function isProcessRoleAttr(attr) {
            const n = String(attr && attr.name || '').toLowerCase();
            return n.includes('process role') || n === 'role' || String(attr && attr.id || '') === 'process-role';
        }
        // The (formerly "Plane") band attribute, now surfaced as "Level".
        function isPlaneLevelAttr(attr) {
            const n = String(attr && attr.name || '').toLowerCase();
            return n === 'plane' || n === 'level' || n.includes('plane number') || String(attr && attr.id || '') === 'process-plane';
        }
        // A process's reliability is INHERITED from its host machine (never set independently) — model-managed,
        // read-only everywhere. Matches the process attribute, NOT the machine's own "Machine Reliability".
        function isInheritedReliabilityAttr(attr) {
            const n = String(attr && attr.name || '').toLowerCase();
            return String(attr && attr.id || '') === 'process-inherited-reliability' || (n.includes('inherited') && n.includes('reliability'));
        }

        function displayAttributeName(attr) {
            if (isProcessRoleAttr(attr)) return 'Process Type';
            if (isPlaneLevelAttr(attr)) return 'Level';
            return String(attr && (attr.name || attr.id) || '');
        }

        function formatCompactNumber(value) {
            const num = Number(value);
            if (!Number.isFinite(num)) return String(value);
            if (num !== 0 && Math.abs(num) < 0.000001) return num.toExponential(2);
            if (Math.abs(num) >= 1000) return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
            return Number(num.toFixed(6)).toString();
        }

        function formatPercentValue(value) {
            const num = Number(value);
            if (!Number.isFinite(num)) return String(value);
            const percent = num * 100;
            if (percent > 0 && percent < 0.01) return `${percent.toExponential(2)}%`;
            return `${Number(percent.toFixed(3)).toString()}%`;
        }

        function isProbabilityLikeAttribute(attr) {
            const type = String(attr && attr.type || '').toLowerCase();
            const unit = String(attr && attr.unit || '').toLowerCase();
            if (type.includes('percentage')) return false;   // percentage is its own 0–100 type, not a 0–1 probability
            return type.includes('probability') || unit === '0-1' || unit === 'probability';
        }
        // Percentage TYPE: value is already 0–100 (shown as "X%" with no ×100 — unlike a 0–1 probability).
        function isPercentageAttribute(attr) {
            return String(attr && attr.type || '').toLowerCase().includes('percentage');
        }

        function displayAttributeValue(attr) {
            if (!attr) return '';
            const name = String(attr.name || '').toLowerCase();
            if (isProcessRoleAttr(attr)) return canonicalProcessRole(attr.value);
            if (isUnassignedAttributeValue(attr.value)) return 'NaN';
            // "Level" = the band number itself (a Level-1 process is Level 1, NOT "Wire").
            if (isPlaneLevelAttr(attr)) { const n = Number(attr.value); return Number.isFinite(n) ? String(n) : String(attr.value); }
            if (isPercentageAttribute(attr)) {
                const n = Number(attr.value);
                return Number.isFinite(n) ? `${formatCompactNumber(n)}%` : String(attr.value);
            }
            if (isProbabilityLikeAttribute(attr)) {
                if (name.includes('error')) return formatCompactNumber(attr.value);
                return formatPercentValue(attr.value);
            }
            if (String(attr.type || '').toLowerCase().includes('number')) return formatCompactNumber(attr.value);
            return attr.value;
        }

        function shouldShowAttributeUnit(attr) {
            if (!attr || isUnassignedAttributeValue(attr.value)) return false;
            if (isProcessRoleAttr(attr)) return false;
            if (isPlaneLevelAttr(attr)) return false;
            if (isPercentageAttribute(attr)) return false;   // the "%" is already in the displayed value
            if (isProbabilityLikeAttribute(attr)) return false;
            return !!attr.unit;
        }

        // Per-object value records are kept on attribute deletion (so a restore can recover them), so a deleted
        // attribute leaves "orphan" records. Hide records whose definition no longer exists from inspect/edit.
        function currentAttributeIdSet() {
            try { return new Set(((typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : []).map(d => d && d.id)); }
            catch (e) { return null; }
        }
        function filterDefinedAttributeRecords(values) {
            const ids = currentAttributeIdSet();
            if (!ids || ids.size === 0) return values;          // defensive: never hide everything
            return values.filter(attr => attr && (attr.id === undefined || ids.has(attr.id)));
        }

        // The dependency/derivation note for an attribute row (works for built-in AND custom attrs, all scopes):
        //  · virtual-link  → its composition formula (ƒ min(Bandwidth) …; ruleless/deleted-source → plain hint)
        //  · process attr  → the machine capacity that bounds it (Σ ≤ <machine attr> [auto-allocated])
        //  · machine attr  → the process resource(s) it is the capacity host for (capacity for <attr…>)
        function attributeDependencyNote(attr) {
            if (!attr || typeof getAttributeDefinitions !== 'function') return '';
            const defs = getAttributeDefinitions();
            const def = defs.find(d => d.id === attr.id);
            const scope = (def && def.scope) || attr.scope;
            if (scope === 'virtualLink' && def && typeof derivationSummary === 'function') {
                const f = derivationSummary(def);
                if (!f) return '';
                return /^(not derived|source attribute deleted)/.test(f) ? ` · ${f}` : ` · ƒ ${f}`;
            }
            if (scope === 'higherPlaneNode' && def && def.constraint && def.constraint.machineAttr) {
                const m = defs.find(d => d.id === def.constraint.machineAttr);
                return ` · Σ ≤ ${m ? m.name : 'a deleted machine attribute'}${def.constraint.autoAllocate ? ' (auto-allocated)' : ''}`;
            }
            if (scope === 'physicalNode' && def) {
                const consumers = defs.filter(d => d && d.scope === 'higherPlaneNode' && d.constraint && d.constraint.machineAttr === def.id).map(d => d.name);
                if (consumers.length) return ` · capacity for ${consumers.join(', ')}`;
            }
            return '';
        }

        function attributesToRows(attributes) {
            const values = filterDefinedAttributeRecords(Object.values(attributes || {}));
            if (values.length === 0) {
                return '<div class="inspection-empty">No attributes are associated with this element yet.</div>';
            }

            return `<div class="attribute-table">${values.map(attr => {
                const derivExtra = attributeDependencyNote(attr);   // dependency/derivation note (all scopes; see helper)
                return `
                <div class="attribute-row">
                    <strong>${escapeHtml(displayAttributeName(attr))}</strong>
                    <span class="${isUnassignedAttributeValue(attr.value) ? 'attribute-value-missing' : ''}">${escapeHtml(displayAttributeValue(attr))}${shouldShowAttributeUnit(attr) ? ' ' + escapeHtml(attr.unit) : ''}</span>
                    <small>${escapeHtml(attr.type || 'value')}${attr.derived ? ' · derived' : ' · assigned'}${escapeHtml(derivExtra)}</small>
                </div>
            `; }).join('')}</div>`;
        }

        // Render the Details prose (plain text with \n, "header:" lines, "•"/"–" bullets) as structured, escaped HTML.
        // Preserves the existing wording — only formats it (sub-headings + bullet lists + paragraphs).
        function formatDetailsHtml(text) {
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const raw = String(text == null ? '' : text).trim();
            if (!raw) return '<p class="detail-p">No details available.</p>';
            let html = '';
            let listOpen = false;
            const closeList = () => { if (listOpen) { html += '</ul>'; listOpen = false; } };
            raw.split('\n').forEach(line => {
                const t = line.trim();
                if (!t) { closeList(); return; }                       // blank line → group break (margins handle spacing)
                if (/^[•–-]\s*/.test(t)) {                              // bullet (• or leading en/hyphen dash)
                    if (!listOpen) { html += '<ul class="detail-list">'; listOpen = true; }
                    html += `<li>${esc(t.replace(/^[•–-]\s*/, ''))}</li>`;
                    return;
                }
                closeList();
                if (/:\s*$/.test(t)) { html += `<div class="detail-subhead">${esc(t.replace(/:\s*$/, ''))}</div>`; return; }  // "Header:" line
                html += `<p class="detail-p">${esc(t)}</p>`;
            });
            closeList();
            return html;
        }

        // Display a scope/cable pairKey ("0_4") in the readable "0–4" form (internal keys stay "0_4").
        function formatScopeKey(key) { return String(key).replace(/_/g, '–'); }
        function formatScopeList(arr) { return (arr && arr.length) ? arr.map(formatScopeKey).join(', ') : '—'; }

        function getInspectionData(meta) {
            if (!baseTopology || !baseTopology.attributes) return null;
            const data = baseTopology.attributes;

            if (meta.inspectType === 'machine') {
                return {
                    title: `Machine / Node ${meta.nodeId}`,
                    meta: `Physical cube · owns total resources shared by processes`,
                    attributes: data.physicalNodes ? data.physicalNodes[meta.nodeId] : null,
                    extraHtml: renderMachineBudgetHtml(meta.nodeId),
                    explanation: makePhysicalExplanation('Machine / node', meta.nodeId)
                };
            }

            if (meta.inspectType === 'process') {
                const planeNumber = meta.dataLayer || 1;
                const rawRole = meta.role || 'source-destination';
                const processType = canonicalProcessRole(rawRole, meta.nodeId);
                const attrs = data.processes && data.processes[planeNumber] ? data.processes[planeNumber][meta.nodeId] : null;
                const displayAttrs = attrs ? JSON.parse(JSON.stringify(attrs)) : null;
                if (displayAttrs) {
                    Object.values(displayAttrs).forEach(attr => {
                        if (String(attr.name || '').toLowerCase().includes('process role')) {
                            attr.value = processType;
                        }
                    });
                }
                const machineAttrs = data.physicalNodes ? data.physicalNodes[meta.nodeId] : null;
                const machineCompute = describeAttributeValue(machineAttrs, ['total compute', 'compute capacity']);
                const machineBuffer = describeAttributeValue(machineAttrs, ['total buffer', 'storage', 'buffer']);
                const machineReliability = describeAttributeValue(machineAttrs, ['machine reliability', 'reliability']);

                let typeExplanation = `This is an in-/e-gress (pass-through) process that carries its link up unchanged to the next level.`;
                if (processType === 'Bridging Process') {
                    typeExplanation = `This bridging process helps realize one or more higher-plane virtual links using services from the lower plane.`;
                } else if (processType.indexOf('Application Endpoint') === 0) {
                    typeExplanation = `This application endpoint persists across the recursive planes and participates in the Application Level/service abstraction.`;
                }

                const autoNote = meta.autoClassified ? ' (auto-classified)' : '';
                return {
                    title: `${planeDisplayLabel(planeNumber)} ${processType}${autoNote} ${meta.nodeId}`,
                    meta: `Process sphere · runs on machine/node ${meta.nodeId} · type: ${processType}${meta.autoClassified ? ' · auto-classified (never used as a bridge, so carried up as an application endpoint)' : ''}`,
                    attributes: displayAttrs,
                    explanation: [
                        `This is a ${processType.toLowerCase()} running on machine/node ${meta.nodeId}.`,
                        typeExplanation,
                        `It receives a share of the machine's resources rather than owning independent hardware.`,
                        '',
                        `Machine resource pool:`,
                        `• Total compute: ${machineCompute}`,
                        `• Total buffer/storage: ${machineBuffer}`,
                        `• Machine reliability: ${machineReliability}`
                    ].join('\n')
                };
            }

            if (meta.inspectType === 'physicalLink') {
                const lk = physicalLaneAttrKey(meta.linkKey, meta.laneIndex);
                const attrs = data.physicalLinks ? data.physicalLinks[lk] : null;
                const laneNote = (meta.laneTotal > 1) ? ` · cable ${(meta.laneIndex || 0) + 1} of ${meta.laneTotal}` : '';
                return {
                    title: `Wire Physical Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}${laneNote}`,
                    meta: `Base physical link between machines${laneNote ? ' (one of several parallel cables)' : ''}`,
                    attributes: attrs,
                    // No SLA card on the Wire — SLA is a Level/flow concept (A7).
                    explanation: makePhysicalExplanation('Physical link', meta.endpoints ? meta.endpoints.join('–') : meta.linkKey)
                };
            }

            if (meta.inspectType === 'virtualLink') {
                const layer = meta.dataLayer;
                const planeNumber = layer + 1;
                const attrs = data.virtualLinks && data.virtualLinks[layer] ? data.virtualLinks[layer][meta.linkKey] : null;
                return {
                    title: `${planeDisplayLabel(planeNumber)} Virtual Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}`,
                    meta: `Derived from ${planeDisplayLabel(layer)} only · ${meta.laneType || 'virtual'} realization`,
                    attributes: attrs,
                    extraHtml: (typeof renderLinkSlaCardHtml === 'function') ? renderLinkSlaCardHtml(slaLinkRef(meta), attrs, { editable: false }) : '',
                    explanation: data.virtualLinkExplanations && data.virtualLinkExplanations[layer]
                        ? data.virtualLinkExplanations[layer][meta.linkKey]
                        : `This virtual link belongs to ${planeDisplayLabel(planeNumber)} and abstracts service from ${planeDisplayLabel(layer)}.`
                };
            }

            if (meta.inspectType === 'applicationLink') {
                const attrs = data.applicationLevel && data.applicationLevel.virtualLinks ? data.applicationLevel.virtualLinks[meta.linkKey] : null;
                return {
                    title: `Application Level Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}`,
                    meta: `Final service abstraction exposed to the application`,
                    attributes: attrs,
                    extraHtml: (typeof renderLinkSlaCardHtml === 'function') ? renderLinkSlaCardHtml(slaLinkRef(meta), attrs, { editable: false }) : '',
                    explanation: data.applicationLevel && data.applicationLevel.explanations
                        ? data.applicationLevel.explanations[meta.linkKey]
                        : `This Application Level link is the final service abstraction between selected application endpoints.`
                };
            }

            // ---- Recursive Level Model (1c-1): structural process inspect + derived-QoS link inspect ----
            if (meta.inspectType === 'levelProcess' && typeof getLevelModel === 'function') {
                const lm = getLevelModel();
                if (!lm) return null;
                if (typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);
                const id = meta.levelProcId;
                const bridge = lm.bridges && lm.bridges[id];
                const budgetHtml = (typeof renderMachineBudgetHtml === 'function')
                    ? renderMachineBudgetHtml(bridge ? bridge.machineId : (lm.processes[id] ? lm.processes[id].machineId : meta.machineId)) : '';
                if (bridge) {
                    const scopes = bridge.coveredScopes || [];
                    return {
                        title: `Bridging Process · machine ${bridge.machineId} · Level ${bridge.band}`,
                        meta: `Bridging Process — joins ${(bridge.memberProcessIds || []).length} lower link(s) into one through-connection`,
                        attributes: bridge.attributes || {},
                        extraHtml: budgetHtml,
                        explanation: [
                            `This bridge is an IPC bridging process on machine ${bridge.machineId}, at Level ${bridge.band}.`,
                            `It combines ${(bridge.memberProcessIds || []).length} same-machine processes from the level below into ONE through-connection, emitting a single higher-level virtual link (a "contraction") that hides those lower hops.`,
                            `Resources: its compute/buffer are allocated from machine ${bridge.machineId}'s total capacity (see the budget above) and are editable per-process in Edit mode.`,
                            `Scope = the physical hops this bridge spans end-to-end: ${formatScopeList(scopes)}.`
                        ].join('\n')
                    };
                }
                const p = lm.processes[id];
                if (!p) return null;
                const roleToken = levelProcRoleToken(p);                 // live classification (handles strays)
                const roleLabel = canonicalProcessRole(roleToken);       // unified Process Type label
                const roleNote = p.role === 'application' ? 'a service endpoint exposed to the Application Level (user-marked).'
                    : p.role === 'stray' ? 'a left-over endpoint auto-promoted at closing (it was never bridged).'
                    : p.role === 'bridge-member' ? 'one of the lower processes a bridge on this machine combines into a through-connection.'
                    : 'a pass-through (ingress/egress) port that carries its link up unchanged to the next level.';
                const scopes = p.coveredScopes || [];
                // Show the live Process Type in the read-only attribute row (the stored token can be stale).
                const displayAttrs = p.attributes ? JSON.parse(JSON.stringify(p.attributes)) : {};
                Object.values(displayAttrs).forEach(attr => { if (isProcessRoleAttr(attr)) attr.value = roleToken; });
                return {
                    title: `${roleLabel} · machine ${p.machineId} · Level ${p.band}`,
                    meta: `${roleLabel} · independent IPC process on machine ${p.machineId}`,
                    attributes: displayAttrs,
                    extraHtml: budgetHtml,
                    explanation: [
                        `This is a ${roleLabel.toLowerCase()} — an independent IPC process on machine ${p.machineId}, at Level ${p.band}. It is ${roleNote}`,
                        `Resources: its compute/buffer are allocated from machine ${p.machineId}'s total capacity (see the budget above) and are editable per-process in Edit mode.`,
                        `Scope = the physical hops its link spans: ${formatScopeList(scopes)}.`
                    ].join('\n')
                };
            }

            if (meta.inspectType === 'levelLink' && typeof getLevelModel === 'function') {
                const lm = getLevelModel();
                if (!lm) return null;
                const layer = lm.layers[meta.levelLayerId];
                if (!layer) return null;
                const a = lm.processes[layer.endA], b = lm.processes[layer.endB];
                const attrs = (typeof deriveLevelLayerAttributes === 'function') ? deriveLevelLayerAttributes(layer) : null;
                const scopes = layer.coveredScopes || [];
                const ends = `${a ? a.machineId : '?'}–${b ? b.machineId : '?'}`;
                // R3 — realization mapping: the realizing links at each lower level + the exact physical cables.
                const tree = (typeof levelLayerRealizationTree === 'function') ? levelLayerRealizationTree(layer) : { perBand: {}, cables: [] };
                const cableList = tree.cables.map(c => `${formatScopeKey(c.key)}#${c.lane}`);
                const perBandLines = Object.keys(tree.perBand).map(Number).sort((x, y) => y - x).map(band => {
                    const ids = tree.perBand[band] || [];
                    const labels = ids.map(id => {
                        const l = lm.layers[id]; if (!l) return id;
                        const pa = lm.processes[l.endA], pb = lm.processes[l.endB];
                        const mp = `${pa ? pa.machineId : '?'}–${pb ? pb.machineId : '?'}`;
                        return l.cableId ? `${mp} (${l.cableId})` : mp;
                    });
                    return `   – Level ${band}: ${labels.join(', ')}`;
                });
                const realizationLines = [
                    `Realization mapping (the specific links/cables that realize it):`,
                    ...(perBandLines.length ? perBandLines : ['   – (realized directly by the physical plane)']),
                    `   – Physical cables: ${cableList.length ? cableList.join(', ') : formatScopeList(scopes)}`
                ];
                return {
                    title: `Level ${layer.band} Link ${ends}`,
                    meta: `${layer.realization && layer.realization.type === 'contracted' ? 'Contracted route' : 'Derived virtual link'} · realized by ${cableList.length || scopes.length} physical cable(s) · ${layer.kind || 'virtual'}`,
                    attributes: attrs,
                    // R4 — SLA report card driven by the realization-composed (R3) attributes of THIS specific route.
                    extraHtml: (typeof renderLinkSlaCardHtml === 'function')
                        ? renderLinkSlaCardHtml(meta.slaRef || (typeof levelLayerSlaRef === 'function' ? levelLayerSlaRef(layer) : ('lm_' + layer.id)), attrs, { editable: false })
                        : '',
                    explanation: [
                        `This Level-${layer.band} virtual link connects machines ${ends}. It is an abstraction: its QoS is DERIVED by composing the exact physical cables that realize it (not stored directly).`,
                        `• Scope (physical hops it spans): ${formatScopeList(scopes)}`,
                        `• Latency = sum of the cables`,
                        `• Bandwidth = min of the cables`,
                        `• Reliability = product of the cables (including the reliability of any bridge machines on the route)`,
                        ...realizationLines,
                        `To change these values, edit those specific Wire cables (per parallel lane) — this link follows them.`
                    ].join('\n')
                };
            }

            return null;
        }


        // The shared "Selection Highlight" color (Colors panel → #selectionColor) used for ALL object selection:
        // Show Details, Edit, Bulk Edit, and Slicing. Falls back to magenta if the picker isn't present.
        function selectionHighlightHex() {
            const el = document.getElementById('selectionColor');
            const v = el && el.value ? el.value : '#ff48c4';
            return /^#?[0-9a-fA-F]{6}$/.test(v) ? (v[0] === '#' ? v : '#' + v) : '#ff48c4';
        }
        function selectionHighlightInt() {
            const n = parseInt(selectionHighlightHex().slice(1), 16);
            return Number.isFinite(n) ? n : 0xff48c4;
        }

        // Re-apply the current selection color to any live highlights (single inspect highlight + bulk-edit halos),
        // so changing the color updates them immediately. Called when #selectionColor changes.
        function refreshSelectionHighlights() {
            if (selectedDetailObject) makeSelectionHighlight(selectedDetailObject);
            if (typeof bulkSelection !== 'undefined' && bulkSelection && bulkSelection.size) {
                bulkSelection.forEach(entry => {
                    if (!entry || !entry.object) return;
                    const h = entry.halo;
                    if (h) { if (h.parent) h.parent.remove(h); if (h.geometry && h.geometry.dispose) h.geometry.dispose(); if (h.material && h.material.dispose) h.material.dispose(); }
                    entry.halo = createHaloFor(entry.object);
                });
            }
        }

        function clearSelectionHighlight() {
            selectedDetailObject = null;
            if (selectedHighlightObject) {
                if (selectedHighlightObject.parent) selectedHighlightObject.parent.remove(selectedHighlightObject);
                if (selectedHighlightObject.geometry && selectedHighlightObject.geometry.dispose) selectedHighlightObject.geometry.dispose();
                if (selectedHighlightObject.material && selectedHighlightObject.material.dispose) selectedHighlightObject.material.dispose();
                selectedHighlightObject = null;
            }
        }

        function makeSelectionHighlight(object) {
            clearSelectionHighlight();
            if (!object || !object.geometry) return;
            selectedDetailObject = object;

            const highlightColor = selectionHighlightInt();
            let highlight;

            if (object.isLine || object.type === 'Line' || object.type === 'LineSegments') {
                const mat = new THREE.LineBasicMaterial({
                    color: highlightColor,
                    transparent: true,
                    opacity: 0.96,
                    linewidth: 2
                });
                highlight = object.type === 'LineSegments'
                    ? new THREE.LineSegments(object.geometry.clone(), mat)
                    : new THREE.Line(object.geometry.clone(), mat);
                if (typeof highlight.computeLineDistances === 'function') highlight.computeLineDistances();
            } else if (object.isMesh) {
                const mat = new THREE.MeshBasicMaterial({
                    color: highlightColor,
                    transparent: true,
                    opacity: 0.42,
                    wireframe: true,
                    depthWrite: false
                });
                highlight = new THREE.Mesh(object.geometry.clone(), mat);
                highlight.scale.copy(object.scale || new THREE.Vector3(1, 1, 1)).multiplyScalar(1.22);
            } else {
                return;
            }

            highlight.position.copy(object.position || new THREE.Vector3());
            highlight.rotation.copy(object.rotation || new THREE.Euler());
            highlight.quaternion.copy(object.quaternion || new THREE.Quaternion());
            highlight.userData.selectionHighlight = true;

            const parent = object.parent || networkGroup;
            parent.add(highlight);
            selectedHighlightObject = highlight;
        }

        // Build a standalone halo for an object (same geometry logic as makeSelectionHighlight, but returns the
        // mesh/line instead of owning the single-selection slot — used for multi-select bulk picking). Uses the
        // shared Selection Highlight color unless an explicit colorHex is passed.
        function createHaloFor(object, colorHex, opts) {
            if (!object || !object.geometry) return null;
            const color = (colorHex !== undefined && colorHex !== null) ? colorHex : selectionHighlightInt();
            const o = opts || {};
            const meshOpacity = o.meshOpacity != null ? o.meshOpacity : 0.95;
            const lineOpacity = o.lineOpacity != null ? o.lineOpacity : 0.96;
            const meshScale = o.meshScale != null ? o.meshScale : 1.42;
            let halo;
            if (object.isLine || object.type === 'Line' || object.type === 'LineSegments') {
                const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: lineOpacity, linewidth: 2 });
                halo = object.type === 'LineSegments'
                    ? new THREE.LineSegments(object.geometry.clone(), mat)
                    : new THREE.Line(object.geometry.clone(), mat);
                if (typeof halo.computeLineDistances === 'function') halo.computeLineDistances();
            } else if (object.isMesh) {
                // Stronger, always-on-top wireframe shell so a selected process/bridge sphere is clearly identifiable.
                const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: meshOpacity, wireframe: true, depthWrite: false, depthTest: false });
                halo = new THREE.Mesh(object.geometry.clone(), mat);
                halo.scale.copy(object.scale || new THREE.Vector3(1, 1, 1)).multiplyScalar(meshScale);
                halo.renderOrder = 999;   // draw above the spheres
            } else {
                return null;
            }
            halo.position.copy(object.position || new THREE.Vector3());
            halo.rotation.copy(object.rotation || new THREE.Euler());
            halo.quaternion.copy(object.quaternion || new THREE.Quaternion());
            halo.userData.selectionHighlight = true;   // never itself pickable
            (object.parent || networkGroup).add(halo);
            return halo;
        }


        function pickInspectableObjectFromEvent(event, opts) {
            // Pickable either in the fully-unboxed view, OR in the Playground (Wire machines +
            // physical links — task T3). Otherwise (mid-unbox / boxed) nothing is inspectable.
            // opts.preferLinks (slicing) keeps links winning near a node; default biases toward the NODE so process
            // nodes are easy to click even though their connecting links sit right at the node centre.
            opts = opts || {};
            if (!currentRenderState) return null;
            const legacyReady = recursiveOverlaysBuilt && currentUnboxProgress >= 0.995;
            const levelReady = (typeof levelUnboxActive === 'function' && levelUnboxActive()) && currentUnboxProgress >= 0.995;
            // Task J: NO early-out — the physical Wire (machines + physical links) is inspectable in EVERY state,
            // including before unboxing. Level objects remain gated below (levelInspectOk / levelProcOkInPlayground),
            // so pre-unbox / collapsed only the Wire is pickable, per the agreed rule.

            const rect = renderer.domElement.getBoundingClientRect();
            pointerToSceneNDC(event, inspectPointer);
            inspectRaycaster.setFromCamera(inspectPointer, camera);
            // Viewport inset for the world→screen-pixel projections below (must match what's drawn).
            const vpL = (typeof sceneViewportInsetPx === 'function') ? sceneViewportInsetPx() : 0;
            const vpW = Math.max(1, rect.width - vpL);

            const objects = [];
            // Unboxed (closed) view → ALL level objects are inspectable. In the PLAYGROUND the level model is now
            // rendered, so its PROCESSES (+bridges) are selectable/editable there too — but level LINKS stay
            // closed-only (their inspect exposes the SLA card / derived-link QoS, which is a closed-architecture
            // feature). The marking tools (Bridge/App/Clear) keep click priority via the earlier dispatch.
            const levelInspectOk = levelReady && (typeof playgroundOpen === 'undefined' || !playgroundOpen);
            const levelRendered = (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel)
                && (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked)
                && (typeof levelModelGroup !== 'undefined' && levelModelGroup);
            const levelProcOkInPlayground = !!(levelRendered && (typeof playgroundOpen !== 'undefined' && playgroundOpen));
            networkGroup.traverse(obj => {
                if (
                    obj.userData &&
                    obj.userData.inspectable &&
                    obj.visible &&
                    !obj.userData.selectionHighlight &&
                    !obj.userData.splitReplacement
                ) {
                    if (obj.userData.levelModel) {
                        const isProc = obj.userData.inspectType === 'levelProcess';
                        if (!(levelInspectOk || (levelProcOkInPlayground && isProc))) return;
                    }
                    objects.push(obj);
                }
            });

            // ---- Picking: DEPTH-INDEPENDENT on-screen pixel proximity (Lever 1) ----
            // The old line test used a raycast Line threshold = worldPerPixel(focal)·14, calibrated to ONE depth
            // (the camera target). A link nearer/farther than that depth got a SMALLER effective tolerance, so the
            // ray could miss a link the cursor was visually on (the "clear link still misses" complaint). Fix:
            //  • LINES: measure the true SCREEN-SPACE pixel distance from the cursor to each line's PROJECTED
            //    polyline. A real 14px everywhere, regardless of depth → "cursor on the visible link, nothing
            //    behind it → it selects." Near-ties prefer the FRONT-most (nearest-camera) lane.
            //  • PROCESSES: still offered by projected CENTRE with NODE_BIAS (a process near a converging line still
            //    wins when you aim at it); clicking along a link's body still picks the link.
            //  • MESHES (Wire machine cubes, legacy): exact ray-pierce. A mesh BEHIND the line never steals a link in
            //    front of it — EXCEPT a machine cube the cursor is literally over, which wins over a link converging
            //    on it (machines used to lose those clicks to the converging Wire link). Empty clicks (> tol) → null.
            const LINK_TOLERANCE = 14;   // px — screen-space distance to a link's projected polyline
            const PROC_TOLERANCE = 20;   // px — process sphere-centre click radius (generous: nodes are small targets)
            // px a node may be FARTHER from the cursor than the nearest link and still win — because links converge ON
            // the node, so right at a node a link is almost always marginally closer than the node centre. The bias
            // lets "aim at the node" win there; clicking along a link's body (well away from a node) still picks the
            // link. Slicing (preferLinks) sets bias 0 so links keep priority near nodes.
            const NODE_BIAS = opts.preferLinks ? 0 : 9;
            const FRONT_TIE = 1.5;       // px — within this, the nearer-camera candidate wins (visible-on-top)
            const projV = new THREE.Vector3();
            const tmpPos = new THREE.Vector3();
            const curX = event.clientX - rect.left;
            const curY = event.clientY - rect.top;
            const screenDistOfPoint = (pt) => {
                projV.copy(pt).project(camera);
                const sx = vpL + (projV.x * 0.5 + 0.5) * vpW;
                const sy = (-projV.y * 0.5 + 0.5) * rect.height;
                return Math.hypot(sx - curX, sy - curY);
            };
            const segDistPx = (ax, ay, bx, by) => {
                const dx = bx - ax, dy = by - ay;
                const l2 = dx * dx + dy * dy;
                let t = l2 ? ((curX - ax) * dx + (curY - ay) * dy) / l2 : 0;
                t = Math.max(0, Math.min(1, t));
                return Math.hypot(curX - (ax + t * dx), curY - (ay + t * dy));
            };
            // LINES — screen-space distance to the projected polyline; MESHES collected for ray-pierce.
            let bestLine = null, bestLinePx = Infinity, bestLineDist = Infinity;
            const meshObjects = [];
            objects.forEach(o => {
                if (!o.isLine) { meshObjects.push(o); return; }
                const g = o.geometry;
                if (!g || !g.attributes || !g.attributes.position) return;
                const pa = g.attributes.position, n = pa.count, seg = !!o.isLineSegments;
                let prevX = 0, prevY = 0, prevD = 0, havePrev = false;
                let lineMinPx = Infinity, lineMinDist = Infinity;
                for (let i = 0; i < n; i++) {
                    tmpPos.set(pa.getX(i), pa.getY(i), pa.getZ(i));
                    o.localToWorld(tmpPos);
                    const camD = camera.position.distanceTo(tmpPos);
                    projV.copy(tmpPos).project(camera);
                    if (projV.z > 1) { havePrev = false; continue; }   // vertex behind the camera
                    const sx = vpL + (projV.x * 0.5 + 0.5) * vpW;
                    const sy = (-projV.y * 0.5 + 0.5) * rect.height;
                    let d, dist;
                    if (havePrev) { d = segDistPx(prevX, prevY, sx, sy); dist = Math.min(prevD, camD); }
                    else { d = Math.hypot(sx - curX, sy - curY); dist = camD; }
                    if (d < lineMinPx) { lineMinPx = d; lineMinDist = dist; }
                    havePrev = seg ? (i % 2 === 0) : true;
                    prevX = sx; prevY = sy; prevD = camD;
                }
                const better = (lineMinPx < bestLinePx - FRONT_TIE) ||
                    (Math.abs(lineMinPx - bestLinePx) <= FRONT_TIE && lineMinDist < bestLineDist);
                if (better) { bestLine = o; bestLinePx = lineMinPx; bestLineDist = lineMinDist; }
            });
            // MESHES — exact ray-pierce (machines/cubes/legacy). Level processes also offered by projected centre.
            const meshHits = inspectRaycaster.intersectObjects(meshObjects, false);
            let bestMesh = null, bestMeshPx = Infinity;
            if (meshHits.length) { bestMesh = meshHits[0]; bestMeshPx = screenDistOfPoint(meshHits[0].point); }
            let bestProc = null, bestProcPx = Infinity;
            objects.forEach(o => {
                if (!o.isMesh || !o.userData || o.userData.inspectType !== 'levelProcess') return;
                o.getWorldPosition(tmpPos);
                const d = screenDistOfPoint(tmpPos);
                if (d < bestProcPx) { bestProcPx = d; bestProc = o; }
            });
            const haveLink = bestLine && bestLinePx <= LINK_TOLERANCE;
            const haveProc = bestProc && bestProcPx <= PROC_TOLERANCE;
            const meshNotProc = bestMesh && !(bestMesh.object.userData && bestMesh.object.userData.inspectType === 'levelProcess');
            // A machine cube the ray LITERALLY pierces (cursor over its footprint) is a deliberate target → it wins
            // over a physical link converging on it, even when a link vertex is marginally nearer the camera (the old
            // `bestMesh.distance <= bestLineDist` front-test made converging Wire links steal machine clicks). This is
            // precise (only when actually over the cube), so clicking a link mid-body — where no cube is pierced —
            // still selects the link.
            const meshIsMachine = bestMesh && bestMesh.object.userData && bestMesh.object.userData.inspectType === 'machine';
            let hitObject = null;
            if (haveProc && (!haveLink || bestProcPx <= bestLinePx + NODE_BIAS)) hitObject = bestProc;  // node priority near a node (biased)
            else if (meshNotProc && bestMeshPx <= LINK_TOLERANCE && (bestMesh.distance <= bestLineDist || meshIsMachine)) hitObject = bestMesh.object; // mesh in FRONT of the line, or a machine the cursor is on
            else if (haveLink) hitObject = bestLine;                                                  // the link the cursor is on
            else if (haveProc) hitObject = bestProc;
            else if (bestMesh && bestMeshPx <= PROC_TOLERANCE) hitObject = bestMesh.object;
            if (!hitObject) return null;
            const meta = hitObject.userData;
            let highlightObject = hitObject;
            if (meta && meta.hitTarget) {
                networkGroup.traverse(obj => {
                    if (
                        obj !== hitObject &&
                        obj.visible &&
                        obj.userData &&
                        obj.userData.inspectable &&
                        obj.userData.inspectType === meta.inspectType &&
                        obj.userData.nodeId === meta.nodeId &&
                        obj.userData.dataLayer === meta.dataLayer &&
                        obj.userData.role === meta.role &&
                        !obj.userData.hitTarget
                    ) {
                        highlightObject = obj;
                    }
                });
            }
            return { meta, object: highlightObject };
        }

        function isReadOnlyEditAttribute(attr, target) {
            if (!target || target.readOnly) return true;
            if (isProcessRoleAttr(attr)) return true;
            if (isPlaneLevelAttr(attr)) return true;
            if (isInheritedReliabilityAttr(attr)) return true;   // inherited from the host machine — never editable
            return false;
        }

        function formatBudgetNumber(n) {
            const num = Number(n);
            if (!Number.isFinite(num)) return String(n);
            return Math.round(num * 100) / 100;
        }

        // Total / Allotted / Free summary for a machine's compute & buffer capacity. Pass `override` (a budget-like
        // object) to show a PROJECTED budget that reflects the value currently being edited (live blur readout).
        // Friendly labels for the built-in budget rows (keeps the display byte-identical to the old compute/buffer
        // grid); any custom constraint falls back to its machine attribute name + unit.
        const BUDGET_ROW_LABELS = { 'machine-compute': 'Compute (cores)', 'machine-buffer': 'Buffer (GB)' };
        // Plain (unescaped) label for a per-constraint budget row — built-ins keep their canonical labels, custom
        // constraints read "<machine attr> (<unit>)". Shared by the budget box + the Edit/Bulk over-capacity warnings.
        function budgetRowPlainLabel(row) {
            return BUDGET_ROW_LABELS[row.machineAttrId] || `${row.machineName || ''}${row.unit ? ' (' + row.unit + ')' : ''}`;
        }
        // Build a "Compute (cores) 9/8; GPU (units) 60/50" summary of the over-capacity rows in a budget.
        function overCapacitySummary(budget) {
            const rows = budget && Array.isArray(budget.rows) ? budget.rows.filter(r => r.over) : [];
            return rows.map(r => `${budgetRowPlainLabel(r)} ${formatBudgetNumber(r.used)}/${formatBudgetNumber(r.total)}`).join('; ');
        }
        function renderMachineBudgetHtml(machineId, override) {
            if (typeof computeMachineBudget !== 'function') return '';
            const b = override || computeMachineBudget(machineId);
            const rows = Array.isArray(b.rows) ? b.rows : null;
            if (!rows) {
                // Fallback to the legacy two-row render if rows aren't available (shouldn't happen post-T2).
                const overC = b.freeCompute < -1e-9, overB = b.freeBuffer < -1e-9;
                return `<div id="machineBudgetBox" class="machine-budget"><div class="machine-budget-title">Capacity Budget</div><div class="machine-budget-grid"><span class="machine-budget-head"></span><span class="machine-budget-head">Total</span><span class="machine-budget-head">Allotted</span><span class="machine-budget-head">Free</span><span class="machine-budget-label">Compute (cores)</span><span>${formatBudgetNumber(b.totalCompute)}</span><span>${formatBudgetNumber(b.allottedCompute)}</span><span class="${overC ? 'machine-budget-over' : 'machine-budget-free'}">${formatBudgetNumber(b.freeCompute)}</span><span class="machine-budget-label">Buffer (GB)</span><span>${formatBudgetNumber(b.totalBuffer)}</span><span>${formatBudgetNumber(b.allottedBuffer)}</span><span class="${overB ? 'machine-budget-over' : 'machine-budget-free'}">${formatBudgetNumber(b.freeBuffer)}</span></div>${(overC || overB) ? '<div class="machine-budget-warn">⚠ Over budget: allocations exceed the machine total. Lower an allocation or raise the machine total.</div>' : ''}</div>`;
            }
            if (!rows.length) return '';   // no active capacity constraints → no budget box
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const labelFor = (row) => esc(budgetRowPlainLabel(row));
            let anyOver = false;
            const cells = rows.map(row => {
                const over = row.free < -1e-9; if (over) anyOver = true;
                return `<span class="machine-budget-label">${labelFor(row)}</span>`
                    + `<span>${formatBudgetNumber(row.total)}</span>`
                    + `<span>${formatBudgetNumber(row.used)}</span>`
                    + `<span class="${over ? 'machine-budget-over' : 'machine-budget-free'}">${formatBudgetNumber(row.free)}</span>`;
            }).join('');
            return `
                <div id="machineBudgetBox" class="machine-budget">
                    <div class="machine-budget-title">Capacity Budget</div>
                    <div class="machine-budget-grid">
                        <span class="machine-budget-head"></span>
                        <span class="machine-budget-head">Total</span>
                        <span class="machine-budget-head">Allotted</span>
                        <span class="machine-budget-head">Free</span>
                        ${cells}
                    </div>
                    ${anyOver ? '<div class="machine-budget-warn">⚠ Over budget: allocations exceed the machine total. Lower an allocation or raise the machine total.</div>' : ''}
                </div>
            `;
        }

        // Budget that reflects the value being edited right now (uncommitted), for the live blur readout.
        function projectedMachineBudgetForEdit() {
            const ctx = currentAttributeEditTarget;
            const t = ctx && ctx.target;
            if (!t || typeof computeMachineBudget !== 'function') return null;
            let machineId = null;
            if (t.kind === 'machine') machineId = t.nodeId;
            else if (t.kind === 'process') machineId = ctx.meta ? ctx.meta.nodeId : null;
            else if (t.kind === 'levelProcess') machineId = t.nodeId;
            if (machineId === null || machineId === undefined) return null;
            const base = computeMachineBudget(machineId);
            const proj = Object.assign({ machineId }, base);
            const readInput = (names) => {
                let val = null;
                inspectionContent.querySelectorAll('[data-attr-id]').forEach(inp => {
                    const attr = t.attributes && t.attributes[inp.getAttribute('data-attr-id')];
                    if (!attr) return;
                    const n = String(attr.name || '').toLowerCase();
                    if (names.some(x => n.includes(x))) { const num = Number(inp.value); if (Number.isFinite(num)) val = num; }
                });
                return val;
            };
            if (t.kind === 'machine') {
                const c = readInput(['total compute', 'compute capacity']); if (c !== null) proj.totalCompute = c;
                const bf = readInput(['total buffer', 'storage', 'buffer']); if (bf !== null) proj.totalBuffer = bf;
            } else {
                const curC = findNumericAttribute(t.attributes, ['allocated compute'], 0) || 0;
                const curB = findNumericAttribute(t.attributes, ['allocated buffer', 'allocated storage'], 0) || 0;
                const newC = readInput(['allocated compute']);
                const newB = readInput(['allocated buffer', 'allocated storage']);
                if (newC !== null) proj.allottedCompute = base.allottedCompute - curC + newC;
                if (newB !== null) proj.allottedBuffer = base.allottedBuffer - curB + newB;
            }
            proj.freeCompute = proj.totalCompute - proj.allottedCompute;
            proj.freeBuffer = proj.totalBuffer - proj.allottedBuffer;
            // Project the generic per-constraint rows from the edited inputs (by attribute id), so the budget box
            // updates live for any constraint (not just compute/buffer).
            if (Array.isArray(base.rows)) {
                const inputById = (id) => {
                    const inp = inspectionContent.querySelector(`[data-attr-id="${id}"]`);
                    if (!inp) return null; const num = Number(inp.value); return Number.isFinite(num) ? num : null;
                };
                proj.rows = base.rows.map(row => {
                    const r = Object.assign({}, row);
                    if (t.kind === 'machine') {
                        const nv = inputById(row.machineAttrId); if (nv !== null) r.total = nv;
                    } else {
                        const recCur = t.attributes && t.attributes[row.processAttrId];
                        const cur = (recCur && Number.isFinite(Number(recCur.value))) ? Number(recCur.value) : 0;
                        const nv = inputById(row.processAttrId);
                        if (nv !== null) r.used = row.used - cur + nv;
                    }
                    r.free = r.total - r.used; r.over = r.free < -1e-9;
                    return r;
                });
            }
            return proj;
        }

        // Re-render the budget box live as the user edits (called on input blur/change).
        function refreshEditBudgetReadout() {
            const box = document.getElementById('machineBudgetBox');
            if (!box) return;
            const proj = projectedMachineBudgetForEdit();
            if (!proj) return;
            box.outerHTML = renderMachineBudgetHtml(proj.machineId, proj);
        }

        function getEditTarget(meta) {
            if (!baseTopology || !baseTopology.attributes || !meta) return null;
            const data = baseTopology.attributes;

            if (meta.inspectType === 'machine') {
                const attrs = data.physicalNodes ? data.physicalNodes[meta.nodeId] : null;
                return {
                    kind: 'machine',
                    title: `Edit Machine / Node ${meta.nodeId}`,
                    meta: 'Physical machine · owns total compute & buffer shared by its processes',
                    scope: 'physicalNode',
                    nodeId: meta.nodeId,
                    attributes: attrs,
                    readOnly: false,
                    update(values) {
                        if (!data.physicalNodes) data.physicalNodes = {};
                        data.physicalNodes[meta.nodeId] = values;
                    },
                    reset() {
                        return assignRandomAttributesForScope('physicalNode', `manual-reset-machine-${meta.nodeId}-${Date.now()}`);
                    }
                };
            }

            if (meta.inspectType === 'process') {
                const planeNumber = meta.dataLayer || 1;
                const attrs = data.processes && data.processes[planeNumber] ? data.processes[planeNumber][meta.nodeId] : null;
                return {
                    kind: 'process',
                    title: `Edit ${planeDisplayLabel(planeNumber)} ${canonicalProcessRole(meta.role, meta.nodeId)} ${meta.nodeId}`,
                    meta: `Process attributes · machine/node ${meta.nodeId}`,
                    scope: 'higherPlaneNode',
                    attributes: attrs,
                    readOnly: false,
                    update(values) {
                        if (!data.processes[planeNumber]) data.processes[planeNumber] = {};
                        data.processes[planeNumber][meta.nodeId] = values;
                    },
                    reset() {
                        const reset = {};
                        Object.values(attrs || {}).forEach(attr => {
                            const def = getAttributeDefinitions().find(d => d.id === attr.id) || attr;
                            if (isReadOnlyEditAttribute(attr, { readOnly: false })) {
                                reset[attr.id] = { ...attr };
                            } else {
                                reset[attr.id] = makeAttributeRecord(def, randomValueForAttribute(def, `manual-reset-process-${planeNumber}-${meta.nodeId}-${Date.now()}-${attr.id}`), false);
                            }
                        });
                        return reset;
                    }
                };
            }

            if (meta.inspectType === 'physicalLink') {
                const lk = physicalLaneAttrKey(meta.linkKey, meta.laneIndex);
                const attrs = data.physicalLinks ? data.physicalLinks[lk] : null;
                const laneNote = (meta.laneTotal > 1) ? ` · cable ${(meta.laneIndex || 0) + 1} of ${meta.laneTotal}` : '';
                return {
                    kind: 'physicalLink',
                    title: `Edit Wire Physical Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}${laneNote}`,
                    meta: 'Base physical link attributes' + (laneNote ? ' (this parallel cable only)' : ''),
                    scope: 'physicalLink',
                    attributes: attrs,
                    readOnly: false,
                    update(values) {
                        if (!data.physicalLinks) data.physicalLinks = {};
                        data.physicalLinks[lk] = values;   // write THIS lane's record only (independent cables)
                    },
                    reset() {
                        return assignRandomAttributesForScope('physicalLink', `manual-reset-physical-link-${lk}-${Date.now()}`);
                    }
                };
            }

            if (meta.inspectType === 'virtualLink') {
                const layer = meta.dataLayer;
                const attrs = data.virtualLinks && data.virtualLinks[layer] ? data.virtualLinks[layer][meta.linkKey] : null;
                return {
                    kind: 'virtualLink',
                    title: `${planeDisplayLabel(layer + 1)} Virtual Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}`,
                    meta: 'Derived virtual-link attributes',
                    scope: 'virtualLink',
                    attributes: attrs,
                    readOnly: true,
                    readOnlyReason: 'Virtual links are derived from the immediately lower plane. Edit the lower-plane process or link attributes, then derived values will be recomputed.'
                };
            }

            if (meta.inspectType === 'applicationLink') {
                const attrs = data.applicationLevel && data.applicationLevel.virtualLinks ? data.applicationLevel.virtualLinks[meta.linkKey] : null;
                return {
                    kind: 'applicationLink',
                    title: `Application Level Link ${meta.endpoints ? meta.endpoints.join('–') : meta.linkKey}`,
                    meta: 'Final derived application service attributes',
                    scope: 'virtualLink',
                    attributes: attrs,
                    readOnly: true,
                    readOnlyReason: 'Application Level links are final derived service abstractions. Edit the lower recursive layers instead.'
                };
            }

            // ---- Recursive Level Model: each split process / bridge is an INDEPENDENT IPC process → editable
            // per-process attributes (compute/buffer/reliability), budget-checked against its host machine. Links
            // stay derived/read-only (their attrs come from the realization). ----
            if (meta.inspectType === 'levelProcess' && typeof getLevelModel === 'function') {
                const lm = getLevelModel();
                if (!lm) return null;
                if (typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);
                const id = meta.levelProcId;
                const bridge = lm.bridges && lm.bridges[id];
                const host = bridge || (lm.processes && lm.processes[id]);
                if (!host) return null;
                const machineId = host.machineId;
                const roleToken = bridge ? 'bridging' : levelProcRoleToken(host);  // live Process Type for the read-only row
                const roleLabel = canonicalProcessRole(roleToken);
                return {
                    kind: 'levelProcess',
                    nodeId: machineId,
                    roleToken,
                    title: `Edit ${roleLabel} · machine ${machineId} · Level ${host.band}`,
                    meta: `Independent IPC process attributes · machine ${machineId} (allocations draw from its capacity budget)`,
                    scope: 'higherPlaneNode',
                    attributes: host.attributes || {},
                    readOnly: false,
                    // Mark this process/bridge as hand-edited so Initialize's allocator (allocateLevelModelResources)
                    // won't overwrite its resources (Task H6). The flag rides the levelModel through save/load.
                    update(values) { host.attributes = values; host.manual = true; },
                    reset() {
                        const reset = {};
                        Object.values(host.attributes || {}).forEach(attr => {
                            const def = getAttributeDefinitions().find(d => d.id === attr.id) || attr;
                            if (isReadOnlyEditAttribute(attr, { readOnly: false })) {
                                reset[attr.id] = { ...attr };
                            } else {
                                reset[attr.id] = makeAttributeRecord(def, randomValueForAttribute(def, `manual-reset-lvlproc-${id}-${Date.now()}-${attr.id}`), false);
                            }
                        });
                        return reset;
                    }
                };
            }

            if (meta.inspectType === 'levelLink' && typeof getLevelModel === 'function') {
                const lm = getLevelModel();
                const layer = lm && lm.layers[meta.levelLayerId];
                const attrs = (layer && typeof deriveLevelLayerAttributes === 'function') ? deriveLevelLayerAttributes(layer) : null;
                return {
                    kind: 'levelLink',
                    title: layer ? `Level ${layer.band} Link` : 'Level-model link',
                    meta: 'Derived virtual-link attributes (composed from the physical hops)',
                    scope: 'virtualLink',
                    attributes: attrs,
                    readOnly: true,
                    readOnlyReason: 'Derived by composing the underlying physical hops (latency=sum, bandwidth=min, reliability=product). Edit the Wire physical links to change these.'
                };
            }

            return null;
        }

        function inputTypeForAttribute(attr) {
            const type = String(attr.type || '').toLowerCase();
            if (type.includes('number') || type.includes('probability') || type.includes('percentage')) return 'number';
            return 'text';
        }

        function editControlForAttribute(attr, readonly) {
            const value = attr.value === undefined || attr.value === null ? '' : String(attr.value);
            const safeId = escapeHtml(attr.id);
            const common = `data-attr-id="${safeId}" ${readonly ? 'disabled' : ''}`;
            const typeLc = String(attr.type || '').toLowerCase();

            if (!readonly && typeLc.includes('enum')) {
                const options = String(attr.unit || '').split('|').map(x => x.trim()).filter(Boolean);
                if (options.length > 0) {
                    return `<select ${common}>${options.map(opt => `<option value="${escapeHtml(opt)}" ${String(opt) === value ? 'selected' : ''}>${escapeHtml(opt)}</option>`).join('')}</select>`;
                }
            }

            // Boolean → true/false dropdown (defaults to true so a value always exists).
            if (typeLc.includes('boolean')) {
                const v = value.toLowerCase() === 'false' ? 'false' : 'true';
                return `<select ${common}><option value="true" ${v === 'true' ? 'selected' : ''}>true</option>` +
                    `<option value="false" ${v === 'false' ? 'selected' : ''}>false</option></select>`;
            }

            const type = inputTypeForAttribute(attr);
            const step = typeLc.includes('probability') ? ' step="0.000001" min="0" max="1"'
                : typeLc.includes('percentage') ? ' step="any" min="0" max="100"'
                : (type === 'number' ? ' step="any"' : '');
            return `<input type="${type}" value="${escapeHtml(value)}" ${common}${step}>`;
        }

        function renderAttributeEditForm(target) {
            const values = filterDefinedAttributeRecords(Object.values(target.attributes || {}));
            if (values.length === 0) {
                return '<div class="inspection-empty">No attributes are associated with this element yet.</div>';
            }

            return `<div class="attribute-edit-form">${values.map(attr => {
                const readonly = isReadOnlyEditAttribute(attr, target);
                const unitText = shouldShowAttributeUnit(attr) ? ` · ${escapeHtml(attr.unit)}` : '';
                // For the read-only structural rows show the SAME friendly value as Show Details: the unified
                // Process Type label (derived live so strays read correctly) and the Level as its band number.
                let viewAttr = attr;
                if (readonly && isProcessRoleAttr(attr)) {
                    viewAttr = { ...attr, value: canonicalProcessRole(target.roleToken || attr.value) };
                } else if (readonly && isPlaneLevelAttr(attr)) {
                    const n = Number(attr.value); viewAttr = { ...attr, value: Number.isFinite(n) ? String(n) : String(attr.value) };
                }
                return `
                    <div class="attribute-edit-row ${readonly ? 'readonly' : ''}">
                        <div class="attribute-edit-label">
                            <strong>${escapeHtml(displayAttributeName(attr))}</strong>
                            <small>${escapeHtml(attr.type || 'value')}${unitText}${readonly ? ' · read-only' : ' · editable'}</small>
                        </div>
                        ${editControlForAttribute(viewAttr, readonly)}
                    </div>
                `;
            }).join('')}</div>`;
        }

        function collectEditedAttributesFromPanel(target) {
            const next = JSON.parse(JSON.stringify(target.attributes || {}));
            inspectionContent.querySelectorAll('[data-attr-id]').forEach(input => {
                const attrId = input.getAttribute('data-attr-id');
                if (!attrId || !next[attrId] || input.disabled) return;
                const attr = next[attrId];
                let value = input.value;
                const typeLc = String(attr.type || '').toLowerCase();
                if (typeLc.includes('number') || typeLc.includes('probability')) {
                    const parsed = Number(value);
                    // Type-aware precision on commit: cores → integer ≥1, numbers → 2 dp, probabilities → full.
                    value = Number.isFinite(parsed) ? ((typeof roundAttributeValueTyped === 'function') ? roundAttributeValueTyped(parsed, attr) : parsed) : value;
                }
                attr.value = value;
                attr.derived = false;
                attr.manual = true;
            });
            return next;
        }

        function recomputeDerivedAttributesAfterManualEdit() {
            if (!baseTopology || !baseTopology.attributes || !currentRenderState) return;
            const data = baseTopology.attributes;
            if (!currentRenderState.layerDerivationRecords || currentRenderState.layerDerivationRecords.length === 0) return;

            data.virtualLinks = {};
            data.virtualLinkExplanations = {};
            data.higherPlaneNodes = {};
            data.higherPlaneNodeExplanations = {};

            let currentNodeAttributes = data.physicalNodes || {}; // Wire machines (no Wire processes)
            let currentLinkAttributes = data.physicalLinks || {};

            currentRenderState.layerDerivationRecords.forEach(record => {
                const layer = Number(record.layer);
                const derived = deriveLayerAttributes(
                    layer,
                    new Set(record.nextEndpoints || []),
                    new Set(record.bridges || []),
                    record.pathBundles || {},
                    currentNodeAttributes,
                    currentLinkAttributes
                );

                data.higherPlaneNodes[layer] = data.processes && data.processes[layer + 1] ? data.processes[layer + 1] : {};
                data.higherPlaneNodeExplanations[layer] = derived.nodeExplanations;
                data.virtualLinks[layer] = derived.linkAttributes;
                data.virtualLinkExplanations[layer] = derived.linkExplanations;

                currentNodeAttributes = data.processes && data.processes[layer + 1] ? data.processes[layer + 1] : {};
                currentLinkAttributes = derived.linkAttributes;
            });

            if (currentRenderState.attributeRecomputeContext) {
                data.applicationLevel = deriveApplicationLevelAttributes(
                    currentRenderState.attributeRecomputeContext.appEndpointArray || [],
                    currentRenderState.attributeRecomputeContext.finalAdjacency || [],
                    currentLinkAttributes
                );
            }
            currentRenderState.attributeData = data;
        }

        // Validate every editable attribute field in the Edit panel against its type/unit. Flags invalid fields
        // (.is-invalid) + fills the #editValidation summary. Returns {ok, errors}.
        function validateEditPanel(target) {
            const summary = document.getElementById('editValidation');
            const errors = [];
            if (inspectionContent && target && !target.readOnly) {
                const attrs = target.attributes || {};
                inspectionContent.querySelectorAll('[data-attr-id]').forEach(input => {
                    const id = input.getAttribute('data-attr-id');
                    const attr = attrs[id];
                    if (!id || !attr || input.disabled) return;
                    input.classList.remove('is-invalid');
                    if (typeof validateAttributeValue === 'function') {
                        const verdict = validateAttributeValue(input.value, attr);
                        if (!verdict.ok) { input.classList.add('is-invalid'); errors.push(`${attr.name || id}: ${verdict.message}`); }
                    }
                });
            }
            if (summary) {
                if (errors.length) { summary.textContent = '⚠ ' + errors.join('  ·  '); summary.classList.add('bulk-validation-error'); }
                else { summary.textContent = ''; summary.classList.remove('bulk-validation-error'); }
            }
            return { ok: errors.length === 0, errors };
        }

        function saveCurrentAttributeEdits() {
            if (!currentAttributeEditTarget || !currentAttributeEditTarget.target) return;
            const target = currentAttributeEditTarget.target;
            const meta = currentAttributeEditTarget.meta;
            const object = currentAttributeEditTarget.object;
            const isLink = ['physicalLink', 'virtualLink', 'applicationLink', 'levelLink'].includes(target.kind);
            let clampMsg = '';

            if (!target.readOnly) {
                const verdict = validateEditPanel(target);
                if (!verdict.ok) { return; }   // hard-block: leave the dialog open with fields flagged

                // Capacity-constraint HARD-BLOCK (enforcement:'block'): project the budget from the live (uncommitted)
                // inputs; if any block-mode constraint is pushed over capacity, refuse the save (leave the dialog open,
                // flag the offending field, message into #editValidation). Warn-mode constraints fall through.
                const projForBlock = (typeof projectedMachineBudgetForEdit === 'function') ? projectedMachineBudgetForEdit() : null;
                if (projForBlock && Array.isArray(projForBlock.rows)) {
                    const blocked = projForBlock.rows.filter(r => r.over && r.enforcement === 'block');
                    if (blocked.length) {
                        const summaryEl = document.getElementById('editValidation');
                        blocked.forEach(r => {
                            const inp = inspectionContent.querySelector(`[data-attr-id="${r.processAttrId}"]`);
                            if (inp) inp.classList.add('is-invalid');
                        });
                        if (summaryEl) {
                            summaryEl.textContent = '⚠ Over capacity (blocked): ' + blocked.map(r => `${budgetRowPlainLabel(r)} ${formatBudgetNumber(r.used)}/${formatBudgetNumber(r.total)}`).join('  ·  ') + ' — lower this allocation or raise the machine total.';
                            summaryEl.classList.add('bulk-validation-error');
                        }
                        return;
                    }
                }

                const next = collectEditedAttributesFromPanel(target);
                target.update(next);

                // Soft budget check (no silent clamp; warn-mode capacity constraints surface a status warning if the
                // committed edit leaves the host machine over capacity). Driven by the per-constraint budget rows so it
                // covers custom resources too (compute/buffer are built-in constraints → still reported).
                let overMachineId = null;
                if (target.kind === 'machine') overMachineId = target.nodeId;
                else if (target.kind === 'process' || target.kind === 'levelProcess') overMachineId = (target.kind === 'levelProcess') ? target.nodeId : meta.nodeId;
                if (overMachineId !== null && overMachineId !== undefined) {
                    const budget = computeMachineBudget(overMachineId);
                    const summary = overCapacitySummary(budget);
                    if (summary) {
                        clampMsg = ` ⚠ Machine ${overMachineId} is over capacity: ${summary}. Lower an allocation or raise the machine total.`;
                    } else if (!Array.isArray(budget.rows) && (budget.freeCompute < -1e-9 || budget.freeBuffer < -1e-9)) {
                        clampMsg = ` ⚠ Machine ${overMachineId} is over budget (compute ${formatBudgetNumber(budget.allottedCompute)}/${formatBudgetNumber(budget.totalCompute)} cores, buffer ${formatBudgetNumber(budget.allottedBuffer)}/${formatBudgetNumber(budget.totalBuffer)} GB).`;
                    }
                }

                // Machine reliability is inherited by its processes; percolate to ALL hosted processes/bridges
                // (legacy plane records AND the level model) via the shared propagator, then re-derive.
                if (target.kind === 'machine') {
                    const relRec = findAttributeByName(next, ['machine reliability', 'reliability']);
                    if (relRec) propagateMachineReliability(Number(target.nodeId), relRec.value);
                }
            }

            // Commit staged per-link SLA targets (links only).
            if (isLink && typeof commitSlaStaging === 'function') {
                commitSlaStaging(slaLinkRef(meta));
                clearSlaStaging();
            }

            recomputeDerivedAttributesAfterManualEdit();
            applyAttributeViewOverlay();
            setStatus('Changes saved.' + clampMsg + (isLink ? ' SLA targets updated.' : ''));
            // If this edit was launched from the Resource Inspector, return to the list (with its scope/sort/expanded)
            // instead of fully closing; otherwise Save commits AND closes the edit dialog.
            if (editFromInspector && typeof returnToInspectorFromEdit === 'function') returnToInspectorFromEdit();
            else hideInspectionPanel();
        }

        function resetCurrentAttributeEditRandom() {
            if (!currentAttributeEditTarget || !currentAttributeEditTarget.target) return;
            const target = currentAttributeEditTarget.target;
            const meta = currentAttributeEditTarget.meta;
            const object = currentAttributeEditTarget.object;
            const isLink = ['physicalLink', 'virtualLink', 'applicationLink', 'levelLink'].includes(target.kind);

            if (!target.readOnly) {
                const next = target.reset();
                target.update(next);
                recomputeDerivedAttributesAfterManualEdit();
                applyAttributeViewOverlay();
            }
            // Randomize SLA targets too — staged, persisted only on Save Changes.
            if (isLink && typeof randomizeSlaStagedTargets === 'function') {
                randomizeSlaStagedTargets(slaLinkRef(meta));
            }
            setStatus(target.readOnly
                ? 'Randomized SLA targets (staged — click Save Changes to keep).'
                : 'Reset attributes to random values' + (isLink ? ' and randomized SLA targets (staged).' : '.'));
            showAttributeEditPanel(meta, object, false);
        }

        function focusInspectionObject(object) {
            if (!object) return;
            if (!inspectionFocusSnapshot && typeof captureCameraView === 'function') {
                inspectionFocusSnapshot = captureCameraView();
            }
            if (focusedInspectionObject === object) return;
            focusedInspectionObject = object;
            makeSelectionHighlight(object);
            smoothFocusCameraOnObject(object, 0.78, inspectionFocusSnapshot);
        }

        function showAttributeEditPanel(meta, object = null, shouldFocus = true) {
            const target = getEditTarget(meta);
            if (!target || !inspectionPanel) return;

            currentAttributeEditTarget = { meta, object, target };
            inspectionTitle.textContent = target.title;
            inspectionMeta.textContent = target.meta || '';

            // SLA targets/categories apply to Level flows (virtual & level links) only, not the Wire (A7). Level-link
            // attributes stay read-only (derived from the realization), but their SLA TARGETS are editable (R4).
            const isLinkWithSla = ['virtualLink', 'applicationLink', 'levelLink'].includes(target.kind)
                && typeof getLinkCategories === 'function' && getLinkCategories().length > 0;

            const readOnlyNote = target.readOnly
                ? `<div class="attribute-edit-note">${escapeHtml(target.readOnlyReason || 'This object is read-only.')}${isLinkWithSla ? ' The SLA targets below are editable.' : ''}</div>`
                : `<div class="attribute-edit-note">Edit the values below for this selected object. Process role and plane identifiers remain read-only because they come from the RINA structure.</div>`;

            const profilePicker = (!target.readOnly && typeof renderProfilePickerForScope === 'function')
                ? renderProfilePickerForScope(target.scope)
                : '';

            let budgetHtml = '';
            if (target.kind === 'machine') {
                budgetHtml = renderMachineBudgetHtml(target.nodeId);
            } else if (target.kind === 'process' || target.kind === 'levelProcess') {
                const budgetMachineId = (target.kind === 'levelProcess') ? target.nodeId : meta.nodeId;
                budgetHtml = renderMachineBudgetHtml(budgetMachineId) +
                    '<div class="attribute-edit-note">Allocated compute/buffer should not exceed the host machine\'s Free capacity shown above.</div>';
            }

            // Editable SLA target card for any link (attributes may be read-only, but targets are not).
            // Targets are staged here and only persisted on "Save Changes".
            let slaCardHtml = '';
            if (isLinkWithSla && typeof renderLinkSlaCardHtml === 'function') {
                const ref = slaLinkRef(meta);
                beginSlaStaging(ref);
                slaCardHtml = renderLinkSlaCardHtml(ref, target.attributes, { editable: true, stagedTargets: getSlaStagedTargets(ref) });
            }

            const showSaveReset = !target.readOnly || isLinkWithSla;

            inspectionContent.innerHTML = `
                <div class="inspection-section-title">Edit Attributes</div>
                ${readOnlyNote}
                ${profilePicker}
                ${budgetHtml}
                ${renderAttributeEditForm(target)}
                ${slaCardHtml}
                <div class="bulk-validation" id="editValidation"></div>
                <div class="attribute-edit-actions">
                    ${showSaveReset ? '<button class="mini-action mini-primary" id="saveAttrEditBtn" type="button">Save Changes</button><button class="mini-action" id="randomAttrEditBtn" type="button" data-tip="' + TIP.resetRandom + '">Reset Random</button>' : ''}
                    <button class="mini-action" id="cancelAttrEditBtn" type="button">Cancel</button>
                </div>
            `;

            const saveBtn = document.getElementById('saveAttrEditBtn');
            const randomBtn = document.getElementById('randomAttrEditBtn');
            const cancelBtn = document.getElementById('cancelAttrEditBtn');
            const applyProfileSelect = document.getElementById('applyProfileSelect');
            if (saveBtn) saveBtn.addEventListener('click', saveCurrentAttributeEdits);
            if (randomBtn) randomBtn.addEventListener('click', resetCurrentAttributeEditRandom);
            if (cancelBtn) cancelBtn.addEventListener('click', hideInspectionPanel);
            // Live value validation: flag invalid fields as the user edits (soft), hard-block is on Save.
            if (!target.readOnly) {
                inspectionContent.querySelectorAll('[data-attr-id]').forEach(inp => {
                    inp.addEventListener('blur', () => validateEditPanel(target));
                    inp.addEventListener('change', () => validateEditPanel(target));
                });
            }
            // Live budget readout: re-render the Capacity Budget box as the user edits any CAPACITY-relevant value —
            // i.e. an attribute bound to a constraint (the process attr like a custom "GPU", or the host machine attr),
            // plus the compute/buffer name fallback. This makes a custom resource warn live as you type, exactly like
            // compute/buffer (previously only name-matched compute/buffer fields got the live readout).
            if (!target.readOnly && (target.kind === 'machine' || target.kind === 'process' || target.kind === 'levelProcess')) {
                const budgetAttrIds = new Set();
                if (typeof activeProcessConstraints === 'function') {
                    activeProcessConstraints().forEach(c => {
                        if (c && c.processDef) budgetAttrIds.add(c.processDef.id);
                        if (c && c.machineDef) budgetAttrIds.add(c.machineDef.id);
                    });
                }
                inspectionContent.querySelectorAll('[data-attr-id]').forEach(inp => {
                    const id = inp.getAttribute('data-attr-id');
                    const attr = target.attributes && target.attributes[id];
                    const n = attr ? String(attr.name || '').toLowerCase() : '';
                    if (budgetAttrIds.has(id) || /compute|buffer|storage|capacity/.test(n)) {
                        inp.addEventListener('blur', refreshEditBudgetReadout);
                        inp.addEventListener('change', refreshEditBudgetReadout);
                    }
                });
            }
            if (applyProfileSelect) {
                applyProfileSelect.addEventListener('change', (event) => {
                    applyProfileToCurrentEditForm(event.target.value);
                    event.target.value = '';
                });
            }
            inspectionContent.querySelectorAll('.sla-target-select').forEach(sel => {
                sel.addEventListener('change', () => {
                    if (typeof setSlaStagedTarget === 'function') setSlaStagedTarget(slaLinkRef(meta), sel.getAttribute('data-cat-id'), sel.value);
                    showAttributeEditPanel(meta, object, false);
                });
            });

            if (object) {
                makeSelectionHighlight(object);
                if (shouldFocus) focusInspectionObject(object);
            }
            inspectionPanel.classList.remove('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'false');
        }

        function handleAttributeEditClick(event) {
            if (!editAttributesModeEnabled) return false;
            const picked = pickInspectableObjectFromEvent(event);
            if (!picked) return false;

            event.preventDefault();
            event.stopPropagation();
            showAttributeEditPanel(picked.meta, picked.object, true);
            return true;
        }

        function showInspectionPanel(meta, object = null, shouldFocus = true) {
            const info = getInspectionData(meta);
            if (!info || !inspectionPanel) return;

            currentInspection = { meta, object };   // remembered so the header "Edit" button can open the edit panel
            const canEdit = (typeof getEditTarget === 'function') && !!getEditTarget(meta);

            inspectionTitle.textContent = info.title;
            inspectionMeta.textContent = info.meta || '';
            inspectionContent.innerHTML = `
                <div class="inspection-section-title">Attributes</div>
                ${attributesToRows(info.attributes)}
                ${info.extraHtml || ''}
                <div class="inspection-section-title">Details</div>
                <div class="explanation-box details-formatted">${formatDetailsHtml(info.explanation)}</div>
                <div class="inspection-actions ci-details-actions">${canEdit ? '<button class="inspection-edit" id="detailsEditBtn" type="button">Edit</button>' : ''}<button class="mini-action" id="detailsCancelBtn" type="button">Cancel</button></div>
            `;
            // "Edit" button at the END of the panel → open the Edit panel for THIS object, no re-focus (camera stays;
            // the pre-open baseline captured during Details is kept, so closing Edit still zooms back out).
            const editBtn = document.getElementById('detailsEditBtn');
            if (editBtn) editBtn.addEventListener('click', () => {
                if (currentInspection) showAttributeEditPanel(currentInspection.meta, currentInspection.object, false);
            });
            const detailsCancelBtn = document.getElementById('detailsCancelBtn');
            if (detailsCancelBtn) detailsCancelBtn.addEventListener('click', hideInspectionPanel);

            if (object) {
                makeSelectionHighlight(object);
                if (shouldFocus) focusInspectionObject(object);
            }
            inspectionPanel.classList.remove('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'false');
        }

        function hideInspectionPanel(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            clearSelectionHighlight();
            currentAttributeEditTarget = null;
            currentInspection = null;
            bulkEditPanelOpen = false;
            capacityInspectorOpen = false;
            editFromInspector = false;        // a full close abandons any pending inspector-return
            inspectorReturnState = null;
            bulkSelectModeEnabled = false;
            bulkCopyMode = false;
            clearBulkSelection();   // drop scene-selection + halos when the bulk drawer closes
            clearBulkCategoryHalos();
            if (typeof clearSlaStaging === 'function') clearSlaStaging();
            const snapshot = inspectionFocusSnapshot;
            inspectionFocusSnapshot = null;
            focusedInspectionObject = null;
            if (!inspectionPanel) return;
            inspectionPanel.classList.add('is-hidden');
            inspectionPanel.setAttribute('aria-hidden', 'true');
            if (snapshot && typeof restoreCameraView === 'function') restoreCameraView(snapshot, true);
            if (typeof updateBulkEditButtonLabel === 'function') updateBulkEditButtonLabel();
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();
        }

        // Single authority for tearing interaction state back to defaults. Called from clearNetwork() on every
        // fresh build / config load so no mode flag survives across a rebuild (previously several flags —
        // moveNodes / pan / playgroundMode / the Bulk-Edit + Resource-Inspector + inspector-handoff state —
        // were NOT reset by clearNetwork and only self-corrected when an unrelated label-updater happened to run;
        // loading a config while a mode was active could leave a stale flag pointing at deleted scene objects).
        // This is deliberately side-effect-light: it resets flags + drops transient selection/halo state + hides
        // the shared drawer WITHOUT any camera animation (the subsequent render owns the camera). It intentionally
        // does NOT touch playgroundOpen (owned by the workspace controller / setPlaygroundOpen + its panel chrome).
        function resetInteractionModes() {
            // Click-to-inspect / edit / move / pan modes (declared in visual-state.js + here; all global scope).
            if (typeof detailsModeEnabled !== 'undefined') detailsModeEnabled = false;
            if (typeof editAttributesModeEnabled !== 'undefined') editAttributesModeEnabled = false;
            if (typeof moveNodesModeEnabled !== 'undefined') moveNodesModeEnabled = false;
            if (typeof panModeEnabled !== 'undefined') panModeEnabled = false;
            if (typeof playgroundMode !== 'undefined') playgroundMode = 'none';
            // Bulk Edit / Resource Inspector drawer + the per-process Edit-with-return handoff.
            bulkEditPanelOpen = false;
            capacityInspectorOpen = false;
            bulkSelectModeEnabled = false;
            bulkCopyMode = false;
            editFromInspector = false;
            inspectorReturnState = null;
            inspectorExpanded = null;
            // Stale references into the (about-to-be-rebuilt) scene/model.
            currentInspection = null;
            if (typeof currentAttributeEditTarget !== 'undefined') currentAttributeEditTarget = null;
            if (typeof focusedInspectionObject !== 'undefined') focusedInspectionObject = null;
            if (typeof inspectionFocusSnapshot !== 'undefined') inspectionFocusSnapshot = null;
            if (typeof clearSelectionHighlight === 'function') clearSelectionHighlight();
            if (typeof clearBulkSelection === 'function') clearBulkSelection();
            if (typeof clearBulkCategoryHalos === 'function') clearBulkCategoryHalos();
            if (typeof invalidateBulkUndo === 'function') invalidateBulkUndo();
            if (typeof clearSlaStaging === 'function') clearSlaStaging();
            // Hide the shared inspection drawer if it was left open (no camera restore — render owns the camera).
            if (typeof inspectionPanel !== 'undefined' && inspectionPanel && !inspectionPanel.classList.contains('is-hidden')) {
                inspectionPanel.classList.add('is-hidden');
                inspectionPanel.setAttribute('aria-hidden', 'true');
            }
            // Re-sync the affordances/labels with the now-default state.
            if (typeof updateMoveNodesButtonLabel === 'function') updateMoveNodesButtonLabel();
            if (typeof updatePanModeButton === 'function') updatePanModeButton();
            if (typeof updateBulkEditButtonLabel === 'function') updateBulkEditButtonLabel();
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();
        }

        // ============================================================================================
        // BULK EDIT ATTRIBUTES (Task 1: scaffold + context-aware enumeration + live affected-count).
        // The "Bulk Edit" button in the #inspect-panel viz-group drives this. The UI is rendered into the
        // same #inspectionPanel right drawer that single-object editing uses (idle otherwise), so the 3D
        // scene stays uncluttered and all panel/theme styling is reused. THIS TASK IS READ-ONLY: it only
        // previews which objects a category/level would target. Value entry + apply land in later tasks.
        // ============================================================================================


        // Push a machine's reliability onto its processes' inherited-reliability — both the legacy plane processes
        // (data.processes) and the Level Model hosts (lm.processes/bridges) hosted on that machine.
        function propagateMachineReliability(machineId, value, snap) {
            const data = baseTopology && baseTopology.attributes;
            if (!data) return;
            const setInherited = (attrs) => {
                if (!attrs) return;
                const inh = (typeof findAttributeByName === 'function')
                    ? findAttributeByName(attrs, ['inherited machine reliability', 'inherited reliability'])
                    : null;
                if (inh) {
                    if (snap) snap.records.push({ map: attrs, key: inh.id, prev: JSON.parse(JSON.stringify(inh)) });
                    inh.value = value; inh.unassigned = false;
                }
            };
            Object.keys(data.processes || {}).forEach(plane => {
                const proc = data.processes[plane] ? data.processes[plane][machineId] : null;
                setInherited(proc);
            });
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (lm) {
                Object.values(lm.processes || {}).forEach(p => { if (Number(p.machineId) === Number(machineId)) setInherited(p.attributes); });
                Object.values(lm.bridges || {}).forEach(r => { if (Number(r.machineId) === Number(machineId)) setInherited(r.attributes); });
            }
        }

        // Inherited Machine Reliability ALWAYS mirrors the host machine — never edited independently. Re-sync every
        // process/bridge to its machine's current reliability. Called on level-model render so loaded/imported
        // configs self-heal (and any stale per-process value is corrected). Reuses propagateMachineReliability.
        function syncInheritedReliabilityFromMachines() {
            const data = baseTopology && baseTopology.attributes;
            if (!data || !data.physicalNodes) return;
            Object.keys(data.physicalNodes).forEach(mid => {
                const attrs = data.physicalNodes[mid];
                const rec = (typeof findAttributeByName === 'function') ? findAttributeByName(attrs, ['machine reliability', 'reliability']) : null;
                if (rec && rec.value !== undefined && rec.value !== null && rec.value !== '') propagateMachineReliability(Number(mid), rec.value);
            });
        }

        function handleInspectionClick(event) {
            if (!detailsModeEnabled) return false;
            const picked = pickInspectableObjectFromEvent(event);
            if (!picked) return false;

            event.preventDefault();
            event.stopPropagation();
            showInspectionPanel(picked.meta, picked.object, true);
            return true;
        }


        let nodeMoveActive = false;

        // Move Nodes is ONE global mode (moveNodesModeEnabled) shared by the Unbox panel button (moveNodesBtn) AND
        // the Playground "Move Nodes" tool button — both reflect + toggle the same state. The actual drag always
        // runs the unbox path (nodeMoveActive → finalizeNodeMove), which repositions the level model in place and
        // never collapses it (fixes the playground "architecture vanishes after Close Recursion" bug).
        function updateMoveNodesButtonLabel() {
            const ready = !!currentRenderState;
            if (!ready && moveNodesModeEnabled) moveNodesModeEnabled = false;
            if (typeof moveNodesBtn !== 'undefined' && moveNodesBtn) {
                moveNodesBtn.disabled = !ready;
                moveNodesBtn.textContent = moveNodesModeEnabled ? 'Done Moving' : 'Move Nodes';
                moveNodesBtn.title = ready ? 'Drag a machine to reposition it (and its whole stack) in the Wire' : 'Render a topology first';
                moveNodesBtn.classList.toggle('move-active', moveNodesModeEnabled);
            }
            // Keep the Playground "Move Nodes" tool button in the SAME on/off state, caption + styling as the
            // Unbox-panel button: "Done Moving" + .move-active when on, "Move Nodes" when off.
            const pgMove = document.querySelector('.pg-tool[data-mode="move"]');
            if (pgMove) {
                pgMove.textContent = moveNodesModeEnabled ? 'Done Moving' : 'Move Nodes';
                pgMove.classList.toggle('move-active', moveNodesModeEnabled);
                pgMove.classList.remove('active');   // use .move-active (matches the Unbox button) not the generic .active
                pgMove.disabled = !ready;
            }
        }

        function setMoveNodesMode(on) {
            const ready = !!currentRenderState;
            moveNodesModeEnabled = !!on && ready;
            if (moveNodesModeEnabled) {
                if (typeof setDetailsMode === 'function') setDetailsMode(false);
                if (typeof setEditAttributesMode === 'function') setEditAttributesMode(false);
                if (typeof exitAppCommSelectMode === 'function') exitAppCommSelectMode();
                // Deselect any Playground edit tool (its highlight) — move owns the pointer while it's on.
                if (typeof playgroundMode !== 'undefined') playgroundMode = 'none';
                document.querySelectorAll('.pg-tool[data-mode]').forEach(b => { if (b.dataset.mode !== 'move') b.classList.remove('active'); });
                setStatus('Move Nodes mode on. Drag a machine cube to reposition it and its whole stack (works in the Playground and the unboxed view).');
            } else if (ready) {
                setStatus('Move Nodes mode off.');
            }
            updateMoveNodesButtonLabel();
            updateDetailsModeButtonLabel();
            updateEditAttributesButtonLabel();
            updateAttributeViewButtonLabel();
        }

        function toggleMoveNodesMode() {
            if (!currentRenderState) {
                setStatus('Render a topology first before moving nodes.', false);
                updateMoveNodesButtonLabel();
                return;
            }
            setMoveNodesMode(!moveNodesModeEnabled);
        }

        // Live X,Z reposition of a node's solid visuals during a drag (preserve each object's Y).
        function applyNodeMoveLive(nodeId) {
            if (!currentRenderState || !baseTopology) return;
            const pos = baseTopology.positions[nodeId];
            if (!pos) return;
            const setXZ = (obj) => { if (obj && obj.position) { obj.position.x = pos.x; obj.position.z = pos.z; } };
            const p1 = currentRenderState.plane1 || {};
            setXZ(p1.cubes && p1.cubes[nodeId]);
            setXZ(p1.cubeEdgeLines && p1.cubeEdgeLines[nodeId]);
            setXZ(p1.sphereMeshes && p1.sphereMeshes[nodeId]);
            setXZ(p1.sphereHitTargets && p1.sphereHitTargets[nodeId]);
            const pv = currentRenderState.processVisuals || {};
            Object.keys(pv).forEach(plane => {
                const entry = pv[plane] && pv[plane][nodeId];
                if (!entry) return;
                (entry.meshes || []).forEach(setXZ);
                (entry.hitTargets || []).forEach(setXZ);
            });
            (currentRenderState.overlayPlanes || []).forEach(planeState => {
                (planeState.struts || []).forEach(strut => {
                    if (strut.machineId === nodeId) { strut.x = pos.x; strut.z = pos.z; }
                });
            });
            if (typeof updateWireLinksForNode === 'function') updateWireLinksForNode(nodeId); // Wire lanes (curved-aware)
            // Recursive Level Model: Level 1+ processes/links/struts follow the moved machine live (T8.6:
            // in-place reposition — structure is unchanged during a drag, so no full rebuild per pointermove).
            // (No legacy applyUnboxProgress here — that collapsed/ghosted the scene and made the levels vanish.)
            if (recursiveLevelModel && physicalPlaneLocked && typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();
        }

        // Hide dashed virtual / App-Level curves + overlays while dragging (rebuilt fresh on release).
        function beginNodeMove() {
            const lv = currentRenderState && currentRenderState.linkVisuals || {};
            Object.keys(lv).forEach(plane => {
                (lv[plane] || []).forEach(item => {
                    const t = item && item.object && item.object.userData && item.object.userData.inspectType;
                    if (t === 'virtualLink' || t === 'applicationLink') item.object.visible = false;
                });
            });
            if (typeof clearAttributeOverlays === 'function') clearAttributeOverlays();
        }

        // On release: the Wire cubes + the level scene were repositioned live during the drag (applyNodeMoveLive).
        // For a BUILT level model we must NOT rebuildPlane1FromBaseTopology — it calls setUnboxProgress(0) and wipes
        // the network group, collapsing the levels (the "architecture above vanishes" bug). Instead settle with a
        // Wire-link refresh + a full level re-render at the CURRENT unbox progress. Only the editable-topology phase
        // (no level model yet) does the full Wire rebuild.
        function finalizeNodeMove(nodeId) {
            if (recursiveLevelModel && physicalPlaneLocked && typeof renderLevelModelScene === 'function') {
                if (typeof updateWireLinksForNode === 'function') updateWireLinksForNode(nodeId);
                renderLevelModelScene();
                if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
                setStatus(`Moved machine <strong>${nodeId}</strong>. Position updated.`);
            } else {
                rebuildPlane1FromBaseTopology(`Moved machine <strong>${nodeId}</strong>.`);
            }
        }

        renderer.domElement.addEventListener('pointerdown', (event) => {
            // Recursive Level Model: when a level mark tool is active, it owns the click (mark a
            // process / select for bridge). Returns false when no tool is active → legacy path runs.
            if (typeof handleLevelModelClick === 'function' && handleLevelModelClick(event)) {
                event.preventDefault(); event.stopPropagation(); return;
            }
            // Slicing: while "Select links" mode is on, a click on a virtual link toggles it in/out of the slice.
            if (typeof handleSliceSelectClick === 'function' && handleSliceSelectClick(event)) return;
            if (typeof handleAppCommSelectClick === 'function' && handleAppCommSelectClick(event)) return;
            if (handleBulkCopySourceClick(event)) return;
            if (handleBulkSelectClick(event)) return;
            if (handleAttributeEditClick(event)) return;
            if (handleInspectionClick(event)) return;
            if (moveNodesModeEnabled && currentRenderState && currentRenderState.plane1) {
                const movedCube = pickPlane1Cube(event);
                if (movedCube) {
                    event.preventDefault();
                    event.stopPropagation();
                    draggingNodeId = movedCube.userData.nodeId;
                    nodeMoveActive = true;
                    controls.enabled = false;
                    beginNodeMove();
                }
                return;
            }
            // While inspecting/editing the Wire in the Playground, a click that missed an
            // inspectable object must NOT fall through to playground tools (add node, toggle
            // endpoint, etc.) — the user is in Details/Edit mode (task T3).
            if (detailsModeEnabled || editAttributesModeEnabled || bulkSelectModeEnabled || bulkCopyMode) return;
            if (!currentRenderState || recursiveOverlaysBuilt || currentUnboxProgress > 0.001) return;

            // Wire editing happens only in the Playground. Outside it there are no node/link tools
            // (application endpoints are chosen inside the playground / built by auto mode).
            if (!playgroundOpen) return;
            const cube = pickPlane1Cube(event);

            event.preventDefault();
            event.stopPropagation();

            // Recursive Level Model: once the physical plane is locked its STRUCTURE is immutable —
            // block add/remove of nodes/links (Level 1 is the read-only substrate). Moving machines
            // IS allowed (visualization only; Level 1 follows). Feedback goes to the in-panel hint
            // (the configurator status line is off-screen from the playground). (Pre-Phase-C T3.)
            if (physicalPlaneLocked && ['addNode', 'deleteNode', 'addLink', 'deleteLink'].includes(playgroundMode)) {
                const msg = 'Physical plane is locked — unlock it to add/remove nodes or links. (Move is still allowed.)';
                if (playgroundHint) playgroundHint.innerHTML = msg;
                setStatus(msg, false);
                return;
            }

            if (playgroundMode === 'addNode') {
                if (!cube) {
                    let pt = getWorldPointFromPointer(event, 0);
                    // Tutorial guided placement: snap the drop to the next highlighted spot (no-op outside a tutorial).
                    if (typeof tutSnapPlacementPoint === 'function') { const sp = tutSnapPlacementPoint(pt); if (sp) pt = sp; }
                    addNodeAt(pt);
                }
                return;
            }

            // Delete Link: click directly ON a physical link (not a node-pair). Removes that link/lane
            // (decrements multiplicity; drops the pair only when the last parallel is removed).
            if (playgroundMode === 'deleteLink') {
                const link = (typeof pickPhysicalLink === 'function') ? pickPhysicalLink(event) : null;
                if (link && link.userData && Array.isArray(link.userData.endpoints)) {
                    const a = link.userData.endpoints[0], b = link.userData.endpoints[1];
                    const remaining = removePhysicalLink(a, b);
                    if (remaining >= 0) {
                        const note = remaining > 0 ? ` (${remaining} parallel link${remaining > 1 ? 's' : ''} remain)` : '';
                        rebuildPlane1FromBaseTopology(`Removed physical link <strong>${a}—${b}</strong>${note}.`);
                    }
                } else {
                    const msg = 'Delete Link: click directly on a physical link to remove it.';
                    setStatus(msg, false);
                    if (playgroundHint) playgroundHint.innerHTML = msg;
                }
                return;
            }

            if (cube) {
                const nodeId = cube.userData.nodeId;
                // (Move is handled above via the global moveNodesModeEnabled path — finalizeNodeMove, no collapse.)
                if (playgroundMode === 'deleteNode') {
                    deleteNode(nodeId);
                } else if (playgroundMode === 'addLink') {
                    handleNodePairTool(nodeId);
                }
            }
        });

        renderer.domElement.addEventListener('pointermove', (event) => {
            if (draggingNodeId === null || draggingNodeId === undefined || !baseTopology || !currentRenderState) return;
            const point = getWorldPointFromPointer(event, 0);
            if (!point) return;
            baseTopology.positions[draggingNodeId].set(point.x, 0, point.z);
            if (nodeMoveActive) {
                applyNodeMoveLive(draggingNodeId);
            } else {
                const cube = currentRenderState.plane1.cubes[draggingNodeId];
                const edge = currentRenderState.plane1.cubeEdgeLines[draggingNodeId];
                const sphere = currentRenderState.plane1.sphereMeshes[draggingNodeId];
                if (cube) cube.position.set(point.x, 0.52, point.z);
                if (edge) edge.position.set(point.x, 0.52, point.z);
                if (sphere) sphere.position.set(point.x, 0, point.z);
                // Wire physical links must follow the machine live too (was popping to the new spot on release).
                if (typeof updateWireLinksForNode === 'function') updateWireLinksForNode(draggingNodeId);
                // Recursive Level Model: keep the Level 1+ projection following the machine live (T8.6: in-place).
                if (recursiveLevelModel && physicalPlaneLocked && typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();
            }
        });

        window.addEventListener('pointerup', () => {
            if (draggingNodeId !== null && draggingNodeId !== undefined) {
                const moved = draggingNodeId;
                draggingNodeId = null;
                controls.enabled = true;
                if (nodeMoveActive) {
                    nodeMoveActive = false;
                    finalizeNodeMove(moved);
                } else {
                    rebuildPlane1FromBaseTopology(`Moved node <strong>${moved}</strong>.`);
                    // rebuildPlane1 wipes the network group → re-render the Level projection.
                    if (recursiveLevelModel && physicalPlaneLocked && typeof renderLevelModelScene === 'function') renderLevelModelScene();
                }
            }
        });

        let panModeEnabled = false;
        function updatePanModeButton() {
            if (!panModeBtn) return;
            panModeBtn.textContent = panModeEnabled ? 'Rotate Mode' : 'Pan Mode';
            panModeBtn.style.borderColor = panModeEnabled ? 'rgba(0,245,212,0.75)' : '';
            panModeBtn.style.background = panModeEnabled ? 'rgba(0,245,212,0.18)' : '';
        }

        function setPanMode(enabled) {
            panModeEnabled = enabled;
            controls.mouseButtons.LEFT = enabled ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
            controls.mouseButtons.RIGHT = enabled ? THREE.MOUSE.ROTATE : THREE.MOUSE.PAN;
            controls.touches.ONE = enabled ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
            updatePanModeButton();
        }

        // --- 4. EVENT BINDING ---
        // Task H — Render Topology = build the Wire + assign its (machine + physical-link) attributes ONLY. The
        // level model is NOT auto-built here anymore; the user clicks Initialize (Unbox panel) to build + close it,
        // or builds manually in the Playground. Resetting physicalPlaneLocked first prevents renderRINA from
        // rendering a previous (stale) closed level model against the new Wire.
        function renderTopologyAuto() {
            if (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && typeof physicalPlaneLocked !== 'undefined') {
                physicalPlaneLocked = false;
            }
            renderRINA();
            // Populate the Initialize fields with seeded defaults (unless the user set them) so Bridge Density +
            // App Endpoints show values on page load / render — even though no level model is auto-built now.
            const kEl = document.getElementById('autoBridgeDensity');
            if (kEl && !kEl.dataset.userset && typeof getBridgeDensityK === 'function') kEl.value = Math.max(1, getBridgeDensityK());
            const nEl = document.getElementById('autoAppCount');
            if (nEl && !nEl.dataset.userset && typeof getAutoAppCount === 'function') nEl.value = getAutoAppCount();
            if (typeof updateLevelModelControls === 'function') updateLevelModelControls();
            if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
            if (typeof updateMoveNodesButtonLabel === 'function') updateMoveNodesButtonLabel();
            if (typeof updateDetailsModeButtonLabel === 'function') updateDetailsModeButtonLabel();
            if (typeof updateEditAttributesButtonLabel === 'function') updateEditAttributesButtonLabel();
            if (typeof updateAttributeViewButtonLabel === 'function') updateAttributeViewButtonLabel();
        }
        // Mark the auto-mode controls as user-set so render-time seeded defaults stop overwriting them.
        ['autoBridgeDensity', 'autoAppCount'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.addEventListener('input', () => { el.dataset.userset = '1'; });
        });
        // Render Topology = FULL reset to the page-load state (reloads the page, preserving the typed config
        // inputs). renderTopologyReset() lives in ui-storage.js; fall back to the in-place render if absent.
        renderBtn.addEventListener('click', () => {
            if (typeof renderTopologyReset === 'function') { renderTopologyReset(); return; }
            renderTopologyAuto();
            document.getElementById('visualization-section').scrollIntoView({ behavior: 'smooth' });
        });
        const initializeBtn = document.getElementById('initializeBtn');
        if (initializeBtn) initializeBtn.addEventListener('click', () => { if (typeof initializeLevelModel === 'function') initializeLevelModel(); });
        // Collapse / Expand: instant (no-animation) reveal of a built/closed architecture (gated by levelUnboxActive;
        // the buttons are also disabled until then). setUnboxProgress repositions in place — no animation.
        const collapseArchBtn = document.getElementById('collapseArchBtn');
        if (collapseArchBtn) collapseArchBtn.addEventListener('click', () => {
            if (typeof levelUnboxActive === 'function' && levelUnboxActive() && typeof setUnboxProgress === 'function') {
                setUnboxProgress(0);
                if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
            }
        });
        const expandArchBtn = document.getElementById('expandArchBtn');
        if (expandArchBtn) expandArchBtn.addEventListener('click', () => {
            if (typeof levelUnboxActive === 'function' && levelUnboxActive() && typeof setUnboxProgress === 'function') {
                setUnboxProgress(1);
                if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
            }
        });
        if (zoomInBtn) zoomInBtn.addEventListener('click', () => applyCameraZoom(0.82));
        if (zoomOutBtn) zoomOutBtn.addEventListener('click', () => applyCameraZoom(1.18));
        if (panModeBtn) {
            panModeBtn.addEventListener('click', () => setPanMode(!panModeEnabled));
            updatePanModeButton();
        }
        if (resetViewBtn) {
            resetViewBtn.addEventListener('click', () => resetCameraView(true));
        }

        // ---- Save visualization as an image (PNG export) ----
        // All overlay-type objects that sit in the scene (attribute/SLA ribbons + badges, machine glow, Application Level
        // markers). Used to include/exclude overlays and to detect whether any overlay is currently visible.
        function getExportOverlayObjects() {
            const r = currentRenderState || {};
            return [].concat(r.attributeOverlayObjects || [], r.machineOverlayObjects || [], r.appCommObjects || []);
        }
        function visualizationHasOverlay() {
            return getExportOverlayObjects().some(o => o && o.visible);
        }
        // The opaque "as we see it" background — the first non-transparent CSS background up from #scene-container.
        function getVisualizationBackgroundColor() {
            let el = (typeof sceneContainer !== 'undefined' && sceneContainer) ? sceneContainer : document.getElementById('scene-container');
            while (el) {
                const bg = getComputedStyle(el).backgroundColor;
                if (bg && bg !== 'transparent' && !/rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)/.test(bg)) return bg;
                el = el.parentElement;
            }
            return '#050a15';
        }
        function exportTimestamp() {
            const d = new Date();
            const p = n => String(n).padStart(2, '0');
            return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
        }
        // Capture the CURRENT view (WYSIWYG) as a PNG. Saves & restores every render setting it touches so the live
        // scene is unchanged. Works in both the playground and the unboxed view.
        function exportVisualizationImage(opts) {
            if (typeof renderer === 'undefined' || !renderer || !scene || !camera) return false;
            opts = opts || {};
            const scale = Math.max(1, Math.min(4, Number(opts.scale) || 2));
            const size = renderer.getSize(new THREE.Vector2());
            const cssW = Math.max(1, Math.round(size.x)), cssH = Math.max(1, Math.round(size.y));
            // --- save state ---
            const prevPixelRatio = renderer.getPixelRatio();
            const prevClear = renderer.getClearColor(new THREE.Color());
            const prevClearAlpha = renderer.getClearAlpha();
            const prevAspect = camera.aspect;
            const overlayObjs = getExportOverlayObjects();
            const prevOverlayVisible = overlayObjs.map(o => (o ? o.visible : false));
            // The export renders to the FULL canvas (renderer.setSize below resets the viewport to full), so the
            // 3D content is captured centered/whole — not clipped to the live right-of-the-scrollbar viewport.
            let dataURL = '';
            try {
                // --- apply options --- (grid planes are captured as shown — controlled via View Controls now)
                if (!opts.overlay) overlayObjs.forEach(o => { if (o) o.visible = false; });
                if (opts.transparent) renderer.setClearColor(new THREE.Color(0x000000), 0);
                else renderer.setClearColor(new THREE.Color(getVisualizationBackgroundColor()), 1);
                // high-res: render at cssSize × quality (pixelRatio fixed to 1 for an exact, predictable size)
                renderer.setPixelRatio(1);
                renderer.setSize(cssW * scale, cssH * scale, false);
                camera.aspect = (cssW * scale) / (cssH * scale); // == cssW/cssH → no distortion
                camera.updateProjectionMatrix();
                renderer.render(scene, camera);
                dataURL = renderer.domElement.toDataURL('image/png');
            } catch (err) {
                dataURL = '';
            } finally {
                // --- restore (always) ---
                renderer.setPixelRatio(prevPixelRatio);
                renderer.setSize(cssW, cssH, true);
                camera.aspect = prevAspect;
                camera.updateProjectionMatrix();
                renderer.setClearColor(prevClear, prevClearAlpha);
                overlayObjs.forEach((o, i) => { if (o) o.visible = prevOverlayVisible[i]; });
                renderer.render(scene, camera);
            }
            if (!dataURL || dataURL.length < 64) {
                if (typeof setStatus === 'function') setStatus('Could not export the image (the browser blocked reading the canvas).', false);
                return false;
            }
            const a = document.createElement('a');
            a.href = dataURL;
            a.download = `rina-visualization-${exportTimestamp()}.png`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            if (typeof setStatus === 'function') setStatus(`Saved the visualization as an image (${cssW * scale}×${cssH * scale}px).`);
            return true;
        }

        const exportImageBtn = document.getElementById('exportImageBtn');
        const exportImageDialog = document.getElementById('exportImageDialog');
        const exportOptOverlay = document.getElementById('exportOptOverlay');
        const exportOptTransparent = document.getElementById('exportOptTransparent');
        const exportOptQuality = document.getElementById('exportOptQuality');
        function openExportDialog() {
            if (!exportImageDialog) return;
            // The "Export overlay" option only makes sense when an overlay is currently visible.
            const hasOverlay = visualizationHasOverlay();
            if (exportOptOverlay) {
                exportOptOverlay.disabled = !hasOverlay;
                exportOptOverlay.checked = hasOverlay;
                const row = exportOptOverlay.closest('.export-opt');
                if (row) row.classList.toggle('is-disabled', !hasOverlay);
            }
            exportImageDialog.classList.remove('is-hidden');
            exportImageDialog.setAttribute('aria-hidden', 'false');
        }
        function closeExportDialog() {
            if (!exportImageDialog) return;
            exportImageDialog.classList.add('is-hidden');
            exportImageDialog.setAttribute('aria-hidden', 'true');
        }
        if (exportImageBtn) exportImageBtn.addEventListener('click', openExportDialog);
        // (The Save-image button now lives inline in #visualization-controls, so it scrolls away with the rest of the
        // controls row — no separate on-screen observer needed.)
        const exportDialogCloseBtn = document.getElementById('exportDialogCloseBtn');
        const exportDialogCancelBtn = document.getElementById('exportDialogCancelBtn');
        const exportDialogSaveBtn = document.getElementById('exportDialogSaveBtn');
        if (exportDialogCloseBtn) exportDialogCloseBtn.addEventListener('click', closeExportDialog);
        if (exportDialogCancelBtn) exportDialogCancelBtn.addEventListener('click', closeExportDialog);
        if (exportImageDialog) exportImageDialog.addEventListener('click', (e) => { if (e.target === exportImageDialog) closeExportDialog(); });
        if (exportDialogSaveBtn) exportDialogSaveBtn.addEventListener('click', () => {
            exportVisualizationImage({
                overlay: exportOptOverlay ? (exportOptOverlay.checked && !exportOptOverlay.disabled) : false,
                transparent: exportOptTransparent ? exportOptTransparent.checked : false,
                scale: exportOptQuality ? Number(exportOptQuality.value) : 2
            });
            closeExportDialog();
        });

        // ===== Active-workspace controller (Playground / Slicing / Application Level are mutually exclusive) =====
        // ONE rule replaces the old web of pairwise cross-disabling: exactly one of these three workspaces is open
        // at a time. Switching between the two ANALYSIS tools (Slicing ⇄ Application Level) REMEMBERS each side's
        // state (slice selection / app-level SRC/DST persist as data). Entering the PLAYGROUND (a structural edit)
        // clears those selections — with a single confirm first when there's something to lose. Opening an analysis
        // tool snaps a closed-but-boxed architecture to expanded (revealClosedArchitectureInstant, no animation).
        let workspaceSwitchInProgress = false;
        function activeWorkspace() {
            if (typeof playgroundOpen !== 'undefined' && playgroundOpen) return 'playground';
            const sl = document.getElementById('slicing-panel');
            if (sl && !sl.classList.contains('viz-collapsed')) return 'slicing';
            const app = document.getElementById('application-level-panel');
            if (app && !app.classList.contains('viz-collapsed')) return 'appLevel';
            return null;
        }
        function analysisHasSelection() {
            const sliceSel = (typeof sliceSelectedLayerIds !== 'undefined' && sliceSelectedLayerIds && sliceSelectedLayerIds.size > 0)
                || (typeof sliceExtracted !== 'undefined' && sliceExtracted)
                || (typeof sliceImport !== 'undefined' && !!sliceImport);
            const appSel = (typeof getAppCommunication === 'function' && !!getAppCommunication())
                || (typeof pendingAppCommSource !== 'undefined' && pendingAppCommSource !== null)
                || (typeof pendingAppCommDestination !== 'undefined' && pendingAppCommDestination !== null);
            return !!(sliceSel || appSel);
        }
        function setActiveWorkspace(target) {
            if (workspaceSwitchInProgress) return;
            const current = activeWorkspace();
            if (target === current) target = null;   // clicking the active workspace collapses it
            // Entering the Playground from an analysis workspace with a live selection → confirm (structural edit
            // invalidates the slice / app-level selection). No selection → switch directly.
            if (target === 'playground' && current !== 'playground' && analysisHasSelection() && typeof showConfirm === 'function') {
                showConfirm('Edit the structure?',
                    'Editing the structure will clear your current slice / application-level selection. Continue?',
                    () => applyWorkspace('playground'), 'Edit');
                return;
            }
            applyWorkspace(target);
        }
        function applyWorkspace(target) {
            if (workspaceSwitchInProgress) return;
            workspaceSwitchInProgress = true;
            try {
                const sl = document.getElementById('slicing-panel');
                const app = document.getElementById('application-level-panel');
                const goingToPlayground = (target === 'playground');
                // Entering the Playground is a structural edit → clear BOTH analysis selections up front, regardless
                // of which panel is open (a selection can be REMEMBERED while its panel is collapsed). The confirm
                // (in setActiveWorkspace) already gated this. resetSliceState is instant (no merge animation).
                if (goingToPlayground) {
                    if (typeof resetSliceState === 'function') resetSliceState();
                    if (typeof clearAppCommLink === 'function') clearAppCommLink(true);
                }
                // --- close the non-target workspaces ---
                // Playground:
                if (target !== 'playground' && typeof playgroundOpen !== 'undefined' && playgroundOpen && typeof setPlaygroundOpen === 'function') {
                    setPlaygroundOpen(false);
                }
                // Slicing:
                if (sl && target !== 'slicing' && !sl.classList.contains('viz-collapsed')) {
                    // Switching to App Level with an EXTRACTED slice: merge it back (keep the selection) so App Level
                    // opens on a clean scene. (Going to Playground already reset the slice above.)
                    if (target === 'appLevel' && typeof sliceExtracted !== 'undefined' && sliceExtracted && typeof setSliceExtracted === 'function') {
                        setSliceExtracted(false);
                    }
                    if (typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(sl, true);
                    if (typeof onSlicingPanelToggled === 'function') onSlicingPanelToggled();
                }
                // Application Level:
                if (app && target !== 'appLevel' && !app.classList.contains('viz-collapsed')) {
                    if (typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(app, true);
                    if (typeof syncApplicationPlane === 'function') syncApplicationPlane();
                    if (typeof updateAppCommControls === 'function') updateAppCommControls();
                }
                // --- open the target ---
                if (target === 'playground') {
                    if (typeof setPlaygroundOpen === 'function') setPlaygroundOpen(true);
                } else if (target === 'slicing') {
                    if (sl && sl.classList.contains('viz-collapsed') && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(sl, false);
                    if (typeof revealClosedArchitectureInstant === 'function') revealClosedArchitectureInstant();
                    if (typeof onSlicingPanelToggled === 'function') onSlicingPanelToggled();
                } else if (target === 'appLevel') {
                    if (app && app.classList.contains('viz-collapsed') && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(app, false);
                    if (typeof revealClosedArchitectureInstant === 'function') revealClosedArchitectureInstant();
                    if (typeof syncApplicationPlane === 'function') syncApplicationPlane();
                    if (typeof updateAppCommControls === 'function') updateAppCommControls();
                }
                if (typeof updatePlaygroundLockForSlicing === 'function') updatePlaygroundLockForSlicing();
            } finally {
                workspaceSwitchInProgress = false;
            }
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        document.querySelectorAll('.viz-group-header').forEach(header => {
            header.addEventListener('click', () => {
                const group = header.closest('.viz-group');
                if (!group) return;
                const WORKSPACE_BY_PANEL = { 'playground-panel': 'playground', 'slicing-panel': 'slicing', 'application-level-panel': 'appLevel' };
                const ws = WORKSPACE_BY_PANEL[group.id];
                if (group.id === 'animation-panel') {
                    toggleUnboxPanel();
                } else if (ws) {
                    // Playground / Slicing / Application Level are mutually-exclusive WORKSPACES — all open/close +
                    // exclusion + confirm-on-edit + remember-each-side live in setActiveWorkspace(). Clicking an
                    // already-open workspace collapses it (→ null).
                    const opening = group.classList.contains('viz-collapsed');
                    if (typeof setActiveWorkspace === 'function') setActiveWorkspace(opening ? ws : null);
                } else {
                    // Other viz-groups (Inspect & Edit, …) stay independent.
                    setVizGroupCollapsed(group, !group.classList.contains('viz-collapsed'));
                    if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
                }
            });
        });

        // ---- "Controls" tab: hide/show the whole panel column (purely visual) ----
        // Hiding just slides the entire #visualization-panel-stack off-screen WITHOUT touching any panel — so every
        // panel keeps its exact expanded/collapsed state, scroll, playground mode, slicing selection, etc., and
        // showing restores everything identically with no side effects. One toggle, always-visible "Controls" tab.
        function setPanelsHidden(hidden) {
            const stack = document.getElementById('visualization-panel-stack');
            const tab = document.getElementById('controlsTab');
            if (stack) stack.classList.toggle('stack-hidden', hidden);
            if (tab) {
                const chev = tab.querySelector('.controls-tab-chevron');
                if (chev) chev.textContent = hidden ? '›' : '‹';
                const label = tab.querySelector('.controls-tab-label');
                if (label) label.textContent = hidden ? 'Show Control Panels' : 'Hide Control Panels';
                tab.title = hidden ? 'Show the control panels' : 'Hide the control panels';
                tab.setAttribute('aria-expanded', hidden ? 'false' : 'true');
            }
        }
        function togglePanelStack() {
            const stack = document.getElementById('visualization-panel-stack');
            setPanelsHidden(!(stack && stack.classList.contains('stack-hidden')));
        }
        const controlsTabBtn = document.getElementById('controlsTab');
        if (controlsTabBtn) controlsTabBtn.addEventListener('click', togglePanelStack);

        // Burger menu for the visualization controls on small screens (≤1000px): a ☰ button that opens the
        // existing #visualization-controls as a dropdown (no duplicate buttons). Closes on outside-click / Escape.
        (function () {
            const burger = document.getElementById('vizBurger');
            const overlay = document.getElementById('visualization-overlay');
            const controls = document.getElementById('visualization-controls');
            if (!burger || !overlay) return;
            const setOpen = (open) => {
                overlay.classList.toggle('viz-controls-open', open);
                burger.setAttribute('aria-expanded', open ? 'true' : 'false');
            };
            burger.addEventListener('click', (e) => {
                e.stopPropagation();
                setOpen(!overlay.classList.contains('viz-controls-open'));
            });
            document.addEventListener('click', (e) => {
                if (!overlay.classList.contains('viz-controls-open')) return;
                if (e.target === burger || (controls && controls.contains(e.target))) return;
                setOpen(false);
            });
            document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
            // One-shot actions close the menu; toggles/zoom/select stay open for repeated use.
            ['resetViewBtn', 'exportImageBtn', 'panModeBtn'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.addEventListener('click', () => setOpen(false));
            });
        })();

        if (typeof wireSlicingPanel === 'function') wireSlicingPanel();
        // Legacy playground tool buttons carry data-mode; the level-model mark tools also use the
        // .pg-tool class but carry data-leveltool instead, so scope this binder to data-mode only.
        document.querySelectorAll('.pg-tool[data-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                // "Move Nodes" is the global move mode (synced with the Unbox panel button); the others are
                // playground edit tools. Picking an edit tool exits move mode.
                if (btn.dataset.mode === 'move') { toggleMoveNodesMode(); return; }
                if (moveNodesModeEnabled) setMoveNodesMode(false);
                setPlaygroundMode(btn.dataset.mode);
            });
        });
        const clearTopologyBtn = document.getElementById('clearTopologyBtn');
        if (clearTopologyBtn) clearTopologyBtn.addEventListener('click', () => { if (typeof clearTopology === 'function') clearTopology(); });
        // Recursive Level Model (Pre-Phase-C) controls.
        const lockPhysicalBtn = document.getElementById('lockPhysicalBtn');
        if (lockPhysicalBtn) lockPhysicalBtn.addEventListener('click', togglePhysicalPlaneLock);
        const levelGapSlider = document.getElementById('levelGapSlider');
        if (levelGapSlider) levelGapSlider.addEventListener('input', () => setLevelProcessGap(levelGapSlider.value));
        const levelSpacingSlider = document.getElementById('levelSpacingSlider');
        if (levelSpacingSlider) levelSpacingSlider.addEventListener('input', () => setLevelBandSpacing(levelSpacingSlider.value));
        const levelHaloOpacitySlider = document.getElementById('levelHaloOpacitySlider');
        if (levelHaloOpacitySlider) levelHaloOpacitySlider.addEventListener('input', () => setLevelHaloOpacity(levelHaloOpacitySlider.value));
        const levelDimOpacitySlider = document.getElementById('levelDimOpacitySlider');
        if (levelDimOpacitySlider) levelDimOpacitySlider.addEventListener('input', () => setLevelDimOpacity(levelDimOpacitySlider.value));
        const levelGridOpacitySlider = document.getElementById('levelGridOpacitySlider');
        if (levelGridOpacitySlider) levelGridOpacitySlider.addEventListener('input', () => setLevelGridOpacity(levelGridOpacitySlider.value));
        const levelLinkStyleSelect = document.getElementById('levelLinkStyleSelect');
        if (levelLinkStyleSelect) levelLinkStyleSelect.addEventListener('change', () => { if (typeof setLevelLinkStyle === 'function') setLevelLinkStyle(levelLinkStyleSelect.value); });
        const levelStrutStyleSelect = document.getElementById('levelStrutStyleSelect');
        if (levelStrutStyleSelect) levelStrutStyleSelect.addEventListener('change', () => { if (typeof setLevelStrutStyle === 'function') setLevelStrutStyle(levelStrutStyleSelect.value); });
        const levelExpandToggle = document.getElementById('levelExpandToggle');
        if (levelExpandToggle) levelExpandToggle.addEventListener('click', () => setLevelExpandOn(!levelExpandOn));
        // Overlay name-badge checkboxes (Task F): machineName / levelName / linkName / pathCount.
        document.querySelectorAll('.badge-view-check').forEach(cb => {
            cb.addEventListener('change', () => { if (typeof setLevelBadgeView === 'function') setLevelBadgeView(cb.value, cb.checked); });
        });
        const levelDimLockedToggle = document.getElementById('levelDimLockedToggle');
        if (levelDimLockedToggle) levelDimLockedToggle.addEventListener('click', () => setLevelDimLockedMode(!levelDimLockedMode));
        document.querySelectorAll('[data-leveltool]').forEach(btn => {
            btn.addEventListener('click', () => setLevelToolMode(btn.dataset.leveltool));
        });
        const combineBridgeBtn = document.getElementById('combineBridgeBtn');
        if (combineBridgeBtn) combineBridgeBtn.addEventListener('click', () => combineSelectedBridge());
        const lockLevelBtn = document.getElementById('lockLevelBtn');
        if (lockLevelBtn) lockLevelBtn.addEventListener('click', () => lockCurrentLevel());
        const closeRecursionBtn = document.getElementById('closeRecursionBtn');
        if (closeRecursionBtn) closeRecursionBtn.addEventListener('click', () => closeRecursion());
        const focusLevelBtn = document.getElementById('focusLevelBtn');
        if (focusLevelBtn) focusLevelBtn.addEventListener('click', () => { if (typeof focusEditableLevel === 'function') focusEditableLevel(true, true); });
        const editLevelBtn = document.getElementById('editLevelBtn');
        if (editLevelBtn) editLevelBtn.addEventListener('click', () => { if (typeof editSelectedOlderLevel === 'function') editSelectedOlderLevel(); });
        if (typeof updateLevelModelControls === 'function') updateLevelModelControls();
        // Seed controls. The ↻ knobs re-roll the topology seed and the bridge seed independently.
        const bridgeSeedInput = document.getElementById('bridgeSeed');
        const randomBridgeSeedBtn = document.getElementById('randomBridgeSeedBtn');
        const newRandomSeed = () => Math.floor(1 + Math.random() * 999999999);
        randomSeedBtn.addEventListener('click', () => {
            topologySeedInput.value = newRandomSeed();
            setStatus(`New random topology seed: <strong>${topologySeedInput.value}</strong>. Render to see the new topology.`);
            updateSuggestedConfigName(false);
            // ↻ sets .value directly (no 'input' event) → persist the re-rolled seed for cross-session retention.
            if (typeof persistConfiguratorInputs === 'function') persistConfiguratorInputs();
        });
        if (randomBridgeSeedBtn) randomBridgeSeedBtn.addEventListener('click', () => {
            if (bridgeSeedInput) bridgeSeedInput.value = newRandomSeed();
            setStatus(`New bridge seed <strong>${bridgeSeedInput ? bridgeSeedInput.value : ''}</strong>. Render to apply.`);
            if (typeof persistConfiguratorInputs === 'function') persistConfiguratorInputs();
        });
        saveConfigBtn.addEventListener('click', () => saveCurrentConfig(false));
        if (viewLockSelect) {
            viewLockSelect.addEventListener('change', () => setCameraViewMode(viewLockSelect.value));
            updateViewLockSelect();
        }
        loadConfigBtn.addEventListener('click', loadSelectedConfig);
        deleteConfigBtn.addEventListener('click', deleteSelectedConfig);
        exportConfigsBtn.addEventListener('click', exportConfigs);
        importConfigsBtn.addEventListener('click', () => importConfigsFile.click());
        importConfigsFile.addEventListener('change', () => importConfigsFromFile(importConfigsFile.files[0]));
        // Config picker modal (Export/Import "pick which configs").
        const configSelectCloseBtn = document.getElementById('configSelectCloseBtn');
        const configSelectCancelBtn = document.getElementById('configSelectCancelBtn');
        const configSelectConfirmBtn = document.getElementById('configSelectConfirmBtn');
        const configSelectAllCb = document.getElementById('configSelectAll');
        const configSelectDialogEl = document.getElementById('configSelectDialog');
        if (configSelectCloseBtn && typeof closeConfigSelectDialog === 'function') configSelectCloseBtn.addEventListener('click', closeConfigSelectDialog);
        if (configSelectCancelBtn && typeof closeConfigSelectDialog === 'function') configSelectCancelBtn.addEventListener('click', closeConfigSelectDialog);
        if (configSelectConfirmBtn && typeof confirmConfigSelectDialog === 'function') configSelectConfirmBtn.addEventListener('click', confirmConfigSelectDialog);
        if (configSelectAllCb) configSelectAllCb.addEventListener('change', () => {
            // Skip disabled rows (e.g. the always-on "Global configuration" export row).
            document.querySelectorAll('#configSelectList .config-select-item').forEach(b => { if (!b.disabled) b.checked = configSelectAllCb.checked; });
            if (typeof configSelectSyncConflicts === 'function') configSelectSyncConflicts();   // show/hide conflict sub-lists
        });
        if (configSelectDialogEl && typeof closeConfigSelectDialog === 'function') {
            configSelectDialogEl.addEventListener('click', (e) => { if (e.target === configSelectDialogEl) closeConfigSelectDialog(); });
            document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !configSelectDialogEl.classList.contains('is-hidden')) closeConfigSelectDialog(); });
        }
        if (appLevelColorInput) appLevelColorInput.addEventListener('input', () => {
            updateAppLevelColorCard();
            // Re-tint the Application Plane (it reads appLevelColor) + any app-colored level objects.
            if (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked && typeof renderLevelModelScene === 'function') renderLevelModelScene();
        });
        if (autoEndpointColorInput) autoEndpointColorInput.addEventListener('input', updateAutoEndpointColorCard);
        if (bridgeColorInput) bridgeColorInput.addEventListener('input', updateBridgeColorCard);
        [nodeCountInput, linkDensityInput, topologySeedInput].forEach(input => {
            input.addEventListener('input', () => updateSuggestedConfigName(false));
            input.addEventListener('change', () => updateSuggestedConfigName(false));
        });
        savedConfigsSelect.addEventListener('change', () => {
            const name = savedConfigsSelect.value;
            const configs = getSavedConfigs();
            if (name && configs[name]) {
                setStatus(`Selected <strong>${name}</strong>. Click Load & Render to restore it.`);
            }
        });

        // Unbox: the level model is built by Render Topology (auto) or in the Playground (Lock → Close); this button
        // just plays/pauses (and restarts from collapsed) the level unbox reveal — the SAME animation path as the slider.
        unboxBtn.addEventListener('click', () => {
            if (!currentRenderState) {
                setStatus('Render a topology first (or build one in the Playground), then unbox it here.', false);
                return;
            }
            // An OPEN (not-closed) Level Model can't be unboxed — the button reads "Close Recursion" in this state;
            // clicking it opens the Playground (which auto-collapses Unboxing) so the user can Close Recursion there.
            if (typeof levelModelEngaged === 'function' && levelModelEngaged() && !(typeof levelUnboxActive === 'function' && levelUnboxActive())) {
                if (typeof setActiveWorkspace === 'function') setActiveWorkspace('playground');
                else if (typeof setPlaygroundOpen === 'function') setPlaygroundOpen(true);
                else setStatus('Open the Playground → <strong>Close Recursion</strong>.', false);
                return;
            }
            if (typeof levelUnboxActive === 'function' && levelUnboxActive()) {
                if (currentUnboxProgress >= 0.999) {
                    setUnboxProgress(0); // restart from the collapsed Wire
                    // Restarting leaves the unboxed view → clear the Application Level selection + link (markers/bezier).
                    if (typeof clearAppCommLink === 'function') clearAppCommLink(true);
                }
                autoUnboxPlaying = !autoUnboxPlaying;
                updateUnboxButtonLabel();
                return;
            }
            // Show the hint in the unbox panel itself (the config status line isn't visible from the 3D view) —
            // reuse the #unboxInitMsg box (where "✓ Initialization done" appears) with the amber warning variant.
            const initMsg = document.getElementById('unboxInitMsg');
            if (initMsg) {
                initMsg.textContent = 'Initialize the architecture first — click Initialize Architecture above, then Unbox the RINA.';
                initMsg.classList.add('pg-warn-msg');
                initMsg.style.display = '';
            }
            setStatus('Initialize the architecture first — click <strong>Initialize Architecture</strong> above, then Unbox the RINA.', false);
        });

        // K / N (View Controls) cap the route fan — re-render the level model live whenever it's built, in BOTH
        // the unboxed view AND the Playground Expand preview.
        ['maxPathsPerPair', 'maxLanesPerLink'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            const rerender = () => {
                if (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked && typeof renderLevelModelScene === 'function') {
                    renderLevelModelScene();
                }
            };
            el.addEventListener('change', rerender);
            el.addEventListener('input', rerender);
        });

        // Max routes / level (View Controls) is a BUILD cap, not a display cap — editing it does NOT re-render;
        // it only shows the "rebuild to apply" reminder until the next Lock Level / Initialize clears it.
        (function () {
            const el = document.getElementById('maxRoutesPerLevel');
            if (!el) return;
            const flag = () => { if (typeof setRouteCapRebuildNote === 'function') setRouteCapRebuildNote(true); };
            el.addEventListener('change', flag);
            el.addEventListener('input', flag);
        })();

        // Path spread slider (task #4): live % readout; marks dirty so the 3D fan applies on the
        // next Build & Unbox (geometry is generated at render time, like K/N).
        (function () {
            const slider = document.getElementById('pathSpreadSlider');
            const valueEl = document.getElementById('pathSpreadValue');
            if (!slider) return;
            const syncLabel = () => { if (valueEl) valueEl.textContent = `${slider.value}%`; };
            slider.addEventListener('input', () => {
                syncLabel();
                // Path spread scales the route fan live (in-place, no rebuild) on BOTH the level links (unbox +
                // playground) AND the Wire's parallel physical cables.
                if (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked && typeof updateLevelModelScenePositions === 'function') {
                    updateLevelModelScenePositions();
                }
                if (typeof updateAllWireLanes === 'function') updateAllWireLanes();
                if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();  // labels follow (Task F)
            });
            syncLabel();
        })();

        function updateUnboxSpeedFromSlider() {
            if (!unboxSpeedSlider) return;
            const raw = Number(unboxSpeedSlider.value);
            unboxSpeedScale = Number.isFinite(raw) ? Math.max(0.25, Math.min(5, raw / 100)) : 1;
            if (unboxSpeedValue) unboxSpeedValue.textContent = `${unboxSpeedScale.toFixed(2)}×`;
        }

        if (unboxSpeedSlider) {
            unboxSpeedSlider.addEventListener('input', updateUnboxSpeedFromSlider);
            updateUnboxSpeedFromSlider();
        }

        // ---- Persist the View-Controls slider values across sessions (localStorage). These are view chrome (not
        // part of a saved config), so they ride their own key and apply on page load via loadVizSliderPrefs(). ----
        const VIZ_SLIDER_STORAGE_KEY = 'rina-viz-sliders-v1';
        const VIZ_SLIDER_IDS = ['levelGapSlider', 'levelSpacingSlider', 'levelHaloOpacitySlider', 'levelDimOpacitySlider', 'levelGridOpacitySlider', 'pathSpreadSlider', 'unboxSpeedSlider', 'levelLinkStyleSelect', 'levelStrutStyleSelect'];
        function saveVizSliderPrefs() {
            try {
                const prefs = {};
                VIZ_SLIDER_IDS.forEach(id => { const el = document.getElementById(id); if (el) prefs[id] = el.value; });
                safeLocalSet(VIZ_SLIDER_STORAGE_KEY, JSON.stringify(prefs));
            } catch (e) { /* storage unavailable — ignore */ }
        }
        function loadVizSliderPrefs() {
            let prefs = null;
            try { const raw = localStorage.getItem(VIZ_SLIDER_STORAGE_KEY); prefs = raw ? JSON.parse(raw) : null; } catch (e) { prefs = null; }
            if (!prefs) return;
            const apply = (id, fn) => {
                const el = document.getElementById(id);
                if (el && prefs[id] !== undefined && prefs[id] !== null) { el.value = prefs[id]; if (fn) fn(el.value); }
            };
            apply('levelGapSlider', v => { if (typeof setLevelProcessGap === 'function') setLevelProcessGap(v); });
            apply('levelSpacingSlider', v => { if (typeof setLevelBandSpacing === 'function') setLevelBandSpacing(v); });
            apply('levelHaloOpacitySlider', v => { if (typeof setLevelHaloOpacity === 'function') setLevelHaloOpacity(v); });
            apply('levelDimOpacitySlider', v => { if (typeof setLevelDimOpacity === 'function') setLevelDimOpacity(v); });
            apply('levelGridOpacitySlider', v => { if (typeof setLevelGridOpacity === 'function') setLevelGridOpacity(v); });
            apply('levelLinkStyleSelect', v => { if (typeof setLevelLinkStyle === 'function') setLevelLinkStyle(v); });
            apply('levelStrutStyleSelect', v => { if (typeof setLevelStrutStyle === 'function') setLevelStrutStyle(v); });
            apply('pathSpreadSlider', v => { const lbl = document.getElementById('pathSpreadValue'); if (lbl) lbl.textContent = `${v}%`; if (typeof updateLevelModelScenePositions === 'function' && typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked) updateLevelModelScenePositions(); if (typeof updateAllWireLanes === 'function') updateAllWireLanes(); });
            apply('unboxSpeedSlider', () => { if (typeof updateUnboxSpeedFromSlider === 'function') updateUnboxSpeedFromSlider(); });
        }
        VIZ_SLIDER_IDS.forEach(id => {
            const el = document.getElementById(id);
            if (el) { el.addEventListener('input', saveVizSliderPrefs); el.addEventListener('change', saveVizSliderPrefs); }
        });

        unboxSlider.addEventListener('input', () => {
            // An OPEN (not-closed) Level Model can't be unboxed — keep it expanded; ignore the scrub.
            if (typeof levelModelEngaged === 'function' && levelModelEngaged() && !(typeof levelUnboxActive === 'function' && levelUnboxActive())) {
                unboxSlider.value = 100;
                setStatus('Close the recursion before unboxing (Playground → Close Recursion).', false);
                return;
            }
            autoUnboxPlaying = false;
            setUnboxProgress(parseInt(unboxSlider.value, 10) / 100, false);
        });

        // "Show Application Level" toggle removed — the app level shows automatically at full unbox.
        if (typeof updateApplicationLevelButton === 'function') updateApplicationLevelButton();

        updateColorPickers();
        updateAppLevelColorCard();
        renderAttributeDefinitions();
        updateAttributePanelToggle();
        if (typeof initProfileManager === 'function') initProfileManager();
        if (typeof initLinkCategoryManager === 'function') initLinkCategoryManager();
        if (typeof initAppRequirementManager === 'function') initAppRequirementManager();
        if (typeof initAppCommunication === 'function') initAppCommunication();
        refreshSavedConfigsSelect();
        updateSuggestedConfigName(true);
        updateAnimationUI();
        updateUnboxButtonLabel();
        updateMoveNodesButtonLabel();
