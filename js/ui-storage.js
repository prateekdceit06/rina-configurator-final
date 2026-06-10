        // --- 2. UI LOGIC ---
        const defaultColors = ['#48cae4', '#f72585', '#39ff14', '#9d4edd', '#ff006e', '#00f5d4'];
        const planeColorBtn = document.getElementById('planeColorBtn');
        const planeColorPanel = document.getElementById('plane-color-panel');
        const planeColorList = document.getElementById('plane-color-list');
        const nodeCountInput = document.getElementById('nodeCount');
        const linkDensityInput = document.getElementById('linkDensity');
        const bridgeColorInput = document.getElementById('bridgeColor');
        const appLevelColorInput = document.getElementById('appLevelColor');
        const autoEndpointColorInput = document.getElementById('autoEndpointColor');
        const topologySeedInput = document.getElementById('topologySeed');
        const randomSeedBtn = document.getElementById('randomSeedBtn');
        const renderBtn = document.getElementById('renderBtn');
        const zoomInBtn = document.getElementById('zoomInBtn');
        const zoomOutBtn = document.getElementById('zoomOutBtn');
        const panModeBtn = document.getElementById('panModeBtn');
        const resetViewBtn = document.getElementById('resetViewBtn');
        const playgroundPanel = document.getElementById('playground-panel');
        const playgroundHint = document.getElementById('playgroundHint');
        const configNameInput = document.getElementById('configName');
        const savedConfigsSelect = document.getElementById('savedConfigsSelect');
        const saveConfigBtn = document.getElementById('saveConfigBtn');
        const loadConfigBtn = document.getElementById('loadConfigBtn');
        const deleteConfigBtn = document.getElementById('deleteConfigBtn');
        const exportConfigsBtn = document.getElementById('exportConfigsBtn');
        const importConfigsBtn = document.getElementById('importConfigsBtn');
        const importConfigsFile = document.getElementById('importConfigsFile');
        const viewLockSelect = document.getElementById('viewLockSelect');
        const configStatus = document.getElementById('configStatus');
        const animationPanel = document.getElementById('animation-panel');
        const unboxBtn = document.getElementById('unboxBtn');
        const moveNodesBtn = document.getElementById('moveNodesBtn');
        const detailsModeBtn = document.getElementById('detailsModeBtn');
        const editAttributesBtn = document.getElementById('editAttributesBtn');
        const bulkEditBtn = document.getElementById('bulkEditBtn');
        const capacityInspectorBtn = document.getElementById('capacityInspectorBtn');
        const attributeViewBtn = document.getElementById('attributeViewBtn');
        const attributeViewPanel = document.getElementById('attribute-view-panel');
        const attributeLabelSizeSlider = document.getElementById('attributeLabelSizeSlider');
        const attributeLabelSizeValue = document.getElementById('attributeLabelSizeValue');
        const ribbonThicknessSlider = document.getElementById('ribbonThicknessSlider');
        const ribbonThicknessValue = document.getElementById('ribbonThicknessValue');
        const processHaloSlider = document.getElementById('processHaloSlider');
        const processHaloValue = document.getElementById('processHaloValue');
        const ribbonOpacitySlider = document.getElementById('ribbonOpacitySlider');
        const ribbonOpacityValue = document.getElementById('ribbonOpacityValue');
        const unboxSlider = document.getElementById('unboxSlider');
        const unboxSpeedSlider = document.getElementById('unboxSpeedSlider');
        const unboxSpeedValue = document.getElementById('unboxSpeedValue');
        const animationStageLabel = document.getElementById('animationStageLabel');
        const animationPercent = document.getElementById('animationPercent');
        const CONFIG_STORAGE_KEY = 'rinaTopologySavedConfigsV1';
        const ATTRIBUTE_STORAGE_KEY = 'rina-attribute-definitions-v1';
        const ATTRIBUTE_DEFAULTS_KEY = 'rina-attribute-defaults-v1';   // curated "Reset to Defaults" snapshot
        const ATTRIBUTE_RECYCLE_KEY = 'rina-attribute-recycle-v1';     // "recycle bin" of deleted attribute defs (restorable by id)
        const ATTRIBUTE_VIEW_SETTINGS_STORAGE_KEY = 'rina-attribute-view-settings-v1';
        const EXPORT_SCHEMA = 'rina-playground-export-v6';   // current export/import schema id (also written in the payload)

        // Guarded localStorage write — the single write path for the whole app. localStorage.setItem can THROW
        // (QuotaExceededError when storage is full, SecurityError in private mode / when storage is disabled); an
        // uncaught throw there used to be able to abort a save flow mid-way. safeLocalSet swallows the failure,
        // returns false, and surfaces it ONCE per session (so auto-saves don't spam) so the user knows their work
        // may not persist. It does NOT change the success path (a normal write behaves exactly as before).
        let _storageWriteWarned = false;
        function safeLocalSet(key, value) {
            try {
                const store = localStorage;   // aliased so this real write isn't itself rewritten to safeLocalSet
                store.setItem(key, value);
                return true;
            } catch (e) {
                if (!_storageWriteWarned) {
                    _storageWriteWarned = true;
                    try {
                        if (typeof showNotification === 'function') {
                            showNotification('Storage full or disabled',
                                'The browser refused to save (storage may be full, or disabled in private mode). Your latest changes may not persist across a reload — use Export to keep them.');
                        } else if (typeof setStatus === 'function') {
                            setStatus('Could not save to browser storage (full or disabled). Export to keep your changes.', false);
                        }
                    } catch (_) { /* notification is best-effort */ }
                }
                try { console.warn('localStorage write failed for "' + key + '":', e && e.message); } catch (_) {}
                return false;
            }
        }

        // Load-bearing attribute ids the model reads by NAME pattern (budget, QoS derivation, overlays, SLA).
        // These are PROTECTED: never deletable, and always guaranteed present in the working list so the model
        // can't lose its math inputs. (App-requirement defaults are NOT structural — they stay deletable.)
        const STRUCTURAL_ATTRIBUTE_IDS = new Set([
            'machine-compute', 'machine-buffer', 'machine-reliability',
            'process-allocated-compute', 'process-allocated-buffer', 'process-inherited-reliability',
            'process-role', 'process-plane',
            'link-bandwidth', 'link-latency', 'link-loss-rate', 'link-undetected-error',
            'vlink-effective-bandwidth', 'vlink-end-to-end-latency', 'vlink-reliability',
            'vlink-loss-rate', 'vlink-undetected-error'
        ]);

        // Model-managed attributes: their VALUE is assigned/derived by the model and is read-only everywhere
        // (Process Role + Level are structural enums set during the build; Inherited Machine Reliability always
        // mirrors the host machine). Their DEFINITION (unit/default) is also fully locked in Attribute Management —
        // there is nothing for a user to set. (Matched by id; the value-read-only check lives in
        // interaction-inspection.js `isReadOnlyEditAttribute`, which classifies the same three by id/name.)
        const MODEL_MANAGED_ATTRIBUTE_IDS = new Set(['process-role', 'process-plane', 'process-inherited-reliability']);
        function isModelManagedAttribute(def) {
            return !!(def && MODEL_MANAGED_ATTRIBUTE_IDS.has(def.id));
        }

        // Canonical derivation rules for the 5 built-in virtual-link attributes. The built-ins are now genuinely
        // RULE-DEFINED (they flow through the same evaluator as custom attrs — deriveLevelLayerAttributes runs a
        // def's rule before the name-pattern fallback). `ensureBuiltinDerivations` backfills these at READ time so
        // the rules are always present regardless of what is stored (old localStorage / snapshot / a ruleless
        // export merged in) — this is what makes Restore-Defaults + Import/Export correct without a migration.
        const BUILTIN_VLINK_DERIVATIONS = {
            'vlink-effective-bandwidth': { preset: 'bottleneck', sourceKind: 'link', source: 'link-bandwidth', op: 'min', perHop: 'none', final: 'none', machineSource: null, machineSet: 'relay' },
            'vlink-end-to-end-latency': { preset: 'additive', sourceKind: 'link', source: 'link-latency', op: 'sum', perHop: 'none', final: 'none', machineSource: null, machineSet: 'relay' },
            'vlink-reliability': { preset: 'reliability', sourceKind: 'link', source: 'link-loss-rate', op: 'product', perHop: 'complement', final: 'none', machineSource: 'machine-reliability', machineSet: 'relay' },
            'vlink-loss-rate': { preset: 'loss', sourceKind: 'link', source: 'link-loss-rate', op: 'product', perHop: 'complement', final: 'complement', machineSource: null, machineSet: 'relay' },
            'vlink-undetected-error': { preset: 'loss', sourceKind: 'link', source: 'link-undetected-error', op: 'product', perHop: 'complement', final: 'complement', machineSource: null, machineSet: 'relay' }
        };
        // Attach the canonical rule to any built-in vlink def that lacks one. Mutates + returns the same array.
        function ensureBuiltinDerivations(list) {
            if (!Array.isArray(list)) return list;
            list.forEach(def => {
                if (def && BUILTIN_VLINK_DERIVATIONS[def.id] && (!def.derivation || !def.derivation.source)) {
                    def.derivation = { ...BUILTIN_VLINK_DERIVATIONS[def.id] };
                }
            });
            return list;
        }

        // Canonical machine→process aggregate-capacity CONSTRAINTS for the two built-in resource allocations. These
        // make the hardcoded compute/buffer budget data-driven: Σ(allocated compute) ≤ machine total compute, etc.
        // Backfilled at READ time (like the vlink derivations) so they're always present regardless of stored state.
        // headroom stays 0 here — the existing 10–20% random headroom lives INSIDE the allocator so budget math is
        // unchanged. autoAllocate:true keeps these distributed by the auto-allocator; enforcement 'warn' = today.
        const BUILTIN_PROCESS_CONSTRAINTS = {
            'process-allocated-compute': { type: 'aggregate-capacity', machineAttr: 'machine-compute', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: null, enforcement: 'warn', autoAllocate: true },
            'process-allocated-buffer':  { type: 'aggregate-capacity', machineAttr: 'machine-buffer',  aggregate: 'sum', comparison: 'lte', headroom: 0, filter: null, enforcement: 'warn', autoAllocate: true }
        };
        function ensureBuiltinConstraints(list) {
            if (!Array.isArray(list)) return list;
            list.forEach(def => {
                if (def && BUILTIN_PROCESS_CONSTRAINTS[def.id] && (!def.constraint || !def.constraint.machineAttr)) {
                    def.constraint = { ...BUILTIN_PROCESS_CONSTRAINTS[def.id] };
                }
            });
            return list;
        }

        // The Inherited Machine Reliability DEFINITION always REPLICATES the Machine Reliability definition
        // (type/unit/default) — it's the per-process reflection of the machine attribute and is never set
        // independently. Mirrored at READ time so editing Machine Reliability's default/unit in Attribute
        // Management instantly updates the Inherited row too (and it survives Restore-Defaults + Import/Export).
        // Returns true if it changed anything (so callers can persist).
        function mirrorInheritedReliabilityDef(list) {
            if (!Array.isArray(list)) return false;
            const machine = list.find(d => d && d.id === 'machine-reliability');
            const inherited = list.find(d => d && d.id === 'process-inherited-reliability');
            if (!machine || !inherited) return false;
            let changed = false;
            ['type', 'unit', 'defaultValue'].forEach(k => {
                if (inherited[k] !== machine[k]) { inherited[k] = machine[k]; changed = true; }
            });
            return changed;
        }


        function getPlaneDescription(index) {
            if (index === 0) return 'Physical Wire: machines and physical links';
            if (index === 1) return 'Level 1: 1:1 virtual mirror of the Wire';
            return `Level ${index}: recursive overlay`;
        }


        function updateAppLevelColorCard() {
            if (!appLevelColorInput) return;
            const code = document.getElementById('appLevelColorCode');
            const card = appLevelColorInput.closest('.app-level-color-row');
            const value = appLevelColorInput.value;
            if (code) code.textContent = value;
            if (card) {
                card.style.setProperty('--plane-color', value);
                card.style.setProperty('--plane-glow', `${value}55`);
            }
            applyApplicationLevelColorToVisualization(value);
            if (typeof renderLevelModelScene === 'function' && typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && physicalPlaneLocked) renderLevelModelScene();
        }

        function updateAutoEndpointColorCard() {
            if (!autoEndpointColorInput) return;
            const code = document.getElementById('autoEndpointColorCode');
            const card = autoEndpointColorInput.closest('.auto-endpoint-color-row');
            const value = autoEndpointColorInput.value;
            if (code) code.textContent = value;
            if (card) {
                card.style.setProperty('--plane-color', value);
                card.style.setProperty('--plane-glow', `${value}55`);
            }
            if (typeof applyAutoEndpointColorToVisualization === 'function') applyAutoEndpointColorToVisualization(value);
            if (typeof renderLevelModelScene === 'function' && typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && physicalPlaneLocked) renderLevelModelScene();
        }

        function updateBridgeColorCard() {
            if (!bridgeColorInput) return;
            const code = document.getElementById('bridgeColorCode');
            const row = bridgeColorInput.closest('.bridge-color-row');
            const value = bridgeColorInput.value;
            if (code) code.textContent = value;
            if (row) {
                row.style.setProperty('--plane-color', value);
                row.style.setProperty('--plane-glow', `${value}55`);
            }
            applyBridgeColorToVisualization(value);
            if (typeof renderLevelModelScene === 'function' && typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && physicalPlaneLocked) renderLevelModelScene();
        }

        function getPlaneColorValue(index) {
            const input = document.getElementById(`colorPlane${index}`);
            return input ? input.value : defaultColors[index % defaultColors.length];
        }

        function updatePlaneColorButton() {
            if (!planeColorBtn) return;
            planeColorBtn.setAttribute('aria-pressed', planeColorPanelOpen ? 'true' : 'false');
            planeColorBtn.classList.toggle('plane-color-active', planeColorPanelOpen);
        }

        function updateColorPickers(minCount = 0) {
            if (!planeColorList) return;
            // One picker per band: Wire (colorPlane0) + Level 1..N (colorPlane1..N). The level model's depth is
            // dynamic, so grow the panel to cover every generated band (band k → colorPlane k); default to 5
            // (Wire + 4) before a model exists so the panel is never empty.
            let count = 5;
            if (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel &&
                baseTopology && baseTopology.attributes && baseTopology.attributes.levelModel) {
                count = Math.max(2, (baseTopology.attributes.levelModel.topBand || 0) + 1);
            }
            // minCount lets a caller (e.g. applyConfig, before the saved model is hydrated by renderRINA) force
            // enough pickers for a config's band depth, so its per-level colours aren't dropped on first load.
            count = Math.max(count, Number(minCount) || 0);
            const previousColors = [];
            for (let i = 0; i < count; i++) {
                previousColors.push(getPlaneColorValue(i));
            }

            planeColorList.innerHTML = '';
            for (let i = 0; i < count; i++) {
                const color = previousColors[i] || defaultColors[i % defaultColors.length];
                planeColorList.innerHTML += `
                    <label class="plane-color-row" style="--plane-color:${color};--plane-glow:${color}55;">
                        <span class="plane-color-name">${planeDisplayLabel(i + 1)}</span>
                        <span class="color-code" id="colorCodePlane${i}">${color}</span>
                        <input type="color" id="colorPlane${i}" value="${color}" aria-label="${planeDisplayLabel(i + 1)} process color">
                    </label>
                `;
            }

            for (let i = 0; i < count; i++) {
                const input = document.getElementById(`colorPlane${i}`);
                const code = document.getElementById(`colorCodePlane${i}`);
                const row = input.closest('.plane-color-row');
                input.addEventListener('input', () => {
                    const value = input.value;
                    if (code) code.textContent = value;
                    if (row) {
                        row.style.setProperty('--plane-color', value);
                        row.style.setProperty('--plane-glow', `${value}55`);
                    }
                    applyPlaneColorToVisualization(i, value);
                    if (i === 0 && typeof applyWireGrid === 'function') applyWireGrid();   // Wire grid color follows the Wire color (works pre-lock too)
                    if (typeof renderLevelModelScene === 'function' && typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel && physicalPlaneLocked) renderLevelModelScene();
                });
                applyPlaneColorToVisualization(i, input.value);
            }
            updateBridgeColorCard();
            updateAppLevelColorCard();
            updateAutoEndpointColorCard();
            updatePlaneColorButton();
        }

        function updatePlaneColorPanel() {
            if (!planeColorPanel) return;
            updateColorPickers();
            const show = !!planeColorPanelOpen;
            planeColorPanel.classList.toggle('is-hidden', !show);
            planeColorPanel.setAttribute('aria-hidden', show ? 'false' : 'true');
            updatePlaneColorButton();
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        function togglePlaneColorPanel() {
            planeColorPanelOpen = !planeColorPanelOpen;
            updatePlaneColorPanel();
        }

        function setStatus(message, isGood = true) {
            if (!configStatus) return;
            configStatus.innerHTML = message;
            configStatus.style.color = isGood ? 'rgba(255,255,255,0.58)' : 'rgba(255, 184, 107, 0.95)';
        }

        function normalizeSeed(value) {
            const parsed = parseInt(value, 10);
            if (!Number.isFinite(parsed) || parsed <= 0) return 1001;
            return Math.min(parsed, 999999999);
        }

        // Hard render limits: Physical Nodes ≥ 2, Wire Link Density ≥ 1. Clamps the two configurator inputs
        // IN PLACE (writes the corrected value back to the field) and returns the clamped numbers plus a human
        // note describing any change (note = '' when nothing was clamped). Both Render buttons (configurator
        // Render Topology and the in-Playground Render) route through renderRINA's generated branch, which calls
        // this — so the limit is enforced once, centrally, for the configurator Render (re-applied post-reload),
        // the in-place re-render, and the Playground Render. A loaded/imported topology keeps its own node count
        // (that branch never calls this), so the clamp only ever touches a freshly generated topology.
        function enforceRenderHardLimits() {
            const ncEl = document.getElementById('nodeCount');
            const ldEl = document.getElementById('linkDensity');
            let nodeCount = parseInt(ncEl && ncEl.value, 10);
            let linkDensity = parseInt(ldEl && ldEl.value, 10);
            const notes = [];
            if (!Number.isFinite(nodeCount) || nodeCount < 2) { notes.push('Physical Nodes raised to the minimum of 2'); nodeCount = 2; }
            if (!Number.isFinite(linkDensity) || linkDensity < 1) { notes.push('Wire Link Density raised to the minimum of 1'); linkDensity = 1; }
            if (ncEl) ncEl.value = nodeCount;
            if (ldEl) ldEl.value = linkDensity;
            return { nodeCount, linkDensity, note: notes.length ? notes.join('; ') + '.' : '' };
        }

        function createSeededRandom(seed) {
            // Use the FULL 32-bit seed. (Previously this ran `seed` through normalizeSeed, which clamps to
            // 999999999 — but per-attribute seeds come from hashStringToSeed as full 32-bit values, so ~77% of
            // them collapsed to the same clamped seed and produced identical "random" values. normalizeSeed is
            // only for the user seed box; callers already normalize that before calling here.)
            let state = (Number(seed) >>> 0) || 1;
            return function seededRandom() {
                state += 0x6D2B79F5;
                let t = state;
                t = Math.imul(t ^ (t >>> 15), t | 1);
                t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        }


        const defaultAttributeDefinitions = [
            { id: 'machine-compute', scope: 'physicalNode', name: 'Total Compute Capacity', type: 'number', unit: 'cores', defaultValue: '8' },
            { id: 'machine-buffer', scope: 'physicalNode', name: 'Total Buffer / Storage', type: 'number', unit: 'GB', defaultValue: '64' },
            { id: 'machine-reliability', scope: 'physicalNode', name: 'Machine Reliability', type: 'probability', unit: '0-1', defaultValue: '0.999' },

            { id: 'process-allocated-compute', scope: 'higherPlaneNode', name: 'Allocated Compute', type: 'number', unit: 'cores', defaultValue: '1' },
            { id: 'process-allocated-buffer', scope: 'higherPlaneNode', name: 'Allocated Buffer / Storage', type: 'number', unit: 'GB', defaultValue: '8' },
            { id: 'process-inherited-reliability', scope: 'higherPlaneNode', name: 'Inherited Machine Reliability', type: 'probability', unit: '0-1', defaultValue: '0.999' },
            { id: 'process-role', scope: 'higherPlaneNode', name: 'Process Role', type: 'enum', unit: 'base|endpoint|bridging|application', defaultValue: 'endpoint' },
            { id: 'process-plane', scope: 'higherPlaneNode', name: 'Level', type: 'number', unit: 'level', defaultValue: '1' },

            { id: 'link-bandwidth', scope: 'physicalLink', name: 'Bandwidth', type: 'number', unit: 'Mbps', defaultValue: '100' },
            { id: 'link-latency', scope: 'physicalLink', name: 'Latency', type: 'number', unit: 'ms', defaultValue: '10' },
            { id: 'link-loss-rate', scope: 'physicalLink', name: 'Loss Rate', type: 'probability', unit: '0-1', defaultValue: '0.001' },
            { id: 'link-undetected-error', scope: 'physicalLink', name: 'Undetected Error Probability', type: 'probability', unit: 'probability', defaultValue: '1e-9' },

            { id: 'vlink-effective-bandwidth', scope: 'virtualLink', name: 'Effective Bandwidth', type: 'number', unit: 'Mbps', defaultValue: '100', derivation: { preset: 'bottleneck', sourceKind: 'link', source: 'link-bandwidth', op: 'min', perHop: 'none', final: 'none', machineSource: null, machineSet: 'relay' } },
            { id: 'vlink-end-to-end-latency', scope: 'virtualLink', name: 'End-to-End Latency', type: 'number', unit: 'ms', defaultValue: '20', derivation: { preset: 'additive', sourceKind: 'link', source: 'link-latency', op: 'sum', perHop: 'none', final: 'none', machineSource: null, machineSet: 'relay' } },
            { id: 'vlink-reliability', scope: 'virtualLink', name: 'Reliability', type: 'probability', unit: '0-1', defaultValue: '0.999', derivation: { preset: 'reliability', sourceKind: 'link', source: 'link-loss-rate', op: 'product', perHop: 'complement', final: 'none', machineSource: 'machine-reliability', machineSet: 'relay' } },
            { id: 'vlink-loss-rate', scope: 'virtualLink', name: 'Loss Rate', type: 'probability', unit: '0-1', defaultValue: '0.001', derivation: { preset: 'loss', sourceKind: 'link', source: 'link-loss-rate', op: 'product', perHop: 'complement', final: 'complement', machineSource: null, machineSet: 'relay' } },
            { id: 'vlink-undetected-error', scope: 'virtualLink', name: 'Undetected Error Probability', type: 'probability', unit: 'probability', defaultValue: '1e-9', derivation: { preset: 'loss', sourceKind: 'link', source: 'link-undetected-error', op: 'product', perHop: 'complement', final: 'complement', machineSource: null, machineSet: 'relay' } },

            { id: 'app-min-bandwidth', scope: 'applicationRequirement', name: 'Minimum Bandwidth', type: 'number', unit: 'Mbps', defaultValue: '50', compareMetric: 'vlink-effective-bandwidth', direction: 'atLeast' },
            { id: 'app-max-latency', scope: 'applicationRequirement', name: 'Maximum Latency', type: 'number', unit: 'ms', defaultValue: '100', compareMetric: 'vlink-end-to-end-latency', direction: 'atMost' },
            { id: 'app-max-error', scope: 'applicationRequirement', name: 'Maximum Error Probability', type: 'probability', unit: 'probability', defaultValue: '1e-9', compareMetric: 'vlink-undetected-error', direction: 'atMost' },
            { id: 'app-min-reliability', scope: 'applicationRequirement', name: 'Minimum Reliability', type: 'probability', unit: '0-1', defaultValue: '0.99', compareMetric: 'vlink-reliability', direction: 'atLeast' }
        ];

                const attributeScopeLabels = {
            physicalNode: 'Machine / Node Attributes',
            physicalLink: 'Physical Link Attributes',
            higherPlaneNode: 'Process Attributes',
            virtualLink: 'Virtual Link Attributes',
            applicationRequirement: 'Application Requirement Attributes'
        };

        function makeAttributeId(name, scope) {
            const slug = `${scope}-${name}`
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '');
            return `${slug || scope}-${Date.now().toString(36)}`;
        }

        // The curated "Reset to Defaults" snapshot for attribute definitions. Seeded once from the factory
        // defaults; thereafter user-managed via the +/- controls. Reset restores the working list FROM this.
        // EXCLUDES applicationRequirement scope — those are owned by the Application Requirements panel (which
        // has its own snapshot/reset), so an Attribute-Management reset must not touch them.
        function getAttributeDefaultsSnapshot() {
            try {
                const raw = localStorage.getItem(ATTRIBUTE_DEFAULTS_KEY);
                if (!raw) {
                    const seed = defaultAttributeDefinitions.filter(d => d.scope !== 'applicationRequirement');
                    safeLocalSet(ATTRIBUTE_DEFAULTS_KEY, JSON.stringify(seed));
                    return seed.map(d => ({ ...d }));
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return defaultAttributeDefinitions.filter(d => d.scope !== 'applicationRequirement').map(d => ({ ...d }));
                // Backfill built-in vlink rules + mirror Inherited Reliability ← Machine Reliability so the snapshot
                // used by Reset/+/− stays consistent.
                const snap = ensureBuiltinDerivations(parsed.filter(d => d && d.id && d.scope !== 'applicationRequirement'));
                ensureBuiltinConstraints(snap);
                mirrorInheritedReliabilityDef(snap);
                return snap;
            } catch (error) {
                console.warn('Could not read attribute defaults snapshot:', error);
                return defaultAttributeDefinitions.filter(d => d.scope !== 'applicationRequirement').map(d => ({ ...d }));
            }
        }
        function setAttributeDefaultsSnapshot(list) {
            try { safeLocalSet(ATTRIBUTE_DEFAULTS_KEY, JSON.stringify(list || [])); }
            catch (error) { console.warn('Could not write attribute defaults snapshot:', error); }
        }
        function isStructuralAttribute(def) {
            return !!(def && STRUCTURAL_ATTRIBUTE_IDS.has(def.id));
        }
        function attributeIdInDefaults(id) {
            return getAttributeDefaultsSnapshot().some(d => d && d.id === id);
        }
        // The +/- control: add the current definition to (or remove it from) the curated Reset-to-Defaults set.
        function toggleAttributeDefaultMembership(id) {
            if (!id) return;
            const snap = getAttributeDefaultsSnapshot();
            const idx = snap.findIndex(d => d && d.id === id);
            if (idx >= 0) {
                snap.splice(idx, 1);
                setAttributeDefaultsSnapshot(snap);
                setStatus('Removed from the Reset-to-Defaults set.');
            } else {
                const def = getAttributeDefinitions().find(d => d.id === id);
                if (!def) return;
                snap.push({ ...def });
                setAttributeDefaultsSnapshot(snap);
                setStatus('Added to the Reset-to-Defaults set.');
            }
            renderAttributeDefinitions();
        }

        // --- Recycle bin: deleted attribute defs are kept (with their original id) so they can be restored,
        // which also recovers their kept per-object values (records are never destroyed on delete). ---
        function getDeletedAttributes() {
            try { const raw = localStorage.getItem(ATTRIBUTE_RECYCLE_KEY); const p = raw ? JSON.parse(raw) : []; return Array.isArray(p) ? p.filter(d => d && d.id) : []; }
            catch (e) { return []; }
        }
        function setDeletedAttributes(list) {
            try { safeLocalSet(ATTRIBUTE_RECYCLE_KEY, JSON.stringify(list || [])); } catch (e) { /* ignore */ }
        }
        // Bin entries whose id is NOT currently defined (prunes stale entries — e.g. after a restore/reset re-adds
        // the id — and persists the cleanup).
        function getRestorableAttributes() {
            const workingIds = new Set(getAttributeDefinitions().map(d => d && d.id));
            const bin = getDeletedAttributes();
            const pruned = bin.filter(d => !workingIds.has(d.id));
            if (pruned.length !== bin.length) setDeletedAttributes(pruned);
            return pruned;
        }
        function recycleAttribute(def) {
            if (!def || !def.id) return;
            const bin = getDeletedAttributes().filter(d => d.id !== def.id);   // dedupe by id
            bin.push({ ...def });
            setDeletedAttributes(bin);
        }
        function restoreDeletedAttribute(id) {
            if (!id) return;
            const bin = getDeletedAttributes();
            const def = bin.find(d => d.id === id);
            if (!def) return;
            const defs = getAttributeDefinitions();
            if (!defs.some(d => d.id === id)) { defs.push({ ...def }); setAttributeDefinitions(defs); }
            setDeletedAttributes(bin.filter(d => d.id !== id));
            renderAttributeDefinitions();
            refreshAttributeDependentUI();
            setStatus(`Restored attribute <strong>${escapeHtml(def.name || id)}</strong> (any saved values are recovered).`);
        }
        window.restoreDeletedAttribute = restoreDeletedAttribute;

        // Strip an attribute id's kept per-object value records from the CURRENT topology (used by permanent delete).
        function sweepAttributeValueRecords(id) {
            if (!id || typeof baseTopology === 'undefined' || !baseTopology || !baseTopology.attributes) return;
            const data = baseTopology.attributes;
            const stripMap = (m) => { if (m && typeof m === 'object') Object.keys(m).forEach(k => { if (m[k] && typeof m[k] === 'object' && m[k][id]) delete m[k][id]; }); };
            stripMap(data.physicalNodes);
            stripMap(data.physicalLinks);
            if (data.processes && typeof data.processes === 'object') Object.values(data.processes).forEach(plane => stripMap(plane));
            const lm = data.levelModel;
            if (lm) {
                Object.values(lm.processes || {}).forEach(p => { if (p && p.attributes && p.attributes[id]) delete p.attributes[id]; });
                Object.values(lm.bridges || {}).forEach(b => { if (b && b.attributes && b.attributes[id]) delete b.attributes[id]; });
            }
        }
        // Permanently remove one deleted attribute (bin entry + its kept values) — NOT restorable afterward.
        function purgeDeletedAttribute(id) {
            if (!id) return;
            const def = getDeletedAttributes().find(d => d.id === id);
            setDeletedAttributes(getDeletedAttributes().filter(d => d.id !== id));
            sweepAttributeValueRecords(id);
            renderAttributeDefinitions();
            setStatus(`Permanently deleted <strong>${escapeHtml(def && def.name || id)}</strong> and its saved values.`);
        }
        function emptyDeletedAttributes() {
            const bin = getDeletedAttributes();
            bin.forEach(d => sweepAttributeValueRecords(d.id));
            setDeletedAttributes([]);
            renderAttributeDefinitions();
            setStatus('Emptied the deleted-attributes bin.');
        }
        function requestPurgeDeletedAttribute(id) {
            const def = getDeletedAttributes().find(d => d.id === id);
            if (!def) return;
            const msg = `Permanently delete <strong>${escapeHtml(def.name || id)}</strong>? Its saved values will be removed and it cannot be restored. This cannot be undone.`;
            if (typeof showConfirm === 'function') showConfirm('Delete forever?', msg, () => purgeDeletedAttribute(id), 'Delete forever', { html: true });
            else purgeDeletedAttribute(id);
        }
        function requestEmptyDeletedAttributes() {
            const n = getRestorableAttributes().length;
            if (!n) return;
            const msg = `Permanently delete all <strong>${n}</strong> attribute(s) in the bin? Their saved values will be removed and they cannot be restored. This cannot be undone.`;
            if (typeof showConfirm === 'function') showConfirm('Empty deleted bin?', msg, () => emptyDeletedAttributes(), 'Delete all forever', { html: true });
            else emptyDeletedAttributes();
        }

        // --- Inline (edit-on-demand) editing of an attribute definition ---
        let editingAttributeId = null;   // the row currently expanded for editing (null = none)
        const ATTRIBUTE_TYPE_OPTIONS = ['number', 'probability', 'percentage', 'enum', 'boolean', 'text'];
        // Fixed unit/values for the types where the unit is implied by the type (not user-typed).
        function fixedUnitForType(type) {
            const t = String(type || '').toLowerCase();
            if (t === 'probability') return '0-1';
            if (t === 'percentage') return 'Percentage (%)';
            return null;
        }
        const ENUM_UNIT_HINT = 'Separate values with | — e.g. low|medium|high';
        // Heads-up for the whole-number (cores) validation rule, surfaced as an info icon on the Unit / Values field.
        const CORES_UNIT_HINT = "Whole-number resource: if the unit is 'cores' (or the name contains 'core'/'compute'), values must be integers ≥ 1 — a process can't hold 0 of it. Use a plain unit like 'units' to allow 0 or decimal amounts.";
        // The info icon to show next to "Unit / Values" for a given attribute type (enum → '|' hint; number/percentage → cores rule).
        function unitHintIconFor(type) {
            const t = String(type || '').toLowerCase();
            if (t === 'enum') return ` <span class="hint-icon" title="${escapeHtml(ENUM_UNIT_HINT)}">i</span>`;
            if (t === 'number' || t === 'percentage') return ` <span class="hint-icon" title="${escapeHtml(CORES_UNIT_HINT)}">i</span>`;
            return '';
        }

        function beginEditAttribute(id) { editingAttributeId = id || null; renderAttributeDefinitions(); }
        function cancelEditAttribute() { editingAttributeId = null; renderAttributeDefinitions(); }

        // Re-point any SLA category metric (stored by NAME in `patterns`) from an old attribute name to a new one,
        // so renaming a referenced custom attribute keeps the category linked.
        function repointCategoryPatterns(oldName, newName) {
            if (typeof getLinkCategories !== 'function' || typeof setLinkCategories !== 'function') return;
            const oldLc = normalizeAttributeName(oldName);
            const cats = getLinkCategories(); let changed = false;
            cats.forEach(c => {
                if (Array.isArray(c.patterns)) c.patterns = c.patterns.map(p => {
                    if (String(p || '').trim().toLowerCase() === oldLc) { changed = true; return newName; }
                    return p;
                });
            });
            if (changed) setLinkCategories(cats);
        }

        // Commit an inline edit. Structural attrs: name & type are locked (model reads them by name); only unit &
        // default change. Non-structural: all four. Returns true on success, false if validation failed.
        function saveEditAttribute(id, patch) {
            const defs = getAttributeDefinitions();
            const def = defs.find(d => d.id === id);
            if (!def) { editingAttributeId = null; renderAttributeDefinitions(); return false; }
            // Model-managed attrs (Role / Level / Inherited Reliability) are fully read-only — ignore any save.
            if (isModelManagedAttribute(def)) { editingAttributeId = null; renderAttributeDefinitions(); return false; }
            const structural = isStructuralAttribute(def);
            const oldName = def.name;
            const newName = structural ? def.name : String(patch.name == null ? def.name : patch.name).trim();
            if (!structural) {
                if (!newName) { showNotification('Attribute name required', 'Please enter an attribute name.'); return false; }
                const dupe = defs.some(d => d.id !== id && (d.scope || 'physicalNode') === (def.scope || 'physicalNode')
                    && normalizeAttributeName(d.name) === normalizeAttributeName(newName));
                if (dupe) { showNotification('Duplicate attribute', `An attribute named "${newName}" already exists under ${attributeScopeLabels[def.scope] || def.scope}.`); return false; }
            }
            const newDefault = String(patch.defaultValue == null ? def.defaultValue : patch.defaultValue).trim();
            if (newDefault === '') { showNotification('Default value required', 'Please enter a default value for this attribute.'); return false; }
            // Type-check the default against the effective type/unit (type & unit can change for non-structural).
            // Probability/Percentage have a FIXED unit implied by the type — force it regardless of the typed value.
            const effType = (!structural && patch.type !== undefined) ? patch.type : def.type;
            const forcedUnit = fixedUnitForType(effType);
            const effUnit = (forcedUnit !== null) ? forcedUnit : ((patch.unit !== undefined) ? patch.unit : def.unit);
            if (typeof validateAttributeValue === 'function') {
                const verdict = validateAttributeValue(newDefault, { type: effType, unit: effUnit, name: def.name });
                if (!verdict.ok) { showNotification('Invalid default value', `Default value for "${def.name}": ${verdict.message}`); return false; }
            }

            if (!structural) {
                def.name = newName;
                if (patch.type !== undefined) def.type = patch.type;
            }
            if (forcedUnit !== null) def.unit = forcedUnit;
            else if (patch.unit !== undefined) def.unit = String(patch.unit).trim();
            def.defaultValue = newDefault;
            // Derivation rule (virtual-link CUSTOM attrs only): store it, or clear it if the source is blank.
            // Built-in (structural) vlink attrs are rule-locked — never mutate their canonical rule from the UI.
            if (!structural && patch.derivation !== undefined) {
                if (patch.derivation && patch.derivation.source) def.derivation = patch.derivation;
                else delete def.derivation;
            }
            // Capacity constraint (process attrs): store it, or clear if no host machine attr was picked. Built-in
            // compute/buffer carry a canonical constraint (ensureBuiltinConstraints) — never mutated from the UI.
            if (!constraintIsBuiltin(def) && patch.constraint !== undefined) {
                if (patch.constraint && patch.constraint.machineAttr) def.constraint = patch.constraint;
                else delete def.constraint;
            }
            setAttributeDefinitions(defs);
            if (!structural && newName !== oldName) repointCategoryPatterns(oldName, newName);
            editingAttributeId = null;
            renderAttributeDefinitions();
            refreshAttributeDependentUI();
            setStatus(`Updated attribute <strong>${escapeHtml(def.name)}</strong>.`);
            return true;
        }

        // The working list is the SOURCE OF TRUTH (no more "code defaults always win" re-merge), so deletes and
        // inline edits stick. We still (a) sanitize legacy removed ids and (b) guarantee the STRUCTURAL defaults
        // are always present (the model reads them by name; they're protected and can't be lost).
        function getAttributeDefinitions() {
            try {
                const storageKey = (typeof ATTRIBUTE_STORAGE_KEY !== 'undefined') ? ATTRIBUTE_STORAGE_KEY : 'rina-attribute-definitions-v1';
                const raw = localStorage.getItem(storageKey);
                if (!raw) {
                    // Working list must include ALL defaults (incl. applicationRequirement, which lives here too).
                    const seed = defaultAttributeDefinitions.map(d => ({ ...d }));
                    safeLocalSet(storageKey, JSON.stringify(seed));
                    return seed;
                }

                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) {
                    return defaultAttributeDefinitions.map(d => ({ ...d }));
                }

                // Back-compat (LIVE, not dead): scrub attribute ids that were removed in past versions so an OLD
                // localStorage set doesn't resurrect them on load. Harmless when absent; keep until old saves age out.
                const removedOldDefaultIds = new Set([
                    'node-compute', 'node-buffer', 'node-reliability', 'node-security', 'node-processing-delay',
                    'link-security', 'app-required-security', 'vlink-path-count'
                ]);
                const list = parsed.filter(def => def && def.id && !removedOldDefaultIds.has(def.id));

                // Guarantee structural (load-bearing) defaults exist — re-add any that are missing.
                const haveIds = new Set(list.map(def => def.id));
                let changed = list.length !== parsed.length;
                defaultAttributeDefinitions.forEach(def => {
                    if (STRUCTURAL_ATTRIBUTE_IDS.has(def.id) && !haveIds.has(def.id)) {
                        list.push({ ...def }); changed = true;
                    }
                });
                // Built-in vlink attributes are rule-defined — backfill the canonical rule onto any that lack one
                // (old stored defs predate the rules). This is the safety net that keeps compute/display correct.
                const neededRule = list.some(def => def && BUILTIN_VLINK_DERIVATIONS[def.id] && (!def.derivation || !def.derivation.source));
                ensureBuiltinDerivations(list);
                if (neededRule) changed = true;
                // Built-in compute/buffer carry canonical machine→process aggregate-capacity constraints — backfill.
                const neededConstraint = list.some(def => def && BUILTIN_PROCESS_CONSTRAINTS[def.id] && (!def.constraint || !def.constraint.machineAttr));
                ensureBuiltinConstraints(list);
                if (neededConstraint) changed = true;
                // Inherited Machine Reliability def always mirrors Machine Reliability (type/unit/default).
                if (mirrorInheritedReliabilityDef(list)) changed = true;
                if (changed) safeLocalSet(storageKey, JSON.stringify(list));
                return list;
            } catch (error) {
                console.warn('Could not read attribute definitions:', error);
                return defaultAttributeDefinitions.map(d => ({ ...d }));
            }
        }

        function setAttributeDefinitions(definitions) {
            const storageKey = (typeof ATTRIBUTE_STORAGE_KEY !== 'undefined') ? ATTRIBUTE_STORAGE_KEY : 'rina-attribute-definitions-v1';
            safeLocalSet(storageKey, JSON.stringify(definitions || []));
        }

        function escapeHtml(value) {
            return String(value ?? '')
                .replaceAll('&', '&amp;')
                .replaceAll('<', '&lt;')
                .replaceAll('>', '&gt;')
                .replaceAll('"', '&quot;')
                .replaceAll("'", '&#039;');
        }

        // ---- Virtual-link derivation rule builder (shared by the add form + inline edit) ----
        const DERIVATION_OP_LABELS = { min: 'min', max: 'max', sum: 'sum', mean: 'mean', product: 'product' };
        function physLinkAttrOptionsHtml(selectedId) {
            return getAttributeDefinitions().filter(d => d.scope === 'physicalLink')
                .map(d => `<option value="${escapeHtml(d.id)}" ${d.id === selectedId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('');
        }
        function machineAttrOptionsHtml(selectedId, includeNone) {
            const none = includeNone ? `<option value="" ${!selectedId ? 'selected' : ''}>— none —</option>` : '';
            return none + getAttributeDefinitions().filter(d => d.scope === 'physicalNode')
                .map(d => `<option value="${escapeHtml(d.id)}" ${d.id === selectedId ? 'selected' : ''}>${escapeHtml(d.name)}</option>`).join('');
        }
        function defaultDerivationRule() {
            const firstLink = getAttributeDefinitions().find(d => d.scope === 'physicalLink');
            return { preset: 'bottleneck', sourceKind: 'link', source: firstLink ? firstLink.id : '', op: 'min', perHop: 'none', final: 'none', machineSource: null, machineSet: 'relay' };
        }
        function renderDerivationControls(rule, opts) {
            const disabled = !!(opts && opts.disabled);
            const dis = disabled ? ' disabled' : '';
            const r = (rule && typeof rule === 'object') ? rule : defaultDerivationRule();
            const kind = r.sourceKind === 'machine' ? 'machine' : 'link';
            const op = r.op || 'min';
            const preset = r.preset || 'custom';
            const opOpts = Object.keys(DERIVATION_OP_LABELS).map(o => `<option value="${o}" ${o === op ? 'selected' : ''}>${DERIVATION_OP_LABELS[o]}</option>`).join('');
            const presetOpts = [['custom', 'Custom'], ['bottleneck', 'Bottleneck (min)'], ['additive', 'Additive (sum)'], ['best', 'Best (max)'], ['average', 'Average (mean)'], ['reliability', 'Reliability'], ['loss', 'Loss']]
                .map(([v, l]) => `<option value="${v}" ${v === preset ? 'selected' : ''}>${l}</option>`).join('');
            return `
                <div class="derivation-block${disabled ? ' derivation-readonly' : ''}">
                    <div class="derivation-title">${disabled ? 'Derivation — how this built-in is computed (read-only)' : 'Derivation — how this is computed from the realizing physical links / machines'}</div>
                    ${disabled ? '<div class="attr-edit-note">This is a built-in metric — its rule is fixed. You can see exactly how it is composed, but it cannot be changed.</div>' : ''}
                    <div class="attribute-edit-grid">
                        <label>Method (preset)<select class="ae-field deriv-preset"${dis}>${presetOpts}</select></label>
                        <label>Derive from<select class="ae-field deriv-kind"${dis}>
                            <option value="link" ${kind === 'link' ? 'selected' : ''}>Physical-link attribute</option>
                            <option value="machine" ${kind === 'machine' ? 'selected' : ''}>Machine attribute</option>
                        </select></label>
                        <label class="deriv-src-link"${kind === 'machine' ? ' style="display:none"' : ''}>Source (link)<select class="ae-field deriv-source-link"${dis}>${physLinkAttrOptionsHtml(kind === 'link' ? (r.source || '') : '')}</select></label>
                        <label class="deriv-src-machine"${kind === 'link' ? ' style="display:none"' : ''}>Source (machine)<select class="ae-field deriv-source-machine"${dis}>${machineAttrOptionsHtml(kind === 'machine' ? (r.source || '') : '', false)}</select></label>
                    </div>
                    <details class="derivation-advanced"${disabled ? ' open' : ''}>
                        <summary>Advanced</summary>
                        <div class="attribute-edit-grid">
                            <label>Combine (op)<select class="ae-field deriv-op"${dis}>${opOpts}</select></label>
                            <label class="deriv-mfold-wrap"${kind === 'machine' ? ' style="display:none"' : ''}>Also fold machine attr<select class="ae-field deriv-mfold"${dis}>${machineAttrOptionsHtml(r.machineSource || '', true)}</select></label>
                            <label class="deriv-mset-wrap">Over machines<select class="ae-field deriv-mset"${dis}><option value="relay" ${r.machineSet !== 'all' ? 'selected' : ''}>Relay only</option><option value="all" ${r.machineSet === 'all' ? 'selected' : ''}>All on path</option></select></label>
                        </div>
                        <div class="derivation-checks">
                            <label class="deriv-check"><input type="checkbox" class="deriv-perhop" ${r.perHop === 'complement' ? 'checked' : ''}${dis}> Apply 1−x per hop</label>
                            <label class="deriv-check"><input type="checkbox" class="deriv-final" ${r.final === 'complement' ? 'checked' : ''}${dis}> Apply 1−x to result</label>
                        </div>
                    </details>
                    <div class="deriv-formula"></div>
                    <div class="deriv-preview"></div>
                    <div class="deriv-warn" style="display:none"></div>
                </div>`;
        }
        function attrNameById(id) { const d = getAttributeDefinitions().find(x => x.id === id); return d ? d.name : id; }
        // Build the human formula string from a RESOLVED rule (op/perHop/source/machineSource/final/machineSet).
        // Pure: no built-in map / no missing-source handling — that stays in derivationSummary. Shared by the
        // list-card summary AND the live builder readout so the notation is identical everywhere.
        function derivationFormula(r) {
            if (!r || !r.source) return '';
            const opSym = { min: 'min', max: 'max', sum: 'sum', mean: 'mean', product: '∏' }[r.op] || r.op;
            const wrap = (sym, inner) => sym === '∏' ? `∏(${inner})` : `${sym}(${inner})`;
            let inner = (r.perHop === 'complement') ? `1−${attrNameById(r.source)}` : attrNameById(r.source);
            let s = wrap(opSym, inner);
            if (r.sourceKind === 'link' && r.machineSource) s += ` · ${wrap(opSym, attrNameById(r.machineSource))}`;
            if (r.final === 'complement') s = `1−${s}`;
            if (r.machineSource) s += ` [${r.machineSet === 'all' ? 'all machines' : 'relays'}]`;
            return s;
        }
        // Single source of truth: built-ins AND custom attrs compute their formula from their (now real) rule.
        function derivationSummary(def) {
            if (!def || def.scope !== 'virtualLink') return '';
            const r = (typeof resolveDerivationRule === 'function') ? resolveDerivationRule(def) : null;
            if (!r || !r.source) return 'not derived (NaN) — define a rule';
            // Source attribute absent (deleted, not yet restored): say so plainly — never expose the internal id.
            const all = getAttributeDefinitions();
            if (!all.some(x => x.id === r.source) || (r.machineSource && !all.some(x => x.id === r.machineSource))) {
                return 'source attribute deleted — restore it or pick a new source';
            }
            return derivationFormula(r);
        }
        // Soft (non-blocking) warnings for odd rule/type combinations.
        function derivationWarnings(rule, attrType) {
            const w = [];
            if (!rule || !rule.source) { w.push('Pick a source attribute.'); return w; }
            const srcDef = getAttributeDefinitions().find(d => d.id === rule.source);
            const srcType = srcDef ? String(srcDef.type || '').toLowerCase() : '';
            const srcName = srcDef ? String(srcDef.name || '').toLowerCase() : '';
            if (rule.op === 'sum' && String(attrType || '').toLowerCase().includes('prob')) w.push('Summing into a probability can exceed 1.');
            if ((rule.perHop === 'complement' || rule.final === 'complement') && !srcType.includes('prob')) w.push('1−x is intended for probability (0–1) sources.');
            if (srcName.includes('latency') && rule.op === 'min') w.push('Latency is usually summed (Additive), not min.');
            if (srcName.includes('bandwidth') && rule.op === 'sum') w.push('Bandwidth along a path is usually the bottleneck (min), not sum.');
            return w;
        }
        function readDerivationControls(container) {
            if (!container) return null;
            const q = sel => container.querySelector(sel);
            const kindEl = q('.deriv-kind'); if (!kindEl) return null;
            const kind = kindEl.value === 'machine' ? 'machine' : 'link';
            const source = kind === 'machine' ? ((q('.deriv-source-machine') || {}).value) : ((q('.deriv-source-link') || {}).value);
            return {
                preset: (q('.deriv-preset') || {}).value || 'custom',
                sourceKind: kind,
                source: source || '',
                op: (q('.deriv-op') || {}).value || 'min',
                perHop: (q('.deriv-perhop') || {}).checked ? 'complement' : 'none',
                final: (q('.deriv-final') || {}).checked ? 'complement' : 'none',
                machineSource: kind === 'link' ? ((q('.deriv-mfold') || {}).value || null) : null,
                machineSet: (q('.deriv-mset') || {}).value || 'relay'
            };
        }
        function bindDerivationControls(container, unitInput, getAttrType) {
            if (!container) return;
            const q = sel => container.querySelector(sel);
            const presetEl = q('.deriv-preset'), kindEl = q('.deriv-kind');
            const toCustom = () => { if (presetEl) presetEl.value = 'custom'; };
            const syncKind = () => {
                const kind = kindEl && kindEl.value === 'machine' ? 'machine' : 'link';
                const ll = q('.deriv-src-link'), ml = q('.deriv-src-machine'), mf = q('.deriv-mfold-wrap');
                if (ll) ll.style.display = kind === 'machine' ? 'none' : '';
                if (ml) ml.style.display = kind === 'link' ? 'none' : '';
                if (mf) mf.style.display = kind === 'machine' ? 'none' : '';
            };
            // Live preview (on a sample level link) + soft validation warnings.
            const refresh = () => {
                const rule = readDerivationControls(container);
                const prevEl = q('.deriv-preview'), warnEl = q('.deriv-warn'), formEl = q('.deriv-formula');
                if (formEl) {
                    formEl.textContent = (rule && rule.source && typeof derivationFormula === 'function')
                        ? ('Derived as: ' + derivationFormula(rule))
                        : 'Derived as: — (pick a source)';
                }
                if (prevEl) {
                    let txt = 'Preview: —';
                    if (rule && rule.source && typeof previewDerivationRule === 'function') {
                        const v = previewDerivationRule(rule);
                        txt = (v === null || v === undefined) ? 'Preview: — (build & unbox a model to preview)' : ('Preview on a sample link: ' + v);
                    }
                    prevEl.textContent = txt;
                }
                if (warnEl) {
                    const ws = derivationWarnings(rule, (typeof getAttrType === 'function') ? getAttrType() : '');
                    warnEl.innerHTML = ws.map(x => '⚠ ' + escapeHtml(x)).join('<br>');
                    warnEl.style.display = ws.length ? '' : 'none';
                }
            };
            if (presetEl) presetEl.addEventListener('change', () => {
                const p = presetEl.value;
                if (p !== 'custom') {
                    const base = (typeof DERIVATION_PRESET_RULES !== 'undefined') ? DERIVATION_PRESET_RULES[p] : null;
                    if (base) {
                        if (kindEl) kindEl.value = 'link';
                        const op = q('.deriv-op'); if (op) op.value = base.op || 'min';
                        const ph = q('.deriv-perhop'); if (ph) ph.checked = base.perHop === 'complement';
                        const fn = q('.deriv-final'); if (fn) fn.checked = base.final === 'complement';
                        const mf = q('.deriv-mfold'); if (mf) mf.value = base.machineSource || '';
                        const ms = q('.deriv-mset'); if (ms) ms.value = base.machineSet || 'relay';
                        syncKind();
                    }
                }
                refresh();
            });
            if (kindEl) kindEl.addEventListener('change', () => { toCustom(); syncKind(); refresh(); });
            ['.deriv-op', '.deriv-perhop', '.deriv-final', '.deriv-mfold', '.deriv-mset'].forEach(s => { const el = q(s); if (el) el.addEventListener('change', toCustom); });
            const suggestUnit = (id) => {
                if (!unitInput || (unitInput.value || '').trim() !== '') return;
                const src = getAttributeDefinitions().find(d => d.id === id);
                if (src && src.unit) unitInput.value = src.unit;
            };
            const sl = q('.deriv-source-link'); if (sl) sl.addEventListener('change', () => suggestUnit(sl.value));
            const sm = q('.deriv-source-machine'); if (sm) sm.addEventListener('change', () => suggestUnit(sm.value));
            container.addEventListener('change', refresh);   // any control change → re-preview + re-validate
            syncKind();
            refresh();
        }

        // ===== Machine→Process CONSTRAINT builder (mirrors the derivation builder; for process-scope attrs) =====
        // Role tokens = the Process Role ENUM values (what the budget/allocator match against): 'endpoint' covers
        // In-/E-gress AND stray endpoints, 'application' the application endpoints, 'bridging' the bridges. (The old
        // base/endpoint/application/bridging labels didn't match any real process, so the filter caught nothing.)
        const PROCESS_ROLE_OPTIONS = [['endpoint', 'In-/E-gress (incl. strays)'], ['application', 'Application Endpoint'], ['bridging', 'Bridging']];
        function processRoleLabel(token) { const o = PROCESS_ROLE_OPTIONS.find(x => x[0] === token); return o ? o[1] : token; }
        // A process (higherPlaneNode) NUMERIC attr (not model-managed) can carry an aggregate-capacity constraint.
        function processAttrConstraintEligible(def) {
            if (!def || (def.scope || '') !== 'higherPlaneNode') return false;
            if (typeof isModelManagedAttribute === 'function' && isModelManagedAttribute(def)) return false; // role/level/inherited-reliability
            const t = String(def.type || '').toLowerCase();
            return t === 'number' || t === 'percentage' || t === 'probability';
        }
        function constraintIsBuiltin(def) { return !!(def && BUILTIN_PROCESS_CONSTRAINTS[def.id]); }
        function defaultConstraintRule() {
            return { type: 'aggregate-capacity', machineAttr: '', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: null, enforcement: 'warn', autoAllocate: false };
        }
        function renderConstraintControls(rule, opts) {
            const disabled = !!(opts && opts.disabled);
            const dis = disabled ? ' disabled' : '';
            const r = (rule && typeof rule === 'object') ? rule : defaultConstraintRule();
            const headPct = Math.round((Number(r.headroom) || 0) * 100);
            const roles = (r.filter && Array.isArray(r.filter.roles)) ? r.filter.roles : [];
            const levels = (r.filter && Array.isArray(r.filter.levels)) ? r.filter.levels.join(',') : '';
            const autoTip = "When ON, this resource is automatically distributed from the machine's total when the model is built (largest-remainder split within the reserved headroom). When OFF, values are seeded/edited by hand and the budget only WARNS when the machine total is exceeded.";
            const rolesTip = "Choose which processes this resource applies to. A process is INCLUDED when its Process Role (In-/E-gress incl. strays · Application Endpoint · Bridging) and/or Level is switched ON — it counts toward the budget and (if Auto-allocate is on) receives a share. Every left-out process is excluded from the budget for this resource. Leave everything blank = every process on the machine is included.";
            const minTip = "Auto-allocate floor: the minimum amount of this resource each INCLUDED process is guaranteed when the model is built. The rest is split by weight on top of this floor. If the machine total can't cover (floor × number of processes) within the reserved headroom, the machine total is auto-grown to fit. Blank = the built-in default (1 core / a small buffer).";
            const leftOutTip = "Left-out minimum: when this resource is limited to certain roles/levels, every OTHER (left-out) process is normally set to 0. Set a value here to give left-out processes a minimum instead of 0 — it's not always desirable to allot them 0. Left-out processes stay excluded from this resource's machine budget. Blank = 0.";
            const minVal = (r.minAllocation != null && r.minAllocation !== '') ? r.minAllocation : '';
            const leftOutVal = (r.leftOutMin != null && r.leftOutMin !== '') ? r.leftOutMin : '';
            const roleChecks = PROCESS_ROLE_OPTIONS.map(([v, l]) =>
                `<label class="constraint-role pill-toggle"><input type="checkbox" class="con-role" value="${v}" ${roles.includes(v) ? 'checked' : ''}${dis}><span class="toggle-checkmark" aria-hidden="true"></span><span>${escapeHtml(l)}</span></label>`).join('');
            return `
                <div class="constraint-block${disabled ? ' derivation-readonly' : ''}">
                    <div class="derivation-title">${disabled ? 'Capacity constraint — fixed built-in resource budget (read-only)' : 'Capacity constraint — bound by a host machine attribute (optional)'}</div>
                    ${disabled ? '<div class="attr-edit-note">Built-in resource budget — the sum of this attribute across a machine’s processes is bounded by the machine total. Fixed.</div>' : ''}
                    <div class="attribute-edit-grid">
                        <label>Bounded by (machine attr)<select class="ae-field con-machine"${dis}>${machineAttrOptionsHtml(r.machineAttr || '', true)}</select></label>
                        <label>Reserve headroom (%)<input class="ae-field con-headroom" type="number" min="0" max="99" step="1" value="${headPct}"${dis}></label>
                        <label>When exceeded<select class="ae-field con-enforce"${dis}><option value="warn" ${r.enforcement !== 'block' ? 'selected' : ''}>Warn</option><option value="block" ${r.enforcement === 'block' ? 'selected' : ''}>Hard-block</option></select></label>
                    </div>
                    <div class="constraint-auto-row">
                        <label class="constraint-auto pill-toggle"><input type="checkbox" class="con-auto" ${r.autoAllocate ? 'checked' : ''}${dis}><span class="toggle-checkmark" aria-hidden="true"></span><span>Auto Allocate</span></label>
                        <span class="hint-icon" title="${escapeHtml(autoTip)}">i</span>
                    </div>
                    <label class="constraint-min"><span class="ae-cap">Min per process — auto-allocate <span class="hint-icon" title="${escapeHtml(minTip)}">i</span></span><input class="ae-field con-min" type="number" min="0" step="any" value="${escapeHtml(String(minVal))}" placeholder="default"${dis}></label>
                    <details class="derivation-advanced">
                        <summary>Limit to roles / levels (optional) <span class="hint-icon" title="${escapeHtml(rolesTip)}">i</span></summary>
                        <div class="constraint-roles">${roleChecks}</div>
                        <label class="constraint-levels">Levels (comma-separated, blank = all)<input class="ae-field con-levels" type="text" value="${escapeHtml(levels)}" placeholder="e.g. 1,2"${dis}></label>
                        <label class="constraint-leftout"><span class="ae-cap">Left-out minimum — limited roles <span class="hint-icon" title="${escapeHtml(leftOutTip)}">i</span></span><input class="ae-field con-leftout" type="number" min="0" step="any" value="${escapeHtml(String(leftOutVal))}" placeholder="0"${dis}></label>
                    </details>
                    <div class="constraint-summary"></div>
                </div>`;
        }
        function readConstraintControls(container) {
            if (!container) return null;
            const q = sel => container.querySelector(sel);
            const machineEl = q('.con-machine'); if (!machineEl) return null;
            const machineAttr = machineEl.value || '';
            if (!machineAttr) return null;   // no host machine attr → no constraint
            const roles = Array.from(container.querySelectorAll('.con-role:checked')).map(c => c.value);
            const levels = String((q('.con-levels') || {}).value || '').split(',').map(s => parseInt(s.trim(), 10)).filter(n => Number.isFinite(n));
            const filter = (roles.length || levels.length) ? {} : null;
            if (filter) { if (roles.length) filter.roles = roles; if (levels.length) filter.levels = levels; }
            let headroom = Number((q('.con-headroom') || {}).value);
            headroom = Number.isFinite(headroom) ? Math.min(0.99, Math.max(0, headroom / 100)) : 0;
            const rawMin = String((q('.con-min') || {}).value).trim();
            const rawLeftOut = String((q('.con-leftout') || {}).value).trim();
            const minAllocation = (rawMin !== '' && Number.isFinite(Number(rawMin))) ? Math.max(0, Number(rawMin)) : null;
            const leftOutMin = (rawLeftOut !== '' && Number.isFinite(Number(rawLeftOut))) ? Math.max(0, Number(rawLeftOut)) : null;
            return {
                type: 'aggregate-capacity', machineAttr, aggregate: 'sum', comparison: 'lte', headroom, filter,
                enforcement: ((q('.con-enforce') || {}).value === 'block') ? 'block' : 'warn',
                autoAllocate: !!((q('.con-auto') || {}).checked),
                minAllocation, leftOutMin
            };
        }
        function constraintFormula(rule) {
            if (!rule || !rule.machineAttr) return '';
            const m = getAttributeDefinitions().find(d => d.id === rule.machineAttr);
            if (!m) return 'host machine attribute deleted — pick a new one';
            let s = `Σ ≤ ${m.name}`;
            if (rule.headroom) s += ` × ${Math.round((1 - rule.headroom) * 100)}% (reserve ${Math.round(rule.headroom * 100)}%)`;
            const f = rule.filter;
            if (f && Array.isArray(f.roles) && f.roles.length) s += ` · roles: ${f.roles.map(processRoleLabel).join('/')}`;
            if (f && Array.isArray(f.levels) && f.levels.length) s += ` · levels: ${f.levels.join(',')}`;
            s += rule.autoAllocate ? ' · auto-allocated' : ' · warn only';
            if (rule.autoAllocate && rule.minAllocation != null && rule.minAllocation !== '') s += ` · min ${rule.minAllocation}/proc`;
            if (f && rule.leftOutMin != null && rule.leftOutMin !== '' && Number(rule.leftOutMin) > 0) s += ` · left-out ${rule.leftOutMin}`;
            if (rule.enforcement === 'block') s += ' · hard-block';
            return s;
        }
        function bindConstraintControls(container) {
            if (!container) return;
            const refresh = () => {
                const rule = readConstraintControls(container);
                const sum = container.querySelector('.constraint-summary');
                if (sum) sum.textContent = rule ? ('Constraint: ' + constraintFormula(rule)) : 'No capacity constraint (free attribute).';
            };
            container.addEventListener('change', refresh);
            container.addEventListener('input', refresh);
            refresh();
        }
        // Add-form: show the derivation builder only when scope = Virtual Link.
        function updateAttributeAddFormForScope() {
            const host = document.getElementById('attributeDerivationHost');
            if (!host) return;
            const scope = (typeof attributeScopeInput !== 'undefined' && attributeScopeInput) ? attributeScopeInput.value : 'physicalNode';
            if (scope === 'virtualLink') {
                host.innerHTML = renderDerivationControls(null);
                host.classList.remove('is-hidden');
                bindDerivationControls(host, (typeof attributeUnitInput !== 'undefined') ? attributeUnitInput : null,
                    () => (typeof attributeTypeInput !== 'undefined' && attributeTypeInput) ? attributeTypeInput.value : '');
            } else {
                host.innerHTML = '';
                host.classList.add('is-hidden');
            }
            // Process (higherPlaneNode) scope → show the optional capacity-constraint builder.
            const conHost = document.getElementById('attributeConstraintHost');
            if (conHost) {
                if (scope === 'higherPlaneNode') {
                    conHost.innerHTML = renderConstraintControls(null);
                    conHost.classList.remove('is-hidden');
                    bindConstraintControls(conHost);
                } else {
                    conHost.innerHTML = '';
                    conHost.classList.add('is-hidden');
                }
            }
        }

        // The expanded inline-edit row for one attribute. Structural attrs lock Name + Type (model reads by name).
        function renderAttributeEditRow(def, structural) {
            const typeOpts = ATTRIBUTE_TYPE_OPTIONS.map(t => `<option value="${t}" ${t === (def.type || 'text') ? 'selected' : ''}>${t}</option>`).join('');
            // Model-managed attrs (Role / Level / Inherited Reliability) are fully read-only — every field locked
            // and Save disabled. (Normally there's no ✎ for them; this is the defensive view if one is opened.)
            const locked = isModelManagedAttribute(def);
            const lockAttr = (structural || locked) ? 'disabled' : '';
            const fieldLock = locked ? 'disabled' : '';
            // Unit/Values: fixed for probability/percentage (read-only), with a "|" hint for enum.
            const unitFixed = fixedUnitForType(def.type);
            const unitValue = unitFixed !== null ? unitFixed : (def.unit || '');
            const unitLockAttr = fieldLock || (unitFixed !== null ? 'readonly' : '');
            const unitPlaceholder = String(def.type || '').toLowerCase() === 'enum' ? ENUM_UNIT_HINT : 'e.g., Mbps, ms';
            const note = locked
                ? '<div class="attr-edit-note">Model-managed — read-only. Role &amp; Level are assigned by the model; Inherited Machine Reliability mirrors the host machine.</div>'
                : (structural ? '<div class="attr-edit-note">Name &amp; type are locked — the model reads this attribute by name.</div>' : '');
            return `
                <div class="attribute-chip attribute-chip-editing">
                    <div class="attribute-edit-grid">
                        <label>Name<input class="ae-field ae-name" type="text" value="${escapeHtml(def.name || '')}" ${lockAttr}></label>
                        <label>Type<select class="ae-field ae-type" ${lockAttr}>${typeOpts}</select></label>
                        <label><span class="ae-cap">Unit / Values${unitHintIconFor(def.type)}</span><input class="ae-field ae-unit" type="text" value="${escapeHtml(unitValue)}" placeholder="${escapeHtml(unitPlaceholder)}" ${unitLockAttr}></label>
                        <label>Default<input class="ae-field ae-default" type="text" value="${escapeHtml(def.defaultValue == null ? '' : String(def.defaultValue))}" ${fieldLock}></label>
                    </div>
                    ${note}
                    ${def.scope === 'virtualLink' ? renderDerivationControls(def.derivation, { disabled: structural }) : ''}
                    ${processAttrConstraintEligible(def) ? renderConstraintControls(def.constraint, { disabled: constraintIsBuiltin(def) }) : ''}
                    <div class="attribute-edit-actions">
                        <button class="ae-cancel" type="button">Cancel</button>
                        <button class="ae-save" type="button" data-save-id="${escapeHtml(def.id)}" ${locked ? 'disabled' : ''}>Save</button>
                    </div>
                </div>`;
        }

        function renderAttributeDefinitions() {
            if (typeof updateManagerTabCounts === 'function') updateManagerTabCounts();
            if (!attributeList) return;
            const definitions = getAttributeDefinitions();
            if (definitions.length === 0) {
                attributeList.innerHTML = '<div class="attribute-empty">No attributes yet. Add one above or reset defaults.</div>';
                return;
            }

            const grouped = {};
            Object.keys(attributeScopeLabels).forEach(scope => grouped[scope] = []);
            definitions.forEach(def => {
                const scope = def.scope || 'physicalNode';
                // Application requirements live in their own dedicated panel, not here.
                if (scope === 'applicationRequirement') return;
                if (!grouped[scope]) grouped[scope] = [];
                grouped[scope].push(def);
            });

            attributeList.innerHTML = Object.entries(grouped)
                .filter(([, items]) => items.length > 0)
                .map(([scope, items]) => `
                    <div class="attribute-scope-group">
                        <div class="attribute-scope-title">
                            <span>${attributeScopeLabels[scope] || scope}</span>
                            <span>${items.length}</span>
                        </div>
                        <div class="attribute-items">
                            ${items.map(def => {
                                const structural = isStructuralAttribute(def);
                                if (editingAttributeId === def.id) return renderAttributeEditRow(def, structural);
                                const inDef = attributeIdInDefaults(def.id);
                                // Structural attrs are permanent defaults → no +/- toggle, and can't be deleted.
                                const toggleBtn = structural ? '' :
                                    `<button class="attr-default-toggle${inDef ? ' is-on' : ''}" type="button" data-default-id="${escapeHtml(def.id)}" title="${inDef ? 'In Reset-to-Defaults set — click to remove' : 'Add to the Reset-to-Defaults set'}">${inDef ? '−' : '+'}</button>`;
                                const deleteBtn = structural ? '' :
                                    `<button class="attribute-delete" type="button" data-attribute-id="${escapeHtml(def.id)}" title="Delete attribute">×</button>`;
                                const modelManaged = isModelManagedAttribute(def);
                                // Model-managed attrs are fully read-only here: no ✎ editor (their value is assigned
                                // by the model / inherited from the machine, and their definition isn't user-settable).
                                const lockTag = modelManaged ? ' <span class="attr-locked-tag">read-only</span>'
                                    : (structural ? ' <span class="attr-locked-tag">required</span>' : '');
                                const editBtn = modelManaged ? '' :
                                    `<button class="attr-edit" type="button" data-edit-id="${escapeHtml(def.id)}" title="Edit this attribute">✎</button>`;
                                // Process Role shows the user-facing role labels, not the internal
                                // base|endpoint|bridging|application tokens (display-only — stored tokens unchanged).
                                let cardUnit = def.unit, cardDefault = def.defaultValue;
                                const isRoleAttr = (typeof isProcessRoleAttr === 'function') ? isProcessRoleAttr(def) : (def.id === 'process-role');
                                if (isRoleAttr && typeof canonicalProcessRole === 'function') {
                                    cardUnit = [...new Set(String(def.unit || '').split('|').map(t => canonicalProcessRole(t.trim())))].join(' | ');
                                    cardDefault = canonicalProcessRole(String(def.defaultValue || ''));
                                }
                                return `
                                <div class="attribute-chip">
                                    <div>
                                        <strong>${escapeHtml(def.name)}${lockTag}</strong>
                                        <span>type: ${escapeHtml(def.type || 'text')}${cardUnit ? ` · unit/values: ${escapeHtml(cardUnit)}` : ''}${cardDefault ? ` · default: ${escapeHtml(cardDefault)}` : ''}${def.scope === 'virtualLink' ? ` · derived: ${escapeHtml(derivationSummary(def))}` : ''}</span>
                                    </div>
                                    <div class="attribute-chip-actions">
                                        ${editBtn}
                                        ${toggleBtn}
                                        ${deleteBtn}
                                    </div>
                                </div>
                            `; }).join('')}
                        </div>
                    </div>
                `).join('');

            // "Deleted (restorable)" group — restoring re-adds the def by its original id, recovering kept values.
            const restorable = getRestorableAttributes();
            if (restorable.length) {
                attributeList.innerHTML += `
                    <div class="attribute-scope-group attribute-recycle-group">
                        <div class="attribute-scope-title">
                            <span>Deleted (restorable)</span>
                            <div class="recycle-bin-actions">
                                <span class="recycle-bin-count">${restorable.length}</span>
                                <button class="attr-empty-bin" type="button" title="Permanently delete all binned attributes (cannot be restored)">Empty all</button>
                            </div>
                        </div>
                        <div class="attribute-items">
                            ${restorable.map(def => `
                                <div class="attribute-chip">
                                    <div>
                                        <strong>${escapeHtml(def.name)}</strong>
                                        <span>${escapeHtml(attributeScopeLabels[def.scope] || def.scope || '')} · type: ${escapeHtml(def.type || 'text')}${def.unit ? ` · ${escapeHtml(def.unit)}` : ''}</span>
                                    </div>
                                    <div class="attribute-chip-actions">
                                        <button class="attr-restore" type="button" data-restore-id="${escapeHtml(def.id)}" title="Restore this attribute (recovers any saved values)">Restore</button>
                                        <button class="attr-purge" type="button" data-purge-id="${escapeHtml(def.id)}" title="Delete forever — removes saved values, cannot be restored">×</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>`;
            }

            attributeList.querySelectorAll('.attribute-delete').forEach(button => {
                button.addEventListener('click', (event) => requestDeleteAttributeDefinition(button.dataset.attributeId, event));
            });
            attributeList.querySelectorAll('.attr-default-toggle').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    toggleAttributeDefaultMembership(button.dataset.defaultId);
                });
            });
            attributeList.querySelectorAll('.attr-restore').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    restoreDeletedAttribute(button.dataset.restoreId);
                });
            });
            attributeList.querySelectorAll('.attr-purge').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    requestPurgeDeletedAttribute(button.dataset.purgeId);
                });
            });
            const emptyBinBtn = attributeList.querySelector('.attr-empty-bin');
            if (emptyBinBtn) emptyBinBtn.addEventListener('click', (event) => {
                event.preventDefault(); event.stopPropagation();
                requestEmptyDeletedAttributes();
            });
            attributeList.querySelectorAll('.attr-edit').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    beginEditAttribute(button.dataset.editId);
                });
            });
            attributeList.querySelectorAll('.ae-cancel').forEach(button => {
                button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); cancelEditAttribute(); });
            });
            attributeList.querySelectorAll('.ae-save').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    const card = button.closest('.attribute-chip-editing');
                    if (!card) return;
                    const val = sel => { const el = card.querySelector(sel); return el ? el.value : undefined; };
                    const block = card.querySelector('.derivation-block');
                    const conBlock = card.querySelector('.constraint-block');
                    const patch = { name: val('.ae-name'), type: val('.ae-type'), unit: val('.ae-unit'), defaultValue: val('.ae-default') };
                    if (block) patch.derivation = readDerivationControls(block);
                    if (conBlock) patch.constraint = readConstraintControls(conBlock);
                    saveEditAttribute(button.dataset.saveId, patch);
                });
            });
            // Bind the inline-edit derivation builder (one editing row at a time) — unit field = that row's .ae-unit.
            attributeList.querySelectorAll('.attribute-chip-editing .derivation-block').forEach(block => {
                const card = block.closest('.attribute-chip-editing');
                bindDerivationControls(block, card ? card.querySelector('.ae-unit') : null,
                    () => { const t = card && card.querySelector('.ae-type'); return t ? t.value : ''; });
            });
            // Bind the inline-edit constraint builder (process attrs).
            attributeList.querySelectorAll('.attribute-chip-editing .constraint-block').forEach(block => bindConstraintControls(block));
        }


        function normalizeAttributeName(name) {
            return String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
        }

        // Find what references an attribute definition. app-requirements reference it by id (compareMetric);
        // profiles store a value keyed by its id; SLA categories reference it by NAME (their `patterns`).
        function findAttributeReferences(def) {
            const refs = { appReqs: [], categories: [], profiles: [], derivations: [], constraints: [] };
            if (!def) return refs;
            getAttributeDefinitions().forEach(d => {
                if (d && (d.scope || '') === 'applicationRequirement' && d.compareMetric === def.id) refs.appReqs.push(d.name || d.id);
                // Virtual-link derivation rules that read this attribute as their source or machine fold (by id).
                if (d && d.scope === 'virtualLink' && d.derivation && (d.derivation.source === def.id || d.derivation.machineSource === def.id)) refs.derivations.push(d.name || d.id);
                // Process capacity constraints bounded by this (machine) attribute as their host capacity (by id).
                if (d && d.scope === 'higherPlaneNode' && d.constraint && d.constraint.machineAttr === def.id) refs.constraints.push(d.name || d.id);
            });
            if (typeof getAttributeProfiles === 'function') {
                getAttributeProfiles().forEach(p => {
                    if (p && p.values && Object.prototype.hasOwnProperty.call(p.values, def.id)) refs.profiles.push(p.name || p.id);
                });
            }
            if (typeof getLinkCategories === 'function') {
                const nameLc = normalizeAttributeName(def.name);
                getLinkCategories().forEach(c => {
                    if ((c.patterns || []).some(pat => String(pat || '').trim().toLowerCase() === nameLc)) refs.categories.push(c.name || c.id);
                });
            }
            return refs;
        }

        // Repair id-based references after deletion: unmap app-requirement compareMetric (recoverable via that
        // panel's inline "Compare against" dropdown) and drop the attribute from profiles. SLA categories are
        // intentionally NOT mutated — they reference by name, degrade gracefully to "no value", and auto-relink
        // if the attribute is recreated/restored with the same name (and there is no inline metric re-picker).
        function repairAttributeReferences(def) {
            if (!def) return;
            const defs = getAttributeDefinitions();
            let changed = false;
            defs.forEach(d => { if (d && (d.scope || '') === 'applicationRequirement' && d.compareMetric === def.id) { d.compareMetric = ''; changed = true; } });
            if (changed) {
                setAttributeDefinitions(defs);
                if (typeof renderAppRequirements === 'function') renderAppRequirements();
            }
            if (typeof getAttributeProfiles === 'function' && typeof setAttributeProfiles === 'function') {
                const profs = getAttributeProfiles(); let pChanged = false;
                profs.forEach(p => { if (p && p.values && Object.prototype.hasOwnProperty.call(p.values, def.id)) { delete p.values[def.id]; pChanged = true; } });
                if (pChanged) { setAttributeProfiles(profs); if (typeof renderAttributeProfiles === 'function') renderAttributeProfiles(); }
            }
            // Virtual-link derivation rules are deliberately LEFT as-is (source/machineSource keep the deleted id).
            // The rule reads NaN while the source is gone, but because rules reference by id it AUTO-RE-LINKS when
            // the source attribute is restored (recycle bin) or re-imported with the same id. (Clearing it here
            // would break that restore.)
            // Process capacity constraints are LEFT as-is for the same reason: deleting the host machine attr leaves
            // `constraint.machineAttr` dangling so `resolveConstraintRule`/`activeProcessConstraints` drop the
            // constraint (no budget row, warn-only), and restoring/re-importing the machine attr by id AUTO-RE-LINKS.
        }

        // Confirm-then-delete entry point for the × button (references surfaced + repaired).
        function requestDeleteAttributeDefinition(id, event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (!id) return;
            const def = getAttributeDefinitions().find(d => d.id === id);
            if (!def) return;
            const refs = findAttributeReferences(def);
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            let msg = `Delete attribute <strong>${esc(def.name || def.id)}</strong>? This cannot be undone (you can Restore it later from “Deleted attributes”).`;
            const refLines = [];
            if (refs.appReqs.length) refLines.push(`<strong>Application requirements (${refs.appReqs.length}):</strong> ${refs.appReqs.map(esc).join(', ')} — their metric will be set to “none”.`);
            if (refs.profiles.length) refLines.push(`<strong>Profiles (${refs.profiles.length}):</strong> ${refs.profiles.map(esc).join(', ')} — this value will be removed from them.`);
            if (refs.categories.length) refLines.push(`<strong>SLA categories (${refs.categories.length}):</strong> ${refs.categories.map(esc).join(', ')} — will read no value until you pick another metric or restore this attribute.`);
            if (refs.derivations && refs.derivations.length) refLines.push(`<strong>Virtual-link derivations (${refs.derivations.length}):</strong> ${refs.derivations.map(esc).join(', ')} — will read NaN until you restore this attribute (recycle bin / import) or pick a new source.`);
            if (refs.constraints && refs.constraints.length) refLines.push(`<strong>Process capacity constraints (${refs.constraints.length}):</strong> ${refs.constraints.map(esc).join(', ')} — their capacity bound will be dropped (warn-only, no budget row) until you restore this attribute (recycle bin / import) or pick a new host.`);
            if (refLines.length) msg += `<br><br>This is used by:<br>${refLines.join('<br>')}`;
            const doDelete = () => { repairAttributeReferences(def); deleteAttributeDefinition(id); };
            if (typeof showConfirm === 'function') showConfirm('Delete attribute?', msg, doDelete, 'Delete', { html: true });
            else doDelete();
        }
        window.requestDeleteAttributeDefinition = requestDeleteAttributeDefinition;

        // Core mutation (no confirm) — also used internally.
        function deleteAttributeDefinition(id, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (!id) return;
            const before = getAttributeDefinitions();
            const def = before.find(d => d.id === id);
            const next = before.filter(d => d.id !== id);
            setAttributeDefinitions(next);
            // Keep the deleted definition in the recycle bin so it can be restored (recovering its kept values).
            // Structural attrs can't really be deleted (re-added on read), so don't bin them.
            if (def && !isStructuralAttribute(def)) recycleAttribute(def);
            renderAttributeDefinitions();
            refreshAttributeDependentUI();
            setStatus(next.length < before.length ? `Deleted attribute <strong>${escapeHtml(def && def.name || id)}</strong>.` : 'Attribute was not found.');
        }

        window.deleteRINAAttributeDefinition = deleteAttributeDefinition;

        // ---- Manager tab bar (one panel open at a time) -------------------------------------------------------
        // The four configurator manager panels are driven by a row of tab buttons. `collapsed` on a <section>
        // means hidden; the active section's tab gets `.is-active`. setActiveManagerPanel(id|null) is the single
        // authority — opening one closes the others (one-open is structural).
        const MANAGER_PANEL_IDS = ['attributeManager', 'linkCategoryManager', 'appRequirementManager', 'profileManager'];
        function managerTabButtons() { return Array.from(document.querySelectorAll('.manager-tab')); }
        function updateManagerTabCounts() {
            const counts = {
                attributeManager: (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions().filter(d => (d.scope || '') !== 'applicationRequirement').length : 0,
                linkCategoryManager: (typeof getLinkCategories === 'function') ? getLinkCategories().length : 0,
                appRequirementManager: (typeof appRequirementDefs === 'function') ? appRequirementDefs().length : 0,
                profileManager: (typeof getAttributeProfiles === 'function') ? getAttributeProfiles().length : 0
            };
            MANAGER_PANEL_IDS.forEach(id => { const el = document.getElementById('managerCount-' + id); if (el) el.textContent = counts[id] != null ? counts[id] : 0; });
        }
        function syncManagerTabs() {
            managerTabButtons().forEach(btn => {
                const id = btn.getAttribute('data-panel');
                const sec = document.getElementById(id);
                const open = !!(sec && !sec.classList.contains('collapsed'));
                btn.classList.toggle('is-active', open);
                btn.setAttribute('aria-expanded', open ? 'true' : 'false');
            });
        }
        function setActiveManagerPanel(id) {
            MANAGER_PANEL_IDS.forEach(pid => {
                const sec = document.getElementById(pid);
                if (!sec) return;
                if (pid === id) sec.classList.remove('collapsed'); else sec.classList.add('collapsed');
            });
            syncManagerTabs();
            updateManagerTabCounts();
        }
        function initManagerTabs() {
            managerTabButtons().forEach(btn => {
                btn.addEventListener('click', (e) => {
                    if (e) { e.preventDefault(); e.stopPropagation(); }
                    const id = btn.getAttribute('data-panel');
                    const sec = document.getElementById(id);
                    const isOpen = sec && !sec.classList.contains('collapsed');
                    setActiveManagerPanel(isOpen ? null : id);
                });
            });
            setActiveManagerPanel(null);   // all closed on load
        }

        function updateAttributePanelToggle() {
            // The collapse button is now an icon; sync the tab highlight from section state.
            if (typeof syncManagerTabs === 'function') syncManagerTabs();
        }

        function toggleAttributePanel(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (!attributeManager) return;
            const isOpen = !attributeManager.classList.contains('collapsed');
            setActiveManagerPanel(isOpen ? null : 'attributeManager');
        }

        let attributeAddInProgress = false;

        // Default-value control for the Attribute Management add form. ONLY boolean swaps to a true/false dropdown
        // (so a value always exists); every other type keeps the plain text input. Re-rendered on type change.
        function renderAttributeDefaultControl(preserve) {
            const host = document.getElementById('attributeDefaultHost');
            if (!host) return;
            const type = attributeTypeInput ? attributeTypeInput.value : 'text';
            const value = preserve ? readAttributeDefaultControl() : '';
            if (type === 'boolean') {
                const v = String(value).toLowerCase() === 'false' ? 'false' : 'true';
                host.innerHTML = `<select data-attr-id="attributeDefault"><option value="true"${v === 'true' ? ' selected' : ''}>true</option>` +
                    `<option value="false"${v === 'false' ? ' selected' : ''}>false</option></select>`;
            } else {
                host.innerHTML = `<input type="text" id="attributeDefault" data-attr-id="attributeDefault" value="${escapeHtml(value)}" placeholder="e.g., 100, high, 1e-9">`;
            }
        }
        function readAttributeDefaultControl() {
            const host = document.getElementById('attributeDefaultHost');
            if (!host) return '';
            const el = host.querySelector('[data-attr-id]');
            return el ? String(el.value == null ? '' : el.value).trim() : '';
        }
        // Unit / Values field: Probability + Percentage have a FIXED unit (0-1 / Percentage (%)) shown read-only;
        // Enum shows a "|"-separator hint; every other type keeps a free-text unit input. Toggled on type change.
        function syncAttributeUnitControl() {
            const type = attributeTypeInput ? attributeTypeInput.value : 'text';
            const scale = document.getElementById('attributeUnitScale');
            if (scale) scale.style.display = 'none';   // legacy scale dropdown retired (types are split now)
            const hint = document.getElementById('attributeUnitHint');   // enum "|" hint icon
            if (hint) hint.style.display = (type === 'enum') ? '' : 'none';
            const coresHint = document.getElementById('attributeCoresHint');   // whole-number (cores) rule hint
            if (coresHint) coresHint.style.display = (type === 'number' || type === 'percentage') ? '' : 'none';
            if (!attributeUnitInput) return;
            attributeUnitInput.style.display = '';
            const fixed = fixedUnitForType(type);
            if (fixed !== null) {
                attributeUnitInput.value = fixed;
                attributeUnitInput.readOnly = true;
                attributeUnitInput.placeholder = '';
            } else {
                if (attributeUnitInput.readOnly) { attributeUnitInput.readOnly = false; attributeUnitInput.value = ''; }
                attributeUnitInput.placeholder = (type === 'enum') ? ENUM_UNIT_HINT : 'e.g., Mbps, ms';
            }
        }
        function readAttributeUnit() {
            const type = attributeTypeInput ? attributeTypeInput.value : 'text';
            const fixed = fixedUnitForType(type);
            if (fixed !== null) return fixed;
            return attributeUnitInput ? (attributeUnitInput.value || '').trim() : '';
        }

        // Attribute definitions feed option lists in other panels — refresh them ALL after any change
        // (add / delete / reset / inline edit) so newly added/removed attributes appear immediately:
        // the SLA-category add-form metric dropdown, the app-requirement add-form + inline metric dropdowns,
        // and the profile value inputs for the current category.
        function refreshAttributeDependentUI() {
            if (typeof renderLinkCategoryAttributeOptions === 'function') renderLinkCategoryAttributeOptions();
            // Re-render the SLA category manager CARDS too, so each category's inline Metric dropdown reflects a
            // deleted attribute ("⚠ none") or a restored one immediately (no page reload needed).
            if (typeof renderLinkCategories === 'function') renderLinkCategories();
            if (typeof renderAppRequirementMetricOptions === 'function') renderAppRequirementMetricOptions();
            if (typeof renderAppRequirements === 'function') renderAppRequirements();
            if (typeof refreshProfileValueInputsIfOpen === 'function') refreshProfileValueInputsIfOpen();
            // Dynamic Overlays panel: regenerate the Link/Process options + legend, sanitize the active overlay set,
            // re-gate SLA, and redraw the scene overlay — so add/edit/delete/restore/reset/import keep overlays in sync.
            if (typeof refreshOverlayPanel === 'function') refreshOverlayPanel();
        }

        function addAttributeDefinition(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (attributeAddInProgress) return;
            attributeAddInProgress = true;
            setTimeout(() => { attributeAddInProgress = false; }, 0);

            const scope = attributeScopeInput ? attributeScopeInput.value : 'physicalNode';
            const name = (attributeNameInput && attributeNameInput.value ? attributeNameInput.value : '').trim();
            if (!name) {
                showNotification('Attribute name required', 'Please enter an attribute name before adding it.');
                return;
            }

            const normalizedName = normalizeAttributeName(name);
            const definitions = getAttributeDefinitions();
            const duplicate = definitions.some(def => {
                return (def.scope || 'physicalNode') === scope && normalizeAttributeName(def.name) === normalizedName;
            });

            if (duplicate) {
                const scopeLabel = attributeScopeLabels[scope] || scope;
                showNotification('Duplicate attribute', `An attribute named "${name}" already exists under ${scopeLabel}. Please choose a different name or delete the existing attribute first.`);
                setStatus(`Attribute <strong>${name}</strong> already exists for this category.`, false);
                return;
            }

            const type = attributeTypeInput ? attributeTypeInput.value : 'text';
            const unit = readAttributeUnit();
            // Every definition must carry a VALID default value (type-checked) so downstream evaluation never sees a
            // bad/unassigned value.
            const defaultValue = readAttributeDefaultControl();
            if (defaultValue === '') {
                showNotification('Default value required', 'Please enter a default value for this attribute before adding it.');
                return;
            }
            if (typeof validateAttributeValue === 'function') {
                // The default control is rebuilt on type-change, so target the LIVE element (not a cached ref).
                const defEl = document.querySelector('#attributeDefaultHost input, #attributeDefaultHost select') || document.getElementById('attributeDefault');
                const verdict = validateAttributeValue(defaultValue, { type, unit, name });
                if (!verdict.ok) {
                    showNotification('Invalid default value', `Default value for "${name}": ${verdict.message}`);
                    if (defEl) defEl.classList.add('is-invalid');
                    return;
                }
                if (defEl) defEl.classList.remove('is-invalid');
            }
            // Virtual-link derivation rule from the add-form builder (if scope = virtualLink).
            const derivation = (scope === 'virtualLink') ? readDerivationControls(document.getElementById('attributeDerivationHost')) : null;
            // Process capacity constraint from the add-form builder (if scope = process / higherPlaneNode).
            const constraint = (scope === 'higherPlaneNode') ? readConstraintControls(document.getElementById('attributeConstraintHost')) : null;

            // Add-time hint: if a same-scope, same-name attribute was deleted earlier, offer to RESTORE it (recovers
            // its original id + saved values) instead of creating a fresh one. Cancel ("Create new") proceeds.
            const restorable = getRestorableAttributes().find(d =>
                (d.scope || 'physicalNode') === scope && normalizeAttributeName(d.name) === normalizedName);
            if (restorable && typeof showConfirm === 'function') {
                const scopeLabel = attributeScopeLabels[scope] || scope;
                const msg = `You deleted an attribute named <strong>${escapeHtml(restorable.name)}</strong> (${escapeHtml(scopeLabel)}) earlier. <strong>Restore</strong> it to recover it and any saved values, or <strong>Create new</strong> to make a fresh one.`;
                showConfirm('Restore deleted attribute?', msg,
                    () => restoreDeletedAttribute(restorable.id),
                    'Restore',
                    { html: true, cancelLabel: 'Create new', onCancel: () => commitNewAttributeDefinition(scope, name, type, unit, defaultValue, derivation, constraint) });
                return;
            }

            commitNewAttributeDefinition(scope, name, type, unit, defaultValue, derivation, constraint);
        }

        // Build + persist a brand-new attribute definition (new id) and refresh dependent UI.
        function commitNewAttributeDefinition(scope, name, type, unit, defaultValue, derivation, constraint) {
            const definition = {
                id: makeAttributeId(name, scope),
                scope,
                name,
                type: type || 'text',
                unit,
                defaultValue
            };
            if (scope === 'virtualLink' && derivation && derivation.source) definition.derivation = derivation;
            if (scope === 'higherPlaneNode' && constraint && constraint.machineAttr) definition.constraint = constraint;
            const definitions = getAttributeDefinitions();
            definitions.push(definition);
            setAttributeDefinitions(definitions);

            if (attributeNameInput) attributeNameInput.value = '';
            if (attributeUnitInput) attributeUnitInput.value = '';
            renderAttributeDefaultControl(false);   // reset the type-aware default control
            if (typeof updateAttributeAddFormForScope === 'function') updateAttributeAddFormForScope();  // reset the derivation builder

            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('attributeManager');
            else if (attributeManager) attributeManager.classList.remove('collapsed');
            updateAttributePanelToggle();
            renderAttributeDefinitions();
            refreshAttributeDependentUI();
            setStatus(`Added persistent attribute definition: <strong>${definition.name}</strong>.`);
        }

        window.addRINAAttributeDefinition = addAttributeDefinition;

        function resetAttributeDefinitionsToDefaults(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            // Restore the working list from the curated defaults snapshot (not the hard-coded factory list).
            // Preserve application-requirement entries — they're owned by the Application Requirements panel.
            const appReqs = getAttributeDefinitions().filter(d => (d.scope || '') === 'applicationRequirement');
            setAttributeDefinitions(getAttributeDefaultsSnapshot().map(d => ({ ...d })).concat(appReqs));
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('attributeManager');
            else if (attributeManager) attributeManager.classList.remove('collapsed');
            updateAttributePanelToggle();
            renderAttributeDefinitions();
            refreshAttributeDependentUI();
            setStatus('Reset attribute definitions to your curated default set.');
        }


        function getSavedConfigs() {
            try {
                const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
                if (!raw) return {};
                const parsed = JSON.parse(raw);
                return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
            } catch (error) {
                console.warn('Could not read saved RINA configs:', error);
                return {};
            }
        }

        function setSavedConfigs(configs) {
            safeLocalSet(CONFIG_STORAGE_KEY, JSON.stringify(configs));
        }

        function getCurrentPlaneColors() {
            // One picker per band: Wire (colorPlane0) + Level 1..N (colorPlane1..N). The level model's depth is
            // dynamic, so collect however many pickers currently exist (built by updateColorPickers).
            const colors = [];
            for (let i = 0; ; i++) {
                const input = document.getElementById(`colorPlane${i}`);
                if (!input) break;
                colors.push(input.value);
            }
            return colors.length ? colors : defaultColors.slice(0, 5);
        }

        function makeDefaultConfigName() {
            return `RINA ${parseInt(nodeCountInput.value) || 60}N D${parseInt(linkDensityInput.value) || 3} S${normalizeSeed(topologySeedInput.value)}`;
        }

        function isAutoGeneratedConfigName(name) {
            // Match the current short form (RINA 5N D1 S1001) and the legacy long form so old auto-names still update.
            return /^RINA \d+N (?:D\d+ S\d+|(?:density-\d+ )?seed-\d+)(?: copy \d+)?$/.test((name || '').trim());
        }

        function updateSuggestedConfigName(force = false) {
            const currentName = (configNameInput.value || '').trim();
            const selectedName = savedConfigsSelect.value || '';
            if (force || !currentName || isAutoGeneratedConfigName(currentName) || (selectedName && currentName === selectedName)) {
                configNameInput.value = makeDefaultConfigName();
            }
        }

        function getConfigSignature(config) {
            return JSON.stringify({
                nodeCount: config.nodeCount,
                linkDensity: config.linkDensity,
                topologySeed: config.topologySeed,
                bridgeSeed: config.bridgeSeed,
                bridgeColor: config.bridgeColor,
                appLevelColor: config.appLevelColor,
                planeColors: config.planeColors
            });
        }

        function createUniqueConfigName(baseName, configs, config) {
            let candidate = baseName;
            let copyNumber = 2;
            const newSignature = getConfigSignature(config);

            while (configs[candidate]) {
                const existingSignature = getConfigSignature(configs[candidate]);
                if (existingSignature === newSignature) {
                    candidate = `${baseName} copy ${copyNumber}`;
                    break;
                }
                candidate = `${baseName} copy ${copyNumber}`;
                copyNumber += 1;
            }

            while (configs[candidate]) {
                candidate = `${baseName} copy ${copyNumber}`;
                copyNumber += 1;
            }

            return candidate;
        }

        function collectCurrentConfig(nameOverride) {
            return {
                name: nameOverride || (configNameInput.value || '').trim(),
                nodeCount: parseInt(nodeCountInput.value) || 60,
                linkDensity: parseInt(linkDensityInput.value) || 3,
                topologySeed: normalizeSeed(topologySeedInput.value),
                bridgeSeed: (typeof getBridgeSeed === 'function') ? getBridgeSeed() : normalizeSeed(topologySeedInput.value),
                autoBridgeDensity: (function () { const el = document.getElementById('autoBridgeDensity'); return el && el.value ? parseInt(el.value, 10) : undefined; })(),
                autoAppCount: (function () { const el = document.getElementById('autoAppCount'); return el && el.value ? parseInt(el.value, 10) : undefined; })(),
                bridgeColor: bridgeColorInput.value,
                appLevelColor: appLevelColorInput ? appLevelColorInput.value : '#ffffff',
                autoEndpointColor: autoEndpointColorInput ? autoEndpointColorInput.value : '#9aa7b5',
                customTopology: serializeBaseTopology(),   // includes the level model (baseTopology.attributes.levelModel)
                planeColors: getCurrentPlaneColors(),
                attributeViewSettings: collectAttributeViewSettings(),
                appLevelViz: (typeof getAppLevelViz === 'function') ? getAppLevelViz() : undefined,
                maxPathsPerPair: (typeof getMaxPathsPerPair === 'function') ? getMaxPathsPerPair() : 6,
                maxLanesPerLink: (typeof getMaxLanesPerLink === 'function') ? getMaxLanesPerLink() : 18,
                maxRoutesPerLevel: (typeof getMaxRoutesPerLevel === 'function') ? getMaxRoutesPerLevel() : 64,
                pathSpread: (function () { const el = document.getElementById('pathSpreadSlider'); return el ? Number(el.value) : 100; })(),
                // The level-independent hierarchy rides customTopology (baseTopology.attributes.levelModel);
                // physicalPlaneLocked records whether the loaded config is a built model (vs an editable Wire).
                physicalPlaneLocked: (typeof physicalPlaneLocked !== 'undefined') ? physicalPlaneLocked : false,
                modelVersion: 3, // Recursive Level Model only (legacy removed)
                savedAt: new Date().toISOString()
            };
        }

        function applyConfig(config) {
            if (!config) return;
            nodeCountInput.value = config.nodeCount ?? 60;
            linkDensityInput.value = config.linkDensity ?? 3;
            topologySeedInput.value = normalizeSeed(config.topologySeed ?? 1001);
            const fallbackSeed = normalizeSeed(config.topologySeed ?? 1001);
            const bridgeSeedEl = document.getElementById('bridgeSeed');
            const bridgeSeedVal = Number.isFinite(Number(config.bridgeSeed)) ? config.bridgeSeed : fallbackSeed;
            if (bridgeSeedEl) bridgeSeedEl.value = bridgeSeedVal;
            const ardEl = document.getElementById('autoBridgeDensity');
            if (ardEl) { if (Number.isFinite(Number(config.autoBridgeDensity))) { ardEl.value = config.autoBridgeDensity; ardEl.dataset.userset = '1'; } }
            const aacEl = document.getElementById('autoAppCount');
            if (aacEl) { if (Number.isFinite(Number(config.autoAppCount))) { aacEl.value = config.autoAppCount; aacEl.dataset.userset = '1'; } }
            // Loading a saved config makes its inputs the "current" ones → remember them across sessions too.
            if (typeof persistConfiguratorInputs === 'function') persistConfiguratorInputs();
            bridgeColorInput.value = config.bridgeColor || '#ffb703';
            if (appLevelColorInput) appLevelColorInput.value = config.appLevelColor || '#ffffff';
            if (autoEndpointColorInput) autoEndpointColorInput.value = config.autoEndpointColor || '#9aa7b5';
            const mppEl = document.getElementById('maxPathsPerPair');
            if (mppEl && Number.isFinite(Number(config.maxPathsPerPair))) mppEl.value = config.maxPathsPerPair;
            const mlpEl = document.getElementById('maxLanesPerLink');
            if (mlpEl && Number.isFinite(Number(config.maxLanesPerLink))) mlpEl.value = config.maxLanesPerLink;
            const mrlEl = document.getElementById('maxRoutesPerLevel');
            if (mrlEl && Number.isFinite(Number(config.maxRoutesPerLevel))) mrlEl.value = config.maxRoutesPerLevel;
            const psEl = document.getElementById('pathSpreadSlider');
            if (psEl && Number.isFinite(Number(config.pathSpread))) {
                psEl.value = config.pathSpread;
                const psVal = document.getElementById('pathSpreadValue');
                if (psVal) psVal.textContent = `${psEl.value}%`;
            }
            updateAppLevelColorCard();
            updateAutoEndpointColorCard();

            // Create enough pickers for the SAVED model's depth NOW (the live model isn't hydrated until
            // renderRINA runs after this), so per-level colours aren't dropped on the first load after a reload.
            let savedBands = 0;
            try {
                const savedTop = config.customTopology && config.customTopology.attributes &&
                    config.customTopology.attributes.levelModel && config.customTopology.attributes.levelModel.topBand;
                if (Number.isFinite(savedTop)) savedBands = savedTop + 1;
            } catch (e) { /* ignore */ }
            updateColorPickers(savedBands);

            const colors = Array.isArray(config.planeColors) ? config.planeColors : [];
            // One picker per band (Wire colorPlane0 + Level 1..N); restore whatever pickers exist.
            for (let i = 0; i < colors.length; i++) {
                const input = document.getElementById(`colorPlane${i}`);
                if (!input) continue;
                input.value = colors[i] || defaultColors[i % defaultColors.length];
                input.dispatchEvent(new Event('input'));
            }

            pendingCustomTopology = config.customTopology || null;
            if (config.attributeViewSettings) {
                applyAttributeViewSettings(config.attributeViewSettings, { persist: true, applyOverlay: false });
            }
            if (config.appLevelViz && typeof applyImportedAppLevelViz === 'function') {
                applyImportedAppLevelViz(config.appLevelViz);
            }
            // Wire dim state is view chrome (driven by Dim Levels) — reset to visible on load.
            if (typeof wireHidden !== 'undefined') wireHidden = false;
            if (typeof wireOpacityScale !== 'undefined') wireOpacityScale = 1;
            // The Recursive Level Model is the only mode now. physicalPlaneLocked records whether the
            // loaded config is a built model (shown expanded in playground / collapsed in unbox).
            if (typeof recursiveLevelModel !== 'undefined') recursiveLevelModel = true;
            if (typeof physicalPlaneLocked !== 'undefined') physicalPlaneLocked = !!config.physicalPlaneLocked;
            if (typeof resetSliceState === 'function') resetSliceState();   // loading resets the slice view to default
            if (config.name) configNameInput.value = config.name;
        }

        // "Render Topology" performs a FULL reset to the page-load state (clears every transient view/interaction
        // state — slicing, dim/expand, unbox, playground, app-level, overlays, panels, camera) by reloading the
        // page. The user's typed config-form inputs are preserved across that reload via sessionStorage so Render
        // still renders from the current inputs (only the VISUALS reset). These ids are the static config inputs
        // (dynamic per-band plane colors are model-dependent, so they fall back to defaults — i.e. page-load).
        const RENDER_RESET_INPUTS_KEY = 'rina-render-reset-inputs-v1';
        const RENDER_RESET_INPUT_IDS = ['nodeCount', 'linkDensity', 'topologySeed', 'bridgeSeed',
            'autoBridgeDensity', 'autoAppCount', 'maxPathsPerPair', 'maxLanesPerLink', 'maxRoutesPerLevel',
            'bridgeColor', 'appLevelColor', 'autoEndpointColor', 'configName'];
        function renderTopologyReset() {
            try {
                const stash = { values: {}, userset: {} };
                RENDER_RESET_INPUT_IDS.forEach(id => {
                    const el = document.getElementById(id);
                    if (el) {
                        stash.values[id] = el.value;
                        if (el.dataset && el.dataset.userset) stash.userset[id] = '1';
                    }
                });
                sessionStorage.setItem(RENDER_RESET_INPUTS_KEY, JSON.stringify(stash));
            } catch (e) { /* sessionStorage unavailable → reload still resets, just with default inputs */ }
            window.location.reload();
        }
        // Called once on page load (before the first render): restore the preserved config inputs, then clear the
        // key so a later manual browser refresh starts clean. No-op on a genuine fresh load (no key present).
        function restoreRenderResetInputs() {
            let stash = null;
            try {
                const raw = sessionStorage.getItem(RENDER_RESET_INPUTS_KEY);
                if (raw) stash = JSON.parse(raw);
                sessionStorage.removeItem(RENDER_RESET_INPUTS_KEY);
            } catch (e) { stash = null; }
            // No same-session render-reset stash → this is a FRESH session (browser/tab reopened): fall back to the
            // cross-session configurator inputs persisted in localStorage. (On a Render-Topology reload the stash wins,
            // and it already matches localStorage since the fields persist on every edit.)
            if (!stash || !stash.values) { restoreConfiguratorInputsFromStorage(); return; }
            Object.keys(stash.values).forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                el.value = stash.values[id];
                if (stash.userset && stash.userset[id] && el.dataset) el.dataset.userset = '1';
            });
            if (typeof updateAppLevelColorCard === 'function') updateAppLevelColorCard();
            if (typeof updateAutoEndpointColorCard === 'function') updateAutoEndpointColorCard();
        }

        // ---- Cross-session configurator inputs (survive a full browser close, not just a same-session reload) ----
        // The six top-of-page build inputs are remembered in localStorage and restored on a fresh session. They
        // persist on every edit (input/change) and after a saved-config load (applyConfig). Stored as the same
        // {values, userset} shape as the render-reset stash so the auto fields' data-userset flag rides along (a
        // user-set Bridge Density / App Endpoints stays put instead of being overwritten by a seeded default).
        const CONFIGURATOR_INPUTS_KEY = 'rina-configurator-inputs-v1';
        const CONFIGURATOR_INPUT_IDS = ['nodeCount', 'linkDensity', 'topologySeed', 'bridgeSeed',
            'autoBridgeDensity', 'autoAppCount'];
        function persistConfiguratorInputs() {
            const stash = { values: {}, userset: {} };
            CONFIGURATOR_INPUT_IDS.forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                stash.values[id] = el.value;
                if (el.dataset && el.dataset.userset) stash.userset[id] = '1';
            });
            safeLocalSet(CONFIGURATOR_INPUTS_KEY, JSON.stringify(stash));
        }
        function restoreConfiguratorInputsFromStorage() {
            let stash = null;
            try {
                const raw = localStorage.getItem(CONFIGURATOR_INPUTS_KEY);
                if (raw) stash = JSON.parse(raw);
            } catch (e) { return; }
            if (!stash || !stash.values) return;
            Object.keys(stash.values).forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                const v = stash.values[id];
                if (v === '' || v == null) return;   // empty = keep the HTML default / seeded-default path
                el.value = v;
                if (stash.userset && stash.userset[id] && el.dataset) el.dataset.userset = '1';
            });
            if (typeof updateAppLevelColorCard === 'function') updateAppLevelColorCard();
            if (typeof updateAutoEndpointColorCard === 'function') updateAutoEndpointColorCard();
        }
        function initConfiguratorInputPersistence() {
            CONFIGURATOR_INPUT_IDS.forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                el.addEventListener('input', persistConfiguratorInputs);
                el.addEventListener('change', persistConfiguratorInputs);
            });
        }

        function refreshSavedConfigsSelect(selectedName = '') {
            const configs = getSavedConfigs();
            const names = Object.keys(configs).sort((a, b) => {
                const da = configs[a].savedAt || '';
                const db = configs[b].savedAt || '';
                return db.localeCompare(da);
            });

            savedConfigsSelect.innerHTML = '';
            if (names.length === 0) {
                savedConfigsSelect.innerHTML = '<option value="">No saved configurations yet</option>';
                return;
            }

            names.forEach(name => {
                const option = document.createElement('option');
                option.value = name;
                const cfg = configs[name];
                option.textContent = `${name} · ${cfg.nodeCount || '?'} nodes · seed ${cfg.topologySeed || '?'}`;
                savedConfigsSelect.appendChild(option);
            });

            if (selectedName && configs[selectedName]) savedConfigsSelect.value = selectedName;
        }

        function saveCurrentConfig(scrollToPanel = false) {
            const configs = getSavedConfigs();
            const selectedName = savedConfigsSelect.value || '';
            let requestedName = (configNameInput.value || '').trim();

            if (!requestedName || isAutoGeneratedConfigName(requestedName) || (selectedName && requestedName === selectedName)) {
                requestedName = makeDefaultConfigName();
            }

            const draftConfig = collectCurrentConfig(requestedName);
            const uniqueName = createUniqueConfigName(requestedName, configs, draftConfig);
            const config = { ...draftConfig, name: uniqueName, savedAt: new Date().toISOString() };

            configs[uniqueName] = config;
            setSavedConfigs(configs);
            configNameInput.value = uniqueName;
            refreshSavedConfigsSelect(uniqueName);

            const copied = uniqueName !== requestedName;
            setStatus(`Saved <strong>${uniqueName}</strong>${copied ? ' as a new copy instead of overwriting an existing save' : ''}. Loading it later restores the exact playground topology, links, app endpoints, bridge locks, colors, plane settings, and Attribute View settings.`);

            if (scrollToPanel) document.getElementById('config-section').scrollIntoView({ behavior: 'smooth' });
        }

        function loadSelectedConfig() {
            const name = savedConfigsSelect.value;
            const configs = getSavedConfigs();
            if (!name || !configs[name]) {
                setStatus('Select a saved configuration first.', false);
                return;
            }

            applyConfig(configs[name]);
            renderRINA();
            if (typeof applySlicingConfigAfterRender === 'function') applySlicingConfigAfterRender();
            setStatus(`Loaded and rendered <strong>${name}</strong> exactly, including playground topology, links, app endpoints, bridge locks, colors, plane settings, and Attribute View settings.`);
            document.getElementById('visualization-section').scrollIntoView({ behavior: 'smooth' });
        }

        function deleteSelectedConfig() {
            const name = savedConfigsSelect.value;
            const configs = getSavedConfigs();
            if (!name || !configs[name]) {
                setStatus('Select a saved configuration to delete.', false);
                return;
            }

            delete configs[name];
            setSavedConfigs(configs);
            refreshSavedConfigsSelect();
            setStatus(`Deleted <strong>${name}</strong>.`);
        }


        function normalizeImportedConfigPayload(parsed) {
            if (!parsed || typeof parsed !== 'object') return { configs: {}, currentConfig: null };

            const currentConfig =
                parsed.currentConfig && typeof parsed.currentConfig === 'object'
                    ? parsed.currentConfig
                    : (parsed.activeConfig && typeof parsed.activeConfig === 'object' ? parsed.activeConfig : null);

            let configs = {};
            if (parsed.configs && typeof parsed.configs === 'object' && !Array.isArray(parsed.configs)) {
                configs = parsed.configs;
            } else if (parsed.customTopology || parsed.appEndpoints || parsed.bridgeLocks) {
                configs = { [parsed.name || 'Imported Playground Topology']: parsed };
            } else if (!Array.isArray(parsed)) {
                configs = parsed;
            }

            return { configs, currentConfig };
        }

        // ---- Reusable config picker modal (used by Export + Import) ----
        let configSelectOnConfirm = null;
        let configSelectSyncConflicts = null;   // set while a dialog with conflict sub-lists is open (Select-all re-syncs)
        function openConfigSelectDialog(opts) {
            opts = opts || {};
            const dlg = document.getElementById('configSelectDialog');
            const list = document.getElementById('configSelectList');
            if (!dlg || !list) { if (opts.onConfirm) opts.onConfirm(new Set((opts.items || []).filter(i => i.checked).map(i => String(i.key)))); return; }
            const titleEl = document.getElementById('configSelectTitle');
            const subEl = document.getElementById('configSelectSub');
            const confirmBtn = document.getElementById('configSelectConfirmBtn');
            const allCb = document.getElementById('configSelectAll');
            if (titleEl) titleEl.textContent = opts.title || 'Select configurations';
            if (subEl) subEl.textContent = opts.sub || '';
            if (confirmBtn) confirmBtn.textContent = opts.actionLabel || 'Confirm';
            const items = opts.items || [];
            // Per-entry conflict sub-list (main global blocks): lists YOUR same-id entries that would be replaced,
            // each a checkbox (checked = take the imported one; untick = keep yours), then a "+ N new added" line.
            const conflictBlockHtml = (it) => {
                const hasC = Array.isArray(it.conflicts) && it.conflicts.length;
                if (!hasC && !it.newCount) return '';
                let inner = '';
                if (hasC) {
                    inner += `<div class="config-conflict-head" data-tip="These ids exist in both your setup and the file. Checked = replace yours with the imported version; untick any to keep your own.">${it.conflicts.length} of yours would be replaced — untick to keep yours</div>`;
                    inner += it.conflicts.map(c =>
                        `<label class="config-conflict-row"><input type="checkbox" class="config-conflict-item" data-block="${escapeHtml(String(it.key))}" data-id="${escapeHtml(String(c.id))}" checked data-tip="Checked: take the imported “${escapeHtml(c.name)}”. Unchecked: keep your “${escapeHtml(c.name)}”."> <span>${escapeHtml(c.name)}</span></label>`
                    ).join('');
                }
                if (it.newCount) inner += `<div class="config-conflict-new" data-tip="These ids aren’t in your setup yet — they’re always added, regardless of the choices above.">➕ ${it.newCount} new will be added</div>`;
                return `<div class="config-conflict-block is-hidden" data-block="${escapeHtml(String(it.key))}">${inner}</div>`;
            };
            // Optional grouping: when an item carries a `group`, a heading is emitted before the first item of
            // that group (items without a group render flat — keeps the Export dialog unchanged).
            let lastGroup = null;
            list.innerHTML = items.map(it => {
                let head = '';
                if (it.group && it.group !== lastGroup) {
                    const gTip = /merges into yours/i.test(it.group) ? ' data-tip="Imported global entries MERGE BY ID: same-id entries replace yours (per your choices below), new ids are added, and your other entries are untouched."' : '';
                    head = `<div class="config-select-group-title"${gTip}>${escapeHtml(it.group)}</div>`; lastGroup = it.group;
                }
                const sub = it.sublabel ? ` <small>${escapeHtml(it.sublabel)}</small>` : '';
                const dis = it.disabled ? ' disabled' : '';
                const disCls = it.disabled ? ' is-disabled' : '';
                const note = it.conflictNote ? ` <small class="config-conflict-note" data-tip="This block merges by id — same-id entries replace yours and new ones are added. It’s all-or-nothing (no per-entry choice).">· ${escapeHtml(it.conflictNote)}</small>` : '';
                return `${head}<label class="export-opt${disCls}"><input type="checkbox" class="config-select-item" value="${escapeHtml(String(it.key))}" ${it.checked ? 'checked' : ''}${dis}> <span>${escapeHtml(it.label)}${sub}${note}</span></label>${conflictBlockHtml(it)}`;
            }).join('');
            const syncAll = () => { if (allCb) { const boxes = list.querySelectorAll('.config-select-item'); allCb.checked = boxes.length > 0 && Array.from(boxes).every(b => b.checked); } };
            // Show a block's conflict sub-list only while that block is ticked.
            const syncConflictBlocks = () => {
                list.querySelectorAll('.config-conflict-block').forEach(blk => {
                    const key = blk.getAttribute('data-block');
                    const box = list.querySelector(`.config-select-item[value="${(window.CSS && CSS.escape) ? CSS.escape(key) : key}"]`);
                    blk.classList.toggle('is-hidden', !(box && box.checked));
                });
            };
            syncAll();
            syncConflictBlocks();
            list.querySelectorAll('.config-select-item').forEach(b => b.addEventListener('change', () => { syncAll(); syncConflictBlocks(); }));
            configSelectSyncConflicts = syncConflictBlocks;   // let Select-all re-sync the sub-lists
            configSelectOnConfirm = opts.onConfirm || null;
            dlg.classList.remove('is-hidden');
            dlg.setAttribute('aria-hidden', 'false');
        }
        function closeConfigSelectDialog() {
            const dlg = document.getElementById('configSelectDialog');
            if (dlg) { dlg.classList.add('is-hidden'); dlg.setAttribute('aria-hidden', 'true'); }
            configSelectOnConfirm = null;
            configSelectSyncConflicts = null;
        }
        function confirmConfigSelectDialog() {
            const list = document.getElementById('configSelectList');
            const cb = configSelectOnConfirm;
            const keys = list ? Array.from(list.querySelectorAll('.config-select-item:checked')).map(b => b.value) : [];
            // Per-block protected ids = UNTICKED conflict entries (keep mine). Passed as the 2nd onConfirm arg.
            const protectedMap = {};
            if (list) list.querySelectorAll('.config-conflict-item').forEach(b => {
                if (b.checked) return;
                const block = b.getAttribute('data-block'), id = b.getAttribute('data-id');
                if (!block || !id) return;
                (protectedMap[block] = protectedMap[block] || new Set()).add(id);
            });
            closeConfigSelectDialog();
            if (typeof cb === 'function') cb(new Set(keys), protectedMap);
        }

        const EXPORT_CURRENT_KEY = '__current__';
        // Pure: build the v6 export payload for the chosen keys (EXPORT_CURRENT_KEY = include the live playground;
        // other keys = saved-config names). Shared definition blocks always travel with the file.
        function buildConfigExportPayload(selectedKeys) {
            const keys = (selectedKeys instanceof Set) ? selectedKeys : new Set(selectedKeys || []);
            const savedConfigs = getSavedConfigs();
            const currentName = (configNameInput.value || '').trim() || makeDefaultConfigName();
            let currentConfig = null;
            const configs = {};
            if (keys.has(EXPORT_CURRENT_KEY)) {
                currentConfig = { ...collectCurrentConfig(currentName), exportedDirectly: true, exportedAt: new Date().toISOString() };
                configs[currentName] = currentConfig;
            }
            Object.keys(savedConfigs).forEach(name => { if (keys.has(name)) configs[name] = savedConfigs[name]; });
            return {
                version: 6,
                schema: 'rina-playground-export-v6',
                exportedAt: new Date().toISOString(),
                attributeDefinitions: getAttributeDefinitions(),
                attributeProfiles: (typeof getAttributeProfiles === 'function') ? getAttributeProfiles() : [],
                linkCategories: (typeof getLinkCategories === 'function') ? getLinkCategories() : [],
                slaColors: (typeof getSlaStateColors === 'function') ? getSlaStateColors() : undefined,
                appLevelViz: (typeof getAppLevelViz === 'function') ? getAppLevelViz() : undefined,
                appRequirementRemoved: (typeof getRemovedAppRequirementIds === 'function') ? Array.from(getRemovedAppRequirementIds()) : undefined,
                attributeViewSettings: collectAttributeViewSettings(),
                // Curated "Reset to Defaults" snapshots + the Attribute-Management recycle bin (ride export additively).
                attributeDefaults: (typeof getAttributeDefaultsSnapshot === 'function') ? getAttributeDefaultsSnapshot() : undefined,
                profileDefaults: (typeof getAttributeProfilesSnapshot === 'function') ? getAttributeProfilesSnapshot() : undefined,
                linkCategoryDefaults: (typeof getLinkCategoriesSnapshot === 'function') ? getLinkCategoriesSnapshot() : undefined,
                appRequirementDefaults: (typeof getAppRequirementDefaultsSnapshot === 'function') ? getAppRequirementDefaultsSnapshot() : undefined,
                deletedAttributes: (typeof getDeletedAttributes === 'function') ? getDeletedAttributes() : undefined,
                currentConfig,
                configs
            };
        }

        const EXPORT_GLOBALS_KEY = '__globals__';
        function exportConfigs() {
            const savedConfigs = getSavedConfigs();
            const currentName = (configNameInput.value || '').trim() || makeDefaultConfigName();
            // Global configuration is ALWAYS written to the file — shown as a disabled, pre-checked row so the user
            // knows it's included but can't deselect it. Architectures follow; the saved config matching the live
            // "Current playground" is skipped so the current architecture isn't listed twice.
            const items = [
                { key: EXPORT_GLOBALS_KEY, label: 'Global configuration', sublabel: '· always included', group: 'Global configuration', checked: true, disabled: true },
                { key: EXPORT_CURRENT_KEY, label: 'Current playground', sublabel: '· ' + currentName, group: 'Architectures', checked: true }
            ].concat(Object.keys(savedConfigs).sort()
                .filter(name => name !== currentName)
                .map(name => ({ key: name, label: name, group: 'Architectures', checked: false })));
            openConfigSelectDialog({
                title: 'Export',
                sub: 'Global configuration is always saved. Pick which architectures to include too (you can export with none).',
                actionLabel: 'Export JSON',
                items,
                onConfirm: (keys) => {
                    // Globals always travel; architecture keys are everything except the synthetic globals key.
                    const archKeys = new Set(Array.from(keys || []).filter(k => k !== EXPORT_GLOBALS_KEY));
                    const payload = JSON.stringify(buildConfigExportPayload(archKeys), null, 2);
                    const blob = new Blob([payload], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    // Meaningful filename from the actual selection: a single config → its name; a few → joined;
                    // many → a count. Always prefixed with rina- and stamped with the date.
                    const sanitize = (s) => String(s).replace(/[^a-z0-9-_]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
                    const selNames = Array.from(archKeys).map(k => (k === EXPORT_CURRENT_KEY ? currentName : k));
                    let base;
                    if (selNames.length === 0) {
                        base = 'global-config';   // globals-only export (no architectures chosen)
                    } else if (selNames.length === 1) {
                        base = sanitize(selNames[0]);
                    } else {
                        const joined = selNames.map(sanitize).filter(Boolean).join('+');
                        base = (selNames.length <= 3 && joined.length <= 60) ? joined : `${selNames.length}-configs`;
                    }
                    base = base || 'configs';
                    if (!/^rina/i.test(base)) base = 'rina-' + base;
                    const d = new Date();
                    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    link.download = `${base}-${stamp}.json`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    URL.revokeObjectURL(url);
                    const n = archKeys.size;
                    setStatus(n === 0
                        ? 'Exported the global configuration (attribute / profile / SLA-category / defaults / view settings) as JSON.'
                        : `Exported ${n} architecture${n === 1 ? '' : 's'} plus the global configuration as JSON.`);
                }
            });
        }

        // "Save extracted slice only" — download just the highlighted slice as a STANDALONE export JSON (loadable on
        // its own via Import). Reuses the export-v6 payload shape with the slice sub-model as the customTopology.
        function exportExtractedSliceOnly() {
            if (typeof buildSliceStandaloneTopology !== 'function') return;
            const sliceTopo = buildSliceStandaloneTopology();
            if (!sliceTopo) { setStatus('Select a slice (and extract it) before saving the slice only.', false); return; }
            const name = 'Extracted slice';
            const sliceCfg = { ...collectCurrentConfig(name), name, customTopology: sliceTopo, physicalPlaneLocked: true, slicing: undefined, exportedDirectly: true, exportedAt: new Date().toISOString() };
            const payload = JSON.stringify({
                version: 6,
                schema: 'rina-playground-export-v6',
                exportedAt: new Date().toISOString(),
                attributeDefinitions: getAttributeDefinitions(),
                attributeProfiles: (typeof getAttributeProfiles === 'function') ? getAttributeProfiles() : [],
                linkCategories: (typeof getLinkCategories === 'function') ? getLinkCategories() : [],
                slaColors: (typeof getSlaStateColors === 'function') ? getSlaStateColors() : undefined,
                appLevelViz: (typeof getAppLevelViz === 'function') ? getAppLevelViz() : undefined,
                attributeViewSettings: collectAttributeViewSettings(),
                currentConfig: sliceCfg,
                configs: { [name]: sliceCfg }
            }, null, 2);
            const blob = new Blob([payload], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            const nLinks = Object.keys((sliceTopo.attributes.levelModel || {}).layers || {}).length;
            const nNodes = (sliceTopo.positions || []).length;
            link.download = `rina-slice-${nLinks}links-${nNodes}nodes.json`;   // meaningful slice filename
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setStatus('Saved the extracted slice as a standalone JSON (load it on its own via Import).');
        }
        window.rinaExportExtractedSliceOnly = exportExtractedSliceOnly;

        // Merge the selected configs from a parsed import payload into the browser store. keySet uses
        // EXPORT_CURRENT_KEY for the file's currentConfig and config names for the file's `configs` map. Renders the
        // file-current config iff it was selected. Returns { count, renderedName }.
        function applyImportSelection(parsed, keySet) {
            const { configs: incoming, currentConfig } = normalizeImportedConfigPayload(parsed);
            const store = getSavedConfigs();
            const mergeOne = (cfg) => {
                const baseName = (cfg.name || 'Imported RINA Config').trim();
                const candidate = { ...cfg, name: baseName, importedAt: new Date().toISOString() };
                const uniqueName = createUniqueConfigName(baseName, store, candidate);
                store[uniqueName] = { ...candidate, name: uniqueName };
                return store[uniqueName];
            };
            let count = 0, renderTarget = null;
            if (currentConfig && keySet.has(EXPORT_CURRENT_KEY)) { renderTarget = mergeOne(currentConfig); count += 1; }
            Object.keys(incoming || {}).forEach(name => {
                if (currentConfig && name === currentConfig.name) return;   // same as the file-current entry — avoid a duplicate
                if (!keySet.has(name)) return;
                mergeOne(incoming[name]); count += 1;
            });
            setSavedConfigs(store);
            refreshSavedConfigsSelect(renderTarget ? renderTarget.name : '');
            if (renderTarget) {
                applyConfig(renderTarget);
                renderRINA();
                if (typeof applySlicingConfigAfterRender === 'function') applySlicingConfigAfterRender();
                setStatus(`Imported and rendered <strong>${escapeHtml(renderTarget.name)}</strong>${count > 1 ? ` (and ${count - 1} more)` : ''}.`);
                document.getElementById('visualization-section').scrollIntoView({ behavior: 'smooth' });
            } else {
                setStatus(`Imported <strong>${count}</strong> configuration${count === 1 ? '' : 's'}. Select one and click Load & Render to restore it.`);
            }
            return { count, renderedName: renderTarget ? renderTarget.name : null };
        }

        // Merge incoming {id}-keyed records into existing: existing entries are KEPT; incoming entries with a
        // matching id OVERWRITE, new ids are APPENDED. (Never wholesale-replaces — so importing an older file
        // can't silently revert global settings you changed.)
        function mergeById(existing, incoming) {
            const out = Array.isArray(existing) ? existing.slice() : [];
            const idx = new Map(out.map((d, i) => [d && d.id, i]));
            (incoming || []).forEach(item => {
                if (!item || !item.id) return;
                if (idx.has(item.id)) out[idx.get(item.id)] = item;
                else { idx.set(item.id, out.length); out.push(item); }
            });
            return out;
        }
        // Like mergeById, but incoming entries whose id is in `protectedIds` are SKIPPED (your version is kept).
        // Used by the import dialog's per-entry conflict choice (untick = keep mine). New ids are always added.
        function mergeByIdSelective(existing, incoming, protectedIds) {
            if (!protectedIds || !protectedIds.size) return mergeById(existing, incoming);
            return mergeById(existing, (incoming || []).filter(item => !(item && protectedIds.has(item.id))));
        }
        // Compare incoming vs existing by id → { conflicts:[{id,name}] (your same-id entries that would be replaced),
        // newCount } — feeds the import dialog's per-entry conflict UI.
        function importEntryConflicts(incoming, existing) {
            const existIds = new Set((existing || []).map(d => d && d.id).filter(Boolean));
            const conflicts = []; let newCount = 0;
            (incoming || []).forEach(d => {
                if (!d || !d.id) return;
                if (existIds.has(d.id)) conflicts.push({ id: d.id, name: (d.name || d.id) }); else newCount++;
            });
            return { conflicts, newCount };
        }
        function importConflictCount(incoming, existing) { return importEntryConflicts(incoming, existing).conflicts.length; }

        // The opt-in "settings" rows for the import dialog — built only for the blocks the file actually carries.
        // The four main blocks (definitions / profiles / categories / app requirements) also carry per-entry conflict
        // info so the dialog can show which of YOUR entries would be replaced and let you protect specific ones.
        function buildImportSettingsItems(parsed) {
            const items = [];
            const G = 'Global configuration (merges into yours)';
            const incomingDefs = Array.isArray(parsed.attributeDefinitions) ? parsed.attributeDefinitions.filter(d => d && (d.scope || '') !== 'applicationRequirement') : [];
            const incomingReqs = Array.isArray(parsed.attributeDefinitions) ? parsed.attributeDefinitions.filter(d => d && (d.scope || '') === 'applicationRequirement') : [];
            const curDefs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            const myDefs = curDefs.filter(d => d && (d.scope || '') !== 'applicationRequirement');
            const myReqs = curDefs.filter(d => d && (d.scope || '') === 'applicationRequirement');
            if (incomingDefs.length) {
                const c = importEntryConflicts(incomingDefs, myDefs);
                items.push({ key: 'settings:definitions', label: 'Attribute definitions', group: G, checked: false, conflicts: c.conflicts, newCount: c.newCount });
            }
            if (Array.isArray(parsed.attributeProfiles)) {
                const c = importEntryConflicts(parsed.attributeProfiles, (typeof getAttributeProfiles === 'function') ? getAttributeProfiles() : []);
                items.push({ key: 'settings:profiles', label: 'Profiles', group: G, checked: false, conflicts: c.conflicts, newCount: c.newCount });
            }
            if (Array.isArray(parsed.linkCategories)) {
                const c = importEntryConflicts(parsed.linkCategories, (typeof getLinkCategories === 'function') ? getLinkCategories() : []);
                items.push({ key: 'settings:categories', label: 'SLA categories', group: G, checked: false, conflicts: c.conflicts, newCount: c.newCount });
            }
            if (incomingReqs.length || Array.isArray(parsed.appRequirementRemoved)) {
                const c = importEntryConflicts(incomingReqs, myReqs);
                items.push({ key: 'settings:appreqs', label: 'Application requirements', group: G, checked: false, conflicts: c.conflicts, newCount: c.newCount });
            }
            if (parsed.attributeDefaults || parsed.profileDefaults || parsed.linkCategoryDefaults || parsed.appRequirementDefaults) {
                let n = 0;
                if (Array.isArray(parsed.attributeDefaults) && typeof getAttributeDefaultsSnapshot === 'function') n += importConflictCount(parsed.attributeDefaults, getAttributeDefaultsSnapshot());
                if (Array.isArray(parsed.profileDefaults) && typeof getAttributeProfilesSnapshot === 'function') n += importConflictCount(parsed.profileDefaults, getAttributeProfilesSnapshot());
                if (Array.isArray(parsed.linkCategoryDefaults) && typeof getLinkCategoriesSnapshot === 'function') n += importConflictCount(parsed.linkCategoryDefaults, getLinkCategoriesSnapshot());
                if (Array.isArray(parsed.appRequirementDefaults) && typeof getAppRequirementDefaultsSnapshot === 'function') n += importConflictCount(parsed.appRequirementDefaults, getAppRequirementDefaultsSnapshot());
                items.push({ key: 'settings:defaults', label: 'Defaults sets (+/−)', group: G, checked: false, conflictNote: n ? `${n} of yours would be replaced` : '' });
            }
            if (Array.isArray(parsed.deletedAttributes) && parsed.deletedAttributes.length) {
                const n = (typeof getDeletedAttributes === 'function') ? importConflictCount(parsed.deletedAttributes, getDeletedAttributes()) : 0;
                items.push({ key: 'settings:recycle', label: 'Deleted-attributes bin', group: G, checked: false, conflictNote: n ? `${n} of yours would be replaced` : '' });
            }
            if (parsed.appLevelViz || parsed.attributeViewSettings) items.push({ key: 'settings:viz', label: 'View / overlay settings', group: G, checked: false, conflictNote: 'replaces your view / overlay settings' });
            return items;
        }

        // Apply only the ticked settings groups, MERGING by id (never wholesale replace). `protectedMap` (per block,
        // a Set of ids the user chose to KEEP) makes those same-id imports skip, so the user's version stays.
        function applyImportedGlobals(parsed, keySet, protectedMap) {
            const has = k => keySet.has(k);
            const prot = k => (protectedMap && protectedMap[k]) || null;
            if (has('settings:definitions') && Array.isArray(parsed.attributeDefinitions)) {
                const incoming = parsed.attributeDefinitions.filter(d => d && (d.scope || '') !== 'applicationRequirement');
                setAttributeDefinitions(mergeByIdSelective(getAttributeDefinitions(), incoming, prot('settings:definitions')));
            }
            if (has('settings:profiles') && Array.isArray(parsed.attributeProfiles) && typeof setAttributeProfiles === 'function') {
                setAttributeProfiles(mergeByIdSelective(getAttributeProfiles(), parsed.attributeProfiles, prot('settings:profiles')));
                if (typeof renderAttributeProfiles === 'function') renderAttributeProfiles();
            }
            if (has('settings:categories')) {
                if (Array.isArray(parsed.linkCategories) && typeof setLinkCategories === 'function') {
                    setLinkCategories(mergeByIdSelective(getLinkCategories(), parsed.linkCategories, prot('settings:categories')));
                    if (typeof renderLinkCategories === 'function') renderLinkCategories();
                    if (typeof renderSlaCategoryChecks === 'function') renderSlaCategoryChecks();
                }
                if (parsed.slaColors && typeof applyImportedSlaStateColors === 'function') applyImportedSlaStateColors(parsed.slaColors);
            }
            if (has('settings:appreqs')) {
                if (Array.isArray(parsed.attributeDefinitions)) {
                    const incomingReqs = parsed.attributeDefinitions.filter(d => d && (d.scope || '') === 'applicationRequirement');
                    setAttributeDefinitions(mergeByIdSelective(getAttributeDefinitions(), incomingReqs, prot('settings:appreqs')));
                }
                if (Array.isArray(parsed.appRequirementRemoved) && typeof setRemovedAppRequirementIds === 'function') {
                    const cur = getRemovedAppRequirementIds(); parsed.appRequirementRemoved.forEach(id => cur.add(id)); setRemovedAppRequirementIds(cur);
                }
                if (typeof renderAppRequirements === 'function') renderAppRequirements();
            }
            if (has('settings:defaults')) {
                if (Array.isArray(parsed.attributeDefaults) && typeof setAttributeDefaultsSnapshot === 'function') setAttributeDefaultsSnapshot(mergeById(getAttributeDefaultsSnapshot(), parsed.attributeDefaults));
                if (Array.isArray(parsed.profileDefaults) && typeof setAttributeProfilesSnapshot === 'function') setAttributeProfilesSnapshot(mergeById(getAttributeProfilesSnapshot(), parsed.profileDefaults));
                if (Array.isArray(parsed.linkCategoryDefaults) && typeof setLinkCategoriesSnapshot === 'function') setLinkCategoriesSnapshot(mergeById(getLinkCategoriesSnapshot(), parsed.linkCategoryDefaults));
                if (Array.isArray(parsed.appRequirementDefaults) && typeof setAppRequirementDefaultsSnapshot === 'function') setAppRequirementDefaultsSnapshot(mergeById(getAppRequirementDefaultsSnapshot(), parsed.appRequirementDefaults));
            }
            if (has('settings:recycle') && Array.isArray(parsed.deletedAttributes) && typeof setDeletedAttributes === 'function') {
                setDeletedAttributes(mergeById(getDeletedAttributes(), parsed.deletedAttributes));
            }
            if (has('settings:viz')) {
                if (parsed.appLevelViz && typeof applyImportedAppLevelViz === 'function') applyImportedAppLevelViz(parsed.appLevelViz);
                if (parsed.attributeViewSettings) applyAttributeViewSettings(parsed.attributeViewSettings, { persist: true, applyOverlay: false });
            }
            if (typeof renderAttributeDefinitions === 'function') renderAttributeDefinitions();
            if (typeof refreshAttributeDependentUI === 'function') refreshAttributeDependentUI();
        }

        function importConfigsFromFile(file) {
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
                try {
                    const parsed = JSON.parse(reader.result);
                    // Version-mismatch warning (best-effort load). The importer targets the current export schema;
                    // a file from a different version may import incompletely. We WARN but still attempt the import.
                    // (A full backward-compatibility migration framework is deferred.)
                    if (parsed && typeof parsed === 'object' && parsed.schema && parsed.schema !== EXPORT_SCHEMA) {
                        const found = String(parsed.schema);
                        try {
                            if (typeof showNotification === 'function') {
                                showNotification('Different export version',
                                    'This file was exported by a different version (' + found + '; expected ' + EXPORT_SCHEMA + '). Importing anyway — some settings may not load correctly.');
                            }
                        } catch (_) { /* notification is best-effort */ }
                        setStatus('Imported file version is ' + found + ' (expected ' + EXPORT_SCHEMA + ') — importing anyway; some settings may not load.', false);
                    }
                    // NOTE: global settings are NO LONGER auto-applied. They are opt-in rows in the dialog below and
                    // MERGE by id when ticked, so importing a config never silently reverts your settings.

                    const { configs: incoming, currentConfig } = normalizeImportedConfigPayload(parsed);
                    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
                        throw new Error('Invalid config file');
                    }

                    // Candidate list: the file-current config (checked) + each saved config in the file (skipping the
                    // one identical to file-current to avoid a duplicate row) + opt-in settings rows (unchecked).
                    const ARCH_GROUP = 'Architectures';
                    const items = [];
                    if (currentConfig) items.push({ key: EXPORT_CURRENT_KEY, label: (currentConfig.name || 'Current playground'), sublabel: '· file current', group: ARCH_GROUP, checked: true });
                    Object.keys(incoming).forEach(name => {
                        if (currentConfig && name === currentConfig.name) return;
                        const cfg = incoming[name];
                        if (!cfg || typeof cfg !== 'object') return;
                        items.push({ key: name, label: (cfg.name || name), group: ARCH_GROUP, checked: false });
                    });
                    const settingsItems = buildImportSettingsItems(parsed);
                    // Show Global configuration first, then the Architectures.
                    const allItems = settingsItems.concat(items);

                    importConfigsFile.value = '';   // allow re-picking the same file later

                    if (allItems.length === 0) { setStatus('No configurations found in that file.', false); return; }

                    const doImport = (keys, protectedMap) => {
                        if (!keys || keys.size === 0) { setStatus('Nothing selected to import.', false); return; }
                        applyImportedGlobals(parsed, keys, protectedMap);   // ticked settings → merge (protected ids keep yours)
                        const configKeys = new Set(Array.from(keys).filter(k => !String(k).startsWith('settings:')));
                        if (configKeys.size) applyImportSelection(parsed, configKeys);
                        else setStatus('Imported the selected settings.');
                    };

                    // Only auto-import (no dialog) when there is exactly ONE config row and NO settings rows.
                    if (items.length === 1 && settingsItems.length === 0) { applyImportSelection(parsed, new Set([items[0].key])); return; }

                    openConfigSelectDialog({
                        title: 'Import',
                        sub: 'Pick which configurations (and, optionally, which settings) to import. Settings merge into yours — nothing you have is removed.',
                        actionLabel: 'Import selected',
                        items: allItems,
                        onConfirm: doImport
                    });
                } catch (error) {
                    console.error(error);
                    setStatus('Could not import this JSON file. Please export from this tool and try again.', false);
                    importConfigsFile.value = '';
                }
            };
            reader.readAsText(file);
        }
