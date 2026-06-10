        // ===== Dynamic overlay view model =====
        // Overlay "views" are GENERATED at runtime from the live attribute definitions (keyed by attribute id):
        // virtualLink numeric metrics → Link Views; physicalNode numeric attrs → Process Views. A built-in
        // presentation table reproduces the original look (short label / colour / lane / patterns / deriveFromLoss)
        // for the known metrics; every other overlayable attribute gets an auto short-label + a stable palette
        // colour. Excluded ("none"): non-numeric attrs, and virtual-link metrics whose derivation no longer resolves
        // (e.g. their source attribute was deleted). `ATTRIBUTE_VIEW_CONFIG` is rebuilt by rebuildOverlayViewConfig().
        const OVERLAY_BUILTIN_PRESENTATION = {
            'vlink-effective-bandwidth': { short: 'BW',    colorHex: '#22d3ee', kind: 'link',    patterns: ['bandwidth', 'effective bandwidth'], ribbonLane: -1, labelLane: -1 },
            'vlink-end-to-end-latency':  { short: 'LAT',   colorHex: '#fb923c', kind: 'link',    patterns: ['latency', 'end to end latency'], ribbonLane: 0, labelLane: 0 },
            'vlink-undetected-error':    { short: 'ERR',   colorHex: '#fb7185', kind: 'link',    patterns: ['undetected error', 'error probability', 'error'], ribbonLane: 1, labelLane: 1 },
            'vlink-reliability':         { short: 'L-REL', colorHex: '#34d399', kind: 'link',    patterns: ['reliability', 'effective reliability'], deriveFromLoss: true, ribbonLane: 2, labelLane: 2 },
            'machine-compute':           { short: 'CPU',   colorHex: '#a78bfa', kind: 'process', patterns: ['allocated compute', 'compute capacity', 'total compute'], labelLane: -1 },
            'machine-buffer':            { short: 'BUF',   colorHex: '#fbbf24', kind: 'process', patterns: ['allocated buffer', 'allocated storage', 'buffer', 'storage'], labelLane: 0 },
            'machine-reliability':       { short: 'REL',   colorHex: '#34d399', kind: 'process', patterns: ['reliability', 'inherited machine reliability', 'machine reliability'], labelLane: 1 }
        };
        const OVERLAY_PALETTE = ['#60a5fa', '#f472b6', '#4ade80', '#facc15', '#c084fc', '#2dd4bf', '#f97316', '#a3e635', '#e879f9', '#38bdf8'];

        // Per-attribute colour OVERRIDES (attribute id → hex). Defaults come from the presentation table / palette.
        let attributeViewColors = {};
        // The active generated view config (attribute id → view entry). Rebuilt by rebuildOverlayViewConfig().
        let ATTRIBUTE_VIEW_CONFIG = {};

        function hexToNumberColor(hex) {
            const normalized = String(hex || '').replace('#', '').trim();
            const parsed = parseInt(normalized, 16);
            return Number.isFinite(parsed) ? parsed : 0xffffff;
        }

        function overlayScopeKind(scope) {
            if (scope === 'virtualLink') return 'link';
            if (scope === 'physicalNode') return 'process';
            return null;
        }

        function attributeIsOverlayable(def, kind, idSet) {
            if (!def) return false;
            const type = String(def.type || '').toLowerCase();
            if (!(type === 'number' || type === 'probability' || type === 'percentage')) return false; // non-numeric → "none"
            if (kind === 'link' && typeof resolveDerivationRule === 'function') {
                // A virtual-link metric is "none" (excluded) if its derivation can't resolve OR its source attribute
                // was deleted (rule keeps a dangling source id, but the value reads NaN everywhere).
                const rule = resolveDerivationRule(def);
                if (!rule || !rule.source) return false;
                if (idSet) {
                    if (!idSet.has(rule.source)) return false;
                    if (rule.machineSource && !idSet.has(rule.machineSource)) return false;
                }
            }
            return true;
        }

        function autoShortLabel(name, taken) {
            const words = String(name || '').trim().split(/\s+/).filter(Boolean);
            let base = words.length >= 2
                ? words.map(w => w[0]).join('').slice(0, 4).toUpperCase()
                : (String(name || '').replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase() || 'ATTR');
            let short = base, n = 2;
            while (taken && taken.has(short)) { short = (base.slice(0, 3) + n).toUpperCase(); n++; }
            return short;
        }

        function overlayPaletteColorForId(id) {
            const s = String(id || '');
            let h = 0;
            for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
            return OVERLAY_PALETTE[h % OVERLAY_PALETTE.length];
        }

        function overlayPatternsFor(def, kind) {
            const norm = (typeof normalizeAttributeKey === 'function') ? normalizeAttributeKey : (s) => String(s || '').toLowerCase();
            const pats = [norm(def.name)];
            if (kind === 'link' && typeof resolveDerivationRule === 'function' && typeof getAttributeDefinitions === 'function') {
                const rule = resolveDerivationRule(def);
                const srcId = rule && rule.source;
                if (srcId) {
                    const src = getAttributeDefinitions().find(d => d && d.id === srcId);
                    if (src && src.name) pats.push(norm(src.name)); // resolve on the Wire via the physical source attr
                }
            }
            return Array.from(new Set(pats.filter(Boolean)));
        }

        // Generate the overlay view set from the current attribute definitions. Returns { id → view entry }.
        function buildOverlayViews() {
            const defs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            const map = {};
            const taken = new Set();
            const idSet = new Set((defs || []).map(d => d && d.id).filter(Boolean));
            (defs || []).forEach(def => {
                if (!def || !def.id) return;
                const kind = overlayScopeKind(def.scope || '');
                if (!kind) return;
                if (!attributeIsOverlayable(def, kind, idSet)) return;
                const pres = OVERLAY_BUILTIN_PRESENTATION[def.id] || null;
                const short = pres ? pres.short : autoShortLabel(def.name, taken);
                taken.add(short);
                const colorHex = attributeViewColors[def.id] || (pres ? pres.colorHex : overlayPaletteColorForId(def.id));
                const entry = {
                    key: def.id,
                    label: def.name || def.id,
                    short,
                    kind,
                    colorHex,
                    color: hexToNumberColor(colorHex),
                    unit: def.unit || '',
                    type: def.type || '',
                    patterns: pres ? pres.patterns.slice() : overlayPatternsFor(def, kind),
                    deriveFromLoss: pres ? !!pres.deriveFromLoss : false
                };
                if (pres && Number.isFinite(pres.ribbonLane)) entry.ribbonLane = pres.ribbonLane;
                if (pres && Number.isFinite(pres.labelLane)) entry.labelLane = pres.labelLane;
                map[def.id] = entry;
            });
            return map;
        }

        function rebuildOverlayViewConfig() {
            ATTRIBUTE_VIEW_CONFIG = buildOverlayViews();
            return ATTRIBUTE_VIEW_CONFIG;
        }

        function overlayViewKeys() {
            return Object.keys(rebuildOverlayViewConfig());
        }

        function applyAttributeViewColorsToConfig() {
            rebuildOverlayViewConfig();
            if (typeof renderAttributeViewLegend === 'function') renderAttributeViewLegend();
        }

        function handleAttributeViewColorChange(event) {
            const input = event.target;
            if (!input || !input.classList || !input.classList.contains('attribute-view-color')) return;
            const key = input.dataset.viewKey;
            if (!key) return;
            attributeViewColors[key] = input.value;
            persistAttributeViewSettings();
            // applyAttributeViewOverlay() rebuilds the view config (picking up the new colour) and redraws the
            // scene overlay. Do NOT re-render the legend DOM here: the native <input type="color"> fires 'input'
            // continuously while dragging, and rebuilding the legend would destroy the very swatch being dragged
            // (the picker "vanishes"). The swatch already shows the chosen colour; the legend re-renders on the
            // next discrete panel sync (toggling a view, attribute change, etc.).
            applyAttributeViewOverlay();
        }

        function getDefaultAttributeViewSettings() {
            return {
                schema: 'rina-attribute-view-settings-v1',
                activeViews: [],
                labelScale: 1.25,
                ribbonThicknessScale: 1.20,
                ribbonOpacityScale: 0.85,
                processHaloScale: 1,
                colors: {}
            };
        }

        function sanitizeAttributeViewSettings(raw) {
            const defaults = getDefaultAttributeViewSettings();
            if (!raw || typeof raw !== 'object') return defaults;

            // Valid overlay keys = the currently-overlayable attribute ids (drops deleted/renamed/non-overlayable).
            const validKeys = new Set(overlayViewKeys());
            const activeViews = Array.isArray(raw.activeViews)
                ? raw.activeViews.filter(key => validKeys.has(key))
                : [];

            const colors = {};
            if (raw.colors && typeof raw.colors === 'object') {
                Object.entries(raw.colors).forEach(([key, value]) => {
                    if (!validKeys.has(key)) return;
                    const normalized = String(value || '').trim();
                    if (/^#[0-9a-fA-F]{6}$/.test(normalized)) colors[key] = normalized;
                });
            }

            function numberOrFallback(value, fallback, min, max) {
                const n = Number(value);
                if (!Number.isFinite(n)) return fallback;
                return Math.min(max, Math.max(min, n));
            }

            return {
                schema: defaults.schema,
                activeViews,
                labelScale: numberOrFallback(raw.labelScale, defaults.labelScale, 0.8, 1.8),
                ribbonThicknessScale: numberOrFallback(raw.ribbonThicknessScale, defaults.ribbonThicknessScale, 0.6, 2.2),
                ribbonOpacityScale: numberOrFallback(raw.ribbonOpacityScale, defaults.ribbonOpacityScale, 0.3, 1),
                processHaloScale: numberOrFallback(raw.processHaloScale, defaults.processHaloScale, 0.3, 5),
                colors
            };
        }

        function collectAttributeViewSettings() {
            return sanitizeAttributeViewSettings({
                activeViews: Array.from(activeAttributeViews || []),
                labelScale: attributeLabelScale,
                ribbonThicknessScale,
                ribbonOpacityScale,
                processHaloScale,
                colors: { ...attributeViewColors }
            });
        }

        function persistAttributeViewSettings() {
            try {
                safeLocalSet(ATTRIBUTE_VIEW_SETTINGS_STORAGE_KEY, JSON.stringify(collectAttributeViewSettings()));
            } catch (error) {
                console.warn('Could not save Attribute View settings:', error);
            }
        }

        function getStoredAttributeViewSettings() {
            try {
                const raw = localStorage.getItem(ATTRIBUTE_VIEW_SETTINGS_STORAGE_KEY);
                return sanitizeAttributeViewSettings(raw ? JSON.parse(raw) : null);
            } catch (error) {
                console.warn('Could not read Attribute View settings:', error);
                return getDefaultAttributeViewSettings();
            }
        }

        function applyAttributeViewSettings(settings, options = {}) {
            const { persist = true, applyOverlay = true } = options;
            const clean = sanitizeAttributeViewSettings(settings);

            activeAttributeViews.clear();
            clean.activeViews.forEach(key => activeAttributeViews.add(key));

            attributeLabelScale = clean.labelScale;
            ribbonThicknessScale = clean.ribbonThicknessScale;
            ribbonOpacityScale = clean.ribbonOpacityScale;
            processHaloScale = clean.processHaloScale;
            attributeViewColors = { ...clean.colors };

            if (attributeLabelSizeSlider) attributeLabelSizeSlider.value = String(Math.round(attributeLabelScale * 100));
            if (attributeLabelSizeValue) attributeLabelSizeValue.textContent = `${Math.round(attributeLabelScale * 100)}%`;

            if (ribbonThicknessSlider) ribbonThicknessSlider.value = String(Math.round(ribbonThicknessScale * 100));
            if (ribbonThicknessValue) ribbonThicknessValue.textContent = `${Math.round(ribbonThicknessScale * 100)}%`;

            if (ribbonOpacitySlider) ribbonOpacitySlider.value = String(Math.round(ribbonOpacityScale * 100));
            if (ribbonOpacityValue) ribbonOpacityValue.textContent = `${Math.round(ribbonOpacityScale * 100)}%`;

            if (processHaloSlider) processHaloSlider.value = String(Math.round(processHaloScale * 100));
            if (processHaloValue) processHaloValue.textContent = `${Math.round(processHaloScale * 100)}%`;

            applyAttributeViewColorsToConfig();
            updateAttributeViewPanel();
            updateAttributeViewButtonLabel();

            if (persist) persistAttributeViewSettings();
            if (applyOverlay) applyAttributeViewOverlay();
        }

        function clearAttributeOverlays() {
            if (!currentRenderState || !currentRenderState.attributeOverlayObjects) return;
            currentRenderState.attributeOverlayObjects.forEach(obj => {
                if (obj.parent) obj.parent.remove(obj);
                if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
                if (obj.material && obj.material.dispose) obj.material.dispose();
            });
            currentRenderState.attributeOverlayObjects = [];
            clearMachineOverlays();
        }

        // ---- Machine (Wire physicalNode) overlays — task T4 ----
        // Available EVERYWHERE (in & out of the Playground), unlike the Level link/process overlays
        // which are post-unbox only. Driven by the same Process-view checkboxes (Compute/Buffer/
        // Reliability), which read the machine's Total Compute / Buffer / Reliability attributes.
        function clearMachineOverlays() {
            if (!currentRenderState || !currentRenderState.machineOverlayObjects) return;
            currentRenderState.machineOverlayObjects.forEach(obj => {
                if (obj.parent) obj.parent.remove(obj);
                if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
                if (obj.material) {
                    if (obj.material.map && obj.material.map.dispose) obj.material.map.dispose();
                    if (obj.material.dispose) obj.material.dispose();
                }
            });
            currentRenderState.machineOverlayObjects = [];
        }

        function getMachineAttributesForOverlay(nodeId) {
            const data = baseTopology && baseTopology.attributes;
            return data && data.physicalNodes ? data.physicalNodes[nodeId] : null;
        }

        function createMachineAttributeOverlay(worldPos, viewKey, strength, ringIndex, rawValue, dim = 1) {
            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
            if (!cfg) return;
            const color = new THREE.Color(cfg.color);
            const colorString = `#${color.getHexString()}`;
            // Glow cube = machine analog of the process sphere-halo. Min size hugs the ~1-unit
            // machine cube; grows with the metric, with the growth range scaled by the Process halo
            // slider. Nested views stagger outward by ringIndex. `dim` fades it with the machine cube.
            const size = 1.5 + ringIndex * 0.5 + strength * (1.7 * processHaloScale);
            const glowMat = new THREE.MeshBasicMaterial({
                color: cfg.color,
                transparent: true,
                opacity: (0.22 + 0.42 * strength) * dim,
                wireframe: true,
                depthWrite: false,
                depthTest: false
            });
            const glow = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), glowMat);
            glow.position.copy(worldPos);
            glow.renderOrder = 990;
            glow.userData.attributeOverlay = true;
            scene.add(glow);
            currentRenderState.machineOverlayObjects.push(glow);

            // Badge: offset to the side of the cube and stacked per view so badges stay readable
            // and don't overlap the cube or each other.
            const labelValue = compactAttributeValue(rawValue);
            const label = createTextSprite(`${cfg.short} ${labelValue}`, colorString, 0.99 * dim, attributeLabelScale);
            label.position.copy(worldPos.clone().add(new THREE.Vector3(1.7, 0.5 + ringIndex * 0.85, 0)));
            label.renderOrder = 1001;
            scene.add(label);
            currentRenderState.machineOverlayObjects.push(label);
        }

        function applyMachineAttributeOverlays() {
            clearMachineOverlays();
            if (!currentRenderState || !baseTopology || !baseTopology.attributes) return;
            const plane1 = currentRenderState.plane1;
            if (!plane1 || !plane1.cubes) return;
            if (typeof wireHidden !== 'undefined' && wireHidden) return; // no machines visible
            // Machine NAME badges (Task F) — "Node N" by each Wire cube. Drawn here (overlay system) so they work
            // BEFORE the plane is locked; once locked the level scene draws them (with dim-relocation). Independent
            // of the attribute process views below.
            if (typeof isLevelBadgeOn === 'function' && isLevelBadgeOn('machineName')
                && (typeof physicalPlaneLocked === 'undefined' || !physicalPlaneLocked)) {
                const wireHex = (document.getElementById('colorPlane0') || {}).value || '#7c8da6';
                Object.keys(plane1.cubes).map(Number).forEach(id => {
                    const cube = plane1.cubes[id];
                    if (!cube || !cube.visible || (cube.material && cube.material.opacity < 0.02)) return;
                    const wp = new THREE.Vector3(); cube.getWorldPosition(wp);
                    const sprite = createTextSprite('Node ' + id, wireHex, 0.95 * (cube.material ? cube.material.opacity : 1), attributeLabelScale);
                    if (!sprite) return;
                    sprite.position.copy(wp.clone().add(new THREE.Vector3(0, 1.4, 0)));
                    sprite.renderOrder = 1001;
                    sprite.userData.attributeOverlay = true;
                    scene.add(sprite);
                    currentRenderState.machineOverlayObjects.push(sprite);
                });
            }
            // Machine attribute overlays are driven by the active PROCESS views (Compute/Buffer/Reliability).
            const machineViews = Array.from(activeAttributeViews)
                .filter(k => ATTRIBUTE_VIEW_CONFIG[k] && ATTRIBUTE_VIEW_CONFIG[k].kind === 'process');
            if (machineViews.length === 0) return;

            const ids = Object.keys(plane1.cubes).map(Number);
            const stats = {};
            machineViews.forEach(vk => {
                const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                const vals = [];
                ids.forEach(id => {
                    const v = findNumericAttribute(getMachineAttributesForOverlay(id), cfg.patterns, null);
                    if (Number.isFinite(v)) vals.push(v);
                });
                stats[vk] = { min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 1 };
            });

            ids.forEach(id => {
                const cube = plane1.cubes[id];
                if (!cube || !cube.visible) return;
                const dim = cube.material ? cube.material.opacity : 1;   // fade resource overlays with the machine cube (Dim Levels / slicing)
                if (dim < 0.02) return;
                const attrs = getMachineAttributesForOverlay(id);
                const worldPos = new THREE.Vector3();
                cube.getWorldPosition(worldPos);
                machineViews.forEach((vk, idx) => {
                    const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                    const attr = findAttributeByName(attrs, cfg.patterns);
                    const rawValue = attr ? attr.value : 'NaN';
                    const value = Number(rawValue);
                    const hasValue = Number.isFinite(value);
                    const s = stats[vk] || {};
                    const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max) : 0.18;
                    createMachineAttributeOverlay(worldPos, vk, strength, idx, hasValue ? value : 'NaN', dim);
                });
            });
        }

        function getLinkAttributesForOverlay(item) {
            if (!baseTopology || !baseTopology.attributes || !item || !item.object || !item.object.userData) return null;
            const meta = item.object.userData;
            const data = baseTopology.attributes;
            if (meta.inspectType === 'physicalLink') {
                const lk = (typeof physicalLaneAttrKey === 'function') ? physicalLaneAttrKey(meta.linkKey, meta.laneIndex) : meta.linkKey;
                return data.physicalLinks ? data.physicalLinks[lk] : null;
            }
            if (meta.inspectType === 'virtualLink') {
                const layer = meta.dataLayer;
                return data.virtualLinks && data.virtualLinks[layer] ? data.virtualLinks[layer][meta.linkKey] : null;
            }
            if (meta.inspectType === 'applicationLink') {
                return data.applicationLevel && data.applicationLevel.virtualLinks ? data.applicationLevel.virtualLinks[meta.linkKey] : null;
            }
            return null;
        }

        function getProcessAttributesForOverlay(mesh) {
            if (!baseTopology || !baseTopology.attributes || !mesh || !mesh.userData) return null;
            const meta = mesh.userData;
            if (meta.inspectType !== 'process') return null;
            const planeNumber = meta.dataLayer || 1;
            const data = baseTopology.attributes;
            return data.processes && data.processes[planeNumber] ? data.processes[planeNumber][meta.nodeId] : null;
        }

        function collectOverlayValues(viewKey) {
            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
            if (!cfg || !currentRenderState) return [];
            const values = [];

            if (cfg.kind === 'link' || cfg.kind === 'both') {
                const seen = new Set();
                Object.values(currentRenderState.linkVisuals || {}).forEach(list => {
                    (list || []).forEach(item => {
                        if (!item || !item.object || !item.object.visible) return;
                        if (item.object.userData && item.object.userData.inspectType === 'physicalLink') return; // Wire excluded from overlays (A7)
                        const id = item.object.uuid + ':' + viewKey;
                        if (seen.has(id)) return;
                        seen.add(id);
                        const attrs = getLinkAttributesForOverlay(item);
                        let value = findNumericAttribute(attrs, cfg.patterns, null);
                        if (!Number.isFinite(value) && cfg.deriveFromLoss) {
                            const loss = findNumericAttribute(attrs, ['loss'], null);
                            if (loss !== null) value = clamp01(1 - loss);
                        }
                        if (Number.isFinite(value)) values.push(value);
                    });
                });
            }

            if (cfg.kind === 'process' || cfg.kind === 'both') {
                Object.values(currentRenderState.processVisuals || {}).forEach(planeMap => {
                    Object.values(planeMap || {}).forEach(entry => {
                        (entry.meshes || []).forEach(mesh => {
                            if (!mesh || !mesh.visible || !mesh.userData || mesh.userData.splitPart) return;
                            const attrs = getProcessAttributesForOverlay(mesh);
                            const value = findNumericAttribute(attrs, cfg.patterns, null);
                            if (Number.isFinite(value)) values.push(value);
                        });
                    });
                });
            }

            return values;
        }

        function normalizeOverlayValue(value, min, max, invert = false) {
            if (!Number.isFinite(value)) return 0.5;
            if (!Number.isFinite(min) || !Number.isFinite(max) || Math.abs(max - min) < 1e-12) return 0.65;
            let t = clamp01((value - min) / (max - min));
            return invert ? 1 - t : t;
        }

        function compactAttributeValue(value) {
            if (isUnassignedAttributeValue(value)) return 'NaN';
            const num = Number(value);
            if (!Number.isFinite(num)) return 'NaN';
            if (Math.abs(num) >= 100) return String(Math.round(num));
            if (Math.abs(num) >= 10) return num.toFixed(1).replace(/\.0$/, '');
            if (Math.abs(num) >= 1) return num.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
            if (Math.abs(num) >= 0.001) return num.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
            return num.toExponential(1);
        }

        function getLocalGeometryPoints(object) {
            const points = [];
            if (!object || !object.geometry || !object.geometry.attributes || !object.geometry.attributes.position) return points;
            const arr = object.geometry.attributes.position.array || [];
            for (let i = 0; i < arr.length; i += 3) {
                points.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
            }
            return points;
        }

        function getPointAtPolylineFraction(points, fraction) {
            if (!points || points.length === 0) return new THREE.Vector3();
            if (points.length === 1) return points[0].clone();

            const segments = [];
            let total = 0;
            for (let i = 0; i < points.length - 1; i++) {
                const length = points[i].distanceTo(points[i + 1]);
                segments.push(length);
                total += length;
            }
            if (total < 0.001) return points[Math.floor(points.length / 2)].clone();

            const target = clamp01(fraction) * total;
            let walked = 0;
            for (let i = 0; i < segments.length; i++) {
                const next = walked + segments[i];
                if (target <= next || i === segments.length - 1) {
                    const localT = segments[i] > 0 ? (target - walked) / segments[i] : 0;
                    return new THREE.Vector3().lerpVectors(points[i], points[i + 1], clamp01(localT));
                }
                walked = next;
            }
            return points[points.length - 1].clone();
        }

        function getPolylineTangentAtMid(points) {
            if (!points || points.length < 2) return new THREE.Vector3(1, 0, 0);
            const a = getPointAtPolylineFraction(points, 0.45);
            const b = getPointAtPolylineFraction(points, 0.55);
            const dir = new THREE.Vector3().subVectors(b, a);
            dir.y = 0;
            if (dir.length() < 0.001) dir.set(1, 0, 0);
            return dir.normalize();
        }

        function getRibbonOffsetVector(points, cfg, laneIndex) {
            const dir = getPolylineTangentAtMid(points);
            const side = new THREE.Vector3(-dir.z, 0, dir.x).normalize();

            // Different colored ribbons occupy distinct midpoint lanes.
            const sideLane = {
                bandwidth: -0.34,
                latency: 0.00,
                error: 0.34,
                linkReliability: -0.62
            };
            const yLane = {
                bandwidth: 0.18,
                latency: 0.31,
                error: 0.44,
                linkReliability: 0.57
            };

            const sideAmount = sideLane[cfg.key] !== undefined ? sideLane[cfg.key] : ((laneIndex - 1) * 0.26);
            const yAmount = yLane[cfg.key] !== undefined ? yLane[cfg.key] : (0.18 + laneIndex * 0.13);
            return side.multiplyScalar(sideAmount).add(new THREE.Vector3(0, yAmount, 0));
        }

        function getMidpointRibbonPoints(points, cfg, laneIndex, strength) {
            const center = getPointAtPolylineFraction(points, 0.5);
            const dir = getPolylineTangentAtMid(points);
            const offset = getRibbonOffsetVector(points, cfg, laneIndex);
            const halfLength = 0.72 + 0.38 * strength;

            return {
                start: center.clone().add(offset).add(dir.clone().multiplyScalar(-halfLength)),
                end: center.clone().add(offset).add(dir.clone().multiplyScalar(halfLength)),
                center: center.clone().add(offset)
            };
        }

        function createTextSprite(text, colorHex, opacity = 0.98, scaleMultiplier = attributeLabelScale) {
            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 160;
            const ctx = canvas.getContext('2d');

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.font = '900 52px Inter, Arial, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';

            const x = canvas.width / 2;
            const y = canvas.height / 2;
            const metrics = ctx.measureText(text);
            const w = Math.min(canvas.width - 24, metrics.width + 72);
            const h = 84;
            const r = 30;
            const left = x - w / 2;
            const top = y - h / 2;

            ctx.fillStyle = 'rgba(5,10,21,0.92)';
            ctx.strokeStyle = colorHex;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.moveTo(left + r, top);
            ctx.lineTo(left + w - r, top);
            ctx.quadraticCurveTo(left + w, top, left + w, top + r);
            ctx.lineTo(left + w, top + h - r);
            ctx.quadraticCurveTo(left + w, top + h, left + w - r, top + h);
            ctx.lineTo(left + r, top + h);
            ctx.quadraticCurveTo(left, top + h, left, top + h - r);
            ctx.lineTo(left, top + r);
            ctx.quadraticCurveTo(left, top, left + r, top);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.shadowColor = 'rgba(0,0,0,0.70)';
            ctx.shadowBlur = 10;
            ctx.fillText(text, x, y + 2);

            const texture = new THREE.CanvasTexture(canvas);
            texture.needsUpdate = true;
            const material = new THREE.SpriteMaterial({
                map: texture,
                transparent: true,
                opacity,
                depthWrite: false,
                depthTest: false
            });
            const sprite = new THREE.Sprite(material);
            const s = Math.max(0.5, Number(scaleMultiplier) || 1);
            sprite.scale.set(4.8 * s, 1.55 * s, 1);
            sprite.userData.attributeOverlay = true;
            return sprite;
        }

        function createRibbonSprite(colorHex, strength = 0.7, scaleMultiplier = 1) {
            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 96;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            const alpha = (0.60 + 0.34 * clamp01(strength)) * ribbonOpacityScale;
            const w = 430;
            const h = (34 + 20 * clamp01(strength)) * ribbonThicknessScale;
            const x = (canvas.width - w) / 2;
            const y = (canvas.height - h) / 2;
            const r = h / 2;

            ctx.shadowColor = colorHex;
            ctx.shadowBlur = 18 + 16 * clamp01(strength);
            ctx.fillStyle = colorHex;
            ctx.globalAlpha = alpha;

            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.quadraticCurveTo(x + w, y, x + w, y + r);
            ctx.lineTo(x + w, y + h - r);
            ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
            ctx.lineTo(x + r, y + h);
            ctx.quadraticCurveTo(x, y + h, x, y + h - r);
            ctx.lineTo(x, y + r);
            ctx.quadraticCurveTo(x, y, x + r, y);
            ctx.closePath();
            ctx.fill();

            ctx.globalAlpha = 1;
            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255,255,255,0.72)';
            ctx.lineWidth = 3;
            ctx.stroke();

            const texture = new THREE.CanvasTexture(canvas);
            texture.needsUpdate = true;
            const material = new THREE.SpriteMaterial({
                map: texture,
                transparent: true,
                opacity: Math.min(1, 0.98 * ribbonOpacityScale),
                depthWrite: false,
                depthTest: false
            });

            const sprite = new THREE.Sprite(material);
            const s = Math.max(0.5, Number(scaleMultiplier) || 1);
            sprite.scale.set((2.4 + 2.4 * clamp01(strength)) * s, (0.34 + 0.34 * clamp01(strength)) * s * ribbonThicknessScale, 1);
            sprite.renderOrder = 998;
            sprite.userData.attributeOverlay = true;
            return sprite;
        }

        function getCameraRightVector() {
            const right = new THREE.Vector3(1, 0, 0);
            if (camera && camera.matrixWorld) {
                right.setFromMatrixColumn(camera.matrixWorld, 0);
                right.y = 0;
                if (right.length() < 0.001) right.set(1, 0, 0);
                right.normalize();
            }
            return right;
        }

        function getLabelLaneOffset(viewKey, laneIndex, isProcess = false) {
            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey] || {};
            const lane = Number.isFinite(cfg.labelLane) ? cfg.labelLane : laneIndex;
            const right = getCameraRightVector();
            if (isProcess) {
                const horizontal = right.multiplyScalar(lane * 1.18);
                return horizontal.add(new THREE.Vector3(0, 0.96 + Math.abs(lane) * 0.16, 0));
            }
            const horizontal = right.multiplyScalar(lane * 1.35);
            return horizontal.add(new THREE.Vector3(0, 0.86 + Math.abs(lane) * 0.18, 0));
        }

        function createLinkAttributeOverlay(item, viewKey, strength, laneIndex, rawValue = null, dimFactor = 1) {
            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
            if (!item || !item.object || !item.object.geometry || !cfg) return;

            cfg.key = viewKey;
            const localPoints = getLocalGeometryPoints(item.object);
            if (localPoints.length < 2) return;

            // Use world midpoint and billboard sprites so ribbons remain visible from any camera angle.
            const worldPoints = localPoints.map(p => item.object.localToWorld(p.clone()));
            const center = getPointAtPolylineFraction(worldPoints, 0.5);
            const tangent = getPolylineTangentAtMid(worldPoints);
            const side = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();

            const lane = Number.isFinite(cfg.ribbonLane) ? cfg.ribbonLane : (laneIndex - 1);
            const ribbonPos = center.clone()
                .add(side.multiplyScalar(lane * 0.55))
                .add(new THREE.Vector3(0, 0.30 + Math.abs(lane) * 0.12, 0));

            const color = new THREE.Color(cfg.color);
            const colorString = `#${color.getHexString()}`;

            const ribbon = createRibbonSprite(colorString, strength, Math.max(0.92, attributeLabelScale * 0.72));
            ribbon.position.copy(ribbonPos);
            if (ribbon.material && dimFactor < 1) ribbon.material.opacity *= dimFactor;   // dim with the band
            scene.add(ribbon);
            currentRenderState.attributeOverlayObjects.push(ribbon);

            // A small bead makes the midpoint position unmistakable.
            const beadMaterial = new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity: Math.min(1, 0.96 * ribbonOpacityScale) * dimFactor,
                depthWrite: false,
                depthTest: false
            });
            const bead = new THREE.Mesh(new THREE.SphereGeometry((0.105 + 0.08 * strength) * ribbonThicknessScale, 18, 12), beadMaterial);
            bead.position.copy(ribbonPos);
            bead.renderOrder = 1000;
            bead.userData.attributeOverlay = true;
            scene.add(bead);
            currentRenderState.attributeOverlayObjects.push(bead);

            const labelValue = compactAttributeValue(rawValue);
            const label = createTextSprite(`${cfg.short} ${labelValue}`, colorString, 0.99 * dimFactor);
            label.position.copy(ribbonPos.clone().add(getLabelLaneOffset(viewKey, laneIndex, false)));
            label.renderOrder = 1001;
            scene.add(label);
            currentRenderState.attributeOverlayObjects.push(label);
        }

        function createProcessAttributeOverlay(mesh, viewKey, strength, ringIndex, rawValue = null, dimFactor = 1) {
            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
            if (!mesh || !cfg) return;
            // Min radius (strength 0 = the least value for this category) hugs the process sphere
            // (r≈0.3) and never goes below it; larger values grow relative to that, with the
            // growth range scaled by the user's Process halo slider (task: handle very varied data).
            const radius = 0.36 + ringIndex * 0.075 + strength * (0.55 * processHaloScale);
            const material = new THREE.MeshBasicMaterial({
                color: cfg.color,
                transparent: true,
                opacity: (0.24 + 0.40 * strength) * dimFactor,
                wireframe: true,
                depthWrite: false,
                depthTest: false
            });
            const halo = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12), material);
            const worldPos = new THREE.Vector3();
            mesh.getWorldPosition(worldPos);
            halo.position.copy(worldPos);
            halo.renderOrder = 990;
            halo.userData.attributeOverlay = true;
            scene.add(halo);
            currentRenderState.attributeOverlayObjects.push(halo);

            const color = new THREE.Color(cfg.color);
            const labelValue = compactAttributeValue(rawValue);
            const label = createTextSprite(`${cfg.short} ${labelValue}`, `#${color.getHexString()}`, 0.98 * dimFactor, attributeLabelScale * 0.94);
            label.position.copy(worldPos.clone().add(getLabelLaneOffset(viewKey, ringIndex, true)));
            label.renderOrder = 1000;
            scene.add(label);
            currentRenderState.attributeOverlayObjects.push(label);
        }

        // ---- Wire physical-link overlays — task T5 (Playground ONLY) ----
        // Outside the playground the Wire stays overlay-free (A7: SLA/overlays are Level-only). Inside
        // the playground we draw ribbons + badges for physical links via the same
        // createLinkAttributeOverlay used for virtual links, driven by the Link-view checkboxes, so
        // the user can see the values they're assigning. These go into attributeOverlayObjects
        // (cleared each refresh) just like virtual-link overlays.
        function applyWireLinkOverlays() {
            // Task J: draw Wire physical-link ribbons in the Playground AND before unboxing (collapsed/partial).
            // Skip only in the fully-unboxed non-playground view, where the Level link overlays take over and the
            // Wire stays overlay-free (A7).
            const fullyUnboxed = (typeof currentUnboxProgress !== 'undefined' && currentUnboxProgress >= 0.999);
            const inPlayground = (typeof playgroundOpen !== 'undefined' && playgroundOpen);
            if (!inPlayground && fullyUnboxed) return;
            if (!currentRenderState || !baseTopology || !baseTopology.attributes) return;
            if (typeof wireHidden !== 'undefined' && wireHidden) return;
            const linkViews = Array.from(activeAttributeViews)
                .filter(k => ATTRIBUTE_VIEW_CONFIG[k] && ['link', 'both'].includes(ATTRIBUTE_VIEW_CONFIG[k].kind));
            if (linkViews.length === 0) return;

            const seen = new Set();
            const items = [];
            Object.values(currentRenderState.linkVisuals || {}).forEach(list => {
                (list || []).forEach(item => {
                    if (!item || !item.object || !item.object.visible) return;
                    if (!(item.object.userData && item.object.userData.inspectType === 'physicalLink')) return;
                    if (seen.has(item.object.uuid)) return;
                    seen.add(item.object.uuid);
                    items.push(item);
                });
            });
            if (items.length === 0) return;

            const stats = {};
            linkViews.forEach(vk => {
                const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                const vals = [];
                items.forEach(it => {
                    const attrs = getLinkAttributesForOverlay(it);
                    let v = findNumericAttribute(attrs, cfg.patterns, null);
                    if (!Number.isFinite(v) && cfg.deriveFromLoss) {
                        const loss = findNumericAttribute(attrs, ['loss'], null);
                        if (loss !== null) v = clamp01(1 - loss);
                    }
                    if (Number.isFinite(v)) vals.push(v);
                });
                stats[vk] = { min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 1 };
            });

            items.forEach(item => {
                const attrs = getLinkAttributesForOverlay(item);
                linkViews.forEach((vk, idx) => {
                    const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                    const attr = findAttributeByName(attrs, cfg.patterns);
                    let rawValue = attr ? attr.value : 'NaN';
                    let value = Number(rawValue);
                    if (!Number.isFinite(value) && cfg.deriveFromLoss) {
                        const loss = findNumericAttribute(attrs, ['loss'], null);
                        if (loss !== null) { value = clamp01(1 - loss); rawValue = value; }
                    }
                    const hasValue = Number.isFinite(value);
                    const s = stats[vk] || {};
                    const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max) : 0.18;
                    createLinkAttributeOverlay(item, vk, strength, idx, hasValue ? value : 'NaN');
                });
            });
        }

        // ---- R4 — Attribute-View ribbons + SLA badges on LEVEL-MODEL links (unboxed closed view only) ----
        // The Recursive Level Model links live in `levelModelGroup`, not in `currentRenderState.linkVisuals`, so the
        // legacy link-overlay/SLA passes never touch them. This draws ribbons/labels + SLA pass-fail badges on each
        // level link using its REALIZATION-COMPOSED attributes (R3 deriveLevelLayerAttributes — built from the exact
        // physical cables that realize THAT route), so every route's overlay/SLA reflects its own underlying cables.
        // Gated to the fully-unboxed closed view (never the playground, never mid-unbox).
        function applyLevelLinkOverlays() {
            if (typeof levelUnboxViewActive !== 'function' || !levelUnboxViewActive()) return;
            if (currentUnboxProgress < 0.999) return;
            if (typeof levelModelGroup === 'undefined' || !levelModelGroup) return;
            if (!currentRenderState || !baseTopology || !baseTopology.attributes) return;
            if (typeof deriveLevelLayerAttributes !== 'function' || typeof getLevelModel !== 'function') return;

            const linkViews = Array.from(activeAttributeViews).filter(k => ATTRIBUTE_VIEW_CONFIG[k] && ['link', 'both'].includes(ATTRIBUTE_VIEW_CONFIG[k].kind));
            const slaActive = (typeof activeSlaCategories !== 'undefined') && activeSlaCategories && activeSlaCategories.size > 0;
            if (linkViews.length === 0 && !slaActive) return;

            const lm = getLevelModel();
            // One overlay per LAYER (dedupe lanes that share a layer id), each with its realization-composed attrs.
            const seenLayer = new Set();
            const entries = [];
            levelModelGroup.traverse(o => {
                if (!o.userData || o.userData.inspectType !== 'levelLink' || !o.visible) return;
                const lid = o.userData.levelLayerId;
                if (seenLayer.has(lid)) return;
                seenLayer.add(lid);
                const layer = lm && lm.layers[lid];
                if (!layer) return;
                entries.push({ object: o, layer, attrs: deriveLevelLayerAttributes(layer) });
            });
            if (!entries.length) return;

            // Ribbon normalization stats over the level-link values (independent of the legacy stats).
            const stats = {};
            linkViews.forEach(vk => {
                const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                const vals = [];
                entries.forEach(e => {
                    let v = findNumericAttribute(e.attrs, cfg.patterns, null);
                    if (!Number.isFinite(v) && cfg.deriveFromLoss) { const loss = findNumericAttribute(e.attrs, ['loss'], null); if (loss !== null) v = clamp01(1 - loss); }
                    if (Number.isFinite(v)) vals.push(v);
                });
                stats[vk] = { min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 1 };
            });

            // Ribbons + labels — dim with the link's band (Task F follow-up).
            const dimOf = (band) => (typeof levelOverlayDimFactor === 'function') ? levelOverlayDimFactor(band) : 1;
            const sliceDim = (id) => (typeof sliceOverlayDimFor === 'function') ? sliceOverlayDimFor('layer', id) : 1;
            entries.forEach(e => {
                const dim = dimOf(e.layer.band || 1) * sliceDim(e.layer.id);   // also fade non-slice overlays with Dim others
                linkViews.forEach((vk, idx) => {
                    const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                    const attr = findAttributeByName(e.attrs, cfg.patterns);
                    let rawValue = attr ? attr.value : 'NaN';
                    let value = Number(rawValue);
                    if (!Number.isFinite(value) && cfg.deriveFromLoss) { const loss = findNumericAttribute(e.attrs, ['loss'], null); if (loss !== null) { value = clamp01(1 - loss); rawValue = value; } }
                    const hasValue = Number.isFinite(value);
                    const s = stats[vk] || {};
                    const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max) : 0.18;
                    createLinkAttributeOverlay({ object: e.object }, vk, strength, idx, hasValue ? value : 'NaN', dim);
                });
            });

            // SLA badges (one stack per level link), evaluated against the realization-composed attrs.
            if (slaActive && typeof evaluateLinkCategories === 'function') {
                const scale = Math.max(0.6, attributeLabelScale);
                const spriteH = 1.55 * scale;
                const baseY = linkViews.length ? (2.0 + spriteH) : 1.3;
                const step = spriteH * 0.82;
                const colors = (typeof slaStateColors !== 'undefined') ? slaStateColors : { pass: '#3ad29f', fail: '#ff6b6b', none: '#9aa7b5' };
                entries.forEach(e => {
                    const ref = e.object.userData.slaRef || ('lm_' + e.layer.id);
                    const results = evaluateLinkCategories(e.attrs, ref).filter(r => activeSlaCategories.has(r.catId));
                    if (!results.length) return;
                    const localPoints = getLocalGeometryPoints(e.object);
                    if (localPoints.length < 2) return;
                    const worldPoints = localPoints.map(p => e.object.localToWorld(p.clone()));
                    const center = getPointAtPolylineFraction(worldPoints, 0.5);
                    results.forEach((res, i) => {
                        const verdict = res.pass === null ? '' : (res.pass ? ' ✓' : ' ✗');
                        const color = res.pass === null ? colors.none : (res.pass ? colors.pass : colors.fail);
                        const sprite = createTextSprite(`${res.name}: ${res.achievedBand}${verdict}`, color, 0.98 * dimOf(e.layer.band || 1) * sliceDim(e.layer.id), scale);
                        sprite.position.copy(center).add(new THREE.Vector3(0, baseY + i * step, 0));
                        sprite.renderOrder = 1002;
                        sprite.userData.attributeOverlay = true;
                        scene.add(sprite);
                        currentRenderState.attributeOverlayObjects.push(sprite);
                    });
                });
            }
        }

        // R4+ — process-view halos/labels on the LEVEL-MODEL split processes (and bridges), each from its OWN
        // per-process attributes (compute/buffer/reliability). Gated to the fully-unboxed closed view, same as the
        // level-link overlays. The k split processes on a machine are independent, so each shows its own values.
        function applyLevelProcessOverlays() {
            if (typeof levelUnboxViewActive !== 'function' || !levelUnboxViewActive()) return;
            if (currentUnboxProgress < 0.999) return;
            if (typeof levelModelGroup === 'undefined' || !levelModelGroup) return;
            if (!currentRenderState || typeof getLevelModel !== 'function') return;
            const processViews = Array.from(activeAttributeViews).filter(k => ATTRIBUTE_VIEW_CONFIG[k] && ['process', 'both'].includes(ATTRIBUTE_VIEW_CONFIG[k].kind));
            if (processViews.length === 0) return;
            const lm = getLevelModel();
            if (typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);

            const entries = [];
            const seen = new Set();
            levelModelGroup.traverse(o => {
                if (!o.userData || o.userData.inspectType !== 'levelProcess' || !o.visible) return;
                const id = o.userData.levelProcId;
                if (seen.has(o.uuid)) return; seen.add(o.uuid);
                const host = (lm.bridges && lm.bridges[id]) || (lm.processes && lm.processes[id]);
                if (!host || !host.attributes) return;
                entries.push({ mesh: o, attrs: host.attributes });
            });
            if (!entries.length) return;

            const stats = {};
            processViews.forEach(vk => {
                const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                const vals = [];
                entries.forEach(e => { const v = findNumericAttribute(e.attrs, cfg.patterns, null); if (Number.isFinite(v)) vals.push(v); });
                stats[vk] = { min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 1 };
            });

            const dimOfP = (band) => (typeof levelOverlayDimFactor === 'function') ? levelOverlayDimFactor(band) : 1;
            const sliceDimP = (id) => (typeof sliceOverlayDimFor === 'function') ? sliceOverlayDimFor('proc', id) : 1;
            entries.forEach(e => {
                const dim = dimOfP((e.mesh.userData && e.mesh.userData.lmBand) || 1) * sliceDimP(e.mesh.userData && e.mesh.userData.levelProcId);   // dim with band + Dim others
                processViews.forEach((vk, idx) => {
                    const cfg = ATTRIBUTE_VIEW_CONFIG[vk];
                    const attr = findAttributeByName(e.attrs, cfg.patterns);
                    const rawValue = attr ? attr.value : 'NaN';
                    const value = Number(rawValue);
                    const hasValue = Number.isFinite(value);
                    const s = stats[vk] || {};
                    const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max) : 0.18;
                    createProcessAttributeOverlay(e.mesh, vk, strength, idx, hasValue ? value : 'NaN', dim);
                });
            });
        }

        function applyAttributeViewOverlay() {
            // Keep the generated view set current (custom/deleted attributes reflect immediately).
            rebuildOverlayViewConfig();
            clearAttributeOverlays();
            // Machine overlays render in BOTH the playground and the unboxed view (task T4), so they
            // run before the post-unbox gate below (which governs the Level link/process overlays).
            applyMachineAttributeOverlays();
            // Wire physical-link overlays render only in the playground (task T5).
            applyWireLinkOverlays();
            // Level-model link overlays + SLA badges (R4) and per-process halos render only in the unboxed view.
            applyLevelLinkOverlays();
            applyLevelProcessOverlays();
            if (!currentRenderState || !baseTopology || !baseTopology.attributes) return;
            if (currentUnboxProgress < 0.999) return;
            const slaActive = (typeof activeSlaCategories !== 'undefined') && activeSlaCategories && activeSlaCategories.size > 0;
            if (activeAttributeViews.size === 0 && !slaActive) return;

            const stats = {};
            Array.from(activeAttributeViews).forEach(viewKey => {
                const values = collectOverlayValues(viewKey);
                stats[viewKey] = {
                    min: values.length ? Math.min(...values) : 0,
                    max: values.length ? Math.max(...values) : 1
                };
            });

            const selected = Array.from(activeAttributeViews);
            const linkViews = selected.filter(k => ['link', 'both'].includes(ATTRIBUTE_VIEW_CONFIG[k].kind));
            const processViews = selected.filter(k => ['process', 'both'].includes(ATTRIBUTE_VIEW_CONFIG[k].kind));

            const seenLinks = new Set();
            Object.values(currentRenderState.linkVisuals || {}).forEach(list => {
                (list || []).forEach(item => {
                    if (!item || !item.object || !item.object.visible) return;
                    if (item.object.userData && item.object.userData.inspectType === 'physicalLink') return; // Wire excluded from overlays (A7)
                    const unique = item.object.uuid;
                    if (seenLinks.has(unique)) return;
                    seenLinks.add(unique);
                    const attrs = getLinkAttributesForOverlay(item);
                    linkViews.forEach((viewKey, idx) => {
                        const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
                        const attr = findAttributeByName(attrs, cfg.patterns);
                        let rawValue = attr ? attr.value : 'NaN';
                        let value = Number(rawValue);
                        if (!Number.isFinite(value) && cfg.deriveFromLoss) {
                            const loss = findNumericAttribute(attrs, ['loss'], null);
                            if (loss !== null) { value = clamp01(1 - loss); rawValue = value; }
                        }
                        const hasValue = Number.isFinite(value);
                        const s = stats[viewKey] || {};
                        const invert = viewKey === 'latency' ? false : false;
                        const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max, invert) : 0.18;
                        createLinkAttributeOverlay(item, viewKey, strength, idx, hasValue ? value : 'NaN');
                    });
                });
            });

            Object.values(currentRenderState.processVisuals || {}).forEach(planeMap => {
                Object.values(planeMap || {}).forEach(entry => {
                    (entry.meshes || []).forEach(mesh => {
                        if (!mesh || !mesh.visible || !mesh.userData || mesh.userData.splitPart) return;
                        const attrs = getProcessAttributesForOverlay(mesh);
                        processViews.forEach((viewKey, idx) => {
                            const cfg = ATTRIBUTE_VIEW_CONFIG[viewKey];
                            const attr = findAttributeByName(attrs, cfg.patterns);
                            const rawValue = attr ? attr.value : 'NaN';
                            const value = Number(rawValue);
                            const hasValue = Number.isFinite(value);
                            const s = stats[viewKey] || {};
                            const strength = hasValue ? normalizeOverlayValue(value, s.min, s.max) : 0.18;
                            createProcessAttributeOverlay(mesh, viewKey, strength, idx, hasValue ? value : 'NaN');
                        });
                    });
                });
            });

            if (typeof renderSlaBadges === 'function') renderSlaBadges();
        }

        // Build one checkbox per overlayable attribute, grouped by kind, into the dynamic Link/Process containers.
        // The badge checkboxes (link name / ×count / machine name) live in separate static containers (kept).
        function renderAttributeViewChecks() {
            const linkBox = document.getElementById('linkViewChecks');
            const procBox = document.getElementById('processViewChecks');
            if (!linkBox && !procBox) return;
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const cfg = ATTRIBUTE_VIEW_CONFIG;
            const mk = (entries) => entries.map(e => {
                const unit = e.unit ? ` (${esc(e.unit)})` : '';
                return `<label title="${esc(e.label)}${unit}"><input type="checkbox" class="attribute-view-check" value="${esc(e.key)}" ${activeAttributeViews.has(e.key) ? 'checked' : ''}> ${esc(e.label)}</label>`;
            }).join('');
            const links = Object.values(cfg).filter(e => e.kind === 'link');
            const procs = Object.values(cfg).filter(e => e.kind === 'process');
            if (linkBox) linkBox.innerHTML = mk(links) || '<span class="attribute-view-hint">No link attributes.</span>';
            if (procBox) procBox.innerHTML = mk(procs) || '<span class="attribute-view-hint">No process attributes.</span>';
        }

        // Build the legend from the ACTIVE overlay views (swatch + short label + ribbon/halo + unit), then always
        // the SLA pass/fail/none state swatches. View swatches use the panel's delegated 'input' listener; the SLA
        // swatches are re-bound here (they're regenerated each render).
        function renderAttributeViewLegend() {
            const box = document.getElementById('attributeViewLegend');
            if (!box) return;
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const cfg = ATTRIBUTE_VIEW_CONFIG;
            const active = Array.from(activeAttributeViews).map(k => cfg[k]).filter(Boolean);
            const viewSwatches = active.map(e => {
                const tag = e.kind === 'link' ? 'ribbon' : 'halo';
                const unit = e.unit ? ` <span class="legend-unit">(${esc(e.unit)})</span>` : '';
                return `<span><input type="color" class="attribute-view-color legend-swatch" data-view-key="${esc(e.key)}" value="${esc(e.colorHex)}" title="${esc(e.label)} color"> ${esc(e.short)} ${tag}${unit}</span>`;
            }).join('');
            const sc = (typeof slaStateColors !== 'undefined' && slaStateColors) ? slaStateColors : { pass: '#34d399', fail: '#fb7185', none: '#7dd3fc' };
            const slaSwatches =
                `<span><input type="color" class="legend-swatch sla-state-color" data-state="pass" value="${esc(sc.pass)}" title="SLA pass color">SLA pass</span>` +
                `<span><input type="color" class="legend-swatch sla-state-color" data-state="fail" value="${esc(sc.fail)}" title="SLA fail color">SLA fail</span>` +
                `<span><input type="color" class="legend-swatch sla-state-color" data-state="none" value="${esc(sc.none)}" title="SLA no-target color">SLA no target</span>`;
            box.innerHTML = (viewSwatches || '<span class="attribute-view-hint">Enable an overlay to see its legend.</span>') + slaSwatches;
            box.querySelectorAll('.sla-state-color').forEach(inp => {
                if (typeof handleSlaColorChange === 'function') inp.addEventListener('input', handleSlaColorChange);
            });
        }

        // Called after ANY attribute-definition change (add/edit/delete/restore/reset/import — via
        // refreshAttributeDependentUI). Regenerate the panel + legend (drops/adds options, sanitizes the active set,
        // re-gates SLA) AND redraw the scene overlay so a deleted attribute's overlay disappears immediately.
        function refreshOverlayPanel() {
            updateAttributeViewPanel();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }

        function updateAttributeViewPanel() {
            if (!attributeViewPanel) return;
            // Rebuild the generated view set, drop any stale active selections, then regenerate the dynamic
            // Link/Process checkboxes + legend so the panel always matches the current attribute definitions.
            rebuildOverlayViewConfig();
            const valid = new Set(Object.keys(ATTRIBUTE_VIEW_CONFIG));
            Array.from(activeAttributeViews).forEach(k => { if (!valid.has(k)) activeAttributeViews.delete(k); });
            renderAttributeViewChecks();
            renderAttributeViewLegend();
            // Re-gate the SLA section (unbox-only) whenever the panel syncs (incl. on unbox-progress changes).
            if (typeof renderSlaCategoryChecks === 'function') renderSlaCategoryChecks();
        }

        function isAttributeViewReady() {
            // Task J: Overlays are available whenever a topology is rendered — Link + Process views work on the Wire
            // (machines + physical links) BEFORE unboxing. SLA overlays stay unbox-only (gated via isSlaOverlayReady).
            return !!currentRenderState;
        }

        // SLA overlays/badges apply ONLY in the fully-unboxed closed level view (they classify Level flows, not the
        // Wire). The SLA section of the Overlays panel is disabled until this is true.
        function isSlaOverlayReady() {
            const levelReady = (typeof levelUnboxViewActive === 'function') && levelUnboxViewActive();
            return !!(currentRenderState && (recursiveOverlaysBuilt || levelReady) && currentUnboxProgress >= 0.999);
        }

        function updateAttributeViewButtonLabel() {
            // The Overlays panel is a viz-group with NO toggle button (attributeViewBtn is null). Still keep the
            // panel in sync — incl. re-gating the SLA section on unbox-progress changes — so don't early-return here.
            if (attributeViewBtn) {
                const ready = isAttributeViewReady();
                if (!ready) {
                    attributeViewPanelOpen = false;
                    clearAttributeOverlays();
                }
                attributeViewBtn.disabled = !ready;
                attributeViewBtn.setAttribute('aria-disabled', attributeViewBtn.disabled ? 'true' : 'false');
                attributeViewBtn.textContent = activeAttributeViews.size > 0 ? `Overlays (${activeAttributeViews.size})` : 'Overlays';
                attributeViewBtn.title = ready ? 'Show/hide attribute & SLA overlays' : 'Render a topology first';
                attributeViewBtn.classList.toggle('attribute-view-active', ready && (attributeViewPanelOpen || activeAttributeViews.size > 0));
            }
            updateAttributeViewPanel();
        }

        function toggleAttributeViewPanel() {
            if (!isAttributeViewReady()) {
                setStatus('Finish unboxing first, then enable Attribute View.', false);
                updateAttributeViewButtonLabel();
                return;
            }

            attributeViewPanelOpen = !attributeViewPanelOpen;
            updateAttributeViewButtonLabel();
            applyAttributeViewOverlay();
        }

        function updateAttributeLabelSizeFromSlider() {
            if (!attributeLabelSizeSlider) return;
            const raw = Number(attributeLabelSizeSlider.value);
            attributeLabelScale = Number.isFinite(raw) ? raw / 100 : 1.25;
            if (attributeLabelSizeValue) attributeLabelSizeValue.textContent = `${Math.round(attributeLabelScale * 100)}%`;
            persistAttributeViewSettings();
            applyAttributeViewOverlay();
            // The level-scene name badges (machine / level / link / ×count) are sized at creation, so re-render the
            // level scene to resize them with the slider (Task F: badges controlled by Label size).
            if (typeof renderLevelModelScene === 'function' && typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked) renderLevelModelScene();
        }

        function updateRibbonThicknessFromSlider() {
            if (!ribbonThicknessSlider) return;
            const raw = Number(ribbonThicknessSlider.value);
            ribbonThicknessScale = Number.isFinite(raw) ? raw / 100 : 1.2;
            if (ribbonThicknessValue) ribbonThicknessValue.textContent = `${Math.round(ribbonThicknessScale * 100)}%`;
            persistAttributeViewSettings();
            applyAttributeViewOverlay();
        }

        function updateRibbonOpacityFromSlider() {
            if (!ribbonOpacitySlider) return;
            const raw = Number(ribbonOpacitySlider.value);
            ribbonOpacityScale = Number.isFinite(raw) ? raw / 100 : 0.85;
            if (ribbonOpacityValue) ribbonOpacityValue.textContent = `${Math.round(ribbonOpacityScale * 100)}%`;
            persistAttributeViewSettings();
            applyAttributeViewOverlay();
        }

        function updateProcessHaloFromSlider() {
            if (!processHaloSlider) return;
            const raw = Number(processHaloSlider.value);
            processHaloScale = Number.isFinite(raw) ? Math.min(5, Math.max(0.3, raw / 100)) : 1;
            if (processHaloValue) processHaloValue.textContent = `${Math.round(processHaloScale * 100)}%`;
            persistAttributeViewSettings();
            applyAttributeViewOverlay();
        }

        function handleAttributeViewCheckboxChange(event) {
            const input = event.target;
            if (!input || !input.classList || !input.classList.contains('attribute-view-check')) return;
            if (input.checked) activeAttributeViews.add(input.value);
            else activeAttributeViews.delete(input.value);
            persistAttributeViewSettings();
            updateAttributeViewButtonLabel();
            applyAttributeViewOverlay();
        }
