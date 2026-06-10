        // ===================================================================================
        // SLICING — select one or more virtual links at any level and reveal/extract their
        // complete recursive realization down to the Level-1 physical links.
        // (Docs: docs/developer/SUBSYSTEMS.md "Slicing". Select-links mode + multi-select
        // + highlight the realization sub-tree + selected list + per-band counts.)
        //
        // A "slice" = the union, over the selected links, of each link's realization: the layer
        // itself + its endpoint processes (+ any bridge they belong to) + recursively every
        // `realizedBy` lower-level layer + its processes/bridges, down to the band-1 physical
        // layers (base case, realizedBy = []). No legacy fallback — fresh builds only.
        // ===================================================================================

        let slicingMode = false;                 // "Select links" mode active (clicks select layers for slicing)
        let sliceSelectedLayerIds = new Set();   // the user's selected link (layer) ids
        let sliceHighlightColor = '#ff48c4';     // user-chosen highlight tint for the slice links (persisted)
        let sliceContextOpacity = 0.2;           // opacity of NON-slice objects while a slice is selected (persisted)
        let sliceExtracted = false;              // true while the slice is extracted (target state)
        let sliceExtractFactor = 1;              // animated: 1 = in-context, 0 = fully extracted (non-slice hidden)
        let sliceExtractAnim = null;             // extract/merge animation token
        let sliceCameraSnapshot = null;          // camera view captured at extract, restored on merge
        let sliceNodeSnapshot = null;            // machine positions captured at extract; node moves while extracted
        let sliceNodeAnim = null;                // are SCRATCH — animated back to this snapshot on merge
        let pendingClearAfterMerge = false;      // clear the selection once the merge-back animation finishes
        let sliceShowFullPhysical = false;       // keep the WHOLE physical Wire bright (never dimmed/hidden) (persisted)
        // "Viewing a slice" badge — a draggable sprite on the Wire plane, shown only while extracted.
        let sliceBadgeShow = true;               // persisted user preference; badge is visible when (show && extracted)
        let sliceBadgeColor = '#00f5d4';         // persisted
        let sliceBadgeSize = 1;                  // persisted (0.4–3)
        let sliceBadgePos = null;                // {x,z} on the Wire plane (persisted; defaults to slice centroid)
        let sliceBadgeSprite = null;
        let sliceBadgeDragging = false;
        // "App-import" mode: the slice was pushed from the Application Level panel (Export to Slice). Holds the
        // pass/fail tags + the src/dst machines + the show-pass/show-fail filter toggles. null = normal free slicing.
        let sliceImport = null;  // { passIds:Set, failIds:Set, src, dst, showPass:true, showFail:true, showReqChips:true, reqByLayer:{} }
        let sliceSelectedDetailId = null;   // layer id whose SLA-classification detail is shown in the panel
        const SLICE_BADGE_TEXT = 'Viewing a slice';
        const SLICE_BADGE_Y = 0.7;               // float just above the Wire plane
        const SLICE_PROC_SCALE = 1.55;           // emphasis scale for slice processes/bridges
        const SLICE_PREFS_KEY = 'rina-slice-prefs-v1';

        function loadSlicePrefs() {
            try {
                const raw = localStorage.getItem(SLICE_PREFS_KEY);
                if (!raw) return;
                const p = JSON.parse(raw);
                if (p && typeof p.highlightColor === 'string') sliceHighlightColor = p.highlightColor;
                if (p && Number.isFinite(Number(p.contextOpacity))) sliceContextOpacity = Math.max(0, Math.min(1, Number(p.contextOpacity)));
                if (p && typeof p.showFullPhysical === 'boolean') sliceShowFullPhysical = p.showFullPhysical;
                if (p && typeof p.badgeColor === 'string') sliceBadgeColor = p.badgeColor;
                if (p && Number.isFinite(Number(p.badgeSize))) sliceBadgeSize = Math.max(0.4, Math.min(3, Number(p.badgeSize)));
                if (p && p.badgePos && Number.isFinite(Number(p.badgePos.x))) sliceBadgePos = { x: Number(p.badgePos.x), z: Number(p.badgePos.z) };
                if (p && typeof p.badgeShow === 'boolean') sliceBadgeShow = p.badgeShow;
            } catch (e) { /* ignore */ }
        }
        function saveSlicePrefs() {
            try {
                safeLocalSet(SLICE_PREFS_KEY, JSON.stringify({
                    highlightColor: sliceHighlightColor, contextOpacity: sliceContextOpacity, showFullPhysical: sliceShowFullPhysical,
                    badgeColor: sliceBadgeColor, badgeSize: sliceBadgeSize, badgePos: sliceBadgePos, badgeShow: sliceBadgeShow
                }));
            } catch (e) { /* ignore */ }
        }
        function setSliceShowFullPhysical(on) {
            sliceShowFullPhysical = !!on;
            saveSlicePrefs();
            if (typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();   // re-apply
            renderSlicingPanel();
        }
        // Push the chosen highlight color to the panel's CSS so the "Done selecting" button + selected-link rows
        // tint dynamically (not the hardcoded pink).
        function applySliceTintVar() {
            const panel = document.getElementById('slicing-panel');
            if (panel) panel.style.setProperty('--slice-hl', sliceHighlightColor);
        }

        // The slice highlight color is now the SHARED "Selection Highlight" color (Colors panel, #selectionColor)
        // used by Show Details / Edit / Bulk Edit too. Setting it updates the swatch + code label, re-tints the
        // slice, and refreshes any live inspect/bulk highlights.
        function setSliceHighlightColor(c) {
            if (typeof c !== 'string' || !c) return;
            sliceHighlightColor = c;
            saveSlicePrefs();
            const el = document.getElementById('selectionColor');
            if (el && el.value.toLowerCase() !== c.toLowerCase()) el.value = c;
            const code = document.getElementById('selectionColorCode');
            if (code) code.textContent = c;
            const row = el && el.closest ? el.closest('.selection-color-row') : null;
            if (row) { row.style.setProperty('--plane-color', c); row.style.setProperty('--plane-glow', `${c}55`); }
            applySliceTintVar();
            if (typeof renderLevelModelScene === 'function') renderLevelModelScene();   // re-tint the slice
            if (typeof refreshSelectionHighlights === 'function') refreshSelectionHighlights();   // inspect/bulk halos
        }

        // Slicing is usable on a CLOSED model outside the Playground. The precondition is "closed", not "manually
        // unboxed" — opening the Slicing panel snaps the architecture to expanded (revealClosedArchitectureInstant).
        function slicingAvailable() {
            return (typeof levelUnboxViewActive === 'function') && levelUnboxViewActive();
        }

        // DFS the realization chain from each selected layer; collect every realizing layer, its endpoint
        // processes, and any bridge those endpoints belong to. Union across selections (Sets dedup).
        // The layer ids that are currently VISIBLE for highlighting. Normally = all selected; in app-import mode the
        // pass/fail toggles can hide a group (view-only — Extract still uses the full sliceSelectedLayerIds).
        function sliceVisibleLayerIds() {
            if (!sliceImport) return sliceSelectedLayerIds;
            const out = new Set();
            sliceSelectedLayerIds.forEach(id => {
                const isFail = sliceImport.failIds.has(id);
                if (isFail ? sliceImport.showFail : sliceImport.showPass) out.add(id);
            });
            return out;
        }

        // DFS the realization chain. `seed` (Set) defaults to the full selection; pass sliceVisibleLayerIds() to
        // compute only the currently-shown members (app-import filtering).
        function computeSliceMembers(seed) {
            const seedSet = seed || sliceSelectedLayerIds;
            const layers = new Set(), procs = new Set(), bridges = new Set();
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm) return { layers, procs, bridges };
            const visit = (lid) => {
                if (!lid || layers.has(lid)) return;
                const l = lm.layers[lid];
                if (!l) return;
                layers.add(lid);
                [l.endA, l.endB].forEach(pid => {
                    const p = pid && lm.processes[pid];
                    if (!p) return;
                    procs.add(pid);
                    const bg = p.marks && p.marks.bridgeGroupId;
                    if (bg && lm.bridges[bg]) bridges.add(bg);
                });
                (l.realizedBy || []).forEach(visit);
            };
            seedSet.forEach(visit);

            // Include the full vertical realization LINEAGE (risers) of every slice process. A "gapped" link
            // (lifted & merged) has a layer-level `realizedBy` that skips a band, but the process riser
            // (`lowerProcessIds`) still steps through the intermediate process — that process + its struts are part
            // of the realization and must stay in the slice (not dimmed). Walk each slice process down to Level 1.
            const walkDown = (pid) => {
                let cur = pid, guard = 0;
                while (cur && guard++ < 128) {
                    const p = lm.processes[cur]; if (!p) break;
                    procs.add(cur);
                    const bg = p.marks && p.marks.bridgeGroupId; if (bg && lm.bridges[bg]) bridges.add(bg);
                    const low = p.lowerProcessIds && p.lowerProcessIds[0];
                    if (!low || low === cur) break;
                    cur = low;
                }
            };
            Array.from(procs).forEach(walkDown);
            // NOTE: do NOT blanket-add every member of a touched bridge. A relay relays MANY links; the member(s) that
            // realize the SELECTED link are already in `procs` — they're endpoints of the route's consumed band-N
            // layers (so the realizedBy DFS above reached them) and their risers were walked down. Adding ALL members
            // would pull the relay's UNRELATED branches (the struts + lower processes that build *other* links) into
            // the slice, leaving them bright on Extract / Dim-others. The bridge node itself stays (it's in `bridges`),
            // so the relay diamond is shown; only its on-path fan-out is part of the slice.

            return { layers, procs, bridges };
        }

        // Is a strut/badge endpoint ref ({kind:'proc'|'bridge'|'wire'|'resolve'}) part of the slice?
        function sliceRefInSlice(ref, m, sliceMachines) {
            if (!ref) return false;
            if (ref.kind === 'proc' || ref.kind === 'resolve') return m.procs.has(ref.id);
            if (ref.kind === 'bridge') return m.bridges.has(ref.id);
            if (ref.kind === 'wire') return !!(sliceMachines && sliceMachines.has(ref.machineId));
            return false;
        }

        function sliceObjectInSlice(u, m, sliceMachines, sliceBands) {
            switch (u.lmKind) {
                case 'layer': return m.layers.has(u.levelLayerId);
                case 'proc': return m.procs.has(u.levelProcId);
                case 'bridge': return m.bridges.has(u.levelProcId);
                case 'cube': return m.procs.has(u.levelCubeFor);
                case 'halo': return m.procs.has(u.levelProcId);
                // A riser/strut belongs to the slice when BOTH its endpoints do — so the realization's vertical
                // connectors stay bright (not dimmed) with the selected link and its lower-level realizations.
                case 'strut': return sliceRefInSlice(u.lmFrom, m, sliceMachines) && sliceRefInSlice(u.lmTo, m, sliceMachines);
                // Name badges (Task F) — keep the slice's relevant ones bright; hide the rest while dimmed/extracted.
                case 'badge': return sliceRefInSlice(u.lmA, m, sliceMachines) && sliceRefInSlice(u.lmB, m, sliceMachines); // link name / ×count
                case 'machineBadge': return !!(sliceMachines && sliceMachines.has(u.lmMachineId));                         // "Node N"
                case 'levelBadge': return !!(sliceBands && sliceBands.has(u.lmBand));                                       // "Level N"
                default: return false;
            }
        }

        // Highlight the slice sub-tree: tint slice links + scale up slice processes/bridges. Called at the END of
        // renderLevelModelScene (objects are recreated with band colors there, so this re-applies cleanly each
        // rebuild; per-frame position updates don't touch color/scale, so the highlight persists between frames).
        function applySliceStyling() {
            if (typeof levelModelGroup === 'undefined' || !levelModelGroup) return;
            // In app-import mode the pass/fail toggles can hide a group → style only the VISIBLE links (their realization
            // dims to context), and explicitly hide the toggled-off imported link lines.
            const visibleIds = sliceVisibleLayerIds();
            const m = computeSliceMembers(visibleIds);
            const hasSel = sliceSelectedLayerIds.size > 0;
            // Machines + bands the slice touches — keep band-1 risers-to-Wire and the slice's name badges bright too.
            const sliceMachines = new Set();
            const sliceBands = new Set();
            const lmS = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (lmS) {
                m.procs.forEach(pid => { const p = lmS.processes[pid]; if (p) { sliceMachines.add(p.machineId); sliceBands.add(p.band); } });
                m.layers.forEach(id => { const l = lmS.layers[id]; if (l) sliceBands.add(l.band); });
            }
            // Non-slice opacity factor: context dim (Phase 2) further driven to 0 by extraction (Phase 3).
            const factor = sliceNonSliceFactor();
            const hide = hasSel && factor <= 0.011;   // fully extracted → hide non-slice (no z-fight / no stray picks)
            levelModelGroup.children.forEach(o => {
                const u = o.userData || {};
                if (u.lmKind === 'grid') return;   // grids follow the View Controls grid opacity, not slice dimming
                // App-import: a toggled-off (pass/fail) imported link line is hidden outright.
                if (sliceImport && u.lmKind === 'layer' && sliceSelectedLayerIds.has(u.levelLayerId) && !visibleIds.has(u.levelLayerId)) {
                    o.visible = false;
                    return;
                }
                // Machine "Node N" badge follows its Wire cube exactly (so it respects the Physical toggle: shown when
                // the cube is shown, hidden when the cube is hidden, dimmed with Dim others for non-slice machines).
                if (u.lmKind === 'machineBadge') {
                    if (hasSel && o.material) {
                        const f = sliceMachineFactor(u.lmMachineId, sliceMachines);
                        if (f < 1) o.material.opacity *= f;
                        o.visible = f > 0.011;
                    }
                    return;
                }
                const inSlice = sliceObjectInSlice(u, m, sliceMachines, sliceBands);
                if (u.lmKind === 'proc' || u.lmKind === 'bridge') {
                    o.scale.setScalar(inSlice ? SLICE_PROC_SCALE : 1);
                }
                if (inSlice && u.lmKind === 'layer' && o.material && o.material.color) {
                    // Tint the slice ONLY in-context; when extracted, show the links' original band colors.
                    if (!sliceExtracted) o.material.color.set(sliceHighlightColor);
                    else if (typeof levelBandColor === 'function') o.material.color.set(levelBandColor(u.lmBand));
                }
                // Fade everything NOT in the slice (multiplies the already-set per-frame opacity → composes with
                // Dim Levels). Slice objects keep their opacity, so the slice stays prominent.
                if (hasSel && !inSlice && o.material && o.material.opacity !== undefined) {
                    if (factor < 1) o.material.opacity = o.material.opacity * factor;
                    o.visible = !hide;
                }
            });
            applySliceWireDim();   // also fade the physical Wire (links + machine cubes) outside the slice
        }

        // Combined non-slice opacity factor (1 = full). Context-dim slider × extraction animation.
        function sliceNonSliceFactor() {
            if (sliceSelectedLayerIds.size === 0) return 1;
            return Math.max(0, Math.min(1, sliceContextOpacity)) * sliceExtractFactor;
        }
        // Opacity factor for a Wire machine (its cube + "Node N" label): full for slice machines or when
        // "Show full physical" is on; otherwise the non-slice factor (dims with Dim others / hides when extracted).
        function sliceMachineFactor(machineId, sliceMachines) {
            if (sliceSelectedLayerIds.size === 0) return 1;
            if (sliceMachines && sliceMachines.has(machineId)) return 1;
            if (sliceShowFullPhysical) return 1;
            return sliceNonSliceFactor();
        }
        // Extra dim factor for an Attribute-View overlay on a level element (so Dim others fades the non-slice
        // overlays' ribbons/labels too). 1 when no slice or when extracted (non-slice already hidden) or in-slice.
        function sliceOverlayDimFor(kind, id) {
            if (sliceSelectedLayerIds.size === 0 || sliceExtracted) return 1;
            const m = computeSliceMembers();
            const inSlice = (kind === 'layer') ? m.layers.has(id) : (m.procs.has(id) || m.bridges.has(id));
            return inSlice ? 1 : sliceNonSliceFactor();
        }

        // The Wire (physical links + machine cubes) lives in networkGroup, NOT levelModelGroup, and its opacity is
        // set on-demand (not per frame). So we capture each object's base opacity once (userData.__swBase) and SET
        // opacity = base × factor (idempotent — no compounding), restoring the base when no slice is dimmed.
        function applySliceWireDim() {
            const rs = (typeof currentRenderState !== 'undefined') ? currentRenderState : null;
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const hasSel = sliceSelectedLayerIds.size > 0;
            const dim = sliceNonSliceFactor();
            // "Show full physical network" — keep the entire Wire bright (restore any captured base) and skip dimming.
            const active = hasSel && dim < 1 && !sliceShowFullPhysical;

            // Physical pairs + machines that ARE in the slice (from its band-1 physical layers + processes).
            const slicePairs = new Set(), sliceMachines = new Set();
            if (lm) {
                const m = computeSliceMembers();
                m.layers.forEach(id => {
                    const l = lm.layers[id]; if (!l) return;
                    if (l.band === 1 || (l.realization && l.realization.type === 'physical')) {
                        (l.coveredScopes || []).forEach(s => slicePairs.add(String(s)));
                        if (l.cableId) slicePairs.add(String(l.cableId).split('#')[0]);
                    }
                });
                m.procs.forEach(pid => { const p = lm.processes[pid]; if (p) sliceMachines.add(p.machineId); });
            }

            const apply = (obj, inSlice) => {
                if (!obj || !obj.material || obj.material.opacity === undefined) return;
                if (active) {
                    if (obj.userData.__swBase === undefined) obj.userData.__swBase = obj.material.opacity;
                    obj.material.opacity = obj.userData.__swBase * (inSlice ? 1 : dim);
                    obj.visible = obj.material.opacity > 0.01;
                } else if (obj.userData.__swBase !== undefined) {
                    obj.material.opacity = obj.userData.__swBase;
                    obj.visible = obj.material.opacity > 0.01;
                    delete obj.userData.__swBase;
                }
            };

            // Physical link lines (networkGroup children tagged isOriginalPhysicalLink).
            if (typeof networkGroup !== 'undefined' && networkGroup) {
                networkGroup.children.forEach(o => {
                    if (o.userData && o.userData.isOriginalPhysicalLink) apply(o, slicePairs.has(String(o.userData.linkKey)));
                });
            }
            // Machine cubes.
            if (rs && rs.plane1 && rs.plane1.cubes) {
                rs.plane1.cubes.forEach(c => { if (c && c.userData) apply(c, sliceMachines.has(c.userData.nodeId)); });
            }
        }

        function setSliceContextOpacity(v) {
            const n = Number(v);
            sliceContextOpacity = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.2;
            saveSlicePrefs();
            if (typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();   // re-apply dim to the level model + name badges
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();             // re-dim the Attribute-View overlays for non-slice elements
            renderSlicingPanel();
        }

        // ---- Extract / Merge (Approach A — non-destructive: same objects, visibility + camera focus) ----
        // Bounding sphere of the slice's nodes (proc/bridge/cube meshes + the Wire machines they sit on) so the
        // camera can frame just the slice when extracted.
        function sliceBoundingSphere() {
            if (typeof levelModelGroup === 'undefined' || !levelModelGroup) return null;
            const m = computeSliceMembers();
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const sliceMachines = new Set();
            if (lm) m.procs.forEach(pid => { const p = lm.processes[pid]; if (p) sliceMachines.add(p.machineId); });
            const box = new THREE.Box3(); let any = false;
            levelModelGroup.children.forEach(o => {
                const u = o.userData || {};
                if ((u.lmKind === 'proc' || u.lmKind === 'bridge' || u.lmKind === 'cube') && sliceObjectInSlice(u, m, sliceMachines)) {
                    box.expandByPoint(o.position); any = true;
                }
            });
            if (typeof baseTopology !== 'undefined' && baseTopology && baseTopology.positions) {
                sliceMachines.forEach(mid => { const mp = baseTopology.positions[mid]; if (mp) { box.expandByPoint(new THREE.Vector3(mp.x, 0.5, mp.z)); any = true; } });
            }
            if (!any) return null;
            const center = box.getCenter(new THREE.Vector3());
            const radius = Math.max(6, box.getSize(new THREE.Vector3()).length() / 2);
            return { center, radius };
        }

        function focusCameraOnSlice() {
            const s = sliceBoundingSphere();
            if (s && typeof frameCameraOnSphere === 'function') frameCameraOnSphere(s.center, s.radius, true);
        }

        // Animate sliceExtractFactor (1 = in-context, 0 = extracted). Drives the per-frame styling via
        // updateLevelModelScenePositions (which resets base opacity then re-applies the slice fade — no compounding).
        function animateSliceExtract(target, onDone) {
            target = Math.max(0, Math.min(1, Number(target)));
            const start = sliceExtractFactor;
            const frame = () => { if (typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions(); };
            if (Math.abs(target - start) < 0.001) { sliceExtractFactor = target; frame(); if (onDone) onDone(); return; }
            const speed = (typeof unboxSpeedScale !== 'undefined' && unboxSpeedScale) ? unboxSpeedScale : 1;
            const dur = Math.max(180, 1200 / speed);
            const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
            const me = {}; sliceExtractAnim = me;
            const step = (now) => {
                if (sliceExtractAnim !== me) return;   // superseded
                const t = Math.min(1, (now - t0) / dur);
                const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // easeInOutCubic
                sliceExtractFactor = start + (target - start) * e;
                frame();
                if (t < 1) requestAnimationFrame(step);
                else { sliceExtractFactor = target; sliceExtractAnim = null; frame(); if (onDone) onDone(); }
            };
            requestAnimationFrame(step);
        }

        // Smoothly animate every machine back to a snapshot of positions (used on merge to discard node moves made
        // while extracted). Drives the Wire cubes + lanes + the level model each frame (View Controls speed).
        function animateNodePositionsTo(snapshot, onDone) {
            if (typeof baseTopology === 'undefined' || !baseTopology || !baseTopology.positions || !snapshot) { if (onDone) onDone(); return; }
            const start = baseTopology.positions.map(p => ({ x: p.x, z: p.z }));
            let moved = false;
            for (let i = 0; i < start.length; i++) { const s = snapshot[i]; if (!s) continue; if (Math.abs(start[i].x - s.x) > 0.001 || Math.abs(start[i].z - s.z) > 0.001) { moved = true; break; } }
            if (!moved) { if (onDone) onDone(); return; }
            const speed = (typeof unboxSpeedScale !== 'undefined' && unboxSpeedScale) ? unboxSpeedScale : 1;
            const dur = Math.max(180, 1000 / speed);
            const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
            const me = {}; sliceNodeAnim = me;
            const p1 = (typeof currentRenderState !== 'undefined' && currentRenderState) ? (currentRenderState.plane1 || {}) : {};
            const apply = (t) => {
                const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;   // easeInOutCubic
                for (let i = 0; i < snapshot.length; i++) {
                    const s = snapshot[i], st = start[i]; if (!s || !st) continue;
                    const x = st.x + (s.x - st.x) * e, z = st.z + (s.z - st.z) * e;
                    baseTopology.positions[i].set(x, 0, z);
                    const setXZ = (o) => { if (o && o.position) { o.position.x = x; o.position.z = z; } };
                    setXZ(p1.cubes && p1.cubes[i]); setXZ(p1.cubeEdgeLines && p1.cubeEdgeLines[i]); setXZ(p1.sphereMeshes && p1.sphereMeshes[i]);
                }
                if (typeof updateAllWireLanes === 'function') updateAllWireLanes();
                if (typeof updateLevelModelScenePositions === 'function') updateLevelModelScenePositions();
            };
            const step = (now) => {
                if (sliceNodeAnim !== me) return;
                const t = Math.min(1, (now - t0) / dur);
                apply(t);
                if (t < 1) requestAnimationFrame(step);
                else { sliceNodeAnim = null; if (typeof renderLevelModelScene === 'function') renderLevelModelScene(); if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay(); if (onDone) onDone(); }
            };
            requestAnimationFrame(step);
        }

        function setSliceExtracted(on) {
            on = !!on;
            if (on) {
                if (!slicingAvailable() || sliceSelectedLayerIds.size === 0) return;
                if (sliceExtracted) return;
                setSlicingMode(false);                                   // selection locked while extracted
                sliceExtracted = true;
                sliceCameraSnapshot = (typeof captureCameraView === 'function') ? captureCameraView() : null;
                sliceNodeSnapshot = (typeof baseTopology !== 'undefined' && baseTopology && baseTopology.positions)
                    ? baseTopology.positions.map(p => ({ x: p.x, z: p.z })) : null;   // node moves while extracted are scratch
                updatePlaygroundLockForSlicing();                        // collapse + disable the Playground
                focusCameraOnSlice();                                    // frame the slice (concurrent with the fade)
                animateSliceExtract(0, refreshSliceScopedOverlays);      // rebuild overlays slice-only once the rest is hidden
                refreshSliceBadge();                                      // show the badge if the (persisted) preference is on
                if (typeof setStatus === 'function') setStatus('Viewing an extracted slice. The rest of the architecture is hidden — click <strong>Merge Slice</strong> to return.', true);
            } else {
                if (!sliceExtracted && sliceExtractFactor >= 0.999) return;
                sliceExtracted = false;
                refreshSliceBadge();                                      // hide the badge (extracted=false), keep the preference
                animateSliceExtract(1, () => {                            // fade the rest back in (selection kept → smooth restore)
                    refreshSliceScopedOverlays();
                    if (pendingClearAfterMerge) { pendingClearAfterMerge = false; sliceSelectedLayerIds.clear(); sliceRerender(); }
                });
                animateNodePositionsTo(sliceNodeSnapshot);               // undo any node moves made while extracted (scratch)
                sliceNodeSnapshot = null;
                if (sliceCameraSnapshot && typeof restoreCameraView === 'function') restoreCameraView(sliceCameraSnapshot, true);
                sliceCameraSnapshot = null;
                updatePlaygroundLockForSlicing();
                if (typeof setStatus === 'function') setStatus('Merged the slice back into the full architecture.');
            }
            renderSlicingPanel();
        }

        function toggleSliceExtracted() { setSliceExtracted(!sliceExtracted); }

        // Rebuild the Attribute-View overlays after extract/merge. The overlay passes only consider VISIBLE level
        // objects, so once non-slice objects are hidden (extracted) the overlays naturally scope to the slice; on
        // merge the rest become visible again and the overlays rebuild for the whole architecture.
        function refreshSliceScopedOverlays() {
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }

        // ---- "Viewing a slice" badge (draggable sprite on the Wire plane; visible only while extracted) ----
        function sliceRoundRect(ctx, x, y, w, h, r) {
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.arcTo(x + w, y, x + w, y + h, r);
            ctx.arcTo(x + w, y + h, x, y + h, r);
            ctx.arcTo(x, y + h, x, y, r);
            ctx.arcTo(x, y, x + w, y, r);
            ctx.closePath();
        }
        function makeSliceBadgeTexture() {
            const cv = document.createElement('canvas');
            cv.width = 512; cv.height = 140;
            const ctx = cv.getContext('2d');
            ctx.clearRect(0, 0, cv.width, cv.height);
            sliceRoundRect(ctx, 8, 8, cv.width - 16, cv.height - 16, 34);
            ctx.fillStyle = 'rgba(5,10,21,0.86)'; ctx.fill();
            ctx.lineWidth = 7; ctx.strokeStyle = sliceBadgeColor; ctx.stroke();
            ctx.fillStyle = sliceBadgeColor;
            ctx.font = 'bold 52px system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(SLICE_BADGE_TEXT, cv.width / 2, cv.height / 2 + 3);
            const tex = new THREE.CanvasTexture(cv);
            tex.needsUpdate = true;
            return tex;
        }
        function ensureSliceBadge() {
            if (sliceBadgeSprite) return sliceBadgeSprite;
            if (typeof THREE === 'undefined' || typeof scene === 'undefined' || !scene) return null;
            const mat = new THREE.SpriteMaterial({ map: makeSliceBadgeTexture(), transparent: true, depthTest: false, depthWrite: false });
            sliceBadgeSprite = new THREE.Sprite(mat);
            sliceBadgeSprite.renderOrder = 9999;
            sliceBadgeSprite.userData.sliceBadge = true;
            scene.add(sliceBadgeSprite);
            return sliceBadgeSprite;
        }
        function updateSliceBadgeTransform() {
            if (!sliceBadgeSprite) return;
            const pos = sliceBadgePos || { x: 0, z: 0 };
            sliceBadgeSprite.position.set(pos.x, SLICE_BADGE_Y, pos.z);
            const h = 3.2 * sliceBadgeSize;             // world height; width keeps the 512:140 aspect
            sliceBadgeSprite.scale.set(h * (512 / 140), h, 1);
        }
        function refreshSliceBadge() {
            const visible = sliceBadgeShow && sliceExtracted;
            if (!visible) { if (sliceBadgeSprite) sliceBadgeSprite.visible = false; return; }
            ensureSliceBadge();
            if (!sliceBadgeSprite) return;
            if (!sliceBadgePos) {   // first show → default to the slice's centroid on the Wire plane
                const s = sliceBoundingSphere();
                sliceBadgePos = s ? { x: s.center.x, z: s.center.z } : { x: 0, z: 0 };
            }
            sliceBadgeSprite.visible = true;
            updateSliceBadgeTransform();
        }
        function setSliceBadgeShow(on) { sliceBadgeShow = !!on; saveSlicePrefs(); refreshSliceBadge(); renderSlicingPanel(); }
        function setSliceBadgeColor(c) {
            if (typeof c !== 'string' || !c) return;
            sliceBadgeColor = c; saveSlicePrefs();
            if (sliceBadgeSprite && sliceBadgeSprite.material) { sliceBadgeSprite.material.map = makeSliceBadgeTexture(); sliceBadgeSprite.material.needsUpdate = true; }
            renderSlicingPanel();
        }
        function setSliceBadgeSize(s) {
            const n = Number(s); sliceBadgeSize = Number.isFinite(n) ? Math.max(0.4, Math.min(3, n)) : 1;
            saveSlicePrefs(); updateSliceBadgeTransform(); renderSlicingPanel();
        }

        // Drag the badge within the Wire plane. Own capture-phase listeners so a hit pre-empts OrbitControls.
        function pickSliceBadge(event) {
            if (!sliceBadgeSprite || !sliceBadgeSprite.visible) return false;
            const ndc = pointerToSceneNDC(event);
            const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, camera);
            return ray.intersectObject(sliceBadgeSprite, false).length > 0;
        }
        function onBadgePointerDown(event) {
            if (!sliceBadgeShow || !sliceExtracted) return;
            if (!pickSliceBadge(event)) return;
            sliceBadgeDragging = true;
            if (typeof controls !== 'undefined' && controls) controls.enabled = false;
            event.preventDefault(); event.stopPropagation();
        }
        function onBadgePointerMove(event) {
            if (!sliceBadgeDragging) return;
            const pt = (typeof getWorldPointFromPointer === 'function') ? getWorldPointFromPointer(event, SLICE_BADGE_Y) : null;
            if (pt) { sliceBadgePos = { x: pt.x, z: pt.z }; updateSliceBadgeTransform(); }
        }
        function onBadgePointerUp() {
            if (!sliceBadgeDragging) return;
            sliceBadgeDragging = false;
            if (typeof controls !== 'undefined' && controls) controls.enabled = true;
            saveSlicePrefs();
        }
        function initSliceBadgeDrag() {
            if (typeof renderer === 'undefined' || !renderer || !renderer.domElement) return;
            renderer.domElement.addEventListener('pointerdown', onBadgePointerDown, true);   // capture → pre-empt OrbitControls
            window.addEventListener('pointermove', onBadgePointerMove);
            window.addEventListener('pointerup', onBadgePointerUp);
        }

        function sliceRerender() {
            if (typeof renderLevelModelScene === 'function') renderLevelModelScene();   // rebuild → applySliceStyling runs at its end
            renderSlicingPanel();
        }

        function setSlicingMode(on) {
            if (sliceImport) { slicingMode = false; renderSlicingPanel(); return; }   // no free selection in app-import mode
            slicingMode = !!on && slicingAvailable() && !sliceExtracted;
            if (slicingMode) {
                // Selecting links owns the click — leave Details/Edit/Move so they don't compete.
                if (typeof setDetailsMode === 'function' && typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) setDetailsMode(false);
                if (typeof setEditAttributesMode === 'function' && typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled) setEditAttributesMode(false);
                if (typeof setMoveNodesMode === 'function' && typeof moveNodesModeEnabled !== 'undefined' && moveNodesModeEnabled) setMoveNodesMode(false);
            }
            renderSlicingPanel();
            if (typeof setStatus === 'function') {
                setStatus(slicingMode
                    ? 'Slicing: click virtual links to add/remove them from the slice. Their full realization down to the physical level is highlighted.'
                    : 'Slicing selection off.');
            }
        }

        // All layers in a link's realization (itself + everything reachable via realizedBy).
        function layerRealizationSet(layerId) {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const out = new Set();
            if (!lm) return out;
            const visit = (lid) => {
                if (!lid || out.has(lid)) return;
                const l = lm.layers[lid]; if (!l) return;
                out.add(lid);
                (l.realizedBy || []).forEach(visit);
            };
            visit(layerId);
            return out;
        }

        // The realization DESCENDANTS of the current selection (slice members minus the selected roots). These are
        // NOT independently selectable — they already belong to a selected higher link's realization.
        function sliceSubsumedLayers() {
            const m = computeSliceMembers();
            const sub = new Set();
            m.layers.forEach(id => { if (!sliceSelectedLayerIds.has(id)) sub.add(id); });
            return sub;
        }

        function isSliceLayerSelectable(layerId) {
            if (!layerId || sliceSelectedLayerIds.has(layerId)) return true;   // already-selected can be toggled off
            return !sliceSubsumedLayers().has(layerId);
        }

        function toggleSliceLayer(layerId) {
            if (!layerId) return;
            if (sliceSelectedLayerIds.has(layerId)) { sliceSelectedLayerIds.delete(layerId); sliceRerender(); return; }
            // (3) A lower-level link that realizes an already-selected higher link is not independently selectable.
            if (sliceSubsumedLayers().has(layerId)) {
                if (typeof setStatus === 'function') setStatus('That link already realizes a selected higher-level link — it is part of that slice already.', false);
                return;
            }
            // Selecting a higher link that subsumes already-selected lower link(s) → drop those (now redundant).
            const realiz = layerRealizationSet(layerId);
            Array.from(sliceSelectedLayerIds).forEach(sel => { if (sel !== layerId && realiz.has(sel)) sliceSelectedLayerIds.delete(sel); });
            sliceSelectedLayerIds.add(layerId);
            sliceRerender();
        }

        function removeSliceLayer(layerId) {
            if (!sliceSelectedLayerIds.has(layerId)) return;
            // Removing the LAST link while extracted → merge back smoothly (keep the selection through the fade so the
            // hidden architecture is restored), then clear the selection when the animation finishes.
            if (sliceExtracted && sliceSelectedLayerIds.size === 1) { pendingClearAfterMerge = true; setSliceExtracted(false); return; }
            sliceSelectedLayerIds.delete(layerId);
            if (sliceImport) { sliceImport.passIds.delete(layerId); sliceImport.failIds.delete(layerId); }
            if (sliceSelectedDetailId === layerId) sliceSelectedDetailId = null;
            sliceRerender();
        }

        function clearSliceSelection() {
            const wasImport = !!sliceImport;
            sliceImport = null;   // Clear / "Exit import" always leaves app-import mode (back to free slicing)
            sliceSelectedDetailId = null;
            if (!sliceSelectedLayerIds.size) { if (wasImport) sliceRerender(); return; }   // nothing selected → just exit
            // While extracted: merge back smoothly first, then clear when the animation finishes.
            if (sliceExtracted) { pendingClearAfterMerge = true; setSliceExtracted(false); return; }
            sliceSelectedLayerIds.clear();
            sliceRerender();
        }

        // All imported link ids (the canonical app-import set; pass ∪ fail). The list shows all of these in import mode.
        function sliceImportAllIds() {
            if (!sliceImport) return [];
            return [...sliceImport.passIds, ...sliceImport.failIds];
        }
        // App-import "−"/"+": toggle a link's membership in the ACTIVE selection (kept in the list either way, greyed
        // when deselected). The active selection drives the highlight + Extract; the pass/fail toggles are view-only.
        function toggleSliceImportLink(layerId) {
            if (!sliceImport || !layerId) return;
            if (sliceSelectedLayerIds.has(layerId)) {
                sliceSelectedLayerIds.delete(layerId);
                if (sliceSelectedDetailId === layerId) sliceSelectedDetailId = null; // deselecting "−" also hides its detail
            } else {
                sliceSelectedLayerIds.add(layerId);
            }
            sliceRerender();
        }

        // Click a list row → show/hide its detail (click again to close), like the App Level panel. Greyed/deselected
        // import links aren't inspectable (their detail is hidden), so ignore clicks on them.
        function selectSliceDetail(layerId) {
            if (!sliceSelectedLayerIds.has(layerId)) return;
            sliceSelectedDetailId = (sliceSelectedDetailId === layerId) ? null : layerId;
            renderSlicingPanel();
        }
        function setSliceReqChips(on) {
            if (!sliceImport) return;
            sliceImport.showReqChips = !!on;
            renderSlicingPanel();
        }

        // Import the kept underlying links of an Application-Level communication as the slice (pass/fail tagged).
        function sliceImportFromAppLevel(payload) {
            payload = payload || {};
            if (sliceExtracted) setSliceExtracted(false);   // never import on top of an extracted slice
            slicingMode = false;                            // import mode blocks free selection
            sliceSelectedLayerIds = new Set(payload.layerIds || []);
            sliceSelectedDetailId = null;
            sliceImport = {
                passIds: new Set(payload.passIds || []),
                failIds: new Set(payload.failIds || []),
                src: payload.src, dst: payload.dst,
                showPass: true, showFail: true, showReqChips: true,
                reqByLayer: payload.reqByLayer || {}   // layerId → { allPass, passCount, evaluableCount, rows } from the app-level eval
            };
            sliceRerender();
        }
        function setSliceImportFilter(which, on) {
            if (!sliceImport) return;
            if (which === 'pass') sliceImport.showPass = !!on;
            else if (which === 'fail') sliceImport.showFail = !!on;
            sliceRerender();
        }

        // ---- Save / Load slicing STATE (rides the saved config / exported JSON) ----
        // The underlying architecture saves via customTopology (levelModel) unchanged; this block carries the slice
        // SELECTION + the view prefs so a reloaded/imported config restores the same slice.
        function getSliceConfigState() {
            return {
                selectedLayerIds: Array.from(sliceSelectedLayerIds),
                extracted: sliceExtracted,
                contextOpacity: sliceContextOpacity,
                highlightColor: sliceHighlightColor,
                showFullPhysical: sliceShowFullPhysical,
                badge: { show: sliceBadgeShow, color: sliceBadgeColor, size: sliceBadgeSize, pos: sliceBadgePos }
            };
        }
        // Loading/importing a config RESETS the slice view to default (no selection, not extracted) — a stale
        // extracted/selected state from the previous architecture must not carry over. Called by applyConfig.
        function resetSliceState() {
            sliceSelectedLayerIds.clear();
            sliceImport = null;
            sliceSelectedDetailId = null;
            slicingMode = false;
            sliceExtracted = false; sliceExtractFactor = 1; sliceExtractAnim = null;
            sliceCameraSnapshot = null; sliceNodeSnapshot = null; sliceNodeAnim = null;
            if (sliceBadgeSprite) sliceBadgeSprite.visible = false;
        }
        // Post-render hook (after a load/import): refresh the panel + playground lock for the freshly reset state.
        function applySlicingConfigAfterRender() {
            renderSlicingPanel();
            updatePlaygroundLockForSlicing();
        }

        // ---- "Save extracted slice only": build a STANDALONE mini-architecture (the slice as its own closed model) ----
        // Machine ids are remapped to a compact 0..k-1 range so only the slice's machines + physical cables are
        // present; the top-of-slice link endpoints become this model's application/endpoint level (so it is "closed"
        // and unboxes on its own). Returns a customTopology object (same shape as serializeBaseTopology()).
        function buildSliceStandaloneTopology() {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm || !baseTopology) return null;
            const m = computeSliceMembers();
            if (!m.layers.size) return null;
            const srcAttrs = baseTopology.attributes || {};
            const srcLM = srcAttrs.levelModel || {};

            // 1) Involved machines → compact id remap.
            const involved = [];
            m.procs.forEach(pid => { const p = srcLM.processes[pid]; if (p && involved.indexOf(p.machineId) < 0) involved.push(p.machineId); });
            involved.sort((a, b) => a - b);
            const idMap = {}; involved.forEach((old, i) => { idMap[old] = i; });
            const remapPair = (key) => { const mm = String(key).split('_').map(Number); if (mm.length !== 2 || idMap[mm[0]] === undefined || idMap[mm[1]] === undefined) return null; const a = idMap[mm[0]], b = idMap[mm[1]]; return (a < b ? a + '_' + b : b + '_' + a); };
            const remapCable = (cableId) => { if (!cableId) return cableId; const parts = String(cableId).split('#'); const pk = remapPair(parts[0]); return pk ? pk + '#' + (parts[1] || 0) : null; };

            // 2) Filtered + remapped levelModel.
            const sub = { schema: srcLM.schema || 'rina-level-model-v1', nextId: srcLM.nextId || 1, processes: {}, layers: {}, bridges: {}, bandSnapshots: {}, topBand: 0, appBand: 0, closed: true };
            let topBand = 0;
            m.layers.forEach(id => { const l = srcLM.layers[id]; if (l && l.band > topBand) topBand = l.band; });
            m.procs.forEach(id => {
                const p = srcLM.processes[id]; if (!p) return;
                const c = JSON.parse(JSON.stringify(p));
                c.machineId = idMap[p.machineId];
                if (idMap[p.neighborId] !== undefined) c.neighborId = idMap[p.neighborId];
                c.coveredScopes = (c.coveredScopes || []).map(remapPair).filter(Boolean);
                c.lowerProcessIds = (c.lowerProcessIds || []).filter(x => m.procs.has(x));
                if (c.band === topBand) c.role = (c.marks && c.marks.appMarked) ? 'application' : 'stray';
                sub.processes[id] = c;
            });
            m.bridges.forEach(id => {
                const r = srcLM.bridges[id]; if (!r) return;
                const c = JSON.parse(JSON.stringify(r));
                c.machineId = idMap[r.machineId];
                c.memberProcessIds = (c.memberProcessIds || []).filter(x => m.procs.has(x));
                c.coveredScopes = (c.coveredScopes || []).map(remapPair).filter(Boolean);
                sub.bridges[id] = c;
            });
            m.layers.forEach(id => {
                const l = srcLM.layers[id]; if (!l) return;
                const c = JSON.parse(JSON.stringify(l));
                c.realizedBy = (c.realizedBy || []).filter(r => m.layers.has(r));
                c.coveredScopes = (c.coveredScopes || []).map(remapPair).filter(Boolean);
                if (c.cableId) c.cableId = remapCable(c.cableId);
                if (c.realization && c.realization.type === 'physical' && c.realization.linkId !== undefined) c.realization.linkId = remapPair(c.realization.linkId);
                sub.layers[id] = c;
            });
            sub.topBand = topBand; sub.appBand = topBand;

            // 3) Positions / adjacency / multiplicity for the involved machines + slice physical cables.
            const positions = involved.map(old => { const p = baseTopology.positions[old]; return { x: p.x, y: p.y || 0, z: p.z }; });
            const adjacency = positions.map(() => []);
            const multiplicity = {};
            const slicePairsOld = new Set();
            m.layers.forEach(id => { const l = srcLM.layers[id]; if (l && (l.band === 1 || (l.realization && l.realization.type === 'physical'))) { (l.coveredScopes || []).forEach(s => slicePairsOld.add(String(s))); if (l.cableId) slicePairsOld.add(String(l.cableId).split('#')[0]); } });
            slicePairsOld.forEach(oldKey => {
                const mm = String(oldKey).split('_').map(Number); if (mm.length !== 2) return;
                const a = idMap[mm[0]], b = idMap[mm[1]]; if (a === undefined || b === undefined) return;
                if (!adjacency[a].includes(b)) adjacency[a].push(b);
                if (!adjacency[b].includes(a)) adjacency[b].push(a);
                const nk = (a < b ? a + '_' + b : b + '_' + a);
                multiplicity[nk] = (baseTopology.multiplicity && baseTopology.multiplicity[oldKey]) || 1;
            });

            // 4) Remap physical attrs (keys are machine-id-based) + carry the rest of attributes; swap in the sub levelModel.
            const attrs = JSON.parse(JSON.stringify(srcAttrs));
            if (attrs.physicalNodes) { const pn = {}; involved.forEach(old => { if (attrs.physicalNodes[old]) pn[idMap[old]] = attrs.physicalNodes[old]; }); attrs.physicalNodes = pn; }
            if (attrs.physicalLinks) { const pl = {}; Object.keys(attrs.physicalLinks).forEach(k => { const parts = k.split('#'); const np = remapPair(parts[0]); if (np) pl[np + '#' + (parts[1] || 0)] = attrs.physicalLinks[k]; }); attrs.physicalLinks = pl; }
            attrs.levelModel = sub;

            const edges = []; Object.keys(multiplicity).forEach(k => { const mm = k.split('_').map(Number); edges.push([mm[0], mm[1]]); });
            return { schema: 'rina-playground-topology-v1', positions, adjacency, edges, multiplicity, attributes: attrs };
        }

        // Click handler (called from the pointer dispatcher with priority while slicing mode is on). Toggles the
        // clicked virtual link; consumes the click only when a link was hit (misses fall through → camera orbit).
        function handleSliceSelectClick(event) {
            if (sliceImport) return false;   // app-import mode: only the imported links — no free selection
            if (!slicingMode || !slicingAvailable()) return false;
            if (typeof pickInspectableObjectFromEvent !== 'function') return false;
            const picked = pickInspectableObjectFromEvent(event, { preferLinks: true });   // slicing targets links
            if (!picked || !picked.object) return false;
            const u = picked.object.userData || {};
            if (u.lmKind !== 'layer' || !u.levelLayerId) return false;
            event.preventDefault(); event.stopPropagation();
            toggleSliceLayer(u.levelLayerId);
            return true;
        }

        // ---- Panel ----
        function sliceLayerLabel(lid) {
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const l = lm && lm.layers[lid];
            if (!l) return { band: '?', a: '?', b: '?' };
            const pa = lm.processes[l.endA], pb = lm.processes[l.endB];
            return { band: l.band, a: pa ? pa.machineId : '?', b: pb ? pb.machineId : '?' };
        }

        // Composed attribute VALUE rows for one sliced link (latency, bandwidth, reliability, …), formatted like the
        // App Level detail. Returns the rows HTML; takes the already-derived attrs to avoid recomputing.
        function sliceLinkValueRows(attrs) {
            const recs = Object.values(attrs || {}).filter(r => r && !(typeof isUnassignedAttributeValue === 'function' && isUnassignedAttributeValue(r.value)));
            if (!recs.length) return '<div class="app-level-readout">No composed values.</div>';
            return recs.map(rec => {
                const u = (typeof appCommDisplayUnit === 'function') ? appCommDisplayUnit(rec.unit) : (rec.unit || '');
                const val = (typeof appCommFormatAttrValue === 'function') ? appCommFormatAttrValue(rec) : rec.value;
                return `<div class="app-link-attr"><span>${escapeHtml(rec.name)}</span><span>${val}${u ? ' ' + escapeHtml(u) : ''}</span></div>`;
            }).join('');
        }

        // SLA-category classification chips for one sliced link (always available): per category, the achieved band
        // (+ its value) vs its target with a pass/fail/neutral symbol. Reuses evaluateLinkCategories on derived attrs.
        function sliceLinkSlaChips(attrs, ref) {
            if (typeof evaluateLinkCategories !== 'function') return '';
            const cats = evaluateLinkCategories(attrs || {}, ref);
            if (!cats.length) return '<div class="app-level-readout">No SLA categories defined.</div>';
            return cats.map(c => {
                const status = c.pass === true ? 'pass' : (c.pass === false ? 'fail' : 'skip');
                const sym = c.pass === true ? '✓' : (c.pass === false ? '✗' : '—');
                const u = (typeof appCommDisplayUnit === 'function') ? appCommDisplayUnit(c.unit) : (c.unit || '');
                const valPart = c.hasValue && typeof formatNum === 'function' ? ` · ${formatNum(c.value)}${u ? ' ' + escapeHtml(u) : ''}` : '';
                const achieved = c.hasValue ? escapeHtml(c.achievedBand) : 'NaN';
                const target = c.hasTarget ? ` · target ${escapeHtml(c.targetBand)}` : ' · no target';
                const detail = `${achieved}${valPart}${target}`;
                return `<div class="app-level-chip ${status}"><span class="chip-name">${escapeHtml(c.name)}</span><span class="chip-detail">${detail}</span><span class="chip-status">${sym}</span></div>`;
            }).join('');
        }

        // Render the detail for the selected slice list item: composed VALUES + the link's SLA-category classification
        // (always, both modes), plus — in app-import mode, when the "App reqs" toggle is on — the application-requirement
        // comparison chips the link carried. Only SELECTED links show detail (so deselecting via "−" hides it).
        function renderSliceLinkDetail() {
            const el = document.getElementById('sliceLinkDetail');
            if (!el) return;
            const lid = sliceSelectedDetailId;
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const layer = lid && lm && lm.layers[lid];
            // Detail shows only for a link that is part of the active selection (in import mode that excludes the
            // greyed/deselected links — so clicking "−" hides its detail).
            if (!lid || !layer || !sliceSelectedLayerIds.has(lid)) { el.innerHTML = ''; el.style.display = 'none'; return; }
            el.style.display = '';
            const d = sliceLayerLabel(lid);
            const attrs = (typeof deriveLevelLayerAttributes === 'function') ? (deriveLevelLayerAttributes(layer) || {}) : {};
            const ref = (typeof slaLinkRef === 'function')
                ? slaLinkRef({ inspectType: 'levelLink', levelLayerId: lid, slaRef: (typeof levelLayerSlaRef === 'function') ? levelLayerSlaRef(layer) : null })
                : ('lm_' + lid);

            let html = `<div class="app-link-detail-head">${escapeHtml(`Level ${d.band} · Node ${d.a} – Node ${d.b}`)}</div>`;
            html += `<div class="app-level-section-title">Composed values</div>`;
            html += `<div class="app-link-detail-attrs">${sliceLinkValueRows(attrs)}</div>`;
            html += `<div class="app-level-section-title">SLA classification</div>${sliceLinkSlaChips(attrs, ref)}`;
            if (sliceImport && sliceImport.showReqChips && sliceImport.reqByLayer && sliceImport.reqByLayer[lid]) {
                const rec = sliceImport.reqByLayer[lid];
                const chips = (typeof buildReqChip === 'function') ? (rec.rows || []).map(buildReqChip).join('') : '';
                const verdict = rec.allPass ? 'meets all requirements' : 'does not meet all requirements';
                html += `<div class="app-level-section-title ${rec.allPass ? 'pass' : 'fail'}">Application requirements — ${verdict}</div>` +
                    (chips || '<div class="app-level-readout">No requirements compared.</div>');
            }
            el.innerHTML = html;
        }

        function renderSlicingPanel() {
            const available = slicingAvailable();   // OPERATIONS (closed && not in the Playground)
            // The panel is CLICKABLE/enabled whenever the architecture is closed — even while the Playground is open
            // — so the user can jump straight Playground → Slicing (the active-workspace controller handles the
            // switch). Only the operations below stay gated on `available`.
            const enabled = (typeof levelUnboxActive === 'function') && levelUnboxActive();
            const selectBtn = document.getElementById('sliceSelectBtn');
            const clearBtn = document.getElementById('sliceClearBtn');
            const hintEl = document.getElementById('sliceHint');
            const countEl = document.getElementById('sliceCount');
            const listEl = document.getElementById('sliceList');
            const summaryEl = document.getElementById('sliceSummary');
            if (!selectBtn) return;   // panel not in DOM yet

            // When slicing isn't available (architecture not fully unboxed, or the Playground is open) just COLLAPSE
            // + DISABLE the whole panel and relabel its title — simpler than per-control hints. Re-enables on unbox.
            const slPanel = document.getElementById('slicing-panel');
            if (slPanel) {
                slPanel.classList.toggle('viz-disabled', !enabled);
                const titleEl = slPanel.querySelector('.viz-group-title');
                if (titleEl) titleEl.textContent = enabled ? 'Slicing' : 'Slicing (Initialize first)';
                const header = slPanel.querySelector('.viz-group-header');
                if (header) header.title = enabled
                    ? (slPanel.classList.contains('viz-collapsed') ? 'Expand Slicing panel' : 'Collapse Slicing panel')
                    : 'Build & close the architecture first (Initialize, or Lock → Close Recursion). Opening this then reveals the architecture.';
                if (!enabled && !slPanel.classList.contains('viz-collapsed') && typeof setVizGroupCollapsed === 'function') {
                    setVizGroupCollapsed(slPanel, true);   // collapse only when not even closed (the controller owns open/close otherwise)
                }
            }

            const colorEl = document.getElementById('selectionColor');
            if (colorEl && colorEl.value.toLowerCase() !== sliceHighlightColor.toLowerCase()) colorEl.value = sliceHighlightColor;
            applySliceTintVar();
            const dimEl = document.getElementById('sliceContextOpacity');
            if (dimEl && Number(dimEl.value) !== sliceContextOpacity) dimEl.value = sliceContextOpacity;
            const dimVal = document.getElementById('sliceContextOpacityVal');
            if (dimVal) dimVal.textContent = Math.round(sliceContextOpacity * 100) + '%';
            const physEl = document.getElementById('sliceShowPhysical');
            if (physEl) physEl.checked = sliceShowFullPhysical;

            if (!available && slicingMode) slicingMode = false;   // lost availability → drop selection mode
            selectBtn.disabled = !available || sliceExtracted || !!sliceImport;   // no free selection while extracted or in app-import
            selectBtn.textContent = slicingMode ? 'Done selecting' : 'Select links';
            selectBtn.classList.toggle('active', slicingMode);
            // "Next action" highlight: glow when the panel is usable but the user hasn't started selecting yet
            // (not in select mode, nothing selected). Turns off on click (mode entered) / once a link is selected.
            selectBtn.classList.toggle('mini-primary', available && !sliceExtracted && !sliceImport && !slicingMode && sliceSelectedLayerIds.size === 0);

            // App-import controls (header + pass/fail toggles) — shown only when the slice came from the App Level panel.
            const importCtl = document.getElementById('sliceImportControls');
            if (importCtl) {
                if (sliceImport) {
                    importCtl.style.display = '';
                    const total = sliceSelectedLayerIds.size;
                    const passN = Array.from(sliceSelectedLayerIds).filter(id => sliceImport.passIds.has(id)).length;
                    const head = document.getElementById('sliceImportHead');
                    if (head) head.textContent = `Imported: Machine ${sliceImport.src} → Machine ${sliceImport.dst} · ${total} link${total !== 1 ? 's' : ''} (${passN} pass / ${total - passN} fail)`;
                    const passT = document.getElementById('sliceShowPassing'); if (passT) passT.checked = sliceImport.showPass;
                    const failT = document.getElementById('sliceShowFailing'); if (failT) failT.checked = sliceImport.showFail;
                    const reqT = document.getElementById('sliceShowReqChips'); if (reqT) reqT.checked = sliceImport.showReqChips !== false;
                } else {
                    importCtl.style.display = 'none';
                }
            }
            if (clearBtn) {
                if (sliceImport) {
                    // In app-import mode "Exit import" is the always-available way back to free slicing (even at 0
                    // selected, and while extracted — clearSliceSelection merges back first, then clears).
                    clearBtn.textContent = 'Exit import';
                    clearBtn.disabled = !available;
                } else {
                    // "Clear" stays active while extracted too (Merge Slice mode): it merges back, then clears.
                    clearBtn.textContent = 'Clear';
                    clearBtn.disabled = !available || sliceSelectedLayerIds.size === 0;
                }
            }
            const extractBtn = document.getElementById('sliceExtractBtn');
            if (extractBtn) {
                extractBtn.disabled = !(sliceExtracted || (available && sliceSelectedLayerIds.size > 0));
                extractBtn.textContent = sliceExtracted ? 'Merge Slice' : 'Extract Slice';
                extractBtn.classList.toggle('active', sliceExtracted);
            }
            const dimSlider = document.getElementById('sliceContextOpacity');
            if (dimSlider) dimSlider.disabled = sliceExtracted;     // dim has no effect while extracted (rest hidden)

            // Badge controls — enabled ONLY while extracted.
            const badgeShowEl = document.getElementById('sliceBadgeShow');
            const badgeColorEl = document.getElementById('sliceBadgeColor');
            const badgeSizeEl = document.getElementById('sliceBadgeSize');
            if (badgeShowEl) { badgeShowEl.checked = sliceBadgeShow; badgeShowEl.disabled = !sliceExtracted; }
            if (badgeColorEl) { if (badgeColorEl.value.toLowerCase() !== sliceBadgeColor.toLowerCase()) badgeColorEl.value = sliceBadgeColor; badgeColorEl.disabled = !sliceExtracted; }
            if (badgeSizeEl) { if (Number(badgeSizeEl.value) !== sliceBadgeSize) badgeSizeEl.value = sliceBadgeSize; badgeSizeEl.disabled = !sliceExtracted; }
            const badgeRow = document.getElementById('sliceBadgeRow');
            if (badgeRow) badgeRow.classList.toggle('is-disabled', !sliceExtracted);

            // Only the first row (Select links · Clear · Highlight swatch) is always visible. Dim/Extract/Badge/Save
            // rows appear only once a slice is selected.
            const hasSel = sliceSelectedLayerIds.size > 0;
            // (Save Slice now lives in sliceExtractRow next to Extract Slice — no separate sliceSaveRow.)
            ['sliceDimRow', 'sliceExtractRow', 'sliceBadgeRow'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.style.display = hasSel ? '' : 'none';
            });
            const saveBtn = document.getElementById('sliceSaveOnlyBtn');
            if (saveBtn) saveBtn.disabled = !sliceExtracted;   // standalone slice export only while extracted

            if (hintEl) hintEl.style.display = 'none';   // panel is collapsed+disabled when unavailable; no inline hint needed

            const importMode = !!sliceImport;
            const listIds = importMode ? sliceImportAllIds() : Array.from(sliceSelectedLayerIds);
            const n = sliceSelectedLayerIds.size;
            if (countEl) {
                if (importMode) countEl.textContent = `${n} of ${listIds.length} link${listIds.length !== 1 ? 's' : ''} selected.`;
                else countEl.textContent = n === 0 ? 'No links selected.' : `${n} link${n > 1 ? 's' : ''} selected.`;
            }

            if (listEl) {
                listEl.innerHTML = listIds.map(lid => {
                    const d = sliceLayerLabel(lid);
                    let chip = '', rowExtra = '', sym = '✕', act = 'remove', ttl = 'Remove from slice';
                    if (importMode) {
                        const isFail = sliceImport.failIds.has(lid);
                        if (isFail ? !sliceImport.showFail : !sliceImport.showPass) return '';   // hidden by a pass/fail view toggle
                        chip = isFail ? '<span class="slice-pf-chip fail">FAIL</span>' : '<span class="slice-pf-chip pass">PASS</span>';
                        const selected = sliceSelectedLayerIds.has(lid);
                        if (!selected) rowExtra = ' deselected';
                        sym = selected ? '−' : '+'; act = 'toggle';
                        ttl = selected ? 'Deselect (kept in list, greyed)' : 'Re-select this link';
                    }
                    const selCls = (sliceSelectedDetailId === lid) ? ' selected' : '';
                    return `<div class="slice-list-row${rowExtra}${selCls}" data-slice-row="${lid}" role="button" tabindex="0" title="Click to see this link's SLA classification">` +
                        `<span>Level ${d.band} · Node ${d.a} – Node ${d.b}</span>${chip}` +
                        `<button class="slice-list-remove" type="button" data-slice-${act}="${lid}" title="${ttl}" aria-label="${ttl}">${sym}</button></div>`;
                }).join('');
                listEl.querySelectorAll('[data-slice-row]').forEach(row => {
                    row.addEventListener('click', () => selectSliceDetail(row.getAttribute('data-slice-row')));
                });
                listEl.querySelectorAll('[data-slice-remove]').forEach(btn => {
                    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); removeSliceLayer(btn.getAttribute('data-slice-remove')); });
                });
                listEl.querySelectorAll('[data-slice-toggle]').forEach(btn => {
                    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleSliceImportLink(btn.getAttribute('data-slice-toggle')); });
                });
            }
            renderSliceLinkDetail();

            if (summaryEl) {
                if (n === 0) { summaryEl.textContent = ''; }
                else {
                    const m = computeSliceMembers();
                    const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
                    const bands = new Set();
                    let physCables = 0;
                    if (lm) m.layers.forEach(lid => {
                        const l = lm.layers[lid]; if (!l) return;
                        bands.add(l.band);
                        if (l.band === 1 || (l.realization && l.realization.type === 'physical')) physCables++;
                    });
                    summaryEl.innerHTML = `Touches <strong>${bands.size}</strong> level${bands.size > 1 ? 's' : ''} · ` +
                        `<strong>${m.layers.size}</strong> link${m.layers.size > 1 ? 's' : ''} · ` +
                        `<strong>${m.bridges.size}</strong> bridge${m.bridges.size !== 1 ? 's' : ''} · ` +
                        `<strong>${physCables}</strong> physical cable${physCables !== 1 ? 's' : ''}.`;
                }
            }

            updatePlaygroundLockForSlicing();
        }

        // (2) When the Slicing panel is expanded AND a slice is selected, the Playground must not be entered
        // (the slice highlight lives on the unboxed model). Disable the Playground panel header until the
        // selection is cleared or the Slicing panel is collapsed.
        function updatePlaygroundLockForSlicing() {
            // The Playground is NO LONGER disabled by a slice selection. Switching to it from Slicing/App Level goes
            // through setActiveWorkspace(), which confirms then clears (the active-workspace model). Just clear any
            // stale lock + keep a normal title. (Kept as a function so its existing callers stay valid.)
            const pg = document.getElementById('playground-panel');
            if (!pg) return;
            pg.classList.remove('viz-disabled');
            const header = pg.querySelector('.viz-group-header');
            if (header) header.title = pg.classList.contains('viz-collapsed') ? 'Expand playground panel' : 'Collapse playground panel';
        }

        // Called when the Slicing panel header is toggled. Collapsing exits "Select links" mode (keeps the
        // selection); re-opening with a non-empty selection re-enters select mode (button shows "Done selecting").
        function onSlicingPanelToggled() {
            const sl = document.getElementById('slicing-panel');
            if (!sl) return;
            const collapsed = sl.classList.contains('viz-collapsed');
            if (collapsed) { if (slicingMode) setSlicingMode(false); }
            else {
                // Opening on a closed-but-boxed architecture: snap it to expanded FIRST (no animation).
                if (slicingAvailable() && typeof revealClosedArchitectureInstant === 'function') revealClosedArchitectureInstant();
                if (!sliceImport && sliceSelectedLayerIds.size > 0 && !sliceExtracted && slicingAvailable() && !slicingMode) setSlicingMode(true);
            }
            updatePlaygroundLockForSlicing();
            renderSlicingPanel();   // refresh the "Select links" next-action highlight on open/close
        }

        // Re-evaluate availability whenever the level-model state changes (called from updateLevelModelControls).
        function updateSlicingPanelAvailability() { renderSlicingPanel(); }

        function wireSlicingPanel() {
            loadSlicePrefs();
            const selectBtn = document.getElementById('sliceSelectBtn');
            if (selectBtn) selectBtn.addEventListener('click', () => setSlicingMode(!slicingMode));
            const clearBtn = document.getElementById('sliceClearBtn');
            if (clearBtn) clearBtn.addEventListener('click', clearSliceSelection);
            const passT = document.getElementById('sliceShowPassing');
            if (passT) passT.addEventListener('change', () => setSliceImportFilter('pass', passT.checked));
            const failT = document.getElementById('sliceShowFailing');
            if (failT) failT.addEventListener('change', () => setSliceImportFilter('fail', failT.checked));
            const reqT = document.getElementById('sliceShowReqChips');
            if (reqT) reqT.addEventListener('change', () => setSliceReqChips(reqT.checked));
            const colorEl = document.getElementById('selectionColor');
            if (colorEl) {
                colorEl.value = sliceHighlightColor;
                const code = document.getElementById('selectionColorCode'); if (code) code.textContent = sliceHighlightColor;
                const row = colorEl.closest ? colorEl.closest('.selection-color-row') : null;
                if (row) { row.style.setProperty('--plane-color', sliceHighlightColor); row.style.setProperty('--plane-glow', `${sliceHighlightColor}55`); }
                colorEl.addEventListener('input', () => setSliceHighlightColor(colorEl.value));
            }
            const dimEl = document.getElementById('sliceContextOpacity');
            if (dimEl) { dimEl.value = sliceContextOpacity; dimEl.addEventListener('input', () => setSliceContextOpacity(dimEl.value)); }
            const physEl = document.getElementById('sliceShowPhysical');
            if (physEl) { physEl.checked = sliceShowFullPhysical; physEl.addEventListener('change', () => setSliceShowFullPhysical(physEl.checked)); }
            const extractBtn = document.getElementById('sliceExtractBtn');
            if (extractBtn) extractBtn.addEventListener('click', toggleSliceExtracted);
            const saveOnlyBtn = document.getElementById('sliceSaveOnlyBtn');
            if (saveOnlyBtn) saveOnlyBtn.addEventListener('click', () => { if (typeof exportExtractedSliceOnly === 'function') exportExtractedSliceOnly(); });
            const badgeShowEl = document.getElementById('sliceBadgeShow');
            if (badgeShowEl) badgeShowEl.addEventListener('change', () => setSliceBadgeShow(badgeShowEl.checked));
            const badgeColorEl = document.getElementById('sliceBadgeColor');
            if (badgeColorEl) { badgeColorEl.value = sliceBadgeColor; badgeColorEl.addEventListener('input', () => setSliceBadgeColor(badgeColorEl.value)); }
            const badgeSizeEl = document.getElementById('sliceBadgeSize');
            if (badgeSizeEl) { badgeSizeEl.value = sliceBadgeSize; badgeSizeEl.addEventListener('input', () => setSliceBadgeSize(badgeSizeEl.value)); }
            initSliceBadgeDrag();
            renderSlicingPanel();
        }
