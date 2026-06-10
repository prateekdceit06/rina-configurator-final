        function updateEditAttributesButtonLabel() {
            if (!editAttributesBtn) return;
            const ready = (typeof inspectionReady === 'function') ? inspectionReady()
                : !!(currentRenderState && recursiveOverlaysBuilt && currentUnboxProgress >= 0.999);
            if (!ready && editAttributesModeEnabled) {
                editAttributesModeEnabled = false;
                currentAttributeEditTarget = null;
                hideInspectionPanel();
                clearSelectionHighlight();
            }
            editAttributesBtn.disabled = !ready;
            editAttributesBtn.textContent = editAttributesModeEnabled ? 'Hide Edit' : 'Edit';
            editAttributesBtn.title = ready
                ? (editAttributesModeEnabled ? 'Disable editing' : 'Click a link/process/machine to edit attributes and SLA targets')
                : 'Open the Playground or finish unboxing first';
            editAttributesBtn.classList.toggle('edit-active', editAttributesModeEnabled);
            if (typeof updateBulkEditButtonLabel === 'function') updateBulkEditButtonLabel();
            if (typeof updateCapacityInspectorButtonLabel === 'function') updateCapacityInspectorButtonLabel();
        }

        function setEditAttributesMode(enabled) {
            const ready = (typeof inspectionReady === 'function') ? inspectionReady()
                : !!(currentRenderState && recursiveOverlaysBuilt && currentUnboxProgress >= 0.999);
            editAttributesModeEnabled = !!enabled && ready;
            if (editAttributesModeEnabled) {
                detailsModeEnabled = false;
                moveNodesModeEnabled = false;
                if (typeof exitAppCommSelectMode === 'function') exitAppCommSelectMode();
                currentAttributeEditTarget = null;
                hideInspectionPanel();
                clearSelectionHighlight();
                setStatus('Edit Attributes mode enabled. Click one process or link to edit its assigned values.');
            } else {
                currentAttributeEditTarget = null;
                hideInspectionPanel();
                clearSelectionHighlight();
            }
            updateDetailsModeButtonLabel();
            updateEditAttributesButtonLabel();
            updateAttributeViewButtonLabel();
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        function toggleEditAttributesMode() {
            const ready = (typeof inspectionReady === 'function') ? inspectionReady()
                : !!(currentRenderState && recursiveOverlaysBuilt && currentUnboxProgress >= 0.999);
            if (!ready) {
                setStatus('Open the Playground (to edit the Wire) or finish unboxing first.', false);
                updateEditAttributesButtonLabel();
            updateAttributeViewButtonLabel();
                return;
            }

            if (editAttributesModeEnabled) {
                setEditAttributesMode(false);
                setStatus('Edit Attributes mode disabled.');
                return;
            }

            setEditAttributesMode(true);
        }

        function updateAnimationUI() {
            if (!animationStageLabel || !animationPercent) return;
            animationPercent.textContent = `${Math.round(currentUnboxProgress * 100)}%`;

            if (!currentRenderState) {
                animationStageLabel.innerHTML = '<strong>Render a topology</strong> · boxed visualization will appear here';
                updateDetailsModeButtonLabel();
                return;
            }

            const progress = currentUnboxProgress;
            const overlayPlanes = currentRenderState.overlayPlanes;
            let label = '<strong>Boxed machine view</strong> · Wire only';

            if (progress > 0.001 && progress < currentRenderState.revealStart) {
                label = '<strong>Opening the machines</strong> · revealing Wire machines';
            } else if (overlayPlanes.length > 0 && progress >= currentRenderState.revealStart && progress < 1) {
                const activePlane = overlayPlanes.find(plane => progress < plane.segmentEnd) || overlayPlanes[overlayPlanes.length - 1];
                label = `<strong>Separating recursive planes</strong> · revealing ${planeDisplayLabel(activePlane.level + 1)}`;
            } else if (progress >= 0.999) {
                label = '<strong>Fully unboxed</strong> · final recursive Level view · Application Level button enabled';
            }

            animationStageLabel.innerHTML = label;
            updateDetailsModeButtonLabel();
            updateApplicationLevelButton();
        }

        function updateUnboxButtonLabel() {
            // Reset-to-Wire is available whenever there's a built/partly-unboxed recursion to undo, OR the
            // Level Model is active (1b: Reset collapses the level bands back onto the Wire).
            const levelActive = (typeof levelUnboxActive === 'function' && levelUnboxActive());
            const levelEngaged = (typeof levelModelEngaged === 'function' && levelModelEngaged());
            // "Next action" highlight (reuse .mini-primary): Initialize glows until a closed model exists; Unbox glows
            // while the model is closed but not fully unboxed (Unbox/Continue/Pause). Restart + pre-init: not glowing.
            const initBtnEl = document.getElementById('initializeBtn');
            if (initBtnEl) initBtnEl.classList.toggle('mini-primary', !levelActive);
            if (unboxBtn) unboxBtn.classList.toggle('mini-primary', !!levelActive && currentUnboxProgress < 0.999);
            // Collapse / Expand: instant (no-animation) reveal controls — enabled only once the architecture is
            // built/closed (levelActive). No active/highlight styling on click.
            const collapseBtnEl = document.getElementById('collapseArchBtn');
            const expandBtnEl = document.getElementById('expandArchBtn');
            if (collapseBtnEl) collapseBtnEl.disabled = !levelActive;
            if (expandBtnEl) expandBtnEl.disabled = !levelActive;
            if (!unboxBtn) return;
            // Idempotent label write: setUnboxProgress() calls this EVERY animation frame during autoplay, so
            // re-assigning innerHTML each frame would destroy/recreate the <span> children mid-interaction and
            // swallow clicks (a click's mousedown/mouseup landing on a now-replaced span never fires) — which made
            // "Pause Unboxing" feel unresponsive. Only touch the DOM when the label text actually changes.
            const setHtml = (html) => { if (unboxBtn.innerHTML !== html) unboxBtn.innerHTML = html; };
            unboxBtn.disabled = false;
            unboxBtn.title = '';
            unboxBtn.classList.remove('unbox-twoline');
            if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.disabled = false;
            if (!currentRenderState) {
                unboxBtn.classList.add('unbox-twoline');
                setHtml('<span>Unbox the</span><span>RINA</span>');
                return;
            }
            // Task H: the level model must be CLOSED before it can be unboxed. Until then, disable Unbox + the slider
            // and point the user to Initialize (or, mid-manual-build, Close Recursion). The button is narrow (3-button
            // row) so these longer captions wrap to two lines.
            if (!levelActive) {
                if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.disabled = true;
                if (levelEngaged) {
                    // An OPEN (not-closed) build exists → the Unbox button becomes a shortcut: clicking it opens the
                    // Playground (which auto-collapses Unboxing) so the user can Close Recursion there. Two-line
                    // caption ("Close" / "Recursion") to match the other Unboxing buttons.
                    unboxBtn.disabled = false;
                    unboxBtn.classList.add('unbox-twoline');
                    setHtml('<span>Close</span><span>Recursion</span>');
                    unboxBtn.title = 'Open the Playground to Close Recursion — an open architecture can\'t be unboxed yet.';
                } else {
                    // Enabled (not greyed) so a click can SHOW the "initialize first" hint (handled in the click
                    // handler); the slider stays disabled above so nothing can actually unbox before init.
                    unboxBtn.disabled = false;
                    unboxBtn.classList.add('unbox-twoline');
                    setHtml('<span>Initialize</span><span>to Unbox</span>');
                    unboxBtn.title = 'Click Initialize Architecture above to build the level model, then Unbox to reveal it.';
                }
                return;
            }
            // Level Model owns the unbox (no contraction "build" step) → play/pause/restart labels.
            unboxBtn.classList.add('unbox-twoline');
            if (autoUnboxPlaying) setHtml('<span>Pause</span><span>Unboxing</span>');
            else if (currentUnboxProgress >= 0.999) setHtml('<span>Restart</span><span>Unboxing</span>');
            else if (currentUnboxProgress <= 0.001) setHtml('<span>Unbox the</span><span>RINA</span>');
            else setHtml('<span>Continue</span><span>Unboxing</span>');
        }

        function setUnboxProgress(value, syncSlider = true) {
            currentUnboxProgress = clamp01(value);
            if (syncSlider && unboxSlider) {
                unboxSlider.value = Math.round(currentUnboxProgress * 100);
            }
            applyUnboxProgress();
            // 1a: when the Level Model is active it OWNS the unbox — the slider/autoplay drive its collapse/expand
            // (the legacy contraction build is bypassed; applyUnboxProgress above only keeps the Wire correct).
            if (typeof levelUnboxActive === 'function' && levelUnboxActive() && typeof setLevelUnboxProgress === 'function') {
                setLevelUnboxProgress(currentUnboxProgress);
            }
            if (currentUnboxProgress < 0.999) {
                // Task J: Details / Edit and the Link/Process overlays stay usable BEFORE unboxing — do NOT tear
                // them down on collapse. SLA stays unbox-only (its badges are gated inside applyAttributeViewOverlay).
                // Refresh overlays at the collapsed state: level-link + SLA visuals drop (gated), Wire + machine
                // overlays remain. (At <0.999 applyAttributeViewOverlay only runs the cheap machine/Wire passes.)
                if ((attributeViewPanelOpen || activeAttributeViews.size > 0) && typeof applyAttributeViewOverlay === 'function') {
                    applyAttributeViewOverlay();
                }
            } else {
                // Reached full unbox — (re)draw the level link/process overlays + SLA badges, which are gated to the
                // fully-unboxed view (otherwise selecting Link/Process views while collapsed never shows them).
                const slaOn = (typeof activeSlaCategories !== 'undefined') && activeSlaCategories && activeSlaCategories.size > 0;
                if ((attributeViewPanelOpen || activeAttributeViews.size > 0 || slaOn) && typeof applyAttributeViewOverlay === 'function') {
                    applyAttributeViewOverlay();
                }
            }
            updateAnimationUI();
            updateUnboxButtonLabel();
            updateDetailsModeButtonLabel();
            updateEditAttributesButtonLabel();
            updateAttributeViewButtonLabel();
            if (typeof updateSlicingPanelAvailability === 'function') updateSlicingPanelAvailability(); // slicing needs full unbox
            if (typeof updateAppCommControls === 'function') updateAppCommControls(); // Application Level needs full unbox too
            if (typeof syncBulkEditPanelAvailability === 'function') syncBulkEditPanelAvailability(); // unbox enables the SLA-targets category
            if (currentUnboxProgress > 0.001) { const im = document.getElementById('unboxInitMsg'); if (im) im.style.display = 'none'; } // clear "Initialization done" once unboxing starts
            // 1c-4: in the level-model unboxed view, redraw/validate the Application Level overlay once fully unboxed (its
            // markers/bezier sit in world space and must follow the settled level scene).
            if (typeof appCommLevelActive === 'function' && appCommLevelActive() && currentUnboxProgress >= 0.999
                && typeof refreshAppCommunication === 'function') refreshAppCommunication();
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        // The explicit "Show/Hide Application Level" toggle was removed — it only caused confusion (in the level
        // model the application level IS the top band, always drawn when unboxed). The application level is now
        // shown automatically whenever the visualization is fully unboxed; the Application Level "Select SRC/DST" workflow is
        // the single entry point. These remain as internal predicates/hooks used by the unbox + Application Level code.
        function isApplicationLevelVisible() {
            // The Application Plane (machine nodes) is shown only while the Application Level panel is open.
            return (typeof appPlaneVisible !== 'undefined') ? !!appPlaneVisible : false;
        }
        function setApplicationLevelVisible() { /* no-op: visibility now follows the unbox state */ }
        function updateApplicationLevelButton() {
            if (typeof updateAppCommControls === 'function') updateAppCommControls();
        }
        function toggleApplicationLevel() { /* no-op: toggle removed */ }

        function applyUnboxProgress() {
            if (!currentRenderState) return;

            const p = currentUnboxProgress;
            const plane1Reveal = clamp01((p - 0.03) / 0.17);
            // Machine cubes stay at the Wire and stay SOLID now that the Level-1 mirror represents the
            // lowest Level layer — no sinking below the plane, no ghosting (user 2026-06-02). The Wire
            // opacity slider / Hide-Wire toggle still let the user fade or hide them on demand.
            const cubeOpacity = 0.94;
            // Legacy fade is kept ONLY for non-app edge outlines so ordinary nodes lose
            // their plane marker while app endpoints keep their wireframe box.
            const legacyCubeFade = p < 0.18
                ? THREE.MathUtils.lerp(0.94, 0.46, p / 0.18)
                : p < 0.82
                    ? THREE.MathUtils.lerp(0.46, 0, (p - 0.18) / 0.64)
                    : 0;

            // Wire grid visibility + opacity are now user-controlled via the View Controls grid section (Task F-d);
            // applyWireGrid() owns it (don't override here).
            if (typeof applyWireGrid === 'function') applyWireGrid();

            currentRenderState.plane1.cubes.forEach((cube, index) => {
                const isAppEndpoint = selectedAppEndpoints && selectedAppEndpoints.has(cube.userData.nodeId);
                cube.visible = cubeOpacity > 0.01;
                cube.material.opacity = cubeOpacity;
                cube.position.y = 0.52;
                cube.scale.setScalar(isAppEndpoint ? 1.18 : (1 + plane1Reveal * 0.04));
                if (currentRenderState.plane1.cubeEdgeLines[index]) {
                    // Edge outline stays at the plane (y is not changed) as the app-endpoint marker.
                    currentRenderState.plane1.cubeEdgeLines[index].visible = isAppEndpoint || legacyCubeFade > 0.01;
                    currentRenderState.plane1.cubeEdgeLines[index].material.opacity = isAppEndpoint ? 1 : Math.min(0.95, legacyCubeFade + 0.08);
                    currentRenderState.plane1.cubeEdgeLines[index].scale.setScalar(isAppEndpoint ? 1.18 : 1);
                }
            });

            currentRenderState.plane1.sphereMeshes.forEach(mesh => {
                mesh.visible = plane1Reveal > 0.01;
                mesh.material.opacity = plane1Reveal;
                mesh.scale.setScalar(0.88 + plane1Reveal * 0.12);
            });
            if (currentRenderState.plane1.sphereHitTargets) {
                currentRenderState.plane1.sphereHitTargets.forEach(hit => {
                    hit.visible = plane1Reveal > 0.01;
                });
            }

            currentRenderState.plane1.linkMaterials.forEach(material => {
                material.opacity = 0.72 + plane1Reveal * 0.14;
            });

            // Wire (physical) show/hide + opacity (task A5). Final factor on the unbox-computed
            // plane-1 base opacities (recomputed each frame, so no compounding).
            const wireFactor = wireHidden ? 0 : wireOpacityScale;
            const p1 = currentRenderState.plane1;
            if (p1.grid && p1.grid.material) { p1.grid.material.opacity *= wireFactor; p1.grid.visible = !wireHidden; }
            (p1.cubes || []).forEach(cube => { cube.material.opacity *= wireFactor; if (wireHidden) cube.visible = false; });
            (p1.cubeEdgeLines || []).forEach(line => { if (line && line.material) { line.material.opacity *= wireFactor; if (wireHidden) line.visible = false; } });
            (p1.linkMaterials || []).forEach(m => { m.opacity *= wireFactor; });

            const currentHeights = { 0: 0 };
            currentRenderState.overlayPlanes.forEach(planeState => {
                const localT = clamp01((p - planeState.segmentStart) / planeState.segmentLength);
                const eased = easeInOutCubic(localT);
                const currentHeight = planeState.targetHeight * eased;
                currentHeights[planeState.level] = currentHeight;

                planeState.group.visible = localT > 0.001;
                planeState.group.position.y = currentHeight - planeState.targetHeight;
                planeState.materialStates.forEach(({ material, baseOpacity }) => {
                    material.opacity = baseOpacity * localT;
                });
            });

            currentRenderState.overlayPlanes.forEach(planeState => {
                const currHeight = currentHeights[planeState.level] || 0;
                const heightRatio = planeState.targetHeight > 0 ? clamp01(currHeight / planeState.targetHeight) : 0;
                planeState.struts.forEach(strut => {
                    const startHeight = currentHeights[strut.prevLevel] || 0;
                    const endHeight = currentHeights[strut.currentLevel] || 0;
                    const visible = endHeight - startHeight > 0.01;
                    strut.line.visible = visible;
                    if (!visible) return;
                    updateLineGeometry(strut.line, strut.x, strut.z, startHeight, endHeight);
                    strut.material.opacity = strut.baseOpacity * heightRatio;
                });
            });

            updateApplicationLevelButton();

            if (currentRenderState.applicationLevel) {
                const showApplication = p >= 0.999; // legacy application level group: shown automatically at full unbox
                currentRenderState.applicationLevel.group.visible = showApplication;
                currentRenderState.applicationLevel.materialStates.forEach(({ material, baseOpacity }) => {
                    material.opacity = showApplication ? baseOpacity : 0;
                });
                currentRenderState.applicationLevel.struts.forEach(strut => {
                    strut.line.visible = showApplication;
                    if (!showApplication) return;
                    updateLineGeometry(strut.line, strut.x, strut.z, strut.from, strut.to);
                    strut.material.opacity = strut.baseOpacity;
                });
            }

            if (p >= 0.999 && activeAttributeViews.size > 0) {
                applyAttributeViewOverlay();
            }
        }



