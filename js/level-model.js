        // ===================================================================================
        // Recursive Level Model (Pre-Phase-C) — render + interaction.
        // Feature flag: recursiveLevelModel. The level-independent lineage hierarchy lives in
        // baseTopology.attributes.levelModel (processes / layers / bridges). "Band" is a pure
        // visualization plane; bandHeight(b) = b * planeHeightSpacing (band 0 = the physical Wire).
        //   Level 1 (band 1): 1:1 substrate of the physical plane — one split process per incident
        //     link at each machine + one 1:1 layer per physical link. Immutable, NON-interactive.
        //   Level 2 (band 2): an editable clone of Level 1. The user applies three marks per process:
        //     ingress/egress (port, exposed up), application (endpoint at top, never bridge), or
        //     combine ≥2 same-machine processes into a bridge. Marks persist in the levelModel.
        // See docs/developer/RECURSIVE_MODEL_AND_AUTO_MODE.md (Recursive Level Model). (T3 = Level 1 + lock; T4 = Level 2 + marks.)
        // ===================================================================================

        let levelProcessGap = 1.3;       // same-machine split-process radius (world units; gap slider)
        let levelBandSpacing = 16;       // vertical spacing between bands (world units; spacing slider)
        let levelProcAngles = {};        // proc.id → angle around its machine (angular spread; computed per render)
        let levelHaloOpacity = 0.28;     // opacity of the selection halo (slider)
        let levelDimSelection = new Set();  // bands checked in "Dim Levels" — rendered faded at levelDimOpacity (view chrome)
        let levelDimOpacity = 0.35;         // opacity for dimmed bands (Dim opacity slider; 0 = fully hidden)
        let levelDimLockedMode = false;     // "Dim locked levels" toggle: auto-select+lock all bands except the top one
        let levelRiseAnim = null;           // { t0, dur } while a rise animation is playing (duration from Animation speed)
        // Unbox collapse/expand (1a): one progress drives every band's render height + fade. 1 = full ragged
        // bands (editing in the playground); 0 = collapsed flat onto the Wire (only the Wire frame shows) ready
        // to unbox. View chrome — NOT persisted. Bands reveal/fold bottom-up via per-band segment timing.
        let levelUnboxProgress = 1;         // [0,1]
        let levelUnboxTop = 1;              // cached topBand for segment timing (set in computeLevelLayout)
        let levelUnboxAnim = null;          // truthy while a collapse/expand animation is running
        // T8.4b path expansion (multipath view; view chrome, not persisted). Off by default → simple structure.
        let levelExpandOn = true;           // master toggle (ON by default — routes fan; toggle off to club)
        let levelExpandBands = new Set();   // bands on which expansion is shown (empty = all bands while On)
        let levelExpandOverCap = 0;         // routes hidden by the K/N caps last render (for the status note)
        let levelBadgeViews = new Set();    // Overlays name-badge toggles: machineName | levelName | linkName | pathCount (Task F)
        let levelGridBands = new Set([0]);  // bands whose grid plane is shown (default: Wire/physical only) (Task F-d)
        let levelGridOpacity = 0.14;        // shared grid-plane opacity (persisted across sessions)
        let levelLinkStyle = 'solid';       // virtual (level) link line: solid | dashed | dotted (physical Wire is always solid)
        let levelStrutStyle = 'solid';      // vertical riser/strut line: solid | dashed | dotted
        let levelModelGroup = null;      // THREE.Group holding all rendered Level-Model objects
        let levelToolMode = 'none';      // 'none' | 'port' | 'app' | 'bridge' | 'clear'
        let levelSelection = new Set();  // process ids currently selected (shown with a colored halo)
        let levelMergeAnimating = false; // true while a bridge-merge animation is playing

        function getLevelModel() {
            if (!baseTopology) return null;
            ensureBaseAttributes(false);
            if (!baseTopology.attributes.levelModel) baseTopology.attributes.levelModel = createEmptyLevelModel();
            return baseTopology.attributes.levelModel;
        }

        // Per-band reveal progress for the unbox collapse/expand (1a). Bottom-up segment timing: band 1 reveals
        // first (and folds down last), the top band reveals last. Returns an eased 0→1 for the given band at the
        // current levelUnboxProgress; 1 when fully expanded. Drives BOTH the band's render height and its fade.
        function levelBandSegProgress(band) {
            if (levelUnboxProgress >= 0.999) return 1;
            if (!band || band <= 0) return 1;            // Wire (band 0) is always present
            const top = Math.max(1, levelUnboxTop || 1);
            const segLen = 1 / top;
            const segStart = (band - 1) * segLen;
            const t = Math.max(0, Math.min(1, (levelUnboxProgress - segStart) / segLen));
            return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // easeInOutCubic
        }

        // Band height used for rendering: full height (band * spacing) scaled by the unbox reveal so the whole
        // ragged structure collapses onto the Wire (progress 0) and rises back into place (progress 1).
        function levelBandHeight(band) {
            const full = band * levelBandSpacing;
            if (levelUnboxProgress >= 0.999 || !band || band <= 0) return full;
            return full * levelBandSegProgress(band);
        }

        // Angular spread (T8.4): give every process at a (machine, band) a distinct angle around its machine so
        // 3+ split processes — or neighbours in similar directions — don't overlap. Base angle points toward the
        // neighbour; if the group is crowded (any gap < minSep) the angles are distributed evenly around the
        // circle (links still connect correctly — only the offset position changes). Bridge members are excluded
        // (they merge into the bridge's centre sphere). Recomputed each render into levelProcAngles.
        function computeLevelProcAngles(lm) {
            levelProcAngles = {};
            if (!lm || !baseTopology) return;
            const groups = {};
            Object.values(lm.processes).forEach(p => {
                if (p.marks && p.marks.bridgeGroupId) return; // merged into the bridge sphere
                const k = p.machineId + '|' + (p.band || 1);
                (groups[k] = groups[k] || []).push(p);
            });
            Object.values(groups).forEach(procs => {
                const mp = baseTopology.positions[procs[0].machineId];
                const wa = procs.map(p => {
                    const np = (p.neighborId !== undefined && p.neighborId !== null) ? baseTopology.positions[p.neighborId] : null;
                    return { p, base: (mp && np) ? Math.atan2(np.z - mp.z, np.x - mp.x) : 0 };
                });
                wa.sort((a, b) => a.base - b.base);
                const k = wa.length;
                if (k === 1) { levelProcAngles[wa[0].p.id] = wa[0].base; return; }
                const minSep = Math.min((2 * Math.PI) / k, 0.5);
                let crowded = false;
                for (let i = 0; i < k; i++) {
                    const gap = ((wa[(i + 1) % k].base - wa[i].base) + 2 * Math.PI) % (2 * Math.PI);
                    if (gap < minSep - 1e-6) { crowded = true; break; }
                }
                if (!crowded) { wa.forEach(w => { levelProcAngles[w.p.id] = w.base; }); }
                else { const start = wa[0].base; wa.forEach((w, i) => { levelProcAngles[w.p.id] = start + i * (2 * Math.PI / k); }); }
            });
        }
        function lmNewId(lm, prefix) { return prefix + (lm.nextId++); }

        // Build one editable-copy link (two endpoint processes + a layer) at `band`. `link` describes the
        // effective link: { mA, mB, scopes, kind:'physical'|'virtual', lowerA, lowerB, realization, appA, appB }.
        // lowerA/lowerB are the process ids one realization-step below (for risers); appA/appB carry app marks up.
        // NOTE: `lowerProcessIds` is an ARRAY but in practice holds 0 or 1 element — a process's riser points at its
        // single lower-band process (its realization one step down). It's created here as `[x]` and read everywhere as
        // `[0]`; the array shape is historical/extensible, so don't assume length > 1.
        function lmCreateLink(lm, link, band) {
            const pA = lmNewId(lm, 'p'), pB = lmNewId(lm, 'p');
            lm.processes[pA] = {
                id: pA, machineId: link.mA, neighborId: link.mB, band, kind: link.kind || 'physical',
                role: link.appA ? 'application' : 'port', layerId: null,
                coveredScopes: (link.scopes || []).slice(), lowerProcessIds: link.lowerA ? [link.lowerA] : [],
                marks: { exposed: !!link.appA, appMarked: !!link.appA, bridgeGroupId: null }
            };
            lm.processes[pB] = {
                id: pB, machineId: link.mB, neighborId: link.mA, band, kind: link.kind || 'physical',
                role: link.appB ? 'application' : 'port', layerId: null,
                coveredScopes: (link.scopes || []).slice(), lowerProcessIds: link.lowerB ? [link.lowerB] : [],
                marks: { exposed: !!link.appB, appMarked: !!link.appB, bridgeGroupId: null }
            };
            const lid = lmNewId(lm, 'l');
            const realization = link.realization || { type: 'physical' };
            lm.layers[lid] = {
                id: lid, band, endA: pA, endB: pB, kind: link.kind || 'physical',
                coveredScopes: (link.scopes || []).slice(),
                // R1 — explicit realization mapping. `realizedBy` = the lower-band layer ids that realize this
                // link (empty for physical leaves; one id for a lift; the route's lower links for a contraction).
                // `cableId` = stable per-cable identity (`pairKey#lane`) carried up the lift chain so a higher
                // link can bind to the EXACT parallel cable it uses (drives per-cable attributes/SLA in R3).
                realizedBy: (link.realizedBy || []).slice(),
                realization,
                // routeCount: legacy fan hint (each parallel cable is now its own layer, so this is 1 for
                // per-cable layers; kept only as the optional "distinct sibling routes" badge count — R1).
                routeCount: Math.max(1, Math.round(link.routeCount || 1))
            };
            if (realization.type === 'physical' && realization.linkId !== undefined && realization.lane !== undefined) {
                lm.layers[lid].cableId = realization.linkId + '#' + realization.lane;
            } else if (link.cableId) {
                lm.layers[lid].cableId = link.cableId;
            }
            return { layerId: lid, pA, pB };
        }

        // Option A — create a LAYER between two EXISTING processes (no new endpoint processes). Used at lock-up so
        // that many links (parallel cables / per-route contractions) incident to the same terminal SHARE one risen
        // endpoint process instead of each spawning its own (which exploded the application-endpoint count).
        function lmCreateLayerBetween(lm, pA, pB, link, band) {
            const lid = lmNewId(lm, 'l');
            const realization = link.realization || { type: 'lift' };
            lm.layers[lid] = {
                id: lid, band, endA: pA, endB: pB, kind: link.kind || 'physical',
                coveredScopes: (link.scopes || []).slice(),
                realizedBy: (link.realizedBy || []).slice(),
                realization,
                routeCount: Math.max(1, Math.round(link.routeCount || 1))
            };
            if (realization.type === 'physical' && realization.linkId !== undefined && realization.lane !== undefined) {
                lm.layers[lid].cableId = realization.linkId + '#' + realization.lane;
            } else if (link.cableId) {
                lm.layers[lid].cableId = link.cableId;
            }
            return lid;
        }

        // ---- Build: Level 1 (1:1 physical substrate) + Level 2 (editable copy) ----
        // Lock physical shows BOTH Level 1 and Level 2, identical (Level 1 = 1:1 split-process mirror of the
        // physical links; Level 2 = an editable clone). When the user later adds a level, the rise/merge rule
        // (mergeRedundantLevels) removes the redundant lower copies so no two consecutive levels share a
        // same-scope link. Level 1 risers reach the Wire (machines).
        function buildLevelModelLevel1() {
            if (!baseTopology) return null;
            ensureBaseAttributes(false);
            const lm = createEmptyLevelModel();
            const adj = baseTopology.adjacency || [];
            const mult = baseTopology.multiplicity || {};
            for (let a = 0; a < adj.length; a++) {
                (adj[a] || []).forEach(b => {
                    if (a >= b) return;
                    const key = pairKey(a, b);
                    const m = Math.max(1, mult[key] || 1);
                    // R1 — ONE base layer per parallel CABLE (lane 0..m-1). Each cable is its own link so it can
                    // carry its own attributes/SLA (per-lane physicalLinks record) and be bound to by a higher
                    // level's realization mapping. (Was a single layer per pair with routeCount = multiplicity.)
                    for (let lane = 0; lane < m; lane++) {
                        lmCreateLink(lm, {
                            mA: a, mB: b, scopes: [key], kind: 'physical',
                            realizedBy: [],
                            realization: { type: 'physical', linkId: key, lane }
                        }, 1); // no lowerA/B → empty lineage → risers go to the Wire (machines)
                    }
                });
            }
            lm.topBand = 1;
            baseTopology.attributes.levelModel = lm;
            return lm;
        }

        // Level 2: editable 1:1 clone of Level 1 (shown identical at lock physical; risers point to Level 1).
        function buildLevelModelLevel2() {
            const lm = getLevelModel();
            if (!lm) return;
            Object.values(lm.layers).filter(l => l.band === 1).forEach(l1 => {
                const a = lm.processes[l1.endA], b = lm.processes[l1.endB];
                if (!a || !b) return;
                lmCreateLink(lm, {
                    mA: a.machineId, mB: b.machineId, scopes: l1.coveredScopes.slice(), kind: l1.kind || 'physical',
                    lowerA: a.id, lowerB: b.id,
                    realizedBy: [l1.id],            // R1 — this Level-2 cable is realized by its Level-1 cable
                    cableId: l1.cableId,            // carry the per-cable identity up the lift chain
                    realization: { type: 'lift', lowerLayerId: l1.id, lane: (l1.realization && l1.realization.lane) }
                }, 2);
            });
            lm.topBand = 2;
        }

        // ---- Rendering ----
        function clearLevelModelScene() {
            if (levelModelGroup) {
                if (typeof networkGroup !== 'undefined' && networkGroup) networkGroup.remove(levelModelGroup);
                levelModelGroup.traverse(o => {
                    if (o.geometry && o.geometry.dispose) o.geometry.dispose();
                    if (o.material && o.material.dispose) o.material.dispose();
                });
                levelModelGroup = null;
            }
        }

        function levelBandColor(band) {
            const input = document.getElementById(`colorPlane${band}`);
            return hexToThreeColor(input ? input.value : '#00f5d4');
        }

        // A process's own color: bridge members use the bridge color; everything else (including
        // application endpoints) uses the PLANE (band) color — the app-colored wireframe cube
        // (added in render) is what marks an application endpoint. Selection is shown via a halo.
        function levelProcessColor(proc) {
            if (proc.role === 'stray') return autoColor();   // auto-classified endpoint at close
            if (proc.marks && proc.marks.bridgeGroupId) return hexToThreeColor(bridgeColorInput ? bridgeColorInput.value : '#ffb703');
            return levelBandColor(proc.band || 1);
        }

        // XZ position of a split process: offset from its machine at its angular-spread angle (computeLevelProcAngles),
        // radius = gap. Falls back to the toward-neighbor angle if the angle map is stale.
        function levelProcessPosition(proc) {
            const h = levelBandHeight(proc.band || 1);
            const mp = baseTopology.positions[proc.machineId];
            if (!mp) return new THREE.Vector3(0, h, 0);
            let angle = levelProcAngles[proc.id];
            if (angle === undefined) {
                const np = (proc.neighborId !== undefined && proc.neighborId !== null) ? baseTopology.positions[proc.neighborId] : null;
                if (!np) return new THREE.Vector3(mp.x, h, mp.z);
                angle = Math.atan2(np.z - mp.z, np.x - mp.x);
            }
            return new THREE.Vector3(mp.x + Math.cos(angle) * levelProcessGap, h, mp.z + Math.sin(angle) * levelProcessGap);
        }

        // Position a combined bridge: at the machine centre on the editable band (the members
        // visually merge here). Members render as this ONE sphere; struts fan down to each
        // member's lower process.
        function levelBridgePosition(bridge, band) {
            const m = baseTopology.positions[bridge.machineId];
            return new THREE.Vector3(m ? m.x : 0, levelBandHeight(band), m ? m.z : 0);
        }

        // Lane style for the current view: in the UNBOX view the Path-spread slider scales the fan + adds a 3D
        // arc (like legacy); in the Playground the fan is a fixed flat XZ spread (no path-spread slider there).
        // Path spread + 3D arc apply in BOTH modes (unbox + playground) so the slider separates fanned routes
        // everywhere. 0% = flat/overlapping. (Was: only the unbox view spread; the playground fan was fixed flat.)
        function levelLaneStyle() {
            return { spread: (typeof getPathSpread === 'function' ? getPathSpread() : 1), arc3d: true };
        }

        // Arc one of `total` parallel lanes between two same-band points (path/route expansion). Single → straight.
        // `spread` scales the perpendicular offset (Path-spread slider); `arc3d` adds a vertical bulge (3D fan).
        function levelLanePoints(a, b, laneIndex, total, spread, arc3d) {
            if (!total || total <= 1) return [a.clone(), b.clone()];
            const s = (spread === undefined || spread === null) ? 1 : Math.max(0, spread);
            const dir = b.clone().sub(a);
            const perp = new THREE.Vector3(-dir.z, 0, dir.x);
            if (perp.lengthSq() < 1e-9) return [a.clone(), b.clone()];
            perp.normalize();
            const k = laneIndex - (total - 1) / 2;
            const off = k * 0.9 * s;
            const h = arc3d ? Math.abs(k) * 0.8 * s : 0;     // 3D vertical bulge (Path-spread)
            if (Math.abs(off) < 1e-6 && h < 1e-6) return [a.clone(), b.clone()];
            const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(perp, off);
            mid.y += h;
            const pts = [], N = 12;
            for (let i = 0; i <= N; i++) {
                const t = i / N, u = 1 - t;
                pts.push(new THREE.Vector3(
                    u * u * a.x + 2 * u * t * mid.x + t * t * b.x,
                    u * u * a.y + 2 * u * t * mid.y + t * t * b.y,
                    u * u * a.z + 2 * u * t * mid.z + t * t * b.z));
            }
            return pts;
        }

        function bridgeColor() { return hexToThreeColor(bridgeColorInput ? bridgeColorInput.value : '#ffb703'); }
        function appColor() { return hexToThreeColor(appLevelColorInput ? appLevelColorInput.value : '#ffffff'); }
        function autoColor() { return hexToThreeColor(autoEndpointColorInput ? autoEndpointColorInput.value : '#9aa7b5'); }

        // Selection halo color. Only the Bridge tool uses multi-select now (application & clear apply
        // immediately on click), so the halo is the bridge color (what the selection will become).
        function levelSelectionColor() {
            return bridgeColor();
        }

        // Shared layout math (T8.6): the single source of truth for WHERE every level-model object sits and
        // its band opacity. Both the full rebuild (renderLevelModelScene) and the in-place updater
        // (updateLevelModelScenePositions) call this, so positions/opacities can never diverge between the two
        // render paths. Returns the maps + the riseOffset/bandFactor closures (rise = the lock animation).
        function computeLevelLayout(lm) {
            computeLevelProcAngles(lm); // angular spread for same-machine processes (T8.4)
            const editableBand = lm.topBand;
            levelUnboxTop = Math.max(1, lm.topBand || 1); // cache for levelBandSegProgress/levelBandHeight (1a)
            const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
            const riseProg = levelRiseAnim ? Math.min(1, (nowMs - levelRiseAnim.t0) / levelRiseAnim.dur) : 1;
            const riseEase = riseProg < 1 ? riseProg * riseProg * (3 - 2 * riseProg) : 1; // smoothstep
            const riseOffset = (band) => (levelRiseAnim && band === editableBand) ? -(1 - riseEase) * levelBandSpacing : 0;

            const posById = {};
            Object.values(lm.processes).forEach(proc => { const p = levelProcessPosition(proc); p.y += riseOffset(proc.band); posById[proc.id] = p; });

            // Combined bridges: members render as one sphere; map member id → bridge + bridge position.
            const memberToBridge = {};
            const bridgePos = {};
            Object.values(lm.bridges || {}).forEach(r => {
                const b = r.band || editableBand;
                const rp = levelBridgePosition(r, b); rp.y += riseOffset(b);
                bridgePos[r.id] = rp;
                (r.memberProcessIds || []).forEach(id => { memberToBridge[id] = r.id; });
            });
            const resolvePos = (procId) => memberToBridge[procId] ? bridgePos[memberToBridge[procId]] : posById[procId];

            const wireIsHidden = (typeof wireHidden !== 'undefined' && wireHidden);
            // T8.5: during the rise animation the new top band FADES in (opacity 0→1) as it slides up.
            const riseFade = (band) => (levelRiseAnim && band === editableBand) ? Math.max(0.06, riseEase) : 1;
            // 1a: during the unbox collapse/expand a band fades in/out with its reveal segment, so a collapsed
            // band is invisible (only the Wire frame shows) and rises+fades into place as it unboxes.
            const unboxFade = (band) => (levelUnboxProgress >= 0.999 || band === 0) ? 1 : levelBandSegProgress(band);
            const bandFactor = (band) => {
                if (band === 0) return wireIsHidden ? 0 : (isBandDimmed(0) ? levelDimOpacity : 1);
                return (isBandDimmed(band) ? levelDimOpacity : 1) * riseFade(band) * unboxFade(band);
            };
            return { editableBand, riseOffset, posById, memberToBridge, bridgePos, resolvePos, bandFactor };
        }

        // Resolve a stored position reference (tagged on lines/struts/badges for the in-place updater).
        function resolveLevelRef(ref, L) {
            if (!ref) return null;
            if (ref.kind === 'proc') return L.posById[ref.id] || null;
            if (ref.kind === 'bridge') return L.bridgePos[ref.id] || null;
            if (ref.kind === 'resolve') return L.resolvePos(ref.id) || null;
            if (ref.kind === 'wire') { const mp = baseTopology.positions[ref.machineId]; return mp ? new THREE.Vector3(mp.x, 0.52, mp.z) : null; }
            return null;
        }

        // Update a line geometry's points in place (no reallocation when the point count is unchanged).
        function setLinePoints(geometry, pts) {
            const pos = geometry.getAttribute('position');
            if (pos && pos.count === pts.length) {
                for (let i = 0; i < pts.length; i++) pos.setXYZ(i, pts[i].x, pts[i].y, pts[i].z);
                pos.needsUpdate = true;
            } else {
                geometry.setFromPoints(pts);
            }
        }

        function renderLevelModelScene() {
            clearLevelModelScene();
            if (!recursiveLevelModel || !physicalPlaneLocked || !baseTopology) return;
            const lm = getLevelModel();
            if (!lm) return;
            // Self-healing repairs run on EVERY render, in this FIXED ORDER (each is idempotent — safe to re-run, and
            // a no-op on a freshly-built model; they exist to fix older/imported/edited models). Order matters:
            // (1) collapse duplicate endpoints so lineage keys are canonical, THEN (2) rebuild the Level-1 mirror,
            // THEN (3) reconnect any band>1 link whose lower was lost — step 3 relies on 1+2 having run first.
            collapseSharedEndpoints(lm);        // ⭐ Option A — one endpoint per terminal (repairs old per-route configs)
            ensureLevel1Substrate(lm);          // ⭐ Issue 1 — Level 1 = complete physical mirror (repairs old configs)
            repairFloatingLineage(lm);          // ⭐ Issue 1 — reconnect any band>1 link that lost its lower → Level 1
            ensureLevelProcessAttributes(lm);   // per-process attributes exist before overlays/inspect read them
            if (typeof syncInheritedReliabilityFromMachines === 'function') syncInheritedReliabilityFromMachines();  // inherited reliability always mirrors the host machine (self-heals loaded/imported configs)

            levelModelGroup = new THREE.Group();
            levelModelGroup.userData.levelModel = true;
            networkGroup.add(levelModelGroup);

            // T8.6: positions/opacities come from the shared layout helper (also used by the in-place updater).
            const L = computeLevelLayout(lm);
            const editableBand = L.editableBand;
            const posById = L.posById, bridgePos = L.bridgePos, memberToBridge = L.memberToBridge;
            const resolvePos = L.resolvePos, bandFactor = L.bandFactor;
            // 1b: while an unbox is in progress, NEVER cull near-invisible bands — they must exist (at opacity ~0)
            // so the in-place updater can rise + fade them back in when scrubbing up from a full collapse.
            const unboxing = levelUnboxProgress < 0.999;
            const cull = (f) => !unboxing && f <= 0.001;
            const procGeom = new THREE.SphereGeometry(0.22, 16, 16);
            const haloGeom = new THREE.SphereGeometry(0.42, 18, 18);
            const bridgeGeom = new THREE.OctahedronGeometry(0.34); // diamond = scope-bridging process (bridge)

            // Struts/halos carry position refs + band info (userData.lm*) so updateLevelModelScenePositions can
            // reposition + re-fade them in place without a full rebuild. `meta` = { from, to, fromBand, toBand }.
            const addStrut = (from, to, color, baseOpacity, meta) => {
                if (levelStrutStyle === 'none') return;   // Remove: don't draw struts at all
                const f = meta ? baseOpacity * Math.min(bandFactor(meta.fromBand), bandFactor(meta.toBand)) : baseOpacity;
                const mat = lineStyleMaterial(levelStrutStyle, color, f);
                const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]), mat);
                if (levelStrutStyle !== 'solid' && line.computeLineDistances) line.computeLineDistances();
                line.userData.levelModel = true;
                line.userData.lmDashed = (levelStrutStyle !== 'solid');
                if (meta) {
                    line.userData.lmKind = 'strut';
                    line.userData.lmFrom = meta.from; line.userData.lmTo = meta.to;
                    line.userData.lmFromBand = meta.fromBand; line.userData.lmToBand = meta.toBand;
                    line.userData.lmBaseOpacity = baseOpacity;
                }
                levelModelGroup.add(line);
            };
            const addHalo = (pos, color, procId) => {
                const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: levelHaloOpacity, depthWrite: false });
                const h = new THREE.Mesh(haloGeom, mat);
                h.position.copy(pos);
                h.userData.levelModel = true;   // no levelEditable → excluded from picking
                h.userData.levelHalo = true;
                h.userData.lmKind = 'halo';
                h.userData.levelProcId = procId;
                levelModelGroup.add(h);
            };

            // Individual processes (skip bridge members — they merge into one bridge sphere).
            Object.values(lm.processes).forEach(proc => {
                if (memberToBridge[proc.id]) return;
                const f = bandFactor(proc.band);
                if (cull(f)) return;                          // band fully hidden (but kept during an unbox)
                const p = posById[proc.id];
                const editable = proc.band === editableBand;
                const color = levelProcessColor(proc);
                const exposed = proc.marks && (proc.marks.exposed || proc.marks.appMarked);
                const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: exposed ? 0.85 : 0.4, roughness: 0.4, metalness: 0.2, transparent: true, opacity: f });
                const mesh = new THREE.Mesh(procGeom, mat);
                mesh.position.copy(p);
                mesh.userData.levelModel = true;
                mesh.userData.levelProcId = proc.id;
                mesh.userData.machineId = proc.machineId;
                mesh.userData.lmKind = 'proc';
                mesh.userData.lmBand = proc.band;
                mesh.userData.inspectable = true;        // 1c-1: inspect/edit in the unboxed view (gated in pick)
                mesh.userData.inspectType = 'levelProcess';
                if (editable) mesh.userData.levelEditable = true;
                levelModelGroup.add(mesh);

                // Endpoint wireframe cube. It marks an endpoint occurrence (app, top-stray, or the
                // lower lineage of either). Color = PLANE (band) color everywhere, EXCEPT a
                // top-level stray which is the auto/stray color (sphere + cube). The sphere itself
                // is the plane color (apps & stray lineage) or auto (top stray, via levelProcessColor).
                if ((proc.marks && (proc.marks.appMarked || proc.marks.endpointCube)) || proc.role === 'stray') {
                    const cubeCol = proc.role === 'stray' ? autoColor() : levelBandColor(proc.band || 1);
                    const cubeEdges = new THREE.LineSegments(
                        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.62, 0.62, 0.62)),
                        new THREE.LineBasicMaterial({ color: cubeCol, transparent: true, opacity: 0.95 * f })
                    );
                    cubeEdges.position.copy(p);
                    cubeEdges.userData.levelModel = true;
                    cubeEdges.userData.levelCubeFor = proc.id;
                    cubeEdges.userData.lmKind = 'cube';
                    cubeEdges.userData.lmBand = proc.band || 1;
                    levelModelGroup.add(cubeEdges);
                }

                const lowerId = proc.lowerProcessIds && proc.lowerProcessIds[0];
                const lowerProc = lowerId ? lm.processes[lowerId] : null;
                const lower = (lowerId && posById[lowerId]) || null;
                const mp = baseTopology.positions[proc.machineId];
                // ⭐ Issue 1 — ONLY Level 1 connects to the physical plane. A higher-level process always reaches a
                // lower-level process (down to Level 1); it must NEVER strut into the Wire. So the Wire fallback is
                // restricted to band 1; a band>1 process with no lower draws no strut (shouldn't happen post-merge).
                const downTo = lower ? lower : ((proc.band === 1 && mp) ? new THREE.Vector3(mp.x, 0.52, mp.z) : null);
                const lowerBand = lowerProc ? lowerProc.band : 0;  // band-1 → Wire (band 0)
                const strutF = Math.min(f, bandFactor(lowerBand));
                if (downTo && (unboxing || strutF > 0.001)) addStrut(p, downTo, color, 0.4, {
                    from: { kind: 'proc', id: proc.id },
                    to: lower ? { kind: 'proc', id: lowerId } : { kind: 'wire', machineId: proc.machineId },
                    fromBand: proc.band, toBand: lowerBand
                });

                if (editable && levelSelection.has(proc.id)) addHalo(p, levelSelectionColor(), proc.id);
            });

            // Merged bridge processes: ONE bridge-colored sphere at the machine; struts to each
            // member's lower process (a bridge connects all the lower processes it joined).
            const bColor = bridgeColor();
            Object.values(lm.bridges || {}).forEach(r => {
                const rf = bandFactor(r.band || editableBand);
                if (cull(rf)) return;                             // band fully hidden (but kept during an unbox)
                const rp = bridgePos[r.id];
                const mat = new THREE.MeshStandardMaterial({ color: bColor, emissive: bColor, emissiveIntensity: 0.9, roughness: 0.35, metalness: 0.25, transparent: true, opacity: rf });
                const mesh = new THREE.Mesh(bridgeGeom, mat); // diamond marks a bridge (vs sphere = process)
                mesh.position.copy(rp);
                mesh.userData.levelModel = true;
                mesh.userData.levelProcId = r.id;       // bridge id (resolved in handlers)
                mesh.userData.machineId = r.machineId;
                mesh.userData.lmKind = 'bridge';
                mesh.userData.lmBand = r.band || editableBand;
                mesh.userData.inspectable = true;        // 1c-1
                mesh.userData.inspectType = 'levelProcess';
                if ((r.band || editableBand) === editableBand) mesh.userData.levelEditable = true; // only editable on the top band
                levelModelGroup.add(mesh);
                (r.memberProcessIds || []).forEach(id => {
                    const m = lm.processes[id];
                    const lowerId = m && m.lowerProcessIds && m.lowerProcessIds[0];
                    const lowerProc = lowerId ? lm.processes[lowerId] : null;
                    const lower = lowerProc ? posById[lowerId] : null;
                    // ⭐ Issue 1 — a bridge sits on band ≥ 2, so its members' realization is a LOWER-LEVEL process
                    // (down to Level 1), never the physical plane. With Level 1 always kept, the lower process
                    // exists; the Wire fallback is restricted to a (non-existent) band-1 bridge so higher bridges
                    // never strut into the Wire.
                    const mmp = m ? baseTopology.positions[m.machineId] : null;
                    const downTo = lower ? lower : (((r.band || editableBand) === 1 && mmp) ? new THREE.Vector3(mmp.x, 0.52, mmp.z) : null);
                    const lowerBand = lowerProc ? lowerProc.band : 0;
                    const sf = Math.min(rf, bandFactor(lowerBand));
                    if (downTo && (unboxing || sf > 0.001)) addStrut(rp, downTo, bColor, 0.55, {
                        from: { kind: 'bridge', id: r.id },
                        to: lower ? { kind: 'proc', id: lowerId } : { kind: 'wire', machineId: m.machineId },
                        fromBand: r.band || editableBand, toBand: lowerBand
                    });
                });
            });

            // 1:1 virtual links (layers) — endpoints resolve to the merged bridge where applicable.
            // Path expansion: the UNBOXED view auto-fans every link into its underlying multipath lanes using the
            // Unboxing K/N; in the playground it's the "Expand paths" preview (levelExpand* K/N). See levelExpandContext.
            const ex = levelExpandContext();
            // First pass: collect drawable layers + per-layer lane count, GROUPED by (band, machine-pair) so
            // multiple distinct-scope routes between the SAME endpoints fan into separate lanes instead of
            // overlapping into one visible line (the "3 routes should show as 3 lines" fix). Each layer also fans
            // by its own pathCount (parallel multiplicity / bridge routes) when expansion is on.
            // Each group's layers are the distinct parallel ROUTES/cables between that machine-pair at that band
            // (R1 made each cable its own layer). The group is the unit of "Expand".
            const layerGroups = {};
            Object.values(lm.layers).forEach(layer => {
                const band = layer.band || 1;
                const lf = bandFactor(band);
                if (cull(lf)) return;                             // band fully hidden (but kept during an unbox)
                const a = resolvePos(layer.endA), b = resolvePos(layer.endB);
                if (!a || !b) return;
                const pa = lm.processes[layer.endA], pb = lm.processes[layer.endB];
                const mk = [pa ? pa.machineId : '?', pb ? pb.machineId : '?'].sort((x, y) => (x > y ? 1 : -1)).join('-');
                const key = band + '|' + mk;
                (layerGroups[key] = layerGroups[key] || []).push({ layer, band, lf, a, b });
            });
            // Second pass: draw each group. Expand OFF (or a single route) → ONE clubbed line; Expand ON → fan the
            // routes, capped by K (max routes/pair) and N (max lanes/link); routes beyond the cap are dropped and
            // tallied for the status note. Each drawn lane stays an independent inspectable level link.
            const laneStyle = levelLaneStyle();
            let overCap = 0;
            Object.values(layerGroups).forEach(items => {
                const band = items[0].band;
                const expand = ex.bandOn(band) && ex.lanes && items.length > 1;
                let drawn, total;
                if (!expand) {
                    drawn = [items[0]];                            // clubbed: one representative line for the pair
                    total = 1;
                } else {
                    const keep = Math.min(items.length, Math.max(1, ex.K), Math.max(1, ex.N));
                    if (items.length > keep) overCap += items.length - keep;
                    drawn = items.slice(0, keep);
                    total = drawn.length;
                }
                drawn.forEach((it, idx) => {
                    if (levelLinkStyle === 'none') return;   // Remove: don't draw virtual (level) link lines
                    const col = levelBandColor(it.band);
                    const pts = total > 1 ? levelLanePoints(it.a, it.b, idx, total, laneStyle.spread, laneStyle.arc3d) : [it.a.clone(), it.b.clone()];
                    const mat = lineStyleMaterial(levelLinkStyle, col, 0.85 * it.lf);
                    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
                    if (levelLinkStyle !== 'solid' && line.computeLineDistances) line.computeLineDistances();
                    line.userData.levelModel = true;
                    line.userData.lmKind = 'layer';
                    line.userData.lmDashed = (levelLinkStyle !== 'solid');
                    line.userData.lmA = { kind: 'resolve', id: it.layer.endA };
                    line.userData.lmB = { kind: 'resolve', id: it.layer.endB };
                    line.userData.lmLane = idx; line.userData.lmLanes = total;
                    line.userData.lmBand = it.band;
                    line.userData.inspectable = true;            // 1c-1: derived-QoS link inspect
                    line.userData.inspectType = 'levelLink';
                    line.userData.levelLayerId = it.layer.id;
                    line.userData.slaRef = levelLayerSlaRef(it.layer);   // R4: stable per-link SLA target key
                    levelModelGroup.add(line);
                });
                // ---- Name badges (Task F): link names on shown lanes (or a single link); ×count on a clubbed
                // multi-route link. Per the rule: Expand ON → per-lane link names (no ×count); Expand OFF → ×count
                // aggregate (per-individual-link names disabled). A genuine single-route link always shows its name. ----
                if (typeof createTextSprite === 'function') {
                    const hex = (document.getElementById(`colorPlane${band}`) || {}).value || '#00f5d4';
                    // Name/×count badges sit at the link's CENTRE but BELOW it (attribute overlays sit above the link,
                    // so this keeps them from overlapping). yOff negative = below.
                    const BADGE_BELOW = -0.95;
                    const mkBadge = (text, a, b, laneIdx, laneTotal, layer, yOff) => {
                        const sprite = createTextSprite(text, hex, 0.95 * bandFactor(band));
                        if (!sprite) return;
                        const lane = laneTotal > 1 ? levelLanePoints(a, b, laneIdx, laneTotal, laneStyle.spread, laneStyle.arc3d) : [a, b];
                        // True link MIDDLE: a 2-point lane's index-1 is the END, so use (a+b)/2; arced lanes use the mid point.
                        const mid = lane.length > 2 ? lane[Math.floor(lane.length / 2)].clone() : a.clone().add(b).multiplyScalar(0.5);
                        mid.y += yOff;
                        sprite.position.copy(mid);
                        sprite.userData.levelModel = true;
                        sprite.userData.lmKind = 'badge';
                        sprite.userData.lmA = { kind: 'resolve', id: layer.endA };
                        sprite.userData.lmB = { kind: 'resolve', id: layer.endB };
                        sprite.userData.lmBadgeLane = laneIdx;
                        sprite.userData.lmBadgeTotal = laneTotal;
                        sprite.userData.lmBadgeYOff = yOff;
                        sprite.userData.lmBand = band;
                        sprite.userData.lmBaseOpacity = 0.95;
                        levelModelGroup.add(sprite);
                    };
                    const showLinkNames = isLevelBadgeOn('linkName') && (expand || items.length === 1);
                    const showCount = isLevelBadgeOn('pathCount') && !expand && items.length > 1;
                    if (showLinkNames) {
                        drawn.forEach((it, idx) => {
                            const mA = (lm.processes[it.layer.endA] || {}).machineId;
                            const mB = (lm.processes[it.layer.endB] || {}).machineId;
                            mkBadge(`N${mA}–N${mB}`, it.a, it.b, idx, total, it.layer, BADGE_BELOW);
                        });
                    }
                    if (showCount) {
                        const b0 = items[0];
                        mkBadge('×' + items.length, b0.a, b0.b, Math.floor(total / 2), total, b0.layer, 0);   // ×count centred on the link
                    }
                }
            });
            // ---- Machine name badges (Task F): "Node N" by each machine (Wire band 0), physical-link color. ----
            if (isLevelBadgeOn('machineName') && typeof createTextSprite === 'function' && baseTopology.positions) {
                const wireHex = (document.getElementById('colorPlane0') || {}).value || '#7c8da6';
                const vBand = firstVisibleBandForLabels();   // F-c: lift labels to the first visible band when lower ones are dimmed
                const yOff = vBand === 0 ? (0.52 + 1.1) : 0.7;
                baseTopology.positions.forEach((mp, machineId) => {
                    if (!mp) return;
                    const sprite = createTextSprite('Node ' + machineId, wireHex, 0.95 * bandFactor(vBand));
                    if (!sprite) return;
                    sprite.position.set(mp.x, levelBandHeight(vBand) + yOff, mp.z);
                    sprite.userData.levelModel = true;
                    sprite.userData.lmKind = 'machineBadge';
                    sprite.userData.lmMachineId = machineId;
                    sprite.userData.lmBand = vBand;
                    sprite.userData.lmBaseOpacity = 0.95;
                    levelModelGroup.add(sprite);
                });
            }
            // ---- Level name badges (Task F): "Level N" at fixed world-left of the bands, level color. ----
            if (isLevelBadgeOn('levelName') && typeof createTextSprite === 'function') {
                const leftX = levelBandLeftX(), cz = levelBandCenterZ();
                for (let band = 0; band <= (lm.topBand || 1); band++) {
                    if (cull(bandFactor(band))) continue;
                    const hex = (document.getElementById(`colorPlane${band}`) || {}).value || '#00f5d4';
                    const sprite = createTextSprite(band === 0 ? 'Wire' : ('Level ' + band), hex, 0.95 * bandFactor(band));
                    if (!sprite) continue;
                    sprite.position.set(leftX, levelBandHeight(band) + (band === 0 ? 0.52 : 0), cz);
                    sprite.userData.levelModel = true;
                    sprite.userData.lmKind = 'levelBadge';
                    sprite.userData.lmBand = band;
                    sprite.userData.lmLeftX = leftX; sprite.userData.lmCenterZ = cz;
                    sprite.userData.lmBaseOpacity = 0.95;
                    levelModelGroup.add(sprite);
                }
            }
            // ---- Grid planes per level (Task F-d): a GridHelper at each selected band's height (level color). The
            // Wire (band 0) grid is the existing plane1.grid, synced via applyWireGrid() below. ----
            for (let band = 1; band <= (lm.topBand || 1); band++) {
                if (!isGridBandOn(band) || cull(bandFactor(band))) continue;
                const hex = (document.getElementById(`colorPlane${band}`) || {}).value || '#1c2541';
                const col = new THREE.Color(hex);
                const grid = new THREE.GridHelper(80, 80, col, col);
                grid.position.y = levelBandHeight(band);
                grid.material.transparent = true;
                grid.material.opacity = levelGridOpacity * bandFactor(band);
                grid.userData.levelModel = true;
                grid.userData.lmKind = 'grid';
                grid.userData.lmBand = band;
                levelModelGroup.add(grid);
            }
            // ---- Application Plane (machine layer, one band above the top RINA level) — render-only, shown while the
            // Application Level panel is open. One node per machine that owns a top-band endpoint (app/stray); colored
            // like the physical plane; no horizontal links; struts down to that machine's top-band endpoint(s). ----
            if (typeof appPlaneVisible !== 'undefined' && appPlaneVisible) {
                const appBand = (lm.topBand || 1) + 1;
                const appY = levelBandHeight(appBand);
                const af = bandFactor(appBand);
                // The Application Plane is colored by the "Application Plane" swatch (Level Colors panel = appLevelColor).
                const wireHex = (document.getElementById('appLevelColor') || {}).value || '#ffffff';
                const wireCol = new THREE.Color(wireHex);
                const topBandN = lm.appBand || lm.topBand;
                const endpointsByMachine = {};
                Object.values(lm.processes).forEach(p => {
                    if (p.band === topBandN && (p.role === 'application' || p.role === 'stray')) {
                        (endpointsByMachine[p.machineId] = endpointsByMachine[p.machineId] || []).push(p.id);
                    }
                });
                const appNodeGeom = new THREE.BoxGeometry(1.0, 1.0, 1.0);
                Object.keys(endpointsByMachine).map(Number).sort((a, b) => a - b).forEach(mid => {
                    const mp = baseTopology.positions[mid];
                    if (!mp) return;
                    const pos = new THREE.Vector3(mp.x, appY + 0.52, mp.z);
                    const mat = new THREE.MeshStandardMaterial({ color: 0x7c8da6, emissive: wireCol.clone().multiplyScalar(0.24), transparent: true, opacity: 0.94 * af, roughness: 0.32, metalness: 0.28 });
                    const cube = new THREE.Mesh(appNodeGeom, mat);
                    cube.position.copy(pos);
                    cube.userData.levelModel = true;
                    cube.userData.lmKind = 'appNode'; cube.userData.lmBand = appBand; cube.userData.machineId = mid;
                    cube.userData.inspectable = true; cube.userData.inspectType = 'appMachine';
                    levelModelGroup.add(cube);
                    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(appNodeGeom), new THREE.LineBasicMaterial({ color: wireCol, transparent: true, opacity: 0.98 * af }));
                    edges.position.copy(pos);
                    edges.userData.levelModel = true;
                    edges.userData.lmKind = 'appNodeEdge'; edges.userData.lmBand = appBand; edges.userData.machineId = mid;
                    levelModelGroup.add(edges);
                    (endpointsByMachine[mid] || []).forEach(pid => {
                        const low = posById[pid];
                        if (!low) return;
                        const sf = 0.4 * Math.min(af, bandFactor(topBandN));
                        const sline = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pos.clone(), low.clone()]), new THREE.LineBasicMaterial({ color: wireCol, transparent: true, opacity: sf }));
                        sline.userData.levelModel = true;
                        sline.userData.lmKind = 'appStrut'; sline.userData.lmBand = appBand;
                        sline.userData.lmAppMachine = mid; sline.userData.lmStrutProc = pid;
                        levelModelGroup.add(sline);
                    });
                    if (typeof createTextSprite === 'function') {
                        const n = (endpointsByMachine[mid] || []).length;
                        const sprite = createTextSprite(`Machine ${mid} · ${n} endpoint${n > 1 ? 's' : ''}`, wireHex, 0.95 * af);
                        if (sprite) {
                            sprite.position.set(pos.x, pos.y + 1.2, pos.z);
                            sprite.userData.levelModel = true;
                            sprite.userData.lmKind = 'appBadge'; sprite.userData.lmBand = appBand;
                            sprite.userData.lmAppMachine = mid; sprite.userData.lmBaseOpacity = 0.95;
                            levelModelGroup.add(sprite);
                        }
                    }
                });
                if (typeof isGridBandOn === 'function' && isGridBandOn(appBand)) {
                    const grid = new THREE.GridHelper(80, 80, wireCol, wireCol);
                    grid.position.y = appY;
                    grid.material.transparent = true;
                    grid.material.opacity = levelGridOpacity * af;
                    grid.userData.levelModel = true;
                    grid.userData.lmKind = 'appGrid'; grid.userData.lmBand = appBand;
                    levelModelGroup.add(grid);
                }
            }
            applyWireGrid();   // keep the Wire (band 0) grid in sync with the grid controls each render
            // Report routes hidden by the K/N caps — only when the count CHANGES, to avoid per-frame status spam
            // during unbox/rise/spread animations (caps are constant across those frames).
            if (typeof setStatus === 'function' && overCap !== levelExpandOverCap) {
                if (overCap > 0) setStatus(`Routes capped — <strong>+${overCap}</strong> route(s) hidden. Raise <strong>Max paths / pair</strong> or <strong>Max lanes / link</strong> in View Controls to show more.`, false);
                else if (levelExpandOverCap > 0) setStatus('All routes shown (within the K / N caps).');
                levelExpandOverCap = overCap;
            }
            if (typeof applySliceStyling === 'function') applySliceStyling();   // Slicing: highlight the selected sub-tree
        }

        // T8.6 — in-place update path. Reposition + re-fade existing meshes/lines WITHOUT a full rebuild,
        // for high-frequency updates where the STRUCTURE is unchanged (node drag, gap/spacing/halo sliders,
        // rise-animation frames). Falls back to a full render if the group doesn't exist yet. Positions come
        // from the same computeLevelLayout() the full render uses, so the two paths can't diverge.
        function updateLevelModelScenePositions() {
            if (!levelModelGroup) { renderLevelModelScene(); return; }
            if (!recursiveLevelModel || !physicalPlaneLocked || !baseTopology) return;
            const lm = getLevelModel();
            if (!lm) return;
            const L = computeLevelLayout(lm);
            const ls = levelLaneStyle();
            levelModelGroup.children.forEach(o => {
                const u = o.userData || {};
                switch (u.lmKind) {
                    case 'proc': {
                        const pos = L.posById[u.levelProcId];
                        if (pos) o.position.copy(pos);
                        if (o.material) o.material.opacity = L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'bridge': {
                        const pos = L.bridgePos[u.levelProcId];
                        if (pos) o.position.copy(pos);
                        if (o.material) o.material.opacity = L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'cube': {
                        const pos = L.posById[u.levelCubeFor];
                        if (pos) o.position.copy(pos);
                        if (o.material) o.material.opacity = 0.95 * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'halo': {
                        const pos = L.posById[u.levelProcId];
                        if (pos) o.position.copy(pos);
                        if (o.material) o.material.opacity = levelHaloOpacity;
                        break;
                    }
                    case 'strut': {
                        const from = resolveLevelRef(u.lmFrom, L), to = resolveLevelRef(u.lmTo, L);
                        if (from && to && o.geometry) { setLinePoints(o.geometry, [from, to]); if (u.lmDashed && o.computeLineDistances) o.computeLineDistances(); }
                        if (o.material) o.material.opacity = u.lmBaseOpacity * Math.min(L.bandFactor(u.lmFromBand), L.bandFactor(u.lmToBand));
                        break;
                    }
                    case 'layer': {
                        const a = resolveLevelRef(u.lmA, L), b = resolveLevelRef(u.lmB, L);
                        if (a && b && o.geometry) {
                            const pts = (u.lmLanes > 1) ? levelLanePoints(a, b, u.lmLane, u.lmLanes, ls.spread, ls.arc3d) : [a, b];
                            setLinePoints(o.geometry, pts);
                            if (u.lmDashed && o.computeLineDistances) o.computeLineDistances();
                        }
                        if (o.material) o.material.opacity = 0.85 * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'badge': {
                        const a = resolveLevelRef(u.lmA, L), b = resolveLevelRef(u.lmB, L);
                        if (a && b) {
                            const lane = (u.lmBadgeTotal > 1) ? levelLanePoints(a, b, u.lmBadgeLane || 0, u.lmBadgeTotal, ls.spread, ls.arc3d) : [a, b];
                            const mid = lane.length > 2 ? lane[Math.floor(lane.length / 2)].clone() : a.clone().add(b).multiplyScalar(0.5);
                            mid.y += (u.lmBadgeYOff !== undefined ? u.lmBadgeYOff : 0.7); o.position.copy(mid);
                        }
                        if (o.material) o.material.opacity = (u.lmBaseOpacity || 0.95) * L.bandFactor(u.lmBand || 1);
                        break;
                    }
                    case 'machineBadge': {            // "Node N" badge — at its machine's first-visible band (F-c)
                        const mp = baseTopology.positions[u.lmMachineId];
                        const yOff = u.lmBand === 0 ? (0.52 + 1.1) : 0.7;
                        if (mp) o.position.set(mp.x, levelBandHeight(u.lmBand) + yOff, mp.z);
                        if (o.material) o.material.opacity = (u.lmBaseOpacity || 0.95) * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'levelBadge': {              // "Level N" badge — fixed world-left, follows band height + dim
                        o.position.set(u.lmLeftX, levelBandHeight(u.lmBand) + (u.lmBand === 0 ? 0.52 : 0), u.lmCenterZ);
                        if (o.material) o.material.opacity = (u.lmBaseOpacity || 0.95) * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'grid': {                    // level grid plane — follows band height + grid opacity + dim
                        o.position.y = levelBandHeight(u.lmBand);
                        if (o.material) o.material.opacity = levelGridOpacity * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'appNode':
                    case 'appNodeEdge': {             // Application Plane machine node — at machine XZ, appBand height
                        const mp = baseTopology.positions[u.machineId];
                        if (mp) o.position.set(mp.x, levelBandHeight(u.lmBand) + 0.52, mp.z);
                        if (o.material) o.material.opacity = (u.lmKind === 'appNode' ? 0.94 : 0.98) * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'appStrut': {                // strut from an app node down to its top-band endpoint process
                        const mp = baseTopology.positions[u.lmAppMachine];
                        const top = mp ? new THREE.Vector3(mp.x, levelBandHeight(u.lmBand) + 0.52, mp.z) : null;
                        const low = L.posById[u.lmStrutProc];
                        if (top && low && o.geometry) setLinePoints(o.geometry, [top, low]);
                        if (o.material) o.material.opacity = 0.4 * Math.min(L.bandFactor(u.lmBand), L.bandFactor((lm.appBand || lm.topBand)));
                        break;
                    }
                    case 'appBadge': {                // "Machine N · k endpoints" label above the app node
                        const mp = baseTopology.positions[u.lmAppMachine];
                        if (mp) o.position.set(mp.x, levelBandHeight(u.lmBand) + 0.52 + 1.2, mp.z);
                        if (o.material) o.material.opacity = (u.lmBaseOpacity || 0.95) * L.bandFactor(u.lmBand);
                        break;
                    }
                    case 'appGrid': {                 // Application Plane grid — shared grid opacity
                        o.position.y = levelBandHeight(u.lmBand);
                        if (o.material) o.material.opacity = levelGridOpacity * L.bandFactor(u.lmBand);
                        break;
                    }
                }
            });
            if (typeof applySliceStyling === 'function') applySliceStyling();   // Slicing: re-apply highlight + context dim after the per-frame opacity pass
        }

        // Frame the camera on the editable (top) band so its processes are in view. Called after each
        // generate step (lock physical / lock level / close) and by the "Focus current level" button —
        // fixes the earlier "a level process must be in view to click it" issue. Computed from data
        // positions (no dependency on the meshes' world matrices being current this frame).
        function focusEditableLevel(animated = true, fit = false) {
            if (!recursiveLevelModel || !physicalPlaneLocked || !baseTopology) return;
            const lm = getLevelModel();
            if (!lm) return;
            const band = lm.topBand;
            const pts = [];
            const memberSet = new Set();
            Object.values(lm.bridges || {}).forEach(r => {
                if ((r.band || band) !== band) return;
                (r.memberProcessIds || []).forEach(id => memberSet.add(id));
                pts.push(levelBridgePosition(r, band));
            });
            Object.values(lm.processes).forEach(p => {
                if (p.band !== band || memberSet.has(p.id)) return;
                pts.push(levelProcessPosition(p));
            });
            if (!pts.length) return;
            const box = new THREE.Box3();
            pts.forEach(p => box.expandByPoint(p));
            const center = box.getCenter(new THREE.Vector3());
            const radius = box.getSize(new THREE.Vector3()).length() / 2;
            if (typeof frameCameraOnSphere === 'function') frameCameraOnSphere(center, radius, animated, fit);
        }

        // Render the scene, animating the newly-generated top band sliding up into place. The duration is derived
        // from the shared Animation speed (View Controls) — faster speed = shorter rise — so there is one speed
        // control for both the unbox reveal and the level rise (the separate rise slider was removed).
        function startLevelRise() {
            levelRiseAnim = null;
            const speed = (typeof unboxSpeedScale === 'number' && unboxSpeedScale > 0) ? unboxSpeedScale : 2;
            const dur = Math.round(600 / speed);
            if (dur > 0 && recursiveLevelModel && physicalPlaneLocked) {
                levelRiseAnim = { t0: ((typeof performance !== 'undefined' && performance.now) ? performance.now() : 0), dur };
            }
            renderLevelModelScene();  // full build once (structure is fixed for the whole animation)
            if (!levelRiseAnim) return;
            const step = () => {
                if (!levelRiseAnim) return;
                const done = (performance.now() - levelRiseAnim.t0) >= levelRiseAnim.dur;
                if (done) { levelRiseAnim = null; renderLevelModelScene(); return; } // final frame: full render settles opacity/transparent flags
                updateLevelModelScenePositions();  // T8.6: cheap reposition + fade, no rebuild
                requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        }

        // ---- Unbox collapse/expand (1a) ----
        // The Level Model is "engaged" once the physical plane is locked (built in the Playground).
        function levelModelEngaged() {
            return !!(recursiveLevelModel && physicalPlaneLocked && baseTopology);
        }
        // The architecture is COMPLETE only after Close Recursion. An open (not-closed) architecture cannot be
        // unboxed (it doesn't make sense), and advanced features (Application Level, SLA, overlays, inspect of the
        // unboxed model) stay disabled until it's closed. So the unbox controls only drive the Level Model when
        // it is closed; `levelModelEngaged() && !levelUnboxActive()` = "locked but not yet closed".
        function levelUnboxActive() {
            if (!levelModelEngaged()) return false;
            const lm = getLevelModel();
            return !!(lm && lm.closed);
        }

        // Set the unbox reveal directly (called by the Unbox slider / autoplay via setUnboxProgress). Cancels any
        // running collapse/expand animation (a direct scrub takes over). Repositions in place — no rebuild.
        function setLevelUnboxProgress(v) {
            levelUnboxAnim = null;
            levelUnboxProgress = Math.max(0, Math.min(1, Number(v) || 0));
            if (!levelModelGroup) renderLevelModelScene(); else updateLevelModelScenePositions();
        }

        // Animate the reveal to a target (0 = collapse onto the Wire, 1 = full ragged bands). Used when the
        // Playground closes (collapse) / opens (expand). Speed follows the Unbox speed slider (unboxSpeedScale).
        function animateLevelUnboxTo(target, onDone) {
            target = Math.max(0, Math.min(1, Number(target) || 0));
            if (!levelUnboxActive()) { levelUnboxProgress = target; levelUnboxAnim = null; if (onDone) onDone(); return; }
            const start = levelUnboxProgress;
            renderLevelModelScene(); // structure current + materials transparent for the in-place fade
            if (Math.abs(target - start) < 0.001) { levelUnboxProgress = target; levelUnboxAnim = null; updateLevelModelScenePositions(); if (onDone) onDone(); return; }
            const speed = (typeof unboxSpeedScale !== 'undefined' && unboxSpeedScale) ? unboxSpeedScale : 1;
            const dur = Math.max(180, 1500 / speed);
            const t0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
            const me = {}; levelUnboxAnim = me;
            const step = (now) => {
                if (levelUnboxAnim !== me) return; // superseded by a scrub or a newer animation
                const t = Math.min(1, (now - t0) / dur);
                const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; // easeInOutCubic
                levelUnboxProgress = start + (target - start) * e;
                if (t < 1) { updateLevelModelScenePositions(); requestAnimationFrame(step); }
                else { levelUnboxProgress = target; levelUnboxAnim = null; renderLevelModelScene(); if (typeof updateSlicingPanelAvailability === 'function') updateSlicingPanelAvailability(); if (typeof updateAppCommControls === 'function') updateAppCommControls(); if (onDone) onDone(); }
            };
            requestAnimationFrame(step);
        }

        // Animate the selected bridge members physically moving to the machine centre, then re-render
        // (the bridge now draws as one merged bridge-colored sphere).
        function animateBridgeMerge(bridge, onDone) {
            if (!levelModelGroup || !baseTopology) { onDone(); return; }
            const lm = getLevelModel();
            const members = (bridge.memberProcessIds || []).map(id => lm.processes[id]).filter(Boolean);
            if (!members.length) { onDone(); return; }
            const target = levelBridgePosition(bridge, lm.topBand);
            // Hide the real member spheres; animate temporary bridge-colored spheres to the centre.
            levelModelGroup.traverse(o => { if (o.userData && members.some(m => m.id === o.userData.levelProcId)) o.visible = false; });
            const tempGroup = new THREE.Group();
            networkGroup.add(tempGroup);
            const geom = new THREE.SphereGeometry(0.24, 16, 16);
            const col = bridgeColor();
            const starts = members.map(m => levelProcessPosition(m));
            const temps = starts.map(s => {
                const mat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.8 });
                const mesh = new THREE.Mesh(geom, mat); mesh.position.copy(s); tempGroup.add(mesh); return mesh;
            });
            levelMergeAnimating = true;
            const t0 = performance.now(), dur = 480;
            function step(now) {
                const t = Math.min(1, (now - t0) / dur), e = t * t * (3 - 2 * t);
                temps.forEach((mesh, i) => mesh.position.lerpVectors(starts[i], target, e));
                if (t < 1) { requestAnimationFrame(step); return; }
                networkGroup.remove(tempGroup);
                tempGroup.traverse(o => { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); if (o.material && o.material.dispose) o.material.dispose(); });
                levelMergeAnimating = false;
                onDone();
            }
            requestAnimationFrame(step);
        }

        // ---- Marks / tools ----
        function levelHint(msg) {
            const h = document.getElementById('playgroundHint');
            if (h) h.innerHTML = msg;
            if (typeof setStatus === 'function') setStatus(msg);
        }

        // Pick the editable mesh under the pointer; returns its id (a process id or a bridge id),
        // or null. Halos carry no levelEditable flag so they are excluded.
        function pickEditableLevelId(event) {
            if (!levelModelGroup) return null;
            pointerToSceneNDC(event, inspectPointer);
            inspectRaycaster.setFromCamera(inspectPointer, camera);
            const meshes = [];
            levelModelGroup.traverse(o => { if (o.isMesh && o.userData && o.userData.levelEditable) meshes.push(o); });
            const hits = inspectRaycaster.intersectObjects(meshes, false);
            return hits.length ? hits[0].object.userData.levelProcId : null;
        }

        function detachFromBridge(lm, proc) {
            const rid = proc.marks.bridgeGroupId;
            if (!rid || !lm.bridges[rid]) { proc.marks.bridgeGroupId = null; return; }
            const r = lm.bridges[rid];
            r.memberProcessIds = r.memberProcessIds.filter(id => id !== proc.id);
            proc.marks.bridgeGroupId = null;
            if (proc.role === 'bridge-member') proc.role = 'port';
            if (r.memberProcessIds.length < 2) { // dissolve a bridge that no longer has >=2 members
                r.memberProcessIds.forEach(id => { const m = lm.processes[id]; if (m) { m.marks.bridgeGroupId = null; if (m.role === 'bridge-member') m.role = 'port'; } });
                delete lm.bridges[rid];
            }
        }

        function dissolveBridge(bridgeId) {
            const lm = getLevelModel();
            const r = lm.bridges[bridgeId];
            if (!r) return;
            const n = (r.memberProcessIds || []).length;
            (r.memberProcessIds || []).forEach(id => { const m = lm.processes[id]; if (m) { m.marks.bridgeGroupId = null; if (m.role === 'bridge-member') m.role = 'port'; } });
            delete lm.bridges[bridgeId];
            renderLevelModelScene();
            updateLevelModelControls();
            levelHint(`Bridge split back into ${n} processes.`);
        }

        // The same logical process is an endpoint at EVERY level it occupies — so its wireframe cube
        // must show on all lower occurrences. Walk the lineage chain down (lowerProcessIds) and set a
        // mark flag. Used for both application marking ('appMarked') and stray endpoints at close
        // ('endpointCube'). (Today the chain reaches Level 1; once stack-lifting exists it may be
        // shorter — this still marks exactly the occurrences that exist.)
        function setLineageFlag(lm, proc, flag, value) {
            let cur = proc;
            const seen = new Set();
            while (cur && !seen.has(cur.id)) {
                seen.add(cur.id);
                const lowerId = cur.lowerProcessIds && cur.lowerProcessIds[0];
                const lower = lowerId ? lm.processes[lowerId] : null;
                if (!lower) break;
                lower.marks[flag] = value;   // render-only marker on locked lower levels (cube)
                cur = lower;
            }
        }

        // Application is applied IMMEDIATELY on click (toggle). Unmarked processes are ingress/egress
        // ports by default, so there is no explicit port tool. App supersedes (exposed; never bridge).
        function toggleProcessApp(proc) {
            const lm = getLevelModel();
            const becomingApp = !proc.marks.appMarked;
            if (becomingApp && proc.marks.bridgeGroupId) detachFromBridge(lm, proc); // app can never be a bridge-member
            proc.marks.appMarked = becomingApp;
            proc.marks.exposed = becomingApp ? true : proc.marks.exposed;
            proc.role = becomingApp ? 'application' : 'port';
            setLineageFlag(lm, proc, 'appMarked', becomingApp); // mark/unmark the cube on all lower occurrences
            renderLevelModelScene();
            updateLevelModelControls();
            levelHint(`Process on machine ${proc.machineId} ${becomingApp ? 'marked as application endpoint (all its levels)' : 'unmarked (back to ingress/egress)'}.`);
        }

        // Bridge tool: clicking toggles a process into the selection (bridge-colored halo). The
        // "Combine → Bridge" button (enabled at >=2 selected) finalizes.
        function toggleLevelSelect(proc) {
            if (proc.marks.appMarked) { levelHint('Application-marked processes cannot be combined into a bridge.'); return; }
            if (levelSelection.has(proc.id)) levelSelection.delete(proc.id); else levelSelection.add(proc.id);
            renderLevelModelScene();
            updateLevelModelControls();
            levelHint(`${levelSelection.size} process(es) selected for bridge. Pick ≥2 on the SAME machine, then "Combine → Bridge".`);
        }

        // Dialog-free / animation-free core that performs the bridge-combine MUTATION only. Shared by the manual
        // Combine button (which wraps it in a confirm + merge animation) and the auto-build loop (T10). Validates
        // ≥2 same-machine non-app processes; creates the bridge object + flips member marks. Returns the bridge id or
        // null. Does NOT render, animate, clear the selection, or set status — the caller owns UI side effects.
        // Far-end machines a process reaches: the machineId of the OTHER endpoint of every layer (at the process's
        // band) it terminates. Used to forbid bridging processes whose links lead to the SAME machine — a relay can't
        // meaningfully connect a machine to itself (it would emit a self-loop link). "Share any" rule.
        function procFarMachines(lm, proc) {
            const far = new Set();
            if (!lm || !proc) return far;
            const layers = lm.layers || {};
            for (const lid in layers) {
                const l = layers[lid];
                if (!l || l.band !== proc.band) continue;
                let otherId = null;
                if (l.endA === proc.id) otherId = l.endB;
                else if (l.endB === proc.id) otherId = l.endA;
                else continue;
                const op = (otherId !== null && otherId !== undefined) ? lm.processes[otherId] : null;
                if (op && op.machineId !== proc.machineId) far.add(op.machineId);
            }
            return far;
        }
        // Valid bridge w.r.t. far ends iff the members collectively reach ≥2 DISTINCT far machines (and every member
        // reaches at least one). This is the corrected loop-avoidance gate: it still blocks the degenerate cases that
        // strand endpoints (every member pointing at the SAME far machine → only self-loop relays, e.g. the two
        // parallel B–C cables on their own), but — unlike the old "pairwise-disjoint / share-any" rule — it ALLOWS a
        // larger relay that mixes a shared far machine with others. E.g. A–B + B–C×2 bridged on B: far = {A, C} ≥ 2,
        // so it forms one relay that yields TWO A–C routes (the route generator already skips the same-machine C–C
        // self-pair). The old rule wrongly rejected that and lost the second route.
        function bridgeFarEndsValid(lm, procs) {
            const union = new Set();
            for (const p of procs) {
                const far = procFarMachines(lm, p);
                if (far.size === 0) return false;   // a member that reaches no far machine would strand
                far.forEach(m => union.add(m));
            }
            return union.size >= 2;
        }

        // Flatten a would-be link's realization (a list of band-N layer ids) down to physical leaves and report the
        // forwarding walk's shape: how many leaf cables it traverses and which machines it touches. Used to enforce
        // loop-free forwarding ACROSS bands. The per-bridge `bridgeFarEndsValid` rule only guards a single relay
        // locally; it cannot see that COMPOSING two band-N layers re-enters a machine one of them already passes
        // through (e.g. relaying l55:m1–m2 with l61:m0–m1–m2 at m2 yields the walk m1→m2→m1→m0 — m1 twice). The
        // RINA invariant is loop-free forwarding within the (recursive) flow: the flattened machine walk must be a
        // SIMPLE path. A connected walk over k machines is a simple path iff it uses exactly k−1 cable hops; any
        // revisit forces cables > machines−1. So `cables === machines.size - 1` ⟺ loop-free.
        function realizationMachineStats(lm, layerIds) {
            let cables = 0;
            const machines = new Set();
            const visit = (id) => {
                const L = lm.layers[id];
                if (!L) return;
                const a = lm.processes[L.endA], b = lm.processes[L.endB];
                if (a) machines.add(a.machineId);
                if (b) machines.add(b.machineId);
                const rb = L.realizedBy || [];
                if (rb.length === 0) { cables++; return; } // physical leaf cable (band 1)
                rb.forEach(visit);
            };
            (layerIds || []).forEach(visit);
            return { cables, machines };
        }
        // True iff the realization formed by `layerIds` is a loop-free simple machine path (no system revisited,
        // and in particular neither endpoint reused as an interior relay).
        function realizationIsLoopFree(lm, layerIds) {
            const s = realizationMachineStats(lm, layerIds);
            return s.machines.size >= 2 && s.cables === s.machines.size - 1;
        }

        function combineProcessesIntoBridgeCore(lm, ids) {
            const procs = (ids || []).map(id => lm.processes[id]).filter(Boolean);
            if (procs.length < 2) return null;
            const machineId = procs[0].machineId;
            if (!procs.every(p => p.machineId === machineId)) return null;
            if (procs.some(p => p.marks && p.marks.appMarked)) return null;
            if (!bridgeFarEndsValid(lm, procs)) return null;   // members must reach ≥2 distinct far machines (else only self-loop relays)
            const bridgeId = `r:${lm.nextId++}`;
            const coveredScopes = Array.from(new Set(procs.flatMap(p => p.coveredScopes || [])));
            lm.bridges[bridgeId] = { id: bridgeId, band: procs[0].band, machineId, memberProcessIds: procs.map(p => p.id), producedLayerIds: [], coveredScopes };
            procs.forEach(p => { p.marks.bridgeGroupId = bridgeId; p.role = 'bridge-member'; });
            return bridgeId;
        }

        function combineSelectedBridge() {
            const lm = getLevelModel();
            if (!lm) return;
            const procs = Array.from(levelSelection).map(id => lm.processes[id]).filter(Boolean);
            if (procs.length < 2) { levelHint('Select at least 2 processes on the SAME machine to combine into a bridge.'); return; }
            const machineId = procs[0].machineId;
            if (!procs.every(p => p.machineId === machineId)) {
                const msg = '⚠ Cannot combine: the selected processes are on different machines. Select 2+ processes that sit on the SAME machine.';
                levelHint(msg);
                if (typeof setStatus === 'function') setStatus(msg, false);
                return;
            }
            if (procs.some(p => p.marks.appMarked)) { levelHint('Application-marked processes cannot be combined into a bridge.'); return; }
            const ids = procs.map(p => p.id);
            showConfirm('Combine into bridge?',
                `Combine ${procs.length} processes on machine ${machineId} into one bridging process? They will physically merge into a single bridge.`,
                () => {
                    const bridgeId = combineProcessesIntoBridgeCore(lm, ids);
                    if (!bridgeId) { levelHint('Could not combine those processes.'); return; }
                    const coveredScopes = lm.bridges[bridgeId].coveredScopes;
                    levelSelection.clear();
                    renderLevelModelScene(); // draw struts/links to the (about-to-merge) bridge
                    animateBridgeMerge(lm.bridges[bridgeId], () => { renderLevelModelScene(); updateLevelModelControls(); });
                    if (typeof setStatus === 'function') setStatus(`Combined ${procs.length} processes on machine ${machineId} into a bridge (covers ${coveredScopes.length} lower link scope(s)).`);
                }, 'Combine');
        }

        function clearProcessMarks(proc) {
            const lm = getLevelModel();
            if (proc.marks.bridgeGroupId) detachFromBridge(lm, proc);
            setLineageFlag(lm, proc, 'appMarked', false); // clear the app cube on lower occurrences too
            proc.marks = { exposed: false, appMarked: false, bridgeGroupId: null };
            proc.role = 'port';
            renderLevelModelScene();
            updateLevelModelControls();
            levelHint(`Cleared marks on the process on machine ${proc.machineId}.`);
        }

        function handleLevelModelClick(event) {
            if (!recursiveLevelModel || !physicalPlaneLocked || levelToolMode === 'none' || levelMergeAnimating) return false;
            const id = pickEditableLevelId(event);
            if (id) {
                const lm = getLevelModel();
                if (lm.processes[id]) {
                    const proc = lm.processes[id];
                    if (levelToolMode === 'app') toggleProcessApp(proc);        // immediate
                    else if (levelToolMode === 'bridge') toggleLevelSelect(proc); // select for Combine
                    else if (levelToolMode === 'clear') clearProcessMarks(proc); // immediate
                } else if (lm.bridges[id]) {
                    if (levelToolMode === 'clear') dissolveBridge(id);
                    else levelHint('That is a combined bridge. Use "Clear marks" to split it back into separate processes.');
                }
            }
            return true; // a level tool owns the click while active (suppress legacy playground tools)
        }

        function setLevelToolMode(mode) {
            levelToolMode = (levelToolMode === mode) ? 'none' : mode;
            levelSelection.clear();
            updateLevelModelControls();
            renderLevelModelScene();
            const hints = {
                none: 'Level tool off. (Unmarked processes are ingress/egress ports by default.)',
                app: 'Application: click a process to mark/unmark it as an application endpoint (applied immediately).',
                bridge: 'Bridge: click ≥2 processes on the SAME machine (bridge-colored halo), then "Combine → Bridge".',
                clear: 'Clear: click a process (or a combined bridge) to remove its marks / split it back (applied immediately).'
            };
            levelHint(hints[levelToolMode] || '');
        }

        // ---- Lock level N → generate level N+1 (RISE & MERGE contraction; T8.4a) ----
        // The editable band N is the current effective graph. On lock we restructure into the ragged model:
        //   • The BRIDGE STAYS at level N: its consumed lower links + the bridge remain at band N as the bridge
        //     realization (this is what level N "shows"). It becomes immutable.
        //   • Each bridge produces ONE new direct virtual link (the CONTRACTION, scope = union) at band N+1.
        //   • An unchanged (survived) link is NOT duplicated — it RISES to band N+1 (removed from band N); its
        //     riser keeps pointing at its realization one step below (physical → the Wire; virtual → its
        //     constituents), so a link that skips a level draws a tall riser.
        // Each link is drawn once at its band; risers (process.lowerProcessIds) connect it to its realization.
        function generateNextLevel() {
            const lm = getLevelModel();
            const N = lm.topBand;
            const Np1 = N + 1;
            const isTransit = (p) => !!(p && p.marks && p.marks.bridgeGroupId);
            const bandProcs = Object.values(lm.processes).filter(p => p.band === N);
            const bandLayers = Object.values(lm.layers).filter(l => l.band === N);
            const terminals = bandProcs.filter(p => !isTransit(p));

            // Survived layers = both endpoints are terminals (no bridge touched them). Consumed layers (≥1 transit
            // endpoint) STAY at level N as the bridge realization — they become the `realizedBy` of the contractions.
            const survivedLayers = bandLayers.filter(l => !isTransit(lm.processes[l.endA]) && !isTransit(lm.processes[l.endB]));

            // R2 — PER-ROUTE contractions. Route-graph: nodes are T:<terminalProcId> and R:<bridgeGroupId> (a bridge
            // is ONE node, never a clique). Each band-N LAYER is an undirected edge carrying its own layerId +
            // scopes. We enumerate every loop-free terminal→terminal route that passes ≥1 bridge; EACH distinct
            // route (by its consumed-layer set) becomes ONE contraction at N+1 whose `realizedBy` lists exactly the
            // layers it consumed (its specific cables / sub-links). This replaces the single-contraction-per-pair +
            // routeCount model: parallel cables and alternate bridge paths now each get their own contraction layer,
            // so a higher link can compose its attributes/SLA from the EXACT cables it uses (R3).
            const routeNodeOf = (procId) => {
                const p = lm.processes[procId];
                return (p && p.marks && p.marks.bridgeGroupId) ? ('R:' + p.marks.bridgeGroupId) : ('T:' + procId);
            };
            const redges = {}; // node -> [{ to, layerId, scopes }]
            const radd = (a, b, layerId, scopes) => {
                if (a === b) return; // intra-bridge layer (both ends in the same bridge) — internal, not a route hop
                (redges[a] = redges[a] || []).push({ to: b, layerId, scopes });
                (redges[b] = redges[b] || []).push({ to: a, layerId, scopes });
            };
            bandLayers.forEach(l => radd(routeNodeOf(l.endA), routeNodeOf(l.endB), l.id, l.coveredScopes || []));
            const termProcOfNode = {};
            terminals.forEach(t => { termProcOfNode['T:' + t.id] = t.id; });

            // Build-time enumeration cap (NOT the display K/N) — View Controls "Max routes / level"; default 64.
            const ROUTE_SAFETY = (typeof getMaxRoutesPerLevel === 'function') ? getMaxRoutesPerLevel() : 64;
            let routeCapHit = false;     // set when a genuinely-new route was found but DROPPED because the cap was full
            if (typeof setRouteCapRebuildNote === 'function') setRouteCapRebuildNote(false); // a build just ran → clear the reminder
            const contractions = [];     // { aProcId, bProcId, realizedBy:[layerIds], scopes:[...] }
            const seenRoute = new Set(); // global dedupe by {sorted pair}|{sorted consumed layer ids}
            terminals.forEach(src => {
                const srcNode = 'T:' + src.id;
                const dfs = (node, layerPath, scopes, visited, bridgeHops) => {
                    if (routeCapHit) return;   // once we've confirmed overflow, stop (bounds work to cap+1 routes)
                    (redges[node] || []).forEach(e => {
                        if (visited.has(e.to)) return;
                        if (e.to.charAt(0) === 'T') {
                            // reached a terminal — a real contraction only if ≥1 bridge was passed, it's a new
                            // terminal, and it's on a DIFFERENT machine (two parallel-cable endpoints on the same
                            // machine both feed one bridge → skip the degenerate same-machine self-link).
                            const dstProc = lm.processes[termProcOfNode[e.to]];
                            if (bridgeHops >= 1 && e.to !== srcNode && dstProc && dstProc.machineId !== src.machineId) {
                                const dst = termProcOfNode[e.to];
                                const layers = layerPath.concat(e.layerId);
                                const sig = [src.id, dst].sort().join('__') + '|' + layers.slice().sort().join('+');
                                // Loop-free forwarding guard (RINA): the route-graph DFS is loop-free at the route-NODE
                                // level within this band, but composing band-N layers whose own (cross-band)
                                // realizations overlap a machine produces a forwarding loop (a system — sometimes an
                                // endpoint — revisited). We still ENUMERATE every route (so its endpoints rise and app
                                // endpoints never strand) but TAG loop-free; only loop-free routes become real links.
                                if (!seenRoute.has(sig)) {
                                    if (contractions.length >= ROUTE_SAFETY) { routeCapHit = true; return; } // a new route exists but the cap is full → flag + stop
                                    seenRoute.add(sig);
                                    const sc = Array.from(new Set(scopes.concat(e.scopes || [])));
                                    contractions.push({ aProcId: src.id, bProcId: dst, realizedBy: layers, scopes: sc, loopFree: realizationIsLoopFree(lm, layers) });
                                }
                            }
                            return; // never transit THROUGH a terminal
                        }
                        visited.add(e.to);
                        dfs(e.to, layerPath.concat(e.layerId), scopes.concat(e.scopes || []), visited, bridgeHops + 1);
                        visited.delete(e.to);
                    });
                };
                dfs(srcNode, [], [], new Set([srcNode]), 0);
            });
            // Loud, single log when the build-time cap actually dropped routes (in addition to the on-screen status
            // warning surfaced by the callers) so a truncated build is obvious in the console, not silent.
            if (routeCapHit) {
                try { console.warn('[Level model] Route limit (' + ROUTE_SAFETY + ') reached at Level ' + Np1 +
                    ' — some virtual links were not created. Raise "Max routes / level" in View Controls and rebuild to capture more.'); } catch (e) {}
            }

            const appOf = (proc) => !!(proc && proc.marks && proc.marks.appMarked);

            // ⭐ Option A (2026-06-04) — ONE risen process per band-N TERMINAL, SHARED across every link incident to
            // it (survived links + per-route contractions). Routes/parallel links now multiply LINKS, not endpoint
            // PROCESSES: a terminal reachable by many routes becomes ONE endpoint at N+1 with many links — instead of
            // one endpoint per route (which exploded the application-endpoint count). The band-N terminal STAYS as
            // the realization the risen process's riser points down to (continuous lineage to Level 1).
            const risenProcOf = {};
            const ensureRisen = (termId) => {
                if (risenProcOf[termId]) return risenProcOf[termId];
                const T = lm.processes[termId];
                if (!T) return null;
                const isApp = appOf(T);
                const pid = lmNewId(lm, 'p');
                lm.processes[pid] = {
                    id: pid, machineId: T.machineId, neighborId: T.neighborId, band: Np1, kind: T.kind || 'physical',
                    role: isApp ? 'application' : 'port', layerId: null,
                    coveredScopes: (T.coveredScopes || []).slice(), lowerProcessIds: [termId],
                    marks: { exposed: !!(T.marks && T.marks.exposed) || isApp, appMarked: isApp, bridgeGroupId: null }
                };
                risenProcOf[termId] = pid;
                return pid;
            };

            // SURVIVED links rise to N+1 as a layer between the shared risen processes; the band-N LAYER is removed
            // (its terminal processes STAY as the realization). realizedBy inherits S's; cableId carries the cable id.
            survivedLayers.forEach(S => {
                const sa = lm.processes[S.endA], sb = lm.processes[S.endB];
                if (!sa || !sb) return;
                const pA = ensureRisen(sa.id), pB = ensureRisen(sb.id);
                if (!pA || !pB) return;
                lmCreateLayerBetween(lm, pA, pB, {
                    kind: S.kind || 'physical', scopes: (S.coveredScopes || []).slice(),
                    realizedBy: (S.realizedBy || []).slice(), cableId: S.cableId,
                    realization: { type: (S.realization && S.realization.type) || 'lift', from: N }
                }, Np1);
                delete lm.layers[S.id];
            });

            // CONTRACTIONS rise to N+1: ONE layer per enumerated route, all sharing the SAME risen endpoint processes
            // (keyed by the band-N terminal). realizedBy = the route's consumed layers (drives R3 per-cable QoS/SLA).
            contractions.forEach(C => {
                const pA = ensureRisen(C.aProcId), pB = ensureRisen(C.bProcId);
                if (!pA || !pB) return;
                // Endpoints have risen (lineage preserved → no stranding); skip building the LINK for a loopy route —
                // a forwarding loop is not a valid flow. The endpoint stays as a stray at N+1 (carried to the top).
                if (!C.loopFree) return;
                lmCreateLayerBetween(lm, pA, pB, {
                    kind: 'virtual', scopes: C.scopes.slice(), realizedBy: C.realizedBy.slice(),
                    realization: { type: 'contracted', from: N }
                }, Np1);
            });

            // Carry up any app/exposed terminal that didn't rise via a link (e.g. all its routes were loop-rejected),
            // so application endpoints always reach the top as strays instead of stranding below it.
            terminals.forEach(t => {
                if (risenProcOf[t.id]) return;
                if (t.marks && (t.marks.appMarked || t.marks.exposed)) ensureRisen(t.id);
            });

            const madeContractions = contractions.reduce((a, c) => a + (c.loopFree ? 1 : 0), 0);
            mergeRedundantLevels(lm); // collapse redundant intermediate copies (Level 1 always kept — Issue 1)
            lm.topBand = Np1;
            return { up: survivedLayers.length + madeContractions, layers: madeContractions, contractions: madeContractions, routeCapHit, band: Np1 };
        }

        // R2 — a link's REALIZATION SIGNATURE: a stable identity for "the same underlying link" that is invariant
        // under lifting (rising through bands). Two layers with the same signature + machine-pair are the same link
        // at different bands and may merge; different cables / routes get different signatures and never merge.
        //   • physical cable (or a lift carrying it) → its cableId (`pairKey#lane`).
        //   • lift (single realizedBy, passthrough) → the signature of what it rose from (see-through).
        //   • contraction (multi realizedBy) → 'route:' + the sorted child signatures (the exact cables/sub-links).
        // Generalizes the R1 cableId key: physical cables behave exactly as before; contractions get route identity.
        function layerRealizationSignature(lm, layer, seen) {
            if (!layer) return '';
            const type = layer.realization && layer.realization.type;
            if (layer.cableId && type !== 'contracted') return layer.cableId; // physical leaf or lift-of-physical
            const rb = layer.realizedBy || [];
            seen = seen || new Set();
            const childSig = (id) => {
                if (seen.has(id)) return '#' + id;
                seen.add(id);
                const c = lm.layers[id];
                const s = c ? layerRealizationSignature(lm, c, seen) : ('?' + id);
                seen.delete(id);
                return s;
            };
            if (type === 'lift' || (rb.length === 1 && type !== 'contracted')) {
                return rb.length ? childSig(rb[0]) : (layer.cableId || ('scope:' + (layer.coveredScopes || []).slice().sort().join('+')));
            }
            if (rb.length) return 'route:' + rb.map(childSig).sort().join('+');
            return layer.cableId || ('scope:' + (layer.coveredScopes || []).slice().sort().join('+'));
        }

        // Rise/merge rule (T8.4a, issue 2): a link whose realization is unchanged across levels appears at the
        // highest level it reaches; redundant INTERMEDIATE copies (same machine-pair + same REALIZATION SIGNATURE)
        // merge upward and are removed. Risers that pointed at a removed process are re-pointed to its own lower
        // (transitively), and `realizedBy` entries pointing at a removed layer are re-pointed to that layer's own
        // realizedBy — so both risers and the realization chain still reach the real realization.
        // ⭐ Issue-1 rule (2026-06-04): **Level 1 (the 1:1 physical substrate) is ALWAYS kept** — it is the ONLY
        // band whose links/processes touch the physical plane (the Wire). A higher-level link's riser therefore
        // reaches its Level-1 process, never the Wire directly; only Level-1 lifts/merges are skipped here.
        function mergeRedundantLevels(lm) {
            // Only FREE single-hop lift layers merge. A CONSUMED layer (a bridge's constituent — an endpoint is a
            // bridge member) is the bridge's input and is excluded: it must stay at its level, never merge with a
            // free same-scope copy. The bridge's multi-hop OUTPUT is the bridge object (not a layer here), so a
            // single-hop direct link and a multi-hop bridged link of the same scope are never merged. See the
            // SCOPE DEFINITION: see docs/developer/RECURSIVE_MODEL_AND_AUTO_MODE.md ⭐ Canonical Rules (#1 Scope).
            const isTransit = (p) => !!(p && p.marks && p.marks.bridgeGroupId);
            const groups = {};
            Object.values(lm.layers).forEach(l => {
                const pa = lm.processes[l.endA], pb = lm.processes[l.endB];
                if (!pa || !pb) return;
                if (isTransit(pa) || isTransit(pb)) return; // consumed (bridge constituent) — never merge
                const mk = [pa.machineId, pb.machineId].sort((x, y) => x - y).join('-');
                // R2 — key on the machine-pair + REALIZATION SIGNATURE. Distinct parallel cables (same scope) and
                // distinct routes get different signatures and never merge into one; only a single link's own
                // redundant lower copies (a lift chain) share the signature and merge upward.
                const sig = layerRealizationSignature(lm, l);
                const gk = mk + '|' + sig;
                (groups[gk] = groups[gk] || []).push(l);
            });
            const removedLower = {};      // removed proc id  -> its lowerProcessIds[0] (or null)
            const removedLayerRealizedBy = {}; // removed layer id -> its realizedBy[] (for re-pointing the chain)
            const removeLayerIds = [];
            Object.values(groups).forEach(arr => {
                if (arr.length < 2) return;
                arr.sort((a, b) => a.band - b.band); // keep the HIGHEST band; remove the redundant lower copies
                for (let i = 0; i < arr.length - 1; i++) {
                    const rem = arr[i];
                    if ((rem.band || 0) === 1) continue; // ⭐ Issue 1 — never remove the Level-1 substrate copy
                    const ra = lm.processes[rem.endA], rb = lm.processes[rem.endB];
                    if (ra) removedLower[ra.id] = (ra.lowerProcessIds || [])[0] || null;
                    if (rb) removedLower[rb.id] = (rb.lowerProcessIds || [])[0] || null;
                    removedLayerRealizedBy[rem.id] = (rem.realizedBy || []).slice();
                    removeLayerIds.push(rem.id);
                }
            });
            if (!removeLayerIds.length) return;
            const resolve = (pid) => { let cur = pid, seen = new Set(); while (cur && removedLower.hasOwnProperty(cur) && !seen.has(cur)) { seen.add(cur); cur = removedLower[cur]; } return cur || null; };
            Object.values(lm.processes).forEach(p => {
                if (removedLower.hasOwnProperty(p.id)) return;
                const low = p.lowerProcessIds && p.lowerProcessIds[0];
                if (low) { const r = resolve(low); p.lowerProcessIds = r ? [r] : []; }
            });
            // Re-point realizedBy: a kept layer that pointed at a removed layer now points at what that removed
            // layer was realized by (transitively) — so the realization chain skips the collapsed copies and still
            // bottoms out at the persistent realizations (consumed route layers, or [] + cableId for a leaf cable).
            const resolveRealizedBy = (ids, seen) => {
                seen = seen || new Set();
                const out = [];
                (ids || []).forEach(id => {
                    if (removedLayerRealizedBy.hasOwnProperty(id)) {
                        if (seen.has(id)) return;
                        seen.add(id);
                        resolveRealizedBy(removedLayerRealizedBy[id], seen).forEach(x => { if (!out.includes(x)) out.push(x); });
                    } else if (!out.includes(id)) {
                        out.push(id);
                    }
                });
                return out;
            };
            Object.values(lm.layers).forEach(l => {
                if (removedLayerRealizedBy.hasOwnProperty(l.id)) return; // about to be deleted
                if (l.realizedBy && l.realizedBy.length) l.realizedBy = resolveRealizedBy(l.realizedBy);
            });
            removeLayerIds.forEach(id => delete lm.layers[id]);
            Object.keys(removedLower).forEach(pid => delete lm.processes[pid]);
        }

        // Count connected components ("islands") among the top-band processes over its layer graph.
        function countTopIslands(lm, band) {
            const procs = Object.values(lm.processes).filter(p => p.band === band).map(p => p.id);
            if (!procs.length) return 0;
            const adj = {}; procs.forEach(id => adj[id] = []);
            Object.values(lm.layers).filter(l => l.band === band).forEach(l => {
                if (adj[l.endA] && adj[l.endB]) { adj[l.endA].push(l.endB); adj[l.endB].push(l.endA); }
            });
            const seen = new Set(); let islands = 0;
            procs.forEach(start => {
                if (seen.has(start)) return;
                islands++; const q = [start]; seen.add(start);
                while (q.length) { const c = q.shift(); (adj[c] || []).forEach(n => { if (!seen.has(n)) { seen.add(n); q.push(n); } }); }
            });
            return islands;
        }

        // Close the recursion: auto-combine leftover same-machine ports into bridges (warn+confirm),
        // generate the final top level of one-hop application endpoints, then style + validate. Every
        // top process becomes an endpoint: user-marked → application (app cube); the rest → stray
        // (auto/stray color + cube). Requires >=2 endpoints; warns on isolated islands.
        // Dialog-free / UI-free core of closing the recursion. Auto-combines leftover same-machine ports into
        // bridges, generates the final top level, validates ≥2 endpoints (rolls back if not), then marks every top
        // process as an endpoint (app/stray). Returns a result object; the caller renders + reports. Shared by the
        // manual Close button (confirm wrapper below) and the auto-build (T10).
        function closeRecursionCore(lm) {
            const N = lm.topBand;
            if (N < 2) return { ok: false, message: 'Lock the physical plane first.' };
            const snapshot = JSON.parse(JSON.stringify(lm)); // rollback point if validation fails
            snapshotEditableBand(lm, N);   // T9: save the pre-close editable band so it can be re-edited
            const closeMachineIds = new Set();
            Object.values(lm.processes).forEach(p => { if (p.band === N) closeMachineIds.add(p.machineId); });
            closeMachineIds.forEach(mid => {
                // autoMachineCombinableProcs already excludes app/bridge/manual AND requires ≥2 distinct far machines
                // (so parallel cables ride along but pure self-loop sets don't form). Combine only when ≥2 remain.
                const ps = autoMachineCombinableProcs(lm, N, mid);
                if (ps.length >= 2) combineProcessesIntoBridgeCore(lm, ps.map(p => p.id));
            });
            // Only lift to a NEW level if there is something to CONTRACT here (a bridge on this band). With no bridge,
            // the current top band is ALREADY the final application level (endpoints joined by single-hop links) —
            // generating another level would just lift copies upward and leave THIS band blank (no links). So close
            // in place. (Fixes the empty level seen when auto mode contracts everything before closing.)
            const bridgesAtTop = Object.values(lm.bridges || {}).filter(r => (r.band || N) === N).length;
            const genRes = (bridgesAtTop > 0) ? generateNextLevel() : null;
            // Route-aware repair: re-emit direct cable links between adjacent endpoint machines that the relay
            // structure stranded (their only relay route was a loop the guard dropped). Runs after the top band is
            // final so role assignment + countTopIslands below reflect the restored connectivity.
            repairDirectAdjacentLinks(lm);
            const topN = lm.topBand;
            const topProcs = Object.values(lm.processes).filter(p => p.band === topN);
            // Graceful close (realistic over strict): close as long as there is at least one endpoint. <2 is degenerate
            // (the application level can't really communicate) → surfaced as a soft warning, not a hard rollback.
            if (topProcs.length < 1) {
                baseTopology.attributes.levelModel = snapshot; // nothing to close — roll back
                return { ok: false, rolledBack: true, message: 'Cannot close: the top level has no processes.' };
            }
            // Every top process is an endpoint: user-marked = application; others = stray (auto).
            topProcs.forEach(p => {
                p.role = p.marks.appMarked ? 'application' : 'stray';
                if (p.role === 'stray') setLineageFlag(lm, p, 'endpointCube', true);
            });
            lm.closed = true;
            lm.appBand = topN;
            // Allocate per-process resources at close (both auto-build and manual close go through here). Returns
            // soft warnings for any machine whose compute/buffer had to be grown to give every process its minimum.
            const allocWarnings = allocateLevelModelResources(lm);
            if (typeof setRouteCapRebuildNote === 'function') setRouteCapRebuildNote(false); // close-in-place builds don't call generateNextLevel; clear here too
            const apps = topProcs.filter(p => p.marks.appMarked).length;
            return { ok: true, topN, total: topProcs.length, apps, strays: topProcs.length - apps, lowEndpoints: topProcs.length < 2, islands: countTopIslands(lm, topN), allocWarnings, routeCapHit: !!(genRes && genRes.routeCapHit), routeCapBand: genRes ? genRes.band : null };
        }

        function closeRecursion() {
            if (!recursiveLevelModel || !physicalPlaneLocked) { setStatus('Lock the physical plane first.', false); return; }
            const lm = getLevelModel();
            if (lm.closed) { setStatus('Recursion is already closed. Unlock the physical plane to rebuild.', false); return; }
            const N = lm.topBand;
            if (N < 2) { setStatus('Lock the physical plane first.', false); return; }

            const byMachine = {};
            Object.values(lm.processes).filter(p => p.band === N).forEach(p => {
                if (p.marks.appMarked || p.marks.bridgeGroupId || p.manual) return;
                (byMachine[p.machineId] = byMachine[p.machineId] || []).push(p);
            });
            const toCombine = Object.entries(byMachine).filter(([, ps]) => ps.length >= 2);

            const proceed = () => {
                const res = closeRecursionCore(lm);
                if (!res.ok) {
                    if (res.rolledBack) { renderLevelModelScene(); updateLevelModelControls(); }
                    levelHint(res.message); setStatus(res.message, false);
                    return;
                }
                if (typeof updateColorPickers === 'function') updateColorPickers(); // final band → color picker
                levelToolMode = 'none'; levelSelection.clear();
                startLevelRise(); updateLevelModelControls();
                focusEditableLevel(true, true);
                let warn = '';
                if (res.islands > 1) warn = ` ⚠ The ${res.total} endpoints form ${res.islands} isolated groups that cannot all communicate.`;
                if (res.lowEndpoints) warn += ' ⚠ Fewer than 2 endpoints — the application level cannot really communicate.';
                if (res.allocWarnings && res.allocWarnings.length) {
                    const a = summarizeAllocWarnings(res.allocWarnings);   // concise count, not the full per-machine list
                    warn += ` ⚠ ${a.note}.`;
                    try { console.log('[Close Recursion details]\n' + a.list.join('\n')); } catch (e) {}
                }
                if (res.routeCapHit) warn += ` ⚠ Route limit (${(typeof getMaxRoutesPerLevel === 'function') ? getMaxRoutesPerLevel() : 64}) reached at Level ${res.routeCapBand} — some virtual links weren't created. Raise Max routes / level in View Controls and rebuild to capture more.`;
                const msg = `Recursion closed at Level ${res.topN}: ${res.total} application endpoint(s) (${res.apps} marked, ${res.strays} stray).${warn}`;
                levelHint(msg); setStatus(msg, res.islands <= 1 && !res.lowEndpoints && !res.routeCapHit);
            };

            if (toCombine.length > 0) {
                const cnt = toCombine.reduce((s, [, ps]) => s + ps.length, 0);
                showConfirm('Close recursion?',
                    `${cnt} remaining process(es) across ${toCombine.length} machine(s) will be auto-combined into bridges, then a final top level of application endpoints is created. Continue?`,
                    proceed, 'Close recursion');
            } else {
                proceed();
            }
        }

        // T9 — re-edit an older locked level. Before each generate (lock/close) we snapshot the editable band's
        // full state (deep copy of the levelModel WITHOUT the snapshots themselves, to avoid recursive bloat),
        // keyed by that band. `editOlderLevel(band)` restores that snapshot — discarding every higher level —
        // so the user can change marks/bridges and re-lock upward (recompute). Snapshots for bands BELOW the
        // edited one stay valid and are preserved; the edited band's own (now stale) snapshot is dropped.
        function snapshotEditableBand(lm, band) {
            const snaps = lm.bandSnapshots || (lm.bandSnapshots = {});
            lm.bandSnapshots = undefined;                       // exclude snapshots from the copy
            const copy = JSON.parse(JSON.stringify(lm));
            lm.bandSnapshots = snaps;
            snaps[band] = copy;
        }

        // Bands the user can re-edit: a locked level (2 ≤ band < topBand) that has a stored snapshot.
        function editableSnapshotBands(lm) {
            if (!lm || !lm.bandSnapshots) return [];
            return Object.keys(lm.bandSnapshots).map(Number).filter(b => b >= 2 && b < lm.topBand).sort((a, b) => a - b);
        }

        function editOlderLevel(band) {
            if (!recursiveLevelModel || !physicalPlaneLocked) { setStatus('Lock the physical plane first.', false); return; }
            const lm = getLevelModel();
            band = Number(band);
            if (!lm.bandSnapshots || !lm.bandSnapshots[band]) { setStatus(`Level ${band} cannot be re-edited (no saved state).`, false); return; }
            if (band >= lm.topBand) { setStatus(`Level ${band} is already the editable level.`, false); return; }
            const top = lm.topBand;
            const discarded = [];
            for (let b = band + 1; b <= top; b++) discarded.push(b);
            const discardLabel = lm.closed ? `Levels ${band + 1}…${top} (incl. the closed application level)` : `Level${discarded.length > 1 ? 's' : ''} ${discarded.join(', ')}`;
            showConfirm('Re-edit Level ' + band + '?',
                `⚠ Editing Level ${band} will DISCARD ${discardLabel} and re-open it for editing. You'll re-lock to rebuild the higher levels from your changes. This cannot be undone. Continue?`,
                () => {
                    // Preserve snapshots strictly below the edited band; restore the saved editable state.
                    const keep = {};
                    Object.keys(lm.bandSnapshots).map(Number).forEach(b => { if (b < band) keep[b] = lm.bandSnapshots[b]; });
                    const restored = JSON.parse(JSON.stringify(lm.bandSnapshots[band]));
                    restored.bandSnapshots = keep;
                    restored.topBand = band;
                    restored.closed = false;
                    delete restored.appBand;
                    baseTopology.attributes.levelModel = restored;
                    levelToolMode = 'none';
                    levelSelection.clear();
                    if (typeof updateColorPickers === 'function') updateColorPickers();
                    startLevelRise();
                    updateLevelModelControls();
                    focusEditableLevel(true, true);
                    setStatus(`Re-editing Level ${band}. ${discarded.length} higher level(s) discarded — mark/bridge as needed, then Lock or Close to rebuild upward.`);
                }, 'Discard & edit');
        }

        function lockCurrentLevel() {
            if (!recursiveLevelModel || !physicalPlaneLocked) { setStatus('Lock the physical plane first.', false); return; }
            const lm = getLevelModel();
            const N = lm.topBand;
            if (N < 2) { setStatus('Lock the physical plane first.', false); return; }
            // Redundancy guard (T8.4a.1): a new level must CONTRACT something. With no bridge on the editable
            // level, every link would carry up with identical scope — a redundant copy, not allowed in RINA.
            const bridgesHere = Object.values(lm.bridges || {}).filter(r => (r.band || N) === N);
            if (bridgesHere.length === 0) {
                const msg = '⚠ Cannot lock Level ' + N + ': no bridge has been created, so every link would rise with identical scope — a level with no contraction is redundant. Combine ≥2 same-machine processes into a bridge first (or use Close Recursion to finish).';
                levelHint(msg);
                if (typeof setStatus === 'function') setStatus(msg, false);
                return;
            }
            const bandProcs = Object.values(lm.processes).filter(p => p.band === N);
            const autoPorts = bandProcs.filter(p => !p.marks.bridgeGroupId && !p.marks.appMarked && !p.marks.exposed);
            const proceed = () => {
                autoPorts.forEach(p => { p.marks.exposed = true; });
                snapshotEditableBand(lm, N);   // T9: save Level N's editable state so it can be re-edited later
                const res = generateNextLevel();
                if (typeof updateColorPickers === 'function') updateColorPickers(); // new band → new color picker
                levelToolMode = 'none';
                levelSelection.clear();
                startLevelRise();
                updateLevelModelControls();
                focusEditableLevel(true, true);
                const capNote = res.routeCapHit ? ` ⚠ Route limit (${(typeof getMaxRoutesPerLevel === 'function') ? getMaxRoutesPerLevel() : 64}) reached — some virtual links at Level ${res.band} weren't created. Raise <strong>Max routes / level</strong> in View Controls and rebuild to capture more.` : '';
                setStatus(`Locked Level ${N}: ${res.contractions} contraction(s). Generated editable Level ${N + 1} (${res.up} link(s)). Unchanged links rose/merged; Level ${N} is now immutable.${capNote}`, !res.routeCapHit);
            };
            if (autoPorts.length > 0) {
                showConfirm('Lock level & expose ports?',
                    `${autoPorts.length} unmarked process(es) on Level ${N} will be exposed as ingress/egress and carried up. Lock Level ${N} and generate Level ${N + 1}?`,
                    proceed, 'Lock & continue');
            } else {
                proceed();
            }
        }

        // ---- Lock / unlock / controls ----
        function setLevelProcessGap(v) {
            levelProcessGap = Math.max(0, Number(v) || 0);
            const valEl = document.getElementById('levelGapValue');
            if (valEl) valEl.textContent = levelProcessGap.toFixed(1);
            updateLevelModelScenePositions();  // T8.6: positions only — no structural change
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();  // labels follow (Task F)
        }

        // Vertical spacing between bands (level model only; does not touch the legacy build's planeHeightSpacing).
        // Note: we deliberately do NOT re-frame the camera here — re-fitting on every slider tick yanked the view
        // out to the full band (and behind the playground panel). The user keeps their current camera; the
        // "Focus current level" button reframes on demand.
        function setLevelBandSpacing(v) {
            // 0 is a valid value (flat stack on the Wire); use Number.isFinite so an empty/garbage value
            // falls back to the default but an explicit 0 is kept (a plain `|| 16` turned 0 into 16).
            const n = Number(v);
            levelBandSpacing = Number.isFinite(n) ? Math.max(0, n) : 16;
            const valEl = document.getElementById('levelSpacingValue');
            if (valEl) valEl.textContent = levelBandSpacing.toFixed(0);
            updateLevelModelScenePositions();  // T8.6: band heights only — no structural change
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();  // labels follow (Task F)
        }

        function setLevelHaloOpacity(v) {
            levelHaloOpacity = Math.max(0, Math.min(1, Number(v) || 0));
            const valEl = document.getElementById('levelHaloValue');
            if (valEl) valEl.textContent = levelHaloOpacity.toFixed(2);
            updateLevelModelScenePositions();  // T8.6: halo opacity only — no structural change
        }

        // Opacity applied to dimmed (faded) bands in "Dim Levels". 0 = fully hidden, 1 = no fading.
        // A structural re-render is needed (band opacity feeds material setup), and the Wire's own dim
        // scale rides applyWireDimState.
        function setLevelDimOpacity(v) {
            const n = Number(v);
            levelDimOpacity = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.35;
            const valEl = document.getElementById('levelDimOpacityValue');
            if (valEl) valEl.textContent = levelDimOpacity.toFixed(2);
            applyWireDimState();
            renderLevelModelScene();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();   // overlays dim too
        }

        function levelEditableBand() {
            const lm = (recursiveLevelModel && baseTopology) ? getLevelModel() : null;
            return lm ? (lm.topBand || 1) : 1;
        }

        // Whether a band is currently dimmed. In "Dim locked levels" mode this is computed on the fly —
        // every band except the top (editable) one — so it auto-tracks the top band as levels are added.
        // In manual mode it is the user's checkbox selection.
        function isBandDimmed(band) {
            if (levelDimLockedMode) return band !== levelEditableBand();
            return levelDimSelection.has(band);
        }
        // Opacity factor for a band's overlays/labels so they fade WITH the band when dimmed (Task F follow-up).
        function levelOverlayDimFactor(band) {
            if (band === 0 && (typeof wireHidden !== 'undefined' && wireHidden)) return 0;
            return isBandDimmed(band) ? levelDimOpacity : 1;
        }
        // A band counts as fully HIDDEN only when dimmed to ~0 opacity (or the Wire is hidden). Used so the node
        // label relocates UP only when its band is actually invisible — not on a partial dim.
        function isBandHidden(band) {
            if (band === 0 && (typeof wireHidden !== 'undefined' && wireHidden)) return true;
            return isBandDimmed(band) && levelDimOpacity <= 0.02;
        }

        // "Dim Levels": a dimmed band fades to levelDimOpacity (fixed). Band 0 = the Wire — its cube
        // opacity rides the existing wireOpacityScale path; here we just set that scale to match.
        function applyWireDimState() {
            if (typeof wireOpacityScale === 'undefined') return;
            wireOpacityScale = isBandDimmed(0) ? levelDimOpacity : 1;
            if (typeof wireHidden !== 'undefined') wireHidden = false; // dim never fully hides the Wire
            if (typeof updateWireVisibilityControls === 'function') updateWireVisibilityControls();
            if (typeof applyUnboxProgress === 'function') applyUnboxProgress();
        }

        function setLevelBandSelected(band, selected) {
            if (levelDimLockedMode) return;          // selection is locked while "Dim locked levels" is on
            if (selected) levelDimSelection.add(band); else levelDimSelection.delete(band);
            if (band === 0) applyWireDimState();
            renderLevelModelScene();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();   // overlays dim with the band
        }

        // "Dim locked levels" toggle: when ON, every band EXCEPT the top (editable) one is dimmed and the
        // choice is locked (checkboxes disabled — the user can't select the current level or unselect the
        // locked ones; it auto-tracks the top band as levels are added). When OFF, clear the manual
        // selection and re-enable the checkboxes.
        function setLevelDimLockedMode(on) {
            levelDimLockedMode = !!on;
            if (!levelDimLockedMode) levelDimSelection = new Set();
            // "Dim Locked" lives in the Playground but the Dim Levels checkboxes live in View Controls — open that
            // panel so the user sees the lower N−1 levels get checked + locked.
            if (levelDimLockedMode) {
                const vc = document.getElementById('view-controls-panel');
                if (vc && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(vc, false);
            }
            applyWireDimState();
            renderLevelVisibilityList();
            renderLevelModelScene();
            updateLevelModelControls();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();   // overlays dim with the locked bands
        }

        // (Re)build the "Dim Levels" checkbox list (Wire + Level 1..N). Checked = dimmed. While the
        // "Dim locked levels" toggle is on, all checkboxes are disabled (the choice is locked).
        function renderLevelVisibilityList() {
            const host = document.getElementById('levelVisibilityList');
            if (!host) return;
            host.innerHTML = '';
            if (!recursiveLevelModel || !physicalPlaneLocked || !baseTopology) return;
            const lm = getLevelModel();
            if (!lm) return;
            const top = lm.topBand || 1;
            const makeItem = (band, label) => {
                const wrap = document.createElement('label');
                wrap.className = 'level-visibility-item' + (levelDimLockedMode ? ' is-locked' : '');
                const cb = document.createElement('input');
                cb.type = 'checkbox';
                cb.checked = isBandDimmed(band);
                cb.disabled = levelDimLockedMode;
                cb.addEventListener('change', () => setLevelBandSelected(band, cb.checked));
                const span = document.createElement('span');
                span.textContent = label;
                wrap.appendChild(cb);
                wrap.appendChild(span);
                host.appendChild(wrap);
            };
            makeItem(0, 'Wire');
            for (let b = 1; b <= top; b++) makeItem(b, `Level ${b}`);
            const tog = document.getElementById('levelDimLockedToggle');
            if (tog) {
                tog.classList.toggle('active', levelDimLockedMode);
                tog.setAttribute('aria-pressed', levelDimLockedMode ? 'true' : 'false');
            }
        }

        // (Re)build the "Grid planes" checkbox list (Wire + Level 1..N). Checked = grid shown for that band (F-d).
        function renderLevelGridList() {
            const host = document.getElementById('levelGridList');
            if (!host) return;
            host.innerHTML = '';
            if (!recursiveLevelModel || !baseTopology || !currentRenderState) return;
            const lm = physicalPlaneLocked ? getLevelModel() : null;
            const top = lm ? (lm.topBand || 1) : 0;
            const makeItem = (band, label) => {
                const wrap = document.createElement('label'); wrap.className = 'level-visibility-item';
                const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = isGridBandOn(band);
                cb.addEventListener('change', () => setGridBand(band, cb.checked));
                const span = document.createElement('span'); span.textContent = label;
                wrap.appendChild(cb); wrap.appendChild(span); host.appendChild(wrap);
            };
            makeItem(0, 'Wire');
            for (let b = 1; b <= top; b++) makeItem(b, `Level ${b}`);
            // Application Plane grid — only while the plane is shown (panel open). Uses the shared grid-opacity slider.
            if (lm && typeof appPlaneVisible !== 'undefined' && appPlaneVisible) makeItem(top + 1, 'App Plane');
        }

        // Expand applies to a band when the master toggle is on AND the band is selected. An EMPTY band set means
        // "all bands" (the default-on state, before the user narrows it via the per-level checkboxes).
        function isExpandBand(band) {
            if (!levelExpandOn) return false;
            if (levelExpandBands.size === 0) return true;
            return levelExpandBands.has(band);
        }

        // ---- Grid planes (Task F-d): a GridHelper per selected band (Wire + Level 1..N) + shared opacity ----
        function isGridBandOn(band) { return levelGridBands.has(band); }
        // The Wire (band 0) grid is the existing plane1.grid (lives in networkGroup, persists across level renders).
        function applyWireGrid() {
            if (!currentRenderState || !currentRenderState.plane1 || !currentRenderState.plane1.grid) return;
            const g = currentRenderState.plane1.grid;
            const hidden = (typeof wireHidden !== 'undefined' && wireHidden);
            g.visible = isGridBandOn(0) && !hidden;
            if (g.material) {
                g.material.opacity = levelGridOpacity * (isBandDimmed(0) ? levelDimOpacity : 1);
                const hex = (document.getElementById('colorPlane0') || {}).value;   // grid color = physical plane color
                if (hex && g.material.color) { g.material.vertexColors = false; g.material.color.set(hex); }
            }
        }
        function setGridBand(band, on) {
            if (on) levelGridBands.add(band); else levelGridBands.delete(band);
            renderLevelModelScene();   // (re)build level grids
            applyWireGrid();           // Wire grid lives outside the level scene
        }
        function setLevelGridOpacity(v) {
            const n = Number(v);
            levelGridOpacity = Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0.14;
            const valEl = document.getElementById('levelGridOpacityValue');
            if (valEl) valEl.textContent = levelGridOpacity.toFixed(2);
            applyWireGrid();
            updateLevelModelScenePositions();   // refresh level-grid opacities in place
        }

        // ---- Line style (View Controls): solid / dashed / dotted for virtual links + struts (physical = always solid). ----
        function lineStyleMaterial(style, color, opacity) {
            if (style === 'dashed' || style === 'dotted') {
                return new THREE.LineDashedMaterial({
                    color, transparent: true, opacity,
                    dashSize: style === 'dotted' ? 0.12 : 0.6,
                    gapSize: style === 'dotted' ? 0.12 : 0.4
                });
            }
            return new THREE.LineBasicMaterial({ color, transparent: true, opacity });
        }
        // 'none' = Remove (don't draw those lines at all); otherwise solid | dashed | dotted.
        function setLevelLinkStyle(v) { levelLinkStyle = (v === 'dashed' || v === 'dotted' || v === 'none') ? v : 'solid'; renderLevelModelScene(); }
        function setLevelStrutStyle(v) { levelStrutStyle = (v === 'dashed' || v === 'dotted' || v === 'none') ? v : 'solid'; renderLevelModelScene(); }

        // ---- Overlay name badges (Task F): machineName | levelName | linkName | pathCount ----
        function isLevelBadgeOn(key) { return levelBadgeViews.has(key); }
        function setLevelBadgeView(key, on) {
            if (on) levelBadgeViews.add(key); else levelBadgeViews.delete(key);
            renderLevelModelScene();
            // machineName pre-lock + ×count/link badges live in / interact with the overlay system — refresh it too.
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }
        // F-c — the lowest band that is NOT dimmed (and visible). Machine/node labels relocate up to this band so
        // they stay readable when the Wire + lower levels are dim-hidden. Falls back to band 0 if all are dimmed.
        function firstVisibleBandForLabels() {
            const lm = (recursiveLevelModel && baseTopology) ? getLevelModel() : null;
            const top = lm ? (lm.topBand || 1) : 1;
            for (let b = 0; b <= top; b++) {
                if (!isBandHidden(b)) return b;   // relocate UP only past bands dimmed to ~0 (not a partial dim)
            }
            return 0;
        }
        // Fixed world-left x for the "Level N" badges (just left of the topology bounding box).
        function levelBandLeftX() {
            const xs = (baseTopology && baseTopology.positions) ? baseTopology.positions.map(p => p.x) : [0];
            return Math.min.apply(null, xs.length ? xs : [0]) - 6;
        }
        function levelBandCenterZ() {
            const zs = (baseTopology && baseTopology.positions) ? baseTopology.positions.map(p => p.z) : [0];
            if (!zs.length) return 0;
            return (Math.min.apply(null, zs) + Math.max.apply(null, zs)) / 2;
        }

        // ---- Per-process attributes (level split processes are individually viewable/editable) ----
        // Each level-model process (and bridge) is an INDEPENDENT IPC process on its host machine and carries its
        // own process-scope (`higherPlaneNode`) attribute record set — compute/buffer allocations, inherited
        // reliability, etc. Allocations are budget-checked against the host machine on edit (see saveCurrentAttribute-
        // Edits). Stored on the levelModel object (`proc.attributes` / `bridge.attributes`) so they persist via the
        // attributes JSON clone. Seeded lazily (idempotent) — already-seeded / manually-edited records are kept.
        function levelProcessLegacyRole(p) {
            if (!p) return 'endpoint';
            if (p.role === 'application' || p.marks && p.marks.appMarked) return 'application';
            if (p.role === 'bridge-member' || (p.marks && p.marks.bridgeGroupId)) return 'bridging';
            return 'endpoint';
        }
        function ensureLevelProcessAttributes(lm) {
            if (!lm || !baseTopology || !baseTopology.attributes) return;
            if (typeof makeProcessAttributesFor !== 'function') return;
            // The current process-scope def ids (so a NEWLY-ADDED process attribute — e.g. a custom resource bound to a
            // machine capacity constraint — is backfilled onto already-built processes, not just brand-new empty ones).
            let wantIds = null;
            const procDefIds = () => {
                if (wantIds) return wantIds;
                wantIds = (typeof getAttributeDefinitions === 'function')
                    ? getAttributeDefinitions().filter(d => d && d.scope === 'higherPlaneNode').map(d => d.id) : [];
                return wantIds;
            };
            const seed = (host, machineId, band, role) => {
                if (!host.attributes || !Object.keys(host.attributes).length) {
                    host.attributes = makeProcessAttributesFor(Number(machineId), band || 1, role, 1, 1);
                    return;
                }
                // Backfill ONLY the def ids this host is missing (preserve every existing value, incl. manual edits).
                const ids = procDefIds();
                if (!ids.some(id => !host.attributes[id])) return;   // nothing missing → no work
                const full = makeProcessAttributesFor(Number(machineId), band || 1, role, 1, 1);
                ids.forEach(id => { if (!host.attributes[id] && full[id]) host.attributes[id] = full[id]; });
            };
            Object.values(lm.processes || {}).forEach(p => seed(p, p.machineId, p.band, levelProcessLegacyRole(p)));
            Object.values(lm.bridges || {}).forEach(r => seed(r, r.machineId, r.band, 'bridging'));
        }

        // ⭐ Issue 1 — guarantee Level 1 is the COMPLETE 1:1 physical mirror. The physical plane is always known
        // (baseTopology.adjacency/multiplicity), so any missing band-1 cable is recreated here. This is a no-op for
        // freshly-built models (their Level 1 is already complete and never merged away) and REPAIRS older saved
        // models whose survived-cable Level-1 copies were deleted by the previous merge rule (so higher links no
        // longer have anything at Level 1 to reach). Matches existing band-1 layers by scope count so it tops up to
        // the current multiplicity without duplicating.
        function ensureLevel1Substrate(lm) {
            if (!lm || !baseTopology) return;
            const adj = baseTopology.adjacency || [];
            const mult = baseTopology.multiplicity || {};
            const haveByScope = {};
            Object.values(lm.layers).forEach(l => { if ((l.band || 0) === 1) { const s = (l.coveredScopes || []).join('+'); haveByScope[s] = (haveByScope[s] || 0) + 1; } });
            for (let a = 0; a < adj.length; a++) {
                (adj[a] || []).forEach(b => {
                    if (a >= b) return;
                    const key = pairKey(a, b);
                    const m = Math.max(1, mult[key] || 1);
                    const existing = haveByScope[key] || 0;
                    for (let lane = existing; lane < m; lane++) {
                        lmCreateLink(lm, { mA: a, mB: b, scopes: [key], kind: 'physical', realizedBy: [], realization: { type: 'physical', linkId: key, lane } }, 1);
                    }
                });
            }
        }

        // Route-aware repair (run once at close): two PHYSICALLY-ADJACENT endpoint machines must always have their
        // direct cable link at the top — a 1-hop flow is trivially loop-free and must never depend on a relay. The
        // recursion can strand them: a bridge may consume the only direct cable between A and B into a relay that
        // reaches them only via a loop (see doubt2: m2–m3's 2_3 cable consumed by r:37, then r:52@m4 would relay
        // m3–m2 only as the loop m3→m4→m3→m2, which the loop-free guard correctly drops → m2/m3 stranded). Here we
        // re-emit the missing DIRECT link by lifting the band-1 cable straight to the top — indistinguishable from a
        // merged "survived" single-cable lift (realizedBy = [cable], from:1). Re-using a cable a relay also consumed
        // is valid RINA multiplexing. Only fires when the pair has NO existing top link (no duplicates, minimal).
        // Adjacent-only by design: chains of these (m2–m3 + m3–m4) restore reachability across a physical component;
        // pairs whose path runs through a fully-consumed relay machine (no surviving top terminal) are left to relays.
        function repairDirectAdjacentLinks(lm) {
            if (!lm || !baseTopology) return { made: 0, skipped: 0 };
            const top = lm.topBand;
            const adj = baseTopology.adjacency || [];
            const byMachine = {};
            Object.values(lm.processes).forEach(p => { if (p.band === top) (byMachine[p.machineId] = byMachine[p.machineId] || []).push(p); });
            const linkedPairs = new Set();
            Object.values(lm.layers).forEach(l => {
                if (l.band !== top) return;
                const a = lm.processes[l.endA], b = lm.processes[l.endB];
                if (a && b) linkedPairs.add(pairKey(a.machineId, b.machineId));
            });
            const pickEndpoint = (list) => list.find(p => p.marks && p.marks.appMarked) || list[0];
            let made = 0, skipped = 0;
            for (let a = 0; a < adj.length; a++) {
                (adj[a] || []).forEach(b => {
                    if (a >= b) return;
                    const key = pairKey(a, b);
                    if (linkedPairs.has(key)) return;          // already connected at the top — leave it
                    const pa = byMachine[a], pb = byMachine[b];
                    if (!pa || !pb || !pa.length || !pb.length) { skipped++; return; } // one side fully consumed → out of scope
                    const cables = Object.values(lm.layers).filter(l => l.band === 1 && l.realization && l.realization.type === 'physical' && l.realization.linkId === key);
                    if (!cables.length) return;
                    const A = pickEndpoint(pa), B = pickEndpoint(pb);
                    cables.forEach(cab => {
                        lmCreateLayerBetween(lm, A.id, B.id, {
                            kind: 'physical', scopes: [key], realizedBy: [cab.id], cableId: cab.cableId,
                            realization: { type: 'lift', from: 1, repaired: true }   // `repaired`: diagnostic provenance (re-emitted here); not read by code
                        }, top);
                        made++;
                    });
                    linkedPairs.add(key);
                });
            }
            return { made, skipped };
        }

        // ⭐ Option A — collapse duplicate endpoint processes: many links incident to ONE band-N terminal should
        // share ONE endpoint process, not spawn one per link/route. Groups band>1 processes by (band, machine,
        // lower process) — i.e. occurrences of the SAME logical terminal — and merges each group into one, re-
        // pointing all incident links + lineage. Parallel cables (distinct lowers) stay distinct (Option A: per
        // terminal). No-op for correctly-built fresh models; repairs older saved models built before this fix.
        function collapseSharedEndpoints(lm) {
            if (!lm) return;
            const groups = {};
            Object.values(lm.processes).forEach(p => {
                if ((p.band || 0) <= 1) return;
                if (p.marks && p.marks.bridgeGroupId) return; // bridge members render via the bridge, not standalone
                const low = p.lowerProcessIds && p.lowerProcessIds[0];
                if (!low) return;
                const k = (p.band) + '|' + p.machineId + '|' + low;
                (groups[k] = groups[k] || []).push(p);
            });
            const remap = {}; // removed proc id -> kept proc id
            Object.values(groups).forEach(arr => {
                if (arr.length < 2) return;
                const keep = arr[0];
                let anyApp = false, anyStray = false, anyExposed = false, anyCube = false;
                arr.forEach(p => {
                    if (p.marks && p.marks.appMarked) anyApp = true;
                    if (p.role === 'stray') anyStray = true;
                    if (p.marks && p.marks.exposed) anyExposed = true;
                    if (p.marks && p.marks.endpointCube) anyCube = true;
                    if (p !== keep) {
                        (p.coveredScopes || []).forEach(s => { if (!keep.coveredScopes.includes(s)) keep.coveredScopes.push(s); });
                        remap[p.id] = keep.id;
                    }
                });
                keep.marks.appMarked = anyApp || keep.marks.appMarked;
                keep.marks.exposed = anyExposed || keep.marks.exposed;
                if (anyCube) keep.marks.endpointCube = true;
                keep.role = anyApp ? 'application' : (anyStray ? 'stray' : keep.role);
            });
            if (!Object.keys(remap).length) return;
            Object.values(lm.layers).forEach(l => {
                if (remap[l.endA]) l.endA = remap[l.endA];
                if (remap[l.endB]) l.endB = remap[l.endB];
            });
            Object.values(lm.processes).forEach(p => {
                const low = p.lowerProcessIds && p.lowerProcessIds[0];
                if (low && remap[low]) p.lowerProcessIds = [remap[low]];
            });
            Object.values(lm.bridges || {}).forEach(r => {
                r.memberProcessIds = (r.memberProcessIds || []).map(id => remap[id] || id);
            });
            Object.keys(remap).forEach(id => delete lm.processes[id]);
        }

        // ⭐ Issue 1 — reconnect any band>1 process that has no valid lower process to its realization at a LOWER
        // band (down to Level 1) on the same machine, sharing a covered scope — so its riser reaches a Level-1
        // process instead of the physical plane. No-op when every link already has a lower (fresh builds); repairs
        // older models whose lineage was broken when their Level-1 copies were removed.
        function repairFloatingLineage(lm) {
            if (!lm) return;
            const procLayer = {};
            Object.values(lm.layers).forEach(l => { procLayer[l.endA] = l; procLayer[l.endB] = l; });
            // index ALL processes by (machine | scope) → list of {id, band}; the reconnect picks the closest one
            // STRICTLY BELOW the floating process (so a band-3 floater can reach a band-1 substrate process).
            const byMachineScope = {};
            Object.values(lm.processes).forEach(p => {
                const l = procLayer[p.id]; if (!l) return;
                (l.coveredScopes || []).forEach(s => {
                    const k = p.machineId + '|' + s;
                    (byMachineScope[k] = byMachineScope[k] || []).push({ id: p.id, band: p.band || 0 });
                });
            });
            Object.values(lm.processes).forEach(p => {
                if ((p.band || 0) <= 1) return;
                const low = p.lowerProcessIds && p.lowerProcessIds[0];
                if (low && lm.processes[low]) return; // already has a valid lower
                const l = procLayer[p.id]; if (!l) return;
                let target = null, targetBand = -1;
                (l.coveredScopes || []).forEach(s => {
                    (byMachineScope[p.machineId + '|' + s] || []).forEach(cand => {
                        if (cand.id !== p.id && cand.band < (p.band || 0) && cand.band > targetBand) { target = cand.id; targetBand = cand.band; }
                    });
                });
                if (target) p.lowerProcessIds = [target];
            });
        }

        // R4 — a STABLE per-link SLA-target key for a level link. Keyed on its realization SIGNATURE (lift-
        // invariant, distinct per cable/route) so per-link SLA targets persist across rebuilds and unbox scrubs,
        // and two lanes of the SAME link share one target. Falls back to the layer id if no signature.
        function levelLayerSlaRef(layer) {
            if (!layer) return '';
            const lm = getLevelModel();
            const sig = (typeof layerRealizationSignature === 'function') ? layerRealizationSignature(lm, layer) : '';
            return 'lm_' + (sig || layer.id);
        }

        // ---- R3 — Realization mapping ----
        // Walk a level link's `realizedBy` chain transitively down to the PHYSICAL leaf cables that realize it.
        // Returns { perBand: {band:[layerIds]} (the realizing links at each lower level), cables: [{layerId, key,
        // lane, attrKey, attrs}] (each leaf = one specific parallel cable with its own per-lane attribute record) }.
        // This is the explicit per-level → per-cable mapping the higher-level QoS/SLA are composed from (R3).
        function levelLayerRealizationTree(layer) {
            const lm = getLevelModel();
            const perBand = {};
            const cables = [];
            const seenLayers = new Set();
            const seenCables = new Set();
            const physLinks = (baseTopology && baseTopology.attributes && baseTopology.attributes.physicalLinks) || {};
            const visit = (lid, isRoot) => {
                if (!lid || seenLayers.has(lid)) return;
                seenLayers.add(lid);
                const l = lm && lm.layers[lid];
                if (!l) return;
                if (!isRoot) { const band = l.band || 0; (perBand[band] = perBand[band] || []).push(lid); }
                const rb = l.realizedBy || [];
                if (rb.length) { rb.forEach(id => visit(id, false)); return; }
                // Leaf (nothing below it). Two cases:
                //   • a per-cable physical leaf (R1+) → its ONE specific parallel cable (cableId = pairKey#lane);
                //   • a legacy / cable-less layer (old saved model, or a multi-hop leaf) → one cable PER covered
                //     scope at lane 0, so the QoS still composes over ALL its physical hops (no regression).
                const addCable = (key, lane) => {
                    if (key === null || key === undefined) return;
                    const ck = key + '#' + lane;
                    if (seenCables.has(ck)) return;
                    seenCables.add(ck);
                    const attrKey = (typeof physicalLaneAttrKey === 'function') ? physicalLaneAttrKey(key, lane) : key;
                    cables.push({ layerId: lid, key, lane, attrKey, attrs: physLinks[attrKey] || null });
                };
                if (l.cableId && l.cableId.indexOf('#') >= 0) {
                    const parts = l.cableId.split('#'); addCable(parts[0], Number(parts[1]) || 0);
                } else {
                    (l.coveredScopes || []).forEach(scope => addCable(scope, 0));
                }
            };
            visit(layer.id, true);
            return { perBand, cables };
        }

        // ---- Derived QoS (1c-1 → R3) ----
        // A level link's attributes are COMPOSED from the EXACT physical cables that realize it (its realization
        // tree leaves — R3), not merely from its coveredScopes. So two routes between the same machines that use
        // DIFFERENT parallel cables get DIFFERENT values, computed from those specific cables' per-lane records:
        // latency = sum, bandwidth = min, reliability = product (bridge machines' reliability folded in). Reuses the
        // legacy per-path composer getPathMetrics (fed a per-hop map bound to the specific cables) + the
        // virtualLink attribute definitions. Returns virtualLink-scope attribute records.
        // Build the per-layer evaluation context for a virtual link: the ordered leaf-cable attribute maps, the
        // relay/all machine attribute maps (for user derivation rules), and the built-in `metrics`. Shared by
        // deriveLevelLayerAttributes and the rule preview.
        function levelLayerRuleContext(layer) {
            if (!baseTopology || !baseTopology.attributes || !layer) return null;
            const data = baseTopology.attributes;
            const lm = getLevelModel();
            const tree = levelLayerRealizationTree(layer);
            const edges = []; const linkAttrLookup = {}; const machinesInPath = new Set();
            const cableAttrsList = [];
            (tree.cables.length ? tree.cables.map(c => ({ key: c.key, attrs: c.attrs }))
                : (layer.coveredScopes || []).map(s => ({ key: s, attrs: data.physicalLinks ? data.physicalLinks[s] : null })))
                .forEach(c => {
                    const mm = String(c.key).split('_').map(Number);
                    if (mm.length === 2 && Number.isFinite(mm[0]) && Number.isFinite(mm[1])) {
                        edges.push(mm); machinesInPath.add(mm[0]); machinesInPath.add(mm[1]);
                        const pk = pairKey(mm[0], mm[1]);
                        const cAttrs = c.attrs || (data.physicalLinks ? data.physicalLinks[pk] : null);
                        linkAttrLookup[pk] = cAttrs;
                        cableAttrsList.push(cAttrs || {});
                    }
                });
            const a = lm && lm.processes[layer.endA], b = lm && lm.processes[layer.endB];
            const endpointMachines = new Set([a && a.machineId, b && b.machineId]);
            const bridgeNodes = []; const seen = new Set();
            machinesInPath.forEach(m => { if (!endpointMachines.has(m) && !seen.has(m)) { seen.add(m); bridgeNodes.push(m); } });
            const metrics = getPathMetrics(edges, bridgeNodes, data.physicalNodes, linkAttrLookup);
            const pn = data.physicalNodes || {};
            const ctx = {
                cables: cableAttrsList,
                relayMachines: bridgeNodes.map(m => pn[m] || {}),
                allMachines: Array.from(machinesInPath).map(m => pn[m] || {})
            };
            return { ctx, metrics };
        }

        // Evaluate a derivation rule on a REPRESENTATIVE rendered level link (for the live builder preview).
        // Returns a finite number, or null if there's no suitable layer / no usable value.
        function previewDerivationRule(rule) {
            if (!rule || typeof evaluateDerivationRule !== 'function') return null;
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            if (!lm || !lm.layers) return null;
            const layers = Object.values(lm.layers).filter(L => L && (L.band || 0) >= 2);
            const candidates = layers.length ? layers : Object.values(lm.layers);
            for (const L of candidates) {
                const built = levelLayerRuleContext(L);
                if (!built) continue;
                if (rule.sourceKind === 'machine') { if (!built.ctx.relayMachines.length && !built.ctx.allMachines.length) continue; }
                else if (!built.ctx.cables.length) continue;
                const raw = evaluateDerivationRule(rule, built.ctx);
                if (Number.isFinite(raw)) return formatAttributeNumber(raw);
            }
            return null;
        }

        function deriveLevelLayerAttributes(layer) {
            const built = levelLayerRuleContext(layer);
            if (!built) return null;
            const ruleCtx = built.ctx;
            const metrics = built.metrics;
            const isBuiltinVlink = (id) => (typeof STRUCTURAL_ATTRIBUTE_IDS !== 'undefined') && STRUCTURAL_ATTRIBUTE_IDS.has(id);
            const defs = getAttributeDefinitions().filter(def => def.scope === 'virtualLink');
            const out = {};
            const unassigned = (typeof makeUnassignedAttributesForScope === 'function') ? makeUnassignedAttributesForScope('virtualLink', true) : {};
            defs.forEach(def => {
                const key = normalizeAttributeKey(def.name);
                const rule = (typeof resolveDerivationRule === 'function') ? resolveDerivationRule(def) : null;
                let value;
                if (rule) {
                    // User-defined rule takes precedence over the name-pattern path.
                    const raw = evaluateDerivationRule(rule, ruleCtx);
                    value = Number.isFinite(raw) ? formatAttributeNumber(raw) : null;
                } else if (isBuiltinVlink(def.id)) {
                    // Built-in metrics: the original hard-coded composition (unchanged).
                    if (key.includes('bandwidth')) value = Number.isFinite(metrics.bandwidth) ? formatAttributeNumber(metrics.bandwidth) : null;
                    else if (key.includes('latency')) value = formatAttributeNumber(metrics.latency);
                    else if (key.includes('reliability')) value = formatAttributeNumber(metrics.reliability);
                    else if (key.includes('loss')) value = formatAttributeNumber(metrics.lossRate);
                    else if (key.includes('error')) value = formatAttributeNumber(metrics.errorProbability);
                    else if (key.includes('security')) value = metrics.security;
                    else value = null;
                } else {
                    // Custom virtual-link attribute with no rule → unassigned (NaN); define a rule to compute it.
                    value = null;
                }
                // Type-aware precision: number metrics (bandwidth, latency) → 2 dp; probability metrics
                // (reliability, loss, error) keep full precision. Leave null/string (security) untouched.
                const rounded = (value !== null && typeof value !== 'string' && typeof roundAttributeValueTyped === 'function') ? roundAttributeValueTyped(value, def) : value;
                out[def.id] = (value === null && unassigned[def.id]) ? unassigned[def.id] : makeAttributeRecord(def, rounded, true);
            });
            return out;
        }

        // The unboxed view (Playground closed + level model active) AUTO-expands every link into its underlying
        // multipath lanes, driven by the Unboxing panel's K/N (decision 2026-06-04). In the playground the
        // expansion stays behind the "Expand paths" toggle with its own levelExpand* K/N (a preview).
        function levelUnboxViewActive() {
            return (typeof playgroundOpen === 'undefined' || !playgroundOpen) && levelUnboxActive();
        }
        // Snap a CLOSED-but-boxed architecture to fully expanded INSTANTLY (no unbox animation) — used when opening
        // an analysis workspace (Slicing / Application Level) so it operates on the revealed structure. The
        // precondition for those panels is "closed", not "manually unboxed"; opening one just reveals it. Uses
        // setUnboxProgress(1) which sets BOTH currentUnboxProgress + levelUnboxProgress, syncs the slider, and
        // repositions in place (no rebuild, no animation). No-op if not closed or already expanded.
        function revealClosedArchitectureInstant() {
            if (typeof levelUnboxActive !== 'function' || !levelUnboxActive()) return;
            if (typeof currentUnboxProgress !== 'undefined' && currentUnboxProgress >= 0.999) return;
            if (typeof setUnboxProgress === 'function') setUnboxProgress(1);
            if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
        }
        // One expand model for BOTH views (unbox + playground): the "Expand paths" toggle + per-band selection
        // decide which bands fan, the shared View-Controls K/N cap the fan, and Lanes/Badge sub-toggles apply
        // everywhere. (Expand is ON by default so the unboxed view fans routes as before; toggle off to club.)
        function levelExpandContext() {
            return {
                K: (typeof getMaxPathsPerPair === 'function') ? getMaxPathsPerPair() : 6,
                N: (typeof getMaxLanesPerLink === 'function') ? getMaxLanesPerLink() : 18,
                lanes: true, bandOn: (b) => isExpandBand(b)   // "Show Possible Paths" always fans lanes (the old Lanes sub-toggle was removed)
            };
        }

        function setLevelExpandOn(on) {
            levelExpandOn = !!on;
            if (levelExpandOn && levelExpandBands.size === 0) {
                // default: expand all bands (Wire + 1..topBand) when first enabled
                const lm = (recursiveLevelModel && baseTopology) ? getLevelModel() : null;
                const top = lm ? (lm.topBand || 1) : 1;
                for (let b = 0; b <= top; b++) levelExpandBands.add(b);
            }
            const opts = document.getElementById('levelExpandOpts');
            if (opts) opts.style.display = levelExpandOn ? '' : 'none';
            const tog = document.getElementById('levelExpandToggle');
            if (tog) { tog.classList.toggle('active', levelExpandOn); tog.setAttribute('aria-pressed', levelExpandOn ? 'true' : 'false'); tog.textContent = levelExpandOn ? 'On' : 'Off'; }
            renderLevelExpandList();
            renderLevelModelScene();
            if (typeof updateAllWireLanes === 'function') updateAllWireLanes();  // Wire cable spread is gated on Expand
        }
        function setLevelExpandBand(band, on) {
            // An empty set means "all bands on" — materialize it before removing one, so unchecking a single band
            // doesn't read as "none then add".
            if (levelExpandBands.size === 0) {
                const lm = (recursiveLevelModel && baseTopology) ? getLevelModel() : null;
                const top = lm ? (lm.topBand || 1) : 1;
                for (let b = 0; b <= top; b++) levelExpandBands.add(b);
            }
            if (on) levelExpandBands.add(band); else levelExpandBands.delete(band);
            renderLevelModelScene();
            if (band === 0 && typeof updateAllWireLanes === 'function') updateAllWireLanes();  // Wire band toggled
        }

        // (Re)build the "Expand on levels" checkbox list (Wire + Level 1..N).
        function renderLevelExpandList() {
            const host = document.getElementById('levelExpandList');
            if (!host) return;
            host.innerHTML = '';
            if (!recursiveLevelModel || !physicalPlaneLocked || !baseTopology) return;
            const lm = getLevelModel();
            if (!lm) return;
            const top = lm.topBand || 1;
            const makeItem = (band, label) => {
                const wrap = document.createElement('label'); wrap.className = 'level-visibility-item';
                const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = isExpandBand(band);
                cb.disabled = !levelExpandOn;
                cb.addEventListener('change', () => setLevelExpandBand(band, cb.checked));
                const span = document.createElement('span'); span.textContent = label;
                wrap.appendChild(cb); wrap.appendChild(span); host.appendChild(wrap);
            };
            makeItem(0, 'Wire');
            for (let b = 1; b <= top; b++) makeItem(b, `Level ${b}`);
            // Sync the master toggle + options visibility (default-on must reflect in the UI without a click).
            const tog = document.getElementById('levelExpandToggle');
            if (tog) { tog.classList.toggle('active', levelExpandOn); tog.setAttribute('aria-pressed', levelExpandOn ? 'true' : 'false'); tog.textContent = levelExpandOn ? 'On' : 'Off'; }
            const opts = document.getElementById('levelExpandOpts');
            if (opts) opts.style.display = levelExpandOn ? '' : 'none';
        }

        // T9 — populate the "Re-edit level" dropdown with the locked levels that have a saved editable state.
        // Hidden until at least one such level exists (i.e. you've locked past Level 2, or closed).
        function renderEditLevelControl() {
            const wrap = document.getElementById('level-edit-older');
            const sel = document.getElementById('editLevelSelect');
            if (!wrap || !sel) return;
            const lm = (recursiveLevelModel && physicalPlaneLocked && baseTopology) ? getLevelModel() : null;
            const bands = lm ? editableSnapshotBands(lm) : [];
            if (!bands.length) { wrap.style.display = 'none'; sel.innerHTML = ''; return; }
            wrap.style.display = '';
            const prev = sel.value;
            sel.innerHTML = '';
            bands.forEach(b => {
                const opt = document.createElement('option');
                opt.value = String(b);
                opt.textContent = `Level ${b}`;
                sel.appendChild(opt);
            });
            if (bands.map(String).includes(prev)) sel.value = prev;
        }

        function editSelectedOlderLevel() {
            const sel = document.getElementById('editLevelSelect');
            if (!sel || !sel.value) return;
            editOlderLevel(Number(sel.value));
        }

        function updateLevelModelControls() {
            if (typeof updateSlicingPanelAvailability === 'function') updateSlicingPanelAvailability();
            if (typeof updateAppCommControls === 'function') updateAppCommControls();
            // Keep an open Bulk Edit panel's category dropdown + count in sync when the architecture changes
            // (e.g. Initialize builds the level model → Processes/Bridges/App-endpoints become selectable).
            if (typeof refreshBulkEditPanelIfOpen === 'function') refreshBulkEditPanelIfOpen();
            if (typeof refreshCapacityInspectorIfOpen === 'function') refreshCapacityInspectorIfOpen();
            const controls = document.getElementById('level-model-controls');
            if (controls) controls.style.display = recursiveLevelModel ? '' : 'none';
            const lockBtn = document.getElementById('lockPhysicalBtn');
            if (lockBtn) {
                lockBtn.disabled = !recursiveLevelModel || !baseTopology;
                lockBtn.textContent = physicalPlaneLocked ? 'Reset Physical Plane' : 'Lock Physical Plane';
                lockBtn.classList.toggle('danger', physicalPlaneLocked);
                // Next-action affordance: highlight Lock (the next step after editing the Wire) while it's the
                // available action — i.e. enabled and not yet locked. Removed once locked (it becomes the danger
                // "Reset Physical Plane"). Pre-lock it's the only highlight in the Playground (combine/close only
                // appear after lock), so there's no one-highlight-per-panel conflict.
                lockBtn.classList.toggle('mini-primary', !physicalPlaneLocked && !lockBtn.disabled);
            }
            // Clear the connectivity warning once the topology is buildable again (or already locked).
            const lockMsg = document.getElementById('lockPlaneMsg');
            if (lockMsg && (physicalPlaneLocked || topologyConnectivityForBuild())) lockMsg.style.display = 'none';
            // Everything below the lock row (separators, sliders, mark tools) shows only once locked.
            const editControls = document.getElementById('level-edit-controls');
            if (editControls) editControls.style.display = (recursiveLevelModel && physicalPlaneLocked) ? '' : 'none';
            document.querySelectorAll('[data-leveltool]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.leveltool === levelToolMode);
            });
            const lm = (recursiveLevelModel && baseTopology) ? getLevelModel() : null;
            const closed = !!(lm && lm.closed);
            // Once closed, the structure is final — only Unlock can change it.
            const combineBtn = document.getElementById('combineBridgeBtn');
            // Bridge tool caption shows the running selection count, e.g. "Select Bridge (2)". Resets to
            // "Select Bridge" whenever the selection is empty (incl. after Clear marks / switching tools).
            const bridgeBtn = document.querySelector('[data-leveltool="bridge"]');
            if (bridgeBtn) bridgeBtn.textContent = levelSelection.size > 0 ? `Select Bridge (${levelSelection.size})` : 'Select Bridge';
            // Validate the current selection: must be ≥2 on the SAME machine AND collectively reach ≥2 DISTINCT far
            // machines (else the relay would only produce self-loop links and strand endpoints). Warn + block on invalid.
            const bridgeSel = Array.from(levelSelection).map(id => lm && lm.processes[id]).filter(Boolean);
            let bridgeInvalidMsg = '';
            if (bridgeSel.length >= 2) {
                if (!bridgeSel.every(p => p.machineId === bridgeSel[0].machineId)) {
                    bridgeInvalidMsg = 'These processes can’t be bridged — selected processes must be on the same machine.';
                } else if (!bridgeFarEndsValid(lm, bridgeSel)) {
                    bridgeInvalidMsg = 'These processes can’t be bridged — they all lead to the same machine (a relay needs at least two different far machines to connect).';
                }
            }
            if (combineBtn) combineBtn.disabled = closed || bridgeSel.length < 2 || !!bridgeInvalidMsg;
            const bridgeMsg = document.getElementById('bridgeMarkMsg');
            if (bridgeMsg) {
                if (bridgeInvalidMsg) { bridgeMsg.textContent = bridgeInvalidMsg; bridgeMsg.style.display = ''; }
                else bridgeMsg.style.display = 'none';
            }
            document.querySelectorAll('[data-leveltool]').forEach(btn => { btn.disabled = closed; });
            const lockLevelBtn = document.getElementById('lockLevelBtn');
            if (lockLevelBtn) {
                const show = recursiveLevelModel && physicalPlaneLocked;
                lockLevelBtn.style.display = show ? '' : 'none';
                lockLevelBtn.disabled = closed;
                if (show) {
                    const N = (lm || {}).topBand || 2;
                    lockLevelBtn.innerHTML = closed
                        ? `<span>Closed at Level ${N}</span>`
                        : `<span>Lock</span><span style="white-space:nowrap">Level ${N} →</span><span>Generate</span><span style="white-space:nowrap">Level ${N + 1}</span>`;
                }
            }
            const closeBtn = document.getElementById('closeRecursionBtn');
            if (closeBtn) {
                closeBtn.style.display = (recursiveLevelModel && physicalPlaneLocked) ? '' : 'none';
                closeBtn.disabled = closed;
                closeBtn.classList.toggle('mini-primary', !closed);
            }
            const focusBtn = document.getElementById('focusLevelBtn');
            if (focusBtn) focusBtn.style.display = (recursiveLevelModel && physicalPlaneLocked) ? '' : 'none';
            // Modify Topology tools: once the physical plane is locked the Wire topology is frozen, so add/
            // delete node + add/delete link are disabled — only Move Nodes stays usable (it just repositions).
            const topoFrozen = !!(recursiveLevelModel && physicalPlaneLocked);
            document.querySelectorAll('.pg-tool[data-mode]').forEach(btn => {
                btn.disabled = topoFrozen && btn.dataset.mode !== 'move';
            });
            // Clear Topology sits next to Lock in the lock row; HIDDEN once locked (like the lock button itself
            // gives way to the locked-state actions) — the Wire is frozen then, so there's nothing to clear.
            const clearTopoBtn = document.getElementById('clearTopologyBtn');
            if (clearTopoBtn) clearTopoBtn.style.display = topoFrozen ? 'none' : '';
            renderLevelVisibilityList();
            renderLevelExpandList();
            renderLevelGridList();
            renderEditLevelControl();
        }

        // Build precondition: the Wire must have at least 2 nodes connected by a link before it can be turned into
        // an architecture. A physical link inherently joins 2 nodes, so this is "≥2 nodes AND ≥1 link" — the
        // minimum the level-model build needs. Shared by both entry points that build from the Wire (Lock Physical
        // Plane + Initialize). The Render buttons satisfy it automatically (a generated topology has nodes ≥ 2 and
        // is MST-connected), so a cleared / hand-built topology is the only way to hit the guard.
        function topologyConnectivityForBuild() {
            if (!baseTopology) return false;
            const nodes = (baseTopology.positions || []).length;
            const hasLinks = (baseTopology.adjacency || []).some(l => l && l.length);
            return nodes >= 2 && hasLinks;
        }
        const BUILD_CONNECTIVITY_MSG = 'Add at least 2 nodes connected by a link before you can build the architecture — use Add Node / Add Link in the Playground, or Render Topology.';
        // Show the connectivity warning in a box that is VISIBLE from the 3D view (the config status line under
        // Saved Render Configurations isn't): the Playground's #lockPlaneMsg for Lock, the Unboxing panel's
        // #unboxInitMsg for Initialize (the same amber box that shows "✓ Initialization done"). Also mirrors to
        // the config status line. The box auto-clears on a successful build (updateLevelModelControls) and on any
        // topology edit (rebuildPlane1FromBaseTopology).
        function showBuildGuardMsg(boxId) {
            const el = document.getElementById(boxId);
            if (el) { el.textContent = BUILD_CONNECTIVITY_MSG; el.classList.add('pg-warn-msg'); el.style.display = ''; }
            setStatus(BUILD_CONNECTIVITY_MSG, false);
        }

        function lockPhysicalPlane() {
            if (!recursiveLevelModel) return;
            if (!baseTopology || !currentRenderState || !currentRenderState.plane1) {
                setStatus('Render a topology first, then lock the physical plane.', false);
                return;
            }
            if (!topologyConnectivityForBuild()) { showBuildGuardMsg('lockPlaneMsg'); return; }
            physicalPlaneLocked = true;
            levelUnboxProgress = 1;    // built expanded (editing in the playground); collapses when it closes (1a)
            levelUnboxAnim = null;
            // A topology-edit mode (add/delete) is now frozen — deselect it (Move Nodes is a separate global mode).
            if (typeof setPlaygroundMode === 'function' && ['addNode', 'addLink', 'deleteNode', 'deleteLink'].includes(playgroundMode)) setPlaygroundMode('none');
            buildLevelModelLevel1();   // Level 1: 1:1 substrate
            buildLevelModelLevel2();   // Level 2: editable clone (shown identical)
            if (typeof updateColorPickers === 'function') updateColorPickers(); // ensure a Level-Colors picker per band
            startLevelRise();
            updateLevelModelControls();
            focusEditableLevel(true, true);
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay(); // level scene now owns machine-name badges
            const lm = getLevelModel();
            const links = Object.values(lm.layers).filter(l => l.band === 1).length;
            setStatus(`Physical plane locked. Generated <strong>Level 1</strong> (${links} 1:1 links) and an editable <strong>Level 2</strong>. Mark bridges on Level 2 and lock to build higher levels (unchanged links merge upward).`);
        }

        function unlockPhysicalPlane() {
            physicalPlaneLocked = false;
            levelToolMode = 'none';
            levelSelection.clear();
            levelDimSelection.clear();
            levelDimLockedMode = false;
            levelExpandBands.clear();
            levelUnboxProgress = 1;    // reset the reveal (view chrome)
            levelUnboxAnim = null;
            clearLevelModelScene();
            if (baseTopology && baseTopology.attributes) baseTopology.attributes.levelModel = createEmptyLevelModel();
            // Return to the editable-topology phase: rebuild the Wire (keeps the topology) and COLLAPSE the unbox
            // state (currentUnboxProgress → 0) so the Playground Wire tools (add/move/delete) are active again —
            // the pointer handler blocks them while currentUnboxProgress > 0.001 (the expanded/marking view).
            if (typeof rebuildPlane1FromBaseTopology === 'function') rebuildPlane1FromBaseTopology();
            else if (typeof setUnboxProgress === 'function') setUnboxProgress(0);
            updateLevelModelControls();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay(); // redraw machine-name badges on the bare Wire (overlay system)
            setStatus('Physical plane unlocked. Level Model cleared; edit the Wire (add / move / delete nodes &amp; links), then Lock Physical Plane to rebuild.');
        }

        function togglePhysicalPlaneLock() {
            if (!physicalPlaneLocked) { lockPhysicalPlane(); return; }
            // Unlocking resets the whole architecture back to the editable physical frame — it discards every
            // level/bridge/marking above the Wire. Warn first (same style as re-editing a locked level); the
            // topology itself is kept. Cannot be undone.
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const hasBuild = lm && ((lm.topBand || 0) > 2 || lm.closed || Object.keys(lm.bridges || {}).length > 0);
            const doUnlock = () => unlockPhysicalPlane();
            if (hasBuild && typeof showConfirm === 'function') {
                showConfirm('Unlock physical plane?',
                    '⚠ This resets the whole architecture back to the editable physical frame — every level, bridge, and marking above the Wire is DISCARDED (the topology is kept). This cannot be undone. Continue?',
                    doUnlock, 'Unlock & reset');
            } else {
                doUnlock();
            }
        }

        // ===================== T10 — AUTO MODE (random architecture from seeds) =====================
        // Auto mode differs from manual ONLY in WHO picks the bridges + application endpoints — the model it produces
        // and every downstream feature (unbox, overlays, Application Level, playground re-edit, persistence) are IDENTICAL.
        // Controls (configurator, defaults seeded from the TOPOLOGY seed, user-editable):
        //   • bridge density k → bridges per level = clamp(ceil(n / k), 1..n) over the n eligible bridge MACHINES on
        //     that level (a machine with ≥2 combinable non-app processes). CEIL rounds an uneven split UP → more
        //     relays/level. Larger k → fewer bridges/level → deeper. (The floor guard may trim it to protect N.)
        //   • app endpoints N → number of application endpoints, selected LATE (after bridging) on DISTINCT machines
        //     by autoSelectAppEndpoints (a LOWER bound; strays add on).
        // The BRIDGE seed drives BOTH the bridge picks and the app picks (re-rolling it re-rolls the whole architecture).

        function autoLevelPoolSize() { // ≈ band-2 process count = 2 × total physical cables
            if (!baseTopology) return 0;
            const adj = baseTopology.adjacency || [];
            const mult = baseTopology.multiplicity || {};
            let cables = 0;
            for (let a = 0; a < adj.length; a++) (adj[a] || []).forEach(b => { if (a < b) cables += Math.max(1, mult[pairKey(a, b)] || 1); });
            return cables * 2;
        }
        function autoAppMax() { return Math.max(2, Math.floor(0.5 * autoLevelPoolSize())); }

        // Default for a control derived from the TOPOLOGY seed (reproducible, but the field is user-editable).
        function autoSeededDefault(kind) {
            const seed = (typeof getTopologySeedValue === 'function') ? getTopologySeedValue() : 1001;
            const raw = (typeof hashStringToSeed === 'function') ? hashStringToSeed(`${seed}-auto-${kind}`) : seed;
            const rng = (typeof createSeededRandom === 'function') ? createSeededRandom((raw % 999999000) + 1) : Math.random;
            if (kind === 'k') return 1 + Math.floor(rng() * 4); // 1..4
            const machines = (baseTopology && baseTopology.positions) ? baseTopology.positions.length : 4;
            const maxApps = autoAppMax();
            const hi = Math.max(2, Math.min(maxApps, Math.round(machines * 0.5)));
            return Math.max(2, Math.min(maxApps, 2 + Math.floor(rng() * Math.max(1, hi - 1))));
        }
        function getBridgeDensityK() {
            const el = document.getElementById('autoBridgeDensity');
            const v = el ? parseInt(el.value, 10) : NaN;
            return (Number.isFinite(v) && v >= 1) ? v : autoSeededDefault('k');
        }
        function getAutoAppCount() {
            const el = document.getElementById('autoAppCount');
            const v = el ? parseInt(el.value, 10) : NaN;
            const requested = (Number.isFinite(v) && v >= 2) ? v : autoSeededDefault('n');
            return Math.max(2, Math.min(autoAppMax(), requested));
        }

        // Seeded RNG bound to the BRIDGE seed + a context key (per band / per machine).
        function autoRng(context) {
            const seedBase = (typeof getBridgeSeed === 'function') ? getBridgeSeed() : 1001;
            const raw = (typeof hashStringToSeed === 'function') ? hashStringToSeed(`${seedBase}-${context}`) : seedBase;
            return (typeof createSeededRandom === 'function') ? createSeededRandom((raw % 999999000) + 1) : Math.random;
        }
        function autoShuffle(arr, rng) {
            const a = arr.slice();
            for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
            return a;
        }

        // ---- Late, distinct-machine application-endpoint selection (auto mode) --------------------------------
        // App endpoints are chosen AS LATE AS POSSIBLE (after bridging, near the top) on DISTINCT machines, so the
        // recursion is as deep as possible and the machine-keyed Application Plane gets the most usable src/dst nodes.

        // Distinct machines on `band` that can host an application endpoint = those with an app-marked OR a "free"
        // process (un-bridged, non-manual, non-app). Manual ports survive as strays but can't be auto-apps, so they
        // don't count toward app capacity. Used by the floor guard: bridging must never drop this below N.
        function appCandidateMachineCount(lm, band) {
            const machines = new Set();
            Object.values(lm.processes).forEach(p => {
                if (p.band !== band) return;
                const isApp = !!(p.marks && p.marks.appMarked);
                const isFree = !isApp && !(p.marks && p.marks.bridgeGroupId) && !p.manual;
                if (isApp || isFree) machines.add(p.machineId);
            });
            return machines.size;
        }

        // Select up to N application endpoints on the CURRENT top band, AFTER bridging, preferring DISTINCT machines.
        // ADDITIVE & touch-aware: processes already app-marked (user marks that rose in a partial build) count toward N;
        // bridge-member / manual ports are never selected. Round 1 takes one process per distinct machine (seeded);
        // round 2 (only when N exceeds the distinct machine count) round-robins extra picks per machine. Marks exactly
        // like a manual app-mark so the close-time role assignment classes them 'application'. Returns the total app
        // count on the band. Seeded (autoRng/autoShuffle) → deterministic per seed + Wire + N + k.
        function autoSelectAppEndpoints(lm, n) {
            const band = lm.topBand;
            const onBand = Object.values(lm.processes).filter(p => p.band === band);
            const locked = onBand.filter(p => p.marks && p.marks.appMarked);
            const lockedMachines = new Set(locked.map(p => p.machineId));
            const need = Math.max(0, Math.max(2, n) - locked.length);
            if (need <= 0) return locked.length;
            // Free candidates grouped by machine (seeded inner order).
            const byMachine = new Map();
            onBand.filter(p => !(p.marks && (p.marks.appMarked || p.marks.bridgeGroupId)) && !p.manual)
                .forEach(p => { if (!byMachine.has(p.machineId)) byMachine.set(p.machineId, []); byMachine.get(p.machineId).push(p.id); });
            for (const m of byMachine.keys()) byMachine.set(m, autoShuffle(byMachine.get(m).slice().sort(), autoRng('auto-apps-m' + m)));
            // Seeded machine order; machines NOT already hosting an app come first (distinct-machine preference).
            const machineOrder = autoShuffle(Array.from(byMachine.keys()).sort((a, b) => a - b), autoRng('auto-apps'));
            const prefer = machineOrder.filter(m => !lockedMachines.has(m));
            const rest = machineOrder.filter(m => lockedMachines.has(m));
            const chosen = [];
            // Round 1: one endpoint per distinct (preferred) machine.
            for (const m of prefer) {
                if (chosen.length >= need) break;
                const ids = byMachine.get(m);
                if (ids && ids.length) chosen.push(ids.shift());
            }
            // Round 2 (fallback): N exceeds the distinct machine count → round-robin extra picks (same machine reused).
            if (chosen.length < need) {
                const all = prefer.concat(rest);
                let progressed = true;
                while (chosen.length < need && progressed) {
                    progressed = false;
                    for (const m of all) {
                        if (chosen.length >= need) break;
                        const ids = byMachine.get(m);
                        if (ids && ids.length) { chosen.push(ids.shift()); progressed = true; }
                    }
                }
            }
            chosen.forEach(id => {
                const proc = lm.processes[id];
                if (!proc) return;
                proc.marks.appMarked = true;
                proc.marks.exposed = true;
                proc.role = 'application';
                setLineageFlag(lm, proc, 'appMarked', true);
            });
            return locked.length + chosen.length;
        }

        // Machines on a band that can be contracted = those with ≥2 contractible processes. A process is contractible
        // only if it is UNTOUCHED — not app-marked, not already a bridge member, and not resource-edited (manual). A
        // manual port is never auto-bridged (bridging zeroes a member's resources, which would destroy the values the
        // user set), so it is excluded here and closes as a stray endpoint instead.
        function autoEligibleBridgeMachines(lm, band) {
            const machineIds = new Set();
            Object.values(lm.processes).forEach(p => { if (p.band === band) machineIds.add(p.machineId); });
            // A machine is bridge-eligible only if it has ≥2 combinable processes spanning ≥2 distinct far machines.
            return Array.from(machineIds).map(Number).filter(m => autoMachineCombinableProcs(lm, band, m).length >= 2).sort((a, b) => a - b);
        }
        function autoMachineCombinableProcs(lm, band, machineId) {
            // Combinable = untouched processes (not app / not already bridged / not manually resource-edited) that
            // each reach at least one far machine. Keep ALL of them as ONE relay PROVIDED they collectively span ≥2
            // distinct far machines — so parallel cables to the same far machine ride along (A–B + B–C×2 → one relay,
            // two A–C routes) instead of being pruned. If they all point at a single far machine the relay would only
            // self-loop and strand endpoints, so it's not combinable at all (return none).
            const valid = Object.values(lm.processes).filter(p =>
                p.band === band && p.machineId === machineId &&
                !p.marks.appMarked && !p.marks.bridgeGroupId && !p.manual &&
                procFarMachines(lm, p).size > 0);
            const union = new Set();
            valid.forEach(p => procFarMachines(lm, p).forEach(m => union.add(m)));
            return union.size >= 2 ? valid : [];
        }

        // Build the WHOLE closed model from the current Wire + seeds. No dialogs, no per-step animation; one render at
        // the end, collapsed onto the Wire (the user then Unboxes). Reuses the exact manual mutations.
        function autoBuildLevelModel() {
            if (!recursiveLevelModel) return false;
            if (!baseTopology || !currentRenderState || !currentRenderState.plane1) return false;
            const hasLinks = (baseTopology.adjacency || []).some(l => l && l.length);
            if (!hasLinks) { setStatus('Add at least one physical link before auto-building the level model.', false); return false; }

            // Reset + Level 1 / Level 2 (same as manual lock, minus the expand/focus side effects).
            if (baseTopology.attributes) baseTopology.attributes.levelModel = createEmptyLevelModel();
            levelToolMode = 'none'; levelSelection.clear(); levelDimSelection.clear(); levelDimLockedMode = false; levelExpandBands.clear();
            physicalPlaneLocked = true;
            buildLevelModelLevel1();
            buildLevelModelLevel2();
            const lm = getLevelModel();
            if (!lm) return false;

            const k = Math.max(1, getBridgeDensityK());
            const appN = getAutoAppCount();
            // Show the seeded defaults actually used in the editable fields (unless the user set them).
            const kEl = document.getElementById('autoBridgeDensity'); if (kEl && !kEl.dataset.userset) kEl.value = k;
            const nEl = document.getElementById('autoAppCount'); if (nEl && !nEl.dataset.userset) nEl.value = appN;
            // App endpoints are now chosen LATE (inside autoFinishBuild, after bridging) — no eager band-2 marking.
            return autoFinishBuild(lm, k, { appN });
        }

        // Shared build tail: contract bridges level by level (from the CURRENT top band) until nothing is combinable,
        // ---- Build summary (concise) ------------------------------------------------------------------------
        // Tiny HTML escaper (level-model has no local one; reuse ui-storage's escapeHtml when present).
        function lmEsc(s) {
            if (typeof escapeHtml === 'function') return escapeHtml(s);
            return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        }
        // Collapse the per-machine alloc warnings into a count + keep the full list for the Details view.
        function summarizeAllocWarnings(allocWarnings) {
            const list = Array.isArray(allocWarnings) ? allocWarnings : [];
            const machines = new Set();
            list.forEach(w => { const m = String(w).match(/Machine\s+(\d+)/); if (m) machines.add(m[1]); });
            const count = machines.size || list.length;
            return { count, list, note: count ? `${count} machine${count === 1 ? '' : 's'} auto-grew resources so every process gets ≥1 core` : '' };
        }
        let pendingInitDetailsHtml = '';   // full per-machine/route report for the "Details" dialog
        function getInitDetailsHtml() { return pendingInitDetailsHtml; }
        // Build the concise summary + details from a close result, show it in #unboxInitMsg, log the full detail.
        function showInitSummary(res, k, continued, routeCapBands, extra) {
            const alloc = summarizeAllocWarnings(res.allocWarnings);
            const underApps = !!(extra && Number.isFinite(extra.appAchieved) && Number.isFinite(extra.appTarget) && extra.appAchieved < extra.appTarget);
            const notes = [];
            if (res.islands > 1) notes.push(`${res.islands} isolated endpoint groups`);
            if (res.lowEndpoints) notes.push("fewer than 2 endpoints — the application level can't communicate");
            if (underApps) notes.push(`only ${extra.appAchieved} of ${extra.appTarget} application endpoints could be placed — too few distinct endpoint machines`);
            if (alloc.note) notes.push(alloc.note);
            const uniqBands = (routeCapBands && routeCapBands.length) ? Array.from(new Set(routeCapBands)).sort((a, b) => a - b) : [];
            const cap = (typeof getMaxRoutesPerLevel === 'function') ? getMaxRoutesPerLevel() : 64;
            if (uniqBands.length) notes.push(`route limit (${cap}) hit at Level ${uniqBands.join(', ')} — raise Max routes / level and re-Initialize`);
            const lead = continued ? 'Continued your partial build' : 'Initialized';
            const head = `✓ ${lead} — ${res.topN} levels · ${res.total} endpoints (${res.apps} app, ${res.strays} stray) · k=${k}`;
            // Full details (dialog + console) — ALWAYS populated (build breakdown + notes) so the "Details" link is
            // consistent across every config, even a clean build.
            const detailLines = [head.replace(/^✓\s*/, '')];
            if (res.islands > 1) detailLines.push(`Isolated endpoint groups: ${res.islands}.`);
            if (res.lowEndpoints) detailLines.push("Fewer than 2 endpoints — the application level can't communicate.");
            if (underApps) detailLines.push(`Only ${extra.appAchieved} of ${extra.appTarget} application endpoints could be placed — the topology has too few distinct endpoint machines. Reduce App Endpoints or Bridge Density, or add machines.`);
            if (alloc.list.length) { detailLines.push(`Machine resource auto-growth (${alloc.count} machine${alloc.count === 1 ? '' : 's'}):`); alloc.list.forEach(w => detailLines.push('• ' + w)); }
            else detailLines.push('No machine resource auto-growth was needed.');
            if (uniqBands.length) detailLines.push(`Route limit (${cap}) reached at Level ${uniqBands.join(', ')} — some virtual links weren't generated. Raise "Max routes / level" in View Controls and re-Initialize to capture more.`);
            else detailLines.push('No route limits were hit.');
            pendingInitDetailsHtml = detailLines.map(l => `<div>${lmEsc(l)}</div>`).join('');
            try { console.log('[Initialize details]\n' + detailLines.join('\n')); } catch (e) {}
            const conciseHtml = `<div>${lmEsc(head)}</div>`
                + notes.map(n => `<div>⚠ ${lmEsc(n)}</div>`).join('')
                + `<div>Click Unbox to reveal. <a href="#" class="unbox-init-details">Details</a></div>`;
            const initMsg = document.getElementById('unboxInitMsg');
            if (initMsg) {
                initMsg.innerHTML = conciseHtml;
                initMsg.classList.toggle('pg-warn-msg', notes.length > 0);
                initMsg.style.display = '';
            }
        }

        // then close + allocate + finalize. Used by autoBuildLevelModel (fresh) AND autoContinueAndClose (build on a
        // partial manual build). A contracted machine never reappears at a higher band → strictly converges; the
        // guard is only a runaway backstop.
        function autoFinishBuild(lm, k, opts) {
            opts = opts || {};
            const Nfloor = Math.max(2, opts.appN || 2);   // bridging must leave ≥ this many distinct endpoint machines
            const guardMax = Math.max(64, ((baseTopology.positions || []).length * 2) + 16);
            let guard = 0;
            const routeCapBands = [];   // levels where the build-time route cap dropped routes (aggregated warning)
            while (guard++ < guardMax) {
                const band = lm.topBand;
                const eligible = autoEligibleBridgeMachines(lm, band);
                if (eligible.length === 0) break;
                // FLOOR GUARD: app endpoints are picked LATE (below), so bridging must leave at least Nfloor distinct
                // machines that can still host an endpoint. cand is monotonically non-increasing as bridging proceeds,
                // so capping each band's bridges at (cand − Nfloor) keeps ≥ Nfloor candidate machines at every band.
                const cand = appCandidateMachineCount(lm, band);
                if (cand <= Nfloor) break;
                let pickCount = Math.min(eligible.length, Math.max(1, Math.ceil(eligible.length / k)));   // ceil → more relays/level
                pickCount = Math.min(pickCount, cand - Nfloor);   // conservative cap (≤1 candidate lost per bridge)
                if (pickCount < 1) break;
                const picked = autoShuffle(eligible, autoRng(`auto-bridge-L${band}`)).slice(0, pickCount);
                let made = 0;
                picked.forEach(machineId => {
                    const procs = autoMachineCombinableProcs(lm, band, machineId);
                    if (procs.length >= 2 && combineProcessesIntoBridgeCore(lm, procs.map(p => p.id))) made++;
                });
                if (made === 0) break; // safety — no progress this level
                Object.values(lm.processes).filter(p => p.band === band && !p.marks.bridgeGroupId && !p.marks.appMarked).forEach(p => p.marks.exposed = true);
                snapshotEditableBand(lm, band); // so the playground can re-edit this level (point 4)
                const g = generateNextLevel();
                if (g && g.routeCapHit) routeCapBands.push(g.band);
            }

            // Pick the application endpoints NOW (late), on distinct machines, before closing the recursion.
            const appsAchieved = autoSelectAppEndpoints(lm, Nfloor);

            const res = closeRecursionCore(getLevelModel());
            if (res && res.routeCapHit && res.routeCapBand != null) routeCapBands.push(res.routeCapBand);
            const lmFinal = getLevelModel();
            if (!res.ok) {
                setStatus(res.message || 'Initialize could not close the recursion.', false);
                if (typeof updateColorPickers === 'function') updateColorPickers();
                renderLevelModelScene(); updateLevelModelControls();
                return false;
            }

            // (resources are now allocated inside closeRecursionCore → res.allocWarnings)
            levelUnboxProgress = 0;                          // closed → collapse onto the Wire; user Unboxes (1a)
            levelUnboxAnim = null;
            // Keep the GLOBAL unbox progress (read by the picker's levelReady gate) in sync with the level
            // model's collapse. Without this, an Initialize AFTER an Unbox leaves currentUnboxProgress stale at 1,
            // so the picker treats the collapsed model as fully unboxed and a machine click hits the process that
            // is collapsed onto the machine instead of the machine itself.
            if (typeof currentUnboxProgress !== 'undefined') currentUnboxProgress = 0;
            if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.value = 0;
            if (typeof updateAnimationUI === 'function') updateAnimationUI();
            if (typeof updateColorPickers === 'function') updateColorPickers();
            levelToolMode = 'none'; levelSelection.clear();
            renderLevelModelScene();
            updateLevelModelControls();
            if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay(); // clear pre-lock machine-name overlays; level scene now owns them
            // Concise summary in the unbox panel (#unboxInitMsg) — visible from the 3D view — with a "Details" link
            // for the full per-machine/route report (also logged to the console). The verbose run-on that used to go
            // to the configurator status line is gone (it wasn't visible from the visualization anyway).
            showInitSummary(res, k, !!opts.continued, routeCapBands, { appTarget: Nfloor, appAchieved: appsAchieved });
            return true;
        }

        // Continue an EXISTING (locked, not-closed) manual/partial build: top up app endpoints + auto-bridge the
        // UNTOUCHED processes from the current top band, then close — all keyed to the same seeds as a fresh build.
        // The locked lower levels stay frozen; the user's app marks, bridges and resource-edits on the top band are
        // preserved (autoMarkAppProcesses is additive; autoEligibleBridgeMachines skips touched/manual processes).
        function autoContinueAndClose() {
            const lm = getLevelModel();
            if (!lm) return autoBuildLevelModel();
            const k = Math.max(1, getBridgeDensityK());
            const appN = getAutoAppCount();
            // Show the seeded defaults actually used in the editable fields (unless the user set them) — like fresh build.
            const kEl = document.getElementById('autoBridgeDensity'); if (kEl && !kEl.dataset.userset) kEl.value = k;
            const nEl = document.getElementById('autoAppCount'); if (nEl && !nEl.dataset.userset) nEl.value = appN;
            // App endpoints are chosen LATE (inside autoFinishBuild, after bridging). Existing user app marks on the
            // current band count toward N; user bridges / manual ports are preserved and never auto-selected.
            return autoFinishBuild(lm, k, { continued: true, appN });
        }

        // Initialize (Unbox panel): build the closed level model from the seeds, left COLLAPSED (the user clicks
        // Unbox to reveal). A partial manual build (locked, not closed) is CONTINUED (additive — no warning); an
        // existing full/closed build is REBUILT after a warning (topology kept).
        // If the user TYPED an App Endpoints value below the hard minimum of 2, correct the field to 2 and return a
        // one-sentence note so the caller can tell the user (instead of silently substituting 2). An empty or
        // non-numeric field is the legitimate "use the seeded default" case → '' (no note, no correction).
        function noteAppCountFloor() {
            const el = document.getElementById('autoAppCount');
            if (!el) return '';
            const raw = String(el.value || '').trim();
            if (raw === '') return '';
            const v = parseInt(raw, 10);
            if (!Number.isFinite(v) || v >= 2) return '';
            el.value = 2;
            return `App Endpoints must be at least 2 — using the minimum of 2 instead of ${v}.`;
        }

        function initializeLevelModel() {
            if (!recursiveLevelModel) return false;
            if (!baseTopology || !currentRenderState || !currentRenderState.plane1) {
                setStatus('Render a topology first, then Initialize.', false);
                return false;
            }
            if (!topologyConnectivityForBuild()) { showBuildGuardMsg('unboxInitMsg'); return false; }
            // Hard minimum: a typed App Endpoints value < 2 is corrected to 2 and the user is told (not silent).
            const appFloorNote = noteAppCountFloor();
            const lm0 = getLevelModel();
            // "Touched" = the user has done ANY meaningful work on the build: app/bridge marks OR hand-edited
            // resources (manual). Counting marks/manual — not just bridges — is what makes a "locked + marked but
            // not-yet-bridged" build register as a PARTIAL to CONTINUE, instead of a fresh rebuild that would
            // silently wipe those marks (the silent-loss gotcha).
            const lmTouched = !!(lm0 && (
                Object.values(lm0.processes || {}).some(p => (p.marks && (p.marks.appMarked || p.marks.bridgeGroupId)) || p.manual || p.role === 'application' || p.role === 'bridge-member') ||
                Object.values(lm0.bridges || {}).some(r => r && r.manual)));
            const hasBuild = !!(lm0 && ((lm0.topBand || 0) > 2 || lm0.closed || Object.keys(lm0.bridges || {}).length > 0 || lmTouched));
            const partial = !!(physicalPlaneLocked && lm0 && !lm0.closed && hasBuild);   // mid-build, not closed
            const run = () => { if (partial) autoContinueAndClose(); else autoBuildLevelModel(); };
            if (partial && typeof showConfirm === 'function') {
                // Soft, additive note (not a destructive warning): continue from where the user left off.
                showConfirm('Continue your build?',
                    'Your build will be continued from where you left off. Everything you\'ve already done stays as-is — your locked levels, bridges, application marks and any resources you edited by hand are kept. Initialize only fills in the parts you haven\'t touched: it adds bridges and application endpoints (from the seeds) to the untouched processes, then closes the recursion. This is additive — nothing you set is changed.' + (appFloorNote ? ' ' + appFloorNote : ''),
                    run, 'Continue build');
                return true;
            }
            if (hasBuild && !partial && typeof showConfirm === 'function') {
                showConfirm('Initialize architecture?',
                    '⚠ This rebuilds the level model from the seeds — the current bridges, endpoints and resource allocations are REPLACED (the topology is kept). This cannot be undone. Continue?' + (appFloorNote ? ' ' + appFloorNote : ''),
                    run, 'Initialize');
                return true;
            }
            if (appFloorNote && typeof showNotification === 'function') showNotification('App Endpoints minimum is 2', appFloorNote);
            run();
            return true;
        }

        // Seeded-random per-process resource allocation respecting the machine budget (point 6). A physical machine's
        // compute/buffer is shared by ALL its IPC processes across ALL bands (+ bridges), so we split each machine's
        // total across those entities with a 10–20% headroom (Free > 0). Bridge MEMBERS are subsumed by their bridge →
        // allocated 0. Reliability is inherited from the machine (already set by ensureLevelProcessAttributes).
        const MIN_PROC_BUFFER = 1; // GB — every auto process gets at least this much buffer

        // Split each machine's compute/buffer budget among the processes (across ALL levels) it hosts. Cores are
        // INTEGERS with a hard minimum of 1 per process; if a machine can't give every process ≥1 core within the
        // 10–20% headroom, its total compute (and buffer, if needed) is grown and a soft warning is emitted. User
        // hand-edited (`manual`) allocations are preserved — their totals are subtracted from the budget and only
        // the remainder is auto-split among the non-manual processes. Returns an array of warning strings.
        function allocateLevelModelResources(lm) {
            if (!lm || !baseTopology || !baseTopology.attributes) return [];
            ensureLevelProcessAttributes(lm);
            const warnings = [];
            // Auto-allocate aggregate-capacity constraints (built-in compute/buffer + any opted-in custom). Each
            // distributes its process attribute from its host machine attribute. The algorithm (headroom /
            // largest-remainder / auto-grow / manual preservation / member→0) is the GENERIC version of the old
            // compute/buffer logic and is byte-identical for the built-ins: rng (headroom + weights) is drawn ONCE
            // per machine and shared across constraints, and the per-constraint branch is integer-cores (when the
            // process attr is a core count) or fractional-2dp (otherwise, min MIN_PROC_BUFFER) exactly as before.
            const constraints = (typeof activeProcessConstraints === 'function' ? activeProcessConstraints() : [])
                .filter(c => c && c.rule && c.rule.autoAllocate);
            if (!constraints.length) return warnings;
            const num = (attrs, def) => {
                if (!attrs || !def) return 0;
                const r = attrs[def.id];
                if (r && Number.isFinite(Number(r.value))) return Number(r.value);
                const v = (typeof findNumericAttribute === 'function') ? findNumericAttribute(attrs, [normalizeAttributeKey(def.name)], 0) : 0;
                return Number.isFinite(v) ? v : 0;
            };
            const setVal = (attrs, def, value) => { if (!attrs) return; const r = attrs[def.id]; if (r) { r.value = value; r.unassigned = false; } };
            const setMachineVal = (attrs, def, value) => { if (!attrs) return; const r = attrs[def.id]; if (r) { r.value = value; r.unassigned = false; r.derived = false; } };

            const byMachine = {};
            const push = (e, member) => { (byMachine[e.machineId] = byMachine[e.machineId] || []).push({ e, member }); };
            Object.values(lm.processes || {}).forEach(p => push(p, !!(p.marks && p.marks.bridgeGroupId)));
            Object.values(lm.bridges || {}).forEach(r => push(r, false));

            Object.keys(byMachine).forEach(mid => {
                const machineId = Number(mid);
                const ma = baseTopology.attributes.physicalNodes ? baseTopology.attributes.physicalNodes[machineId] : null;
                const list = byMachine[mid];
                // Bridge members are subsumed by their bridge → 0 for every auto-allocate constraint's process attr.
                list.filter(x => x.member).forEach(({ e }) => constraints.forEach(c => setVal(e.attributes, c.processDef, 0)));
                const consumers = list.filter(x => !x.member);
                if (!consumers.length) return;
                const auto = consumers.filter(x => !(x.e && x.e.manual));
                const manualList = consumers.filter(x => x.e && x.e.manual);
                if (!auto.length) return;
                const k = auto.length;
                // Shared per-machine randomness (drawn ONCE, before the constraint loop, so compute + buffer use the
                // same weights/headroom as the original code → byte-identical).
                const rng = autoRng(`auto-alloc-m${machineId}`);
                const headroom = 0.10 + 0.10 * rng(); // keep 10–20% free
                const weights = auto.map(() => rng() + 0.05);
                const sumW = weights.reduce((a, b) => a + b, 0) || 1;

                // A consumer's role for the constraint filter = its Process Role enum value (In-/E-gress incl.
                // strays = 'endpoint' · 'application' · 'bridging'); bridges read 'bridging' from their own record.
                const constraintRoleOf = (e) => {
                    const rec = e && e.attributes && e.attributes['process-role'];
                    return (rec && rec.value != null) ? String(rec.value) : ((e && e.role) || '');
                };
                // Shared distribution body (integer cores vs fractional-2dp); parameterized over the consumer set so a
                // FILTERED constraint can run on a subset. No-filter constraints (incl. the built-ins) pass the shared
                // auto/weights/sumW/k → byte-identical to the original allocator.
                // floor = the per-process minimum each AUTO consumer is guaranteed. Default (floor == null) reproduces
                // the original allocator exactly: 1 for integer cores, MIN_PROC_BUFFER for fractional. A user-set
                // constraint.minAllocation overrides it (integer-rounded for cores). The machine total auto-grows if it
                // can't cover floor × kk within the headroom (same mechanism as before, now generalized over the floor).
                const distribute = (autoL, wts, sW, kk, manL, total, integer, processDef, machineDef, floor) => {
                    const manual = manL.reduce((s, { e }) => s + num(e.attributes, processDef), 0);
                    if (integer) {
                        const F = Math.max(1, Math.round(Number.isFinite(floor) ? floor : 1));
                        let totalCi = Math.max(0, Math.round(total));
                        const manualC = Math.round(manual);
                        let budgetC = Math.floor(totalCi * (1 - headroom)) - manualC;
                        if (budgetC < kk * F) {
                            const needTotal = Math.ceil((manualC + kk * F) / (1 - headroom));
                            if (needTotal > totalCi) {
                                setMachineVal(ma, machineDef, needTotal);
                                warnings.push(`Machine ${machineId} ${machineDef.name} raised ${totalCi}→${needTotal}${machineDef.unit ? ' ' + machineDef.unit : ''} so every process gets ≥${F}.`);
                                totalCi = needTotal;
                                budgetC = Math.floor(totalCi * (1 - headroom)) - manualC;
                            }
                            budgetC = Math.max(kk * F, budgetC);
                        }
                        const remainder = Math.max(0, budgetC - kk * F);
                        const raw = wts.map(w => remainder * w / sW);
                        const cores = raw.map(Math.floor);
                        let leftover = remainder - cores.reduce((a, b) => a + b, 0);
                        raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((a, b) => b.frac - a.frac)
                            .forEach((o, j) => { if (j < leftover) cores[o.i]++; });
                        autoL.forEach(({ e }, i) => setVal(e.attributes, processDef, F + cores[i]));
                    } else {
                        const F = Number.isFinite(floor) ? Math.max(0, floor) : MIN_PROC_BUFFER;
                        let totalBv = total;
                        const manualB = manual;
                        let budgetB = totalBv * (1 - headroom) - manualB;
                        if (budgetB < kk * F) {
                            const needB = (manualB + kk * F) / (1 - headroom);
                            if (needB > totalBv) {
                                const needB2 = Number(needB.toFixed(2));
                                setMachineVal(ma, machineDef, needB2);
                                warnings.push(`Machine ${machineId} ${machineDef.name} raised ${totalBv.toFixed(2)}→${needB2}${machineDef.unit ? ' ' + machineDef.unit : ''} so every process gets ≥${F}.`);
                                totalBv = needB2;
                                budgetB = totalBv * (1 - headroom) - manualB;
                            }
                            budgetB = Math.max(kk * F, budgetB);
                        }
                        const remB = Math.max(0, budgetB - kk * F);
                        autoL.forEach(({ e }, i) => setVal(e.attributes, processDef, Number((F + remB * wts[i] / sW).toFixed(2))));
                    }
                };
                // Per-constraint floor (min each included process gets) + left-out value (what filtered-out processes
                // get instead of 0). Cores → integers; fractional → 2dp; both default to the original behaviour.
                const constraintFloor = (rule, integer) => {
                    const m = (rule && Number.isFinite(Number(rule.minAllocation))) ? Number(rule.minAllocation) : null;
                    if (m == null) return integer ? 1 : MIN_PROC_BUFFER;
                    return integer ? Math.max(1, Math.round(m)) : Math.max(0, m);
                };
                const constraintLeftOut = (rule, integer) => {
                    const m = (rule && Number.isFinite(Number(rule.leftOutMin))) ? Number(rule.leftOutMin) : 0;
                    return integer ? Math.max(0, Math.round(m)) : Math.max(0, Number(m.toFixed(2)));
                };
                constraints.forEach(({ processDef, machineDef, rule }) => {
                    const integer = (typeof attributeIsCoreCount === 'function') && attributeIsCoreCount(processDef);
                    const total = num(ma, machineDef);
                    const floor = constraintFloor(rule, integer);
                    const f = rule && rule.filter;
                    const restrict = !!(f && ((Array.isArray(f.roles) && f.roles.length) || (Array.isArray(f.levels) && f.levels.length)));
                    if (!restrict) {
                        distribute(auto, weights, sumW, k, manualList, total, integer, processDef, machineDef, floor);
                        return;
                    }
                    // Filtered constraint: only matching consumers share the capacity; every left-out process gets the
                    // configured leftOutMin (default 0). Left-out processes are excluded from this resource's budget.
                    const leftOut = constraintLeftOut(rule, integer);
                    const matches = (e) => {
                        if (Array.isArray(f.levels) && f.levels.length && !f.levels.includes(e.band)) return false;
                        if (Array.isArray(f.roles) && f.roles.length && !f.roles.includes(constraintRoleOf(e))) return false;
                        return true;
                    };
                    consumers.forEach(({ e }) => { if (!matches(e)) setVal(e.attributes, processDef, leftOut); });
                    const fAuto = auto.filter(({ e }) => matches(e));
                    if (!fAuto.length) return;
                    const fManual = manualList.filter(({ e }) => matches(e));
                    const crng = autoRng(`auto-alloc-m${machineId}-${processDef.id}`);
                    const fWeights = fAuto.map(() => crng() + 0.05);
                    const fSumW = fWeights.reduce((a, b) => a + b, 0) || 1;
                    distribute(fAuto, fWeights, fSumW, fAuto.length, fManual, total, integer, processDef, machineDef, floor);
                });
            });
            return warnings;
        }

        function setRecursiveLevelModelEnabled(on) {
            recursiveLevelModel = !!on;
            if (!recursiveLevelModel && physicalPlaneLocked) unlockPhysicalPlane();
            updateLevelModelControls();
            setStatus(recursiveLevelModel
                ? 'Recursive Level Model enabled (beta). Build a physical plane, then <strong>Lock Physical Plane</strong> to generate Level 1 + an editable Level 2.'
                : 'Recursive Level Model disabled. Legacy build restored.');
        }
