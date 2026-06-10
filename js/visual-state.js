        // --- 3. RINA VISUALIZATION ANIMATION STATE ---
        const planeHeightSpacing = 16;

        // --- Plane model: single source of truth for plane geometry, the top (Application Level)
        // index, and plane labels. Internal plane numbering: planeNumber 1 = physical Wire,
        // 2 = Level 1 (1:1 mirror), 3.. = contraction Levels, Application Level = levelCount+2.
        // The "Recursive Levels" field = number of Levels (Level 1..N), Wire excluded.
        //
        // TERMINOLOGY (Task 7): user-facing label is "Level" (was "Level"), and the internal "Level"
        // identifiers were FULLY renamed to "Level"/"appLevel" (Application-Level subsystem: `appLevel*`,
        // `application-level-panel`, `applicationLevel` attr + render-state, `renderApplicationLevel`,
        // config fields `appLevelColor`/`appLevelViz`, storage key `rina-applevel-viz-v1`). The word
        // "Level" is now RESERVED for a future admin-group concept and must NOT be reused for planes/levels.
        // Number of recursion Levels (the legacy "Level" planes). Renamed difCount → levelCount: the
        // user-facing term is "Level"; the word "Level" is reserved for a future admin-group concept.
        function levelCount() {
            // The level model's depth is dynamic; the number of "Level" bands = its top band.
            if (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel &&
                typeof baseTopology !== 'undefined' && baseTopology && baseTopology.attributes && baseTopology.attributes.levelModel) {
                return baseTopology.attributes.levelModel.topBand || 4;
            }
            return 4;
        }
        // Multipath caps (task B2). K = max loop-free bridge paths enumerated/kept per member pair;
        // N = max lanes drawn per virtual-link bundle. Default when the inputs don't exist yet.
        function getMaxPathsPerPair() {
            const el = document.getElementById('maxPathsPerPair');
            const v = el ? parseInt(el.value, 10) : NaN;
            return Number.isFinite(v) && v > 0 ? v : 6;
        }
        function getMaxLanesPerLink() {
            const el = document.getElementById('maxLanesPerLink');
            const v = el ? parseInt(el.value, 10) : NaN;
            return Number.isFinite(v) && v > 0 ? v : 18;
        }
        // Build-time cap: the max route-contractions generateNextLevel will create per level (View Controls
        // "Max routes / level"). UNLIKE K/N this is STRUCTURAL — it changes what the model contains, so it only
        // takes effect on the next (re)build (Lock Level / Initialize), never live. Default 64.
        function getMaxRoutesPerLevel() {
            const el = document.getElementById('maxRoutesPerLevel');
            const v = el ? parseInt(el.value, 10) : NaN;
            return Number.isFinite(v) && v > 0 ? v : 64;
        }
        // The "rebuild to apply" reminder next to Max routes / level: shown when the user edits that field,
        // hidden again once a (re)build runs. K and N are live so they never trigger this note.
        function setRouteCapRebuildNote(show) {
            const el = document.getElementById('routeCapRebuildNote');
            if (el) el.style.display = show ? '' : 'none';
        }
        // Path spread (task #4): scales the auto 3D fan applied to overlapping multipath bridge
        // lanes — each bridge path arches to a per-path height and fans sideways by a per-path
        // angle so paths that share bridges / cross in the flat plane separate visually. Slider is
        // 0–300% (0 = flat, current behaviour; 100% = default arch+fan). Returns a 0..3 factor.
        // Geometry-only; applied on Build & Unbox like K/N (via buildParamsDirty).
        function getPathSpread() {
            const el = document.getElementById('pathSpreadSlider');
            const v = el ? parseInt(el.value, 10) : NaN;
            return Number.isFinite(v) && v >= 0 ? v / 100 : 1;
        }
        // Seeds for the two random processes. Each has its own user-editable field that defaults to
        // the topology seed; if the field is missing/blank/invalid we fall back to the topology seed
        // so behaviour matches the pre-feature default. (User feature 2026-06-02.)
        function getTopologySeedValue() {
            const t = document.getElementById('topologySeed');
            const tv = t ? parseInt(t.value, 10) : NaN;
            return Number.isFinite(tv) && tv > 0 ? tv : 1001;
        }
        function getBridgeSeed() {
            const el = document.getElementById('bridgeSeed');
            const v = el ? parseInt(el.value, 10) : NaN;
            return Number.isFinite(v) && v > 0 ? v : getTopologySeedValue();
        }
        function planeHeight(planeNumber) {
            return (planeNumber - 1) * planeHeightSpacing;
        }
        // Top plane index. (Name kept for the legacy Application-Level subsystem; = the Application Level.)
        function appLevelPlaneNumber() {
            // Wire(1) + mirror Level1(2) + (levelCount-1) contraction Levels => App Level at levelCount+2.
            return levelCount() + 2;
        }
        // Internal plane number -> human label. 1 = Wire (physical), 2..levelCount+1 = Level 1..N,
        // top = Application Level. User-facing term is "Level" (legacy "Level").
        function planeDisplayLabel(planeNumber) {
            const n = Number(planeNumber);
            if (n <= 1) return 'Wire';
            if (n === appLevelPlaneNumber()) return 'Application Level';
            return `Level ${n - 1}`;
        }
        // Bridge transition t absorbs bridges from Level t into Level t+1. Labelled by the SOURCE Level
        // (the plane whose nodes you lock as bridges) — user choice 2026-06-02.
        function transitionDisplayLabel(transition) {
            return `Level ${transition}`;
        }

        // Wire (physical) plane appearance (task A5): show/hide + opacity scale.
        let wireHidden = false;
        let wireOpacityScale = 1;
        function updateWireVisibilityControls() {
            const toggle = document.getElementById('wireVisibleToggle');
            const slider = document.getElementById('wireOpacitySlider');
            const val = document.getElementById('wireOpacityValue');
            if (toggle) {
                toggle.setAttribute('aria-pressed', wireHidden ? 'false' : 'true');
                toggle.classList.toggle('wire-hidden-active', wireHidden);
                toggle.textContent = wireHidden ? 'Show Wire plane' : 'Hide Wire plane';
            }
            const pct = Math.round((wireOpacityScale || 0) * 100);
            if (slider) slider.value = pct;
            if (val) val.textContent = `${pct}%`;
            // Keep the Level-Model per-level Wire checkbox in sync with this Unboxing-panel toggle.
            if (typeof renderLevelVisibilityList === 'function') renderLevelVisibilityList();
        }
        let currentRenderState = null;
        let currentUnboxProgress = 0;
        let autoUnboxPlaying = false;
        let unboxSpeedScale = 2.0;
        let detailsModeEnabled = false;
        let editAttributesModeEnabled = false;
        let moveNodesModeEnabled = false;
        let appCommSelectModeEnabled = false;
        let attributeViewPanelOpen = false;
        let planeColorPanelOpen = false;
        const activeAttributeViews = new Set();
        let attributeLabelScale = 1.25;
        let ribbonThicknessScale = 1.20;
        let processHaloScale = 1; // process-overlay halo size scale (Overlays panel)
        let ribbonOpacityScale = 0.85;
        let selectedDetailObject = null;
        let selectedHighlightObject = null;
        let currentAttributeEditTarget = null;
        let inspectionFocusSnapshot = null;
        let focusedInspectionObject = null;
        let lastTick = performance.now();

        let baseTopology = null;
        let selectedAppEndpoints = new Set();
        let pendingCustomTopology = null;
        let recursiveOverlaysBuilt = false;
        let buildParamsDirty = false; // K/N (path settings) changed since last build (task B2/UX)
        // ---- Recursive Level Model — see docs/developer/RECURSIVE_MODEL_AND_AUTO_MODE.md (Recursive Level Model) ----
        // Feature flag: when false the current (legacy contraction) build is unchanged. When true,
        // the manual bottom-up Level Model is active. The level-independent lineage hierarchy itself
        // lives in baseTopology.attributes.levelModel (auto-persisted via serializeBaseTopology).
        let recursiveLevelModel = true;   // T10: the Recursive Level Model is the DEFAULT mode — auto-builds on
                                          // page load + Render Topology. (Legacy build is reachable by toggling off.)
        // Physical plane locked → immutable substrate; Level 1+ generated from it. (Level Model only.)
        let physicalPlaneLocked = false;
        let playgroundOpen = false;
        let playgroundMode = 'none';   // edit-tool selection (addNode/addLink/deleteNode/deleteLink); 'move' is the global moveNodesModeEnabled
        let unboxPanelCollapsed = false;
        let linkStartNode = null;
        let draggingNodeId = null;
        const appSelectionRaycaster = new THREE.Raycaster();
        const appSelectionPointer = new THREE.Vector2();
        const inspectRaycaster = new THREE.Raycaster();
        inspectRaycaster.params.Line.threshold = 1.8;
        const inspectPointer = new THREE.Vector2();
        const playgroundGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

        function clearNetwork() {
            clearAttributeOverlays();
            if (typeof clearAppCommObjects === 'function') clearAppCommObjects();
            if (typeof resetAppCommSelectionState === 'function') resetAppCommSelectionState();
            if (typeof resetSlaSelection === 'function') resetSlaSelection();
            scene.remove(networkGroup);
            networkGroup = new THREE.Group();
            scene.add(networkGroup);
            currentRenderState = null;
            baseTopology = null;
            selectedAppEndpoints = new Set();
            pendingCustomTopology = null;
            recursiveOverlaysBuilt = false;
            detailsModeEnabled = false;
            editAttributesModeEnabled = false;
            attributeViewPanelOpen = false;
            activeAttributeViews.clear();
            currentAttributeEditTarget = null;
            inspectionFocusSnapshot = null;
            focusedInspectionObject = null;
            linkStartNode = null;
            draggingNodeId = null;
            // Single authority for the rest of the interaction state (move/pan/playground tool + Bulk-Edit /
            // Resource-Inspector drawer + inspector-handoff). Previously these flags were NOT reset here and could
            // survive a config load, leaving a stale mode pointed at deleted scene objects. (Defined in
            // interaction-inspection.js; present at call time since clearNetwork only runs after full load.)
            if (typeof resetInteractionModes === 'function') resetInteractionModes();
        }

        function hexToThreeColor(hex) {
            return new THREE.Color(hex);
        }

        function clamp01(value) {
            return Math.max(0, Math.min(1, value));
        }

        function easeInOutCubic(t) {
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        }

        function createEmptyRenderState() {
            return {
                plane1: {
                    grid: null,
                    cubes: [],
                    cubeMaterials: [],
                    sphereMeshes: [],
                    sphereMaterials: [],
                    linkMaterials: []
                },
                overlayPlanes: [],
                applicationLevel: null,
                revealStart: 0.24,
                processVisuals: {},
                linkVisuals: {},
                bridgeAnchorBeads: [],
                appCommObjects: [],
                layerDerivationRecords: [],
                attributeRecomputeContext: null,
                attributeOverlayObjects: [],
                machineOverlayObjects: [] // Wire machine glow cubes + badges (task T4), cleared separately
            };
        }

        function registerMaterial(collection, material, baseOpacity) {
            material.transparent = true;
            material.opacity = 0;
            collection.push({ material, baseOpacity });
        }

        function ensureProcessVisualEntry(renderState, planeNumber, nodeId) {
            if (!renderState.processVisuals[planeNumber]) renderState.processVisuals[planeNumber] = {};
            if (!renderState.processVisuals[planeNumber][nodeId]) {
                renderState.processVisuals[planeNumber][nodeId] = { meshes: [], hitTargets: [] };
            }
            return renderState.processVisuals[planeNumber][nodeId];
        }

        function registerProcessVisual(renderState, planeNumber, nodeId, mesh = null, hitTarget = null) {
            const entry = ensureProcessVisualEntry(renderState, planeNumber, nodeId);
            if (mesh) entry.meshes.push(mesh);
            if (hitTarget) entry.hitTargets.push(hitTarget);
            return entry;
        }

        function getProcessVisualEntry(renderState, planeNumber, nodeId) {
            if (!renderState || !renderState.processVisuals || !renderState.processVisuals[planeNumber]) return null;
            return renderState.processVisuals[planeNumber][nodeId] || null;
        }

        function setProcessMaterialColor(material, color, options = {}) {
            if (!material || !color) return;
            const nextColor = color.clone ? color.clone() : new THREE.Color(color);
            if (options.sourceSide) nextColor.lerp(new THREE.Color(0x000000), 0.24);
            if (material.color) material.color.copy(nextColor);
            if (material.emissive) material.emissive.copy(nextColor);
            material.needsUpdate = true;
        }

        function setLinkMaterialColor(material, color) {
            if (!material || !color) return;
            const nextColor = color.clone ? color.clone() : new THREE.Color(color);
            if (material.color) material.color.copy(nextColor);
            material.needsUpdate = true;
        }

        function applyPlaneColorToVisualization(planeIndex, colorHex) {
            const planeNumber = Number(planeIndex) + 1;
            if (!Number.isFinite(planeNumber) || planeNumber < 1 || !currentRenderState) return;
            const color = hexToThreeColor(colorHex || defaultColors[planeIndex % defaultColors.length]);

            const planeMap = currentRenderState.processVisuals && currentRenderState.processVisuals[planeNumber];
            if (planeMap) {
                Object.values(planeMap).forEach(entry => {
                    (entry.meshes || []).forEach(mesh => {
                        if (!mesh || !mesh.material || !mesh.userData) return;
                        if (String(mesh.userData.role || '').toLowerCase().includes('bridg')) return;
                        setProcessMaterialColor(mesh.material, color);
                    });
                });
            }

            const linkMaterials = new Set();
            const planeLinks = currentRenderState.linkVisuals && currentRenderState.linkVisuals[planeNumber];
            (planeLinks || []).forEach(item => {
                if (!item || !item.material) return;
                linkMaterials.add(item.material);
            });
            linkMaterials.forEach(material => setLinkMaterialColor(material, color));

            if (planeNumber === 1) {
                const p1 = currentRenderState.plane1;
                (p1 && p1.linkMaterials || []).forEach(material => {
                    setLinkMaterialColor(material, color);
                });
                (p1 && p1.cubeEdgeLines || []).forEach(line => {
                    if (line && line.material) setLinkMaterialColor(line.material, color);
                });
                // Machine cubes follow the Wire palette color too (body + emissive). Update the stored
                // base colors so selection highlighting (refreshAppEndpointVisuals) restores to the new
                // color for unselected cubes.
                if (p1 && p1.cubeMaterials) {
                    const emissive = color.clone().multiplyScalar(0.35);
                    p1.cubeMaterials.forEach((mat, idx) => {
                        if (mat && mat.color) { mat.color.copy(color); if (mat.emissive) mat.emissive.copy(emissive); }
                        const base = p1.cubeBaseColors && p1.cubeBaseColors[idx];
                        if (base) { if (base.color) base.color.copy(color); if (base.emissive) base.emissive.copy(emissive); }
                    });
                }
            }
        }

        function applyBridgeColorToVisualization(colorHex) {
            if (!currentRenderState) return;
            const color = hexToThreeColor(colorHex || '#ffb703');

            Object.values(currentRenderState.processVisuals || {}).forEach(planeMap => {
                Object.values(planeMap || {}).forEach(entry => {
                    (entry.meshes || []).forEach(mesh => {
                        if (!mesh || !mesh.material || !mesh.userData) return;
                        if (!String(mesh.userData.role || '').toLowerCase().includes('bridg')) return;
                        setProcessMaterialColor(mesh.material, color);
                    });
                });
            });

            // Bridge anchor beads are drawn in the bridge color but are not part of
            // processVisuals, so recolor them explicitly.
            (currentRenderState.bridgeAnchorBeads || []).forEach(bead => {
                if (bead && bead.material) setLinkMaterialColor(bead.material, color);
            });
        }

        function applyApplicationLevelColorToVisualization(colorHex) {
            if (!currentRenderState || !currentRenderState.applicationLevel) return;
            const color = hexToThreeColor(colorHex || '#ffffff');
            const applicationState = currentRenderState.applicationLevel;
            (applicationState.materialStates || []).forEach(({ material }) => {
                if (material && material._autoEndpoint) return; // auto-classified endpoints have their own color
                setProcessMaterialColor(material, color);
                setLinkMaterialColor(material, color);
            });
        }

        // Auto-classified application endpoints (task B1 + user refinement) carry their own
        // configurable color, applied only to materials tagged `_autoEndpoint`.
        function applyAutoEndpointColorToVisualization(colorHex) {
            if (!currentRenderState) return;
            const color = hexToThreeColor(colorHex || '#9aa7b5');
            const recolor = (states) => (states || []).forEach(({ material }) => {
                if (!material || !material._autoEndpoint) return;
                setProcessMaterialColor(material, color);
                setLinkMaterialColor(material, color);
            });
            // App Level auto nodes + auto-classified strays finalized on lower Level planes (task: strays
            // are finalized at their last-connected Level, not only the App Level).
            if (currentRenderState.applicationLevel) recolor(currentRenderState.applicationLevel.materialStates);
            (currentRenderState.overlayPlanes || []).forEach(ps => recolor(ps.materialStates));
        }

        function ensureLinkVisualPlane(renderState, planeNumber) {
            if (!renderState.linkVisuals[planeNumber]) renderState.linkVisuals[planeNumber] = [];
            return renderState.linkVisuals[planeNumber];
        }

        function registerLinkVisual(renderState, planeNumber, object, material, endpoints = [], route = [], baseOpacity = 1, segmentEndpoints = null) {
            const list = ensureLinkVisualPlane(renderState, planeNumber);
            let originalPoints = [];
            if (object && object.geometry && object.geometry.attributes && object.geometry.attributes.position) {
                const arr = Array.from(object.geometry.attributes.position.array || []);
                for (let i = 0; i < arr.length; i += 3) {
                    originalPoints.push(new THREE.Vector3(arr[i], arr[i + 1], arr[i + 2]));
                }
            }
            const item = {
                planeNumber: Number(planeNumber),
                object,
                material,
                endpoints: (endpoints || []).map(Number),
                route: (route || []).map(Number),
                segmentEndpoints: (segmentEndpoints || endpoints || []).map(Number),
                baseOpacity,
                originalPoints,
                originalGeometry: object && object.geometry ? object.geometry.clone() : null,
                originalVisible: object ? object.visible : true
            };
            list.push(item);
            return item;
        }

        function getIncidentLinkVisuals(renderState, planeNumber, nodeId) {
            const list = renderState && renderState.linkVisuals ? (renderState.linkVisuals[planeNumber] || []) : [];
            return list.filter(item => {
                const seg = (item.segmentEndpoints || []).map(Number);
                return seg.includes(Number(nodeId));
            });
        }

        function updateLineGeometry(line, x, z, startY, endY) {
            const positions = line.geometry.attributes.position.array;
            positions[0] = x;
            positions[1] = startY;
            positions[2] = z;
            positions[3] = x;
            positions[4] = endY;
            positions[5] = z;
            line.geometry.attributes.position.needsUpdate = true;
            if (typeof line.computeLineDistances === 'function') line.computeLineDistances();
        }



        // Details/Edit are available either after a full unbox (inspect Level processes + virtual
        // links) OR while the Playground is open (inspect/edit Wire machines + physical links).
        // Task T3 (user 2026-06-02) lifted the old unbox-only gate for the Wire.
        function inspectionReady() {
            // Task J: Show Details / Edit are available whenever a topology is rendered — including BEFORE unboxing.
            // WHAT is clickable depends on state and is enforced per-object in pickInspectableObjectFromEvent:
            // pre-unbox / collapsed → the physical Wire only (machines + physical links); fully-unboxed closed view →
            // the level processes + links too; the Playground → the Wire + level processes.
            return !!currentRenderState;
        }

        function updateDetailsModeButtonLabel() {
            if (!detailsModeBtn) return;
            const ready = inspectionReady();
            if (!ready && detailsModeEnabled) {
                detailsModeEnabled = false;
                hideInspectionPanel();
                clearSelectionHighlight();
            }
            detailsModeBtn.disabled = !ready;
            detailsModeBtn.textContent = detailsModeEnabled ? 'Hide Details' : 'Show Details';
            detailsModeBtn.title = ready
                ? (detailsModeEnabled ? 'Disable click-to-inspect details' : 'Enable click-to-inspect details')
                : 'Open the Playground or finish unboxing first';
            detailsModeBtn.classList.toggle('details-active', detailsModeEnabled);
            if (typeof updateMoveNodesButtonLabel === 'function') updateMoveNodesButtonLabel();
        }

        function setDetailsMode(enabled) {
            const ready = inspectionReady();
            detailsModeEnabled = !!enabled && ready;
            if (!detailsModeEnabled) {
                hideInspectionPanel();
                clearSelectionHighlight();
            } else {
                editAttributesModeEnabled = false;
                moveNodesModeEnabled = false;
                if (typeof exitAppCommSelectMode === 'function') exitAppCommSelectMode();
                currentAttributeEditTarget = null;
                hideInspectionPanel();
                setStatus('Details mode enabled. Click a process or link in the visualization to inspect it.');
            }
            updateDetailsModeButtonLabel();
            updateEditAttributesButtonLabel();
            updateAttributeViewButtonLabel();
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        function toggleDetailsMode() {
            if (!inspectionReady()) {
                setStatus('Open the Playground (to inspect the Wire) or finish unboxing first.', false);
                updateDetailsModeButtonLabel();
                updateApplicationLevelButton();
                return;
            }

            if (detailsModeEnabled) {
                setDetailsMode(false);
                setStatus('Details mode disabled.');
                return;
            }

            setDetailsMode(true);
        }
