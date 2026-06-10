        // Points for one physical "lane" between two machines. Single link (total<=1) → straight; parallel
        // links (multiplicity > 1) → arced apart in the flat plane (quadratic bezier bulging sideways) so each
        // is individually visible + clickable. Shared by buildPlane1 and the live node-move update.
        function physicalLanePoints(pa, pb, laneIndex, total, spread) {
            const a = new THREE.Vector3(pa.x, 0, pa.z), b = new THREE.Vector3(pb.x, 0, pb.z);
            if (!total || total <= 1) return [a, b];
            const dir = b.clone().sub(a);
            const perp = new THREE.Vector3(-dir.z, 0, dir.x);
            if (perp.lengthSq() < 1e-9) return [a, b];
            perp.normalize();
            const s = (spread === undefined || spread === null) ? 1 : Math.max(0, spread);
            const off = (laneIndex - (total - 1) / 2) * 1.8 * s; // world-unit spacing between parallel lanes (Path spread)
            if (Math.abs(off) < 1e-6) return [a, b];
            const mid = a.clone().add(b).multiplyScalar(0.5).addScaledVector(perp, off);
            const pts = [], N = 16;
            for (let i = 0; i <= N; i++) {
                const t = i / N, u = 1 - t;
                pts.push(new THREE.Vector3(
                    u * u * a.x + 2 * u * t * mid.x + t * t * b.x, 0,
                    u * u * a.z + 2 * u * t * mid.z + t * t * b.z));
            }
            return pts;
        }

        // Effective spread for the Wire's parallel cables: the Path-spread slider, gated by "Expand paths" being on
        // for the Wire band (band 0). Expand off / Wire unchecked → 0 (cables collapse to overlapping straight lines).
        function wireLaneSpread() {
            const expandOn = (typeof isExpandBand === 'function') ? isExpandBand(0) : true;
            if (!expandOn) return 0;
            return (typeof getPathSpread === 'function') ? getPathSpread() : 1;
        }

        // Re-shape the plane-1 (Wire) link lanes incident to a moved machine, live (curved-aware).
        function updateWireLinksForNode(nodeId) {
            if (!currentRenderState || !baseTopology) return;
            const links1 = (currentRenderState.linkVisuals && currentRenderState.linkVisuals[1]) || [];
            const s = wireLaneSpread();
            links1.forEach(item => {
                if (!item || !item.object || !item.object.geometry || !Array.isArray(item.endpoints)) return;
                const eps = item.endpoints.map(Number);
                if (!eps.includes(Number(nodeId))) return;
                const pa = baseTopology.positions[eps[0]], pb = baseTopology.positions[eps[1]];
                if (!pa || !pb) return;
                const ud = item.object.userData || {};
                item.object.geometry.setFromPoints(physicalLanePoints(pa, pb, ud.laneIndex || 0, ud.laneTotal || 1, s));
                if (item.object.computeLineDistances) item.object.computeLineDistances();
            });
        }

        // Re-shape ALL Wire link lanes (used when the Path-spread slider / Expand toggle changes — affects every
        // parallel-cable bundle, not just one node's). Geometry-only; positions come from baseTopology.
        function updateAllWireLanes() {
            if (!currentRenderState || !baseTopology) return;
            const links1 = (currentRenderState.linkVisuals && currentRenderState.linkVisuals[1]) || [];
            const s = wireLaneSpread();
            links1.forEach(item => {
                if (!item || !item.object || !item.object.geometry || !Array.isArray(item.endpoints)) return;
                const eps = item.endpoints.map(Number);
                const pa = baseTopology.positions[eps[0]], pb = baseTopology.positions[eps[1]];
                if (!pa || !pb) return;
                const ud = item.object.userData || {};
                item.object.geometry.setFromPoints(physicalLanePoints(pa, pb, ud.laneIndex || 0, ud.laneTotal || 1, s));
                if (item.object.computeLineDistances) item.object.computeLineDistances();
            });
        }

        function buildPlane1(positions, adjacency, colorHex, renderState, multiplicityMap = null) {
            const color = hexToThreeColor(colorHex);
            const plane1 = renderState.plane1;
            plane1.cubeEdgeLines = [];
            plane1.cubeBaseColors = [];
            plane1.sphereHitTargets = [];

            // Grid color follows the physical-plane (Wire) color. Single-color (vertexColors off) so it can be
            // recolored live when the Wire color changes (applyWireGrid).
            const grid = new THREE.GridHelper(80, 80, color, color);
            grid.material.vertexColors = false;
            grid.material.color.set(color);
            grid.position.y = -0.1;
            grid.material.transparent = true;
            grid.material.opacity = 0.14;
            plane1.grid = grid;
            networkGroup.add(grid);

            const cubeGeom = new THREE.BoxGeometry(1.16, 1.16, 1.16);
            const sphereGeom = new THREE.SphereGeometry(0.3, 16, 16);

            positions.forEach((pos, nodeId) => {
                const cubeMat = new THREE.MeshStandardMaterial({
                    color: 0x7c8da6,
                    emissive: color.clone().multiplyScalar(0.24),
                    transparent: true,
                    opacity: 0.94,
                    roughness: 0.32,
                    metalness: 0.28
                });
                const cube = new THREE.Mesh(cubeGeom, cubeMat);
                cube.position.set(pos.x, 0.52, pos.z);
                cube.userData.nodeId = nodeId;
                cube.userData.selectableAppEndpoint = true;
                cube.userData.inspectable = true;
                cube.userData.inspectType = 'machine';
                cube.userData.nodeId = nodeId;
                networkGroup.add(cube);
                plane1.cubes.push(cube);
                plane1.cubeMaterials.push(cubeMat);
                plane1.cubeBaseColors.push({ color: cubeMat.color.clone(), emissive: cubeMat.emissive.clone() });

                const edgeGeom = new THREE.EdgesGeometry(cubeGeom);
                const edgeMat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.98 });
                const edgeLines = new THREE.LineSegments(edgeGeom, edgeMat);
                edgeLines.position.copy(cube.position);
                networkGroup.add(edgeLines);
                plane1.cubeEdgeLines.push(edgeLines);

                // The Wire is the physical substrate, not a Level: it has NO IPC processes.
                // No process spheres are created here; the lowest IPCPs appear on Level 1 (the
                // mirror) above. (See docs/developer/RECURSIVE_MODEL_AND_AUTO_MODE.md.) sphereMeshes/sphereHitTargets
                // stay empty, so the unbox "open machines" sphere reveal is a no-op.
            });

            const linksDrawn = new Set();
            for (let i = 0; i < adjacency.length; i++) {
                adjacency[i].forEach(target => {
                    const key = pairKey(i, target);
                    if (linksDrawn.has(key)) return;
                    linksDrawn.add(key);
                    const total = getLinkMultiplicity(multiplicityMap, i, target); // parallel cables → arced lanes
                    const laneSpread = wireLaneSpread();
                    for (let lane = 0; lane < total; lane++) {
                        const geometry = new THREE.BufferGeometry().setFromPoints(physicalLanePoints(positions[i], positions[target], lane, total, laneSpread));
                        const material = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.86 });
                        const line = new THREE.Line(geometry, material);
                        line.userData.inspectable = true;
                        line.userData.inspectType = 'physicalLink';
                        line.userData.linkKey = key;
                        line.userData.endpoints = [i, target];
                        line.userData.isOriginalPhysicalLink = true;
                        line.userData.laneIndex = lane;
                        line.userData.laneTotal = total;
                        networkGroup.add(line);
                        registerLinkVisual(renderState, 1, line, material, [i, target], [], 0.86, [i, target]);
                        plane1.linkMaterials.push(material);
                    }
                });
            }
        }

        function pairKey(u, v) {
            return u < v ? `${u}_${v}` : `${v}_${u}`;
        }

        function getLinkMultiplicity(multiplicityMap, u, v) {
            if (!multiplicityMap) return 1;
            return multiplicityMap[pairKey(u, v)] || 1;
        }

        function renderRINA() {
            try {
                // One-shot: capture the pending loaded topology before clearNetwork() nulls it.
                const pendingTopo = pendingCustomTopology;
                clearNetwork();
                const renderState = createEmptyRenderState();

                let numNodes = parseInt(nodeCountInput.value) || 40;
                let linkDensity = parseInt(linkDensityInput.value) || 3;
                let renderLimitNote = '';   // set if the hard limits clamped a generated topology (folded into the final status)
                const topologySeed = normalizeSeed(topologySeedInput.value);
                topologySeedInput.value = topologySeed;
                // Keep the cross-session store == the normalized seed actually shown/used (this write is programmatic).
                if (typeof persistConfiguratorInputs === 'function') persistConfiguratorInputs();
                const seededRandom = createSeededRandom(topologySeed);

                const colorInput = document.getElementById('colorPlane0');
                const plane1Color = colorInput ? colorInput.value : defaultColors[0];

                let p1Positions = [];
                let currentAdjacency = [];
                let currentMultiplicity = {};

                const loadedTopology = hydrateTopology(pendingTopo);
                if (loadedTopology) {
                    p1Positions = loadedTopology.positions;
                    currentAdjacency = loadedTopology.adjacency;
                    currentMultiplicity = loadedTopology.multiplicity;
                    nodeCountInput.value = p1Positions.length;
                } else {
                    // Hard limits (clamp + notify): a generated topology must have ≥2 nodes and density ≥1, else
                    // the build/unbox pipeline has nothing to work with. The helper corrects the fields in place;
                    // notify (amber) when it actually changed something. This runs for BOTH render buttons
                    // (configurator post-reload + the in-Playground Render) since both reach this branch.
                    const limits = (typeof enforceRenderHardLimits === 'function')
                        ? enforceRenderHardLimits()
                        : { nodeCount: Math.max(2, numNodes), linkDensity: Math.max(1, linkDensity), note: '' };
                    numNodes = limits.nodeCount;
                    linkDensity = limits.linkDensity;
                    renderLimitNote = limits.note;   // folded into the final status below (survives the configurator reload)
                    for (let i = 0; i < numNodes; i++) {
                        p1Positions.push(new THREE.Vector3((seededRandom() - 0.5) * 70, 0, (seededRandom() - 0.5) * 70));
                    }

                    currentAdjacency = Array.from({ length: numNodes }, () => []);
                    currentMultiplicity = {};
                    const connected = new Set([0]);
                    const unconnected = new Set(Array.from({ length: numNodes }, (_, i) => i).slice(1));

                    while (unconnected.size > 0) {
                        let minDist = Infinity, bestFrom = -1, bestTo = -1;
                        connected.forEach(c => {
                            unconnected.forEach(u => {
                                const dist = p1Positions[c].distanceTo(p1Positions[u]);
                                if (dist < minDist) {
                                    minDist = dist;
                                    bestFrom = c;
                                    bestTo = u;
                                }
                            });
                        });
                        currentAdjacency[bestFrom].push(bestTo);
                        currentAdjacency[bestTo].push(bestFrom);
                        currentMultiplicity[pairKey(bestFrom, bestTo)] = 1;
                        connected.add(bestTo);
                        unconnected.delete(bestTo);
                    }

                    const safeDensity = Math.min(linkDensity, numNodes - 1);
                    for (let i = 0; i < numNodes; i++) {
                        const dists = [];
                        for (let j = 0; j < numNodes; j++) {
                            if (i !== j) dists.push({ id: j, dist: p1Positions[i].distanceTo(p1Positions[j]) });
                        }
                        dists.sort((a, b) => a.dist - b.dist);
                        for (let k = 0; k < safeDensity; k++) {
                            if (dists[k]) {
                                const target = dists[k].id;
                                if (!currentAdjacency[i].includes(target)) {
                                    currentAdjacency[i].push(target);
                                    currentAdjacency[target].push(i);
                                    currentMultiplicity[pairKey(i, target)] = 1;
                                }
                            }
                        }
                    }
                }

                buildPlane1(p1Positions, currentAdjacency, plane1Color, renderState, currentMultiplicity);

                currentRenderState = renderState;
                baseTopology = {
                    positions: p1Positions,
                    adjacency: currentAdjacency,
                    multiplicity: currentMultiplicity,
                    attributes: loadedTopology && loadedTopology.attributes ? loadedTopology.attributes : null
                };
                ensureBaseAttributes(!loadedTopology || !loadedTopology.attributes);
                // The Wire has no IPC processes (it is the physical substrate); processes are
                // created on Level 1+ during Build & Unbox. (See docs/developer/RECURSIVE_MODEL_AND_AUTO_MODE.md.)
                currentRenderState.attributeData = baseTopology.attributes;
                recursiveOverlaysBuilt = false;
                linkStartNode = null;
                autoUnboxPlaying = false;
                detailsModeEnabled = false;
                clearSelectionHighlight();
                // A loaded/built level model must be RE-RENDERED fresh here — otherwise a stale levelModelGroup from a
                // previously initialized architecture is only repositioned (showing nothing for the new model until a
                // Playground toggle forces a rebuild). Skipped for the Wire-only auto render (physicalPlaneLocked off).
                if (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel
                    && typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked
                    && typeof renderLevelModelScene === 'function') {
                    renderLevelModelScene();
                }
                setUnboxProgress(0);
                resetCameraView(false);
                // Refresh the Playground panel so it reflects the restored physicalPlaneLocked state. A loaded/
                // imported config sets physicalPlaneLocked but never refreshed these controls, so the panel kept
                // its static HTML defaults ("Lock Physical Plane" + hidden level-edit-controls) — opening the
                // Playground then showed the unlocked tools instead of the level-edit panel.
                if (typeof updateLevelModelControls === 'function') updateLevelModelControls();
                if (typeof refreshAppCommPanel === 'function') refreshAppCommPanel();

                const limitPrefix = renderLimitNote ? `⚠ Adjusted to the minimum render limits — ${renderLimitNote} ` : '';
                setStatus(`${limitPrefix}Rendered physical Wire with seed <strong>${topologySeed}</strong> and randomized seed-based node/link attributes. Open the <strong>Playground</strong> to edit the Wire (add/move/delete nodes &amp; links), then <strong>Lock Physical Plane</strong> to build levels — or just re-render for a fresh auto-built model.`, !renderLimitNote);
            } catch (error) {
                console.error('RINA Architecture Generation Failed:', error);
                setStatus('RINA Architecture Generation Failed. Check the browser console for details.', false);
            }
        }
