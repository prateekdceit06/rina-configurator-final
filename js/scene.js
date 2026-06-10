        // --- 1. SCENE SETUP ---
        const sceneContainer = document.getElementById('scene-container');
        const appNotification = document.getElementById('appNotification');
        const notificationTitle = document.getElementById('notificationTitle');
        const notificationMessage = document.getElementById('notificationMessage');
        const notificationCloseBtn = document.getElementById('notificationCloseBtn');
        const notificationActions = document.getElementById('notificationActions');
        const notificationConfirmBtn = document.getElementById('notificationConfirmBtn');
        const notificationCancelBtn = document.getElementById('notificationCancelBtn');
        const inspectionPanel = document.getElementById('inspectionPanel');
        const inspectionTitle = document.getElementById('inspectionTitle');
        const inspectionMeta = document.getElementById('inspectionMeta');
        const inspectionContent = document.getElementById('inspectionContent');
        const inspectionCloseBtn = document.getElementById('inspectionCloseBtn');
        const attributeManager = document.getElementById('attributeManager');
        const attributePanelToggleBtn = document.getElementById('attributePanelToggleBtn');
        const attributeScopeInput = document.getElementById('attributeScope');
        const attributeNameInput = document.getElementById('attributeName');
        const attributeTypeInput = document.getElementById('attributeType');
        const attributeUnitInput = document.getElementById('attributeUnit');
        const attributeDefaultInput = document.getElementById('attributeDefault');
        const addAttributeBtn = document.getElementById('addAttributeBtn');
        const resetAttributeDefaultsBtn = document.getElementById('resetAttributeDefaultsBtn');
        const attributeList = document.getElementById('attributeList');

        function getSceneSize() {
            return {
                width: sceneContainer.clientWidth || window.innerWidth,
                height: sceneContainer.clientHeight || window.innerHeight
            };
        }

        const scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2('#050a15', 0.006);

        const initialSize = getSceneSize();
        const camera = new THREE.PerspectiveCamera(75, initialSize.width / initialSize.height, 0.1, 1000);
        // Camera + target raised by the same amount (was y 52 / target 14) so the default framing sits the scene a
        // little LOWER on screen — using the bottom space freed now that the control panels are anchored top-left.
        camera.position.set(0, 62, 70);
        const defaultCameraPosition = camera.position.clone();

        // preserveDrawingBuffer lets the image-export feature read the canvas reliably (toDataURL) after a render.
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        renderer.setSize(initialSize.width, initialSize.height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        sceneContainer.appendChild(renderer.domElement);

        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.5;   // higher = snappier: keeps a little smoothing but stops quickly on release (was 0.05, which coasted)
        controls.enableZoom = false;
        controls.enablePan = true;
        controls.panSpeed = 1.05;
        controls.screenSpacePanning = true;
        controls.maxPolarAngle = Math.PI / 2 - 0.05;
        controls.target.set(0, 24, 0);
        const defaultControlsTarget = controls.target.clone();

        const pointerZoomRaycaster = new THREE.Raycaster();

        // ---- 3D render viewport clipping ----
        // The scene is rendered into a sub-rectangle of the canvas that starts to the RIGHT of the left control-panel
        // column (+ reserved scrollbar + a 10px gap), so the visualization can never touch/cross the scrollbar — even
        // when the scrollbar is hidden (the column reserves its space via `scrollbar-gutter: stable`). This inset (CSS
        // px from the canvas left) is recomputed every frame in applySceneViewport() and is the SINGLE source of truth
        // for both rendering AND every pointer→world / world→screen mapping (see pointerToSceneNDC / sceneViewportInsetPx).
        let sceneViewportInset = 0;

        function sceneViewportInsetPx() { return sceneViewportInset; }

        function computeSceneViewportInset() {
            const sceneRect = sceneContainer.getBoundingClientRect();
            if (!sceneRect.width) return 0;
            const stack = document.getElementById('visualization-panel-stack');
            if (!isPanelVisible(stack)) return 0;
            const sr = stack.getBoundingClientRect();
            if (!(sr.bottom > sceneRect.top && sr.top < sceneRect.bottom)) return 0; // not over the canvas
            if (sr.left > sceneRect.left + sceneRect.width * 0.58) return 0;          // not a left-side column
            const inset = Math.min(sr.right, sceneRect.right) - sceneRect.left + 10;  // +10px clearance from the scroll
            return THREE.MathUtils.clamp(inset, 0, sceneRect.width * 0.6);
        }

        function applySceneViewport() {
            if (!renderer || !camera) return;
            const rect = renderer.domElement.getBoundingClientRect();
            const w = rect.width, h = rect.height;
            if (!w || !h) return;
            sceneViewportInset = computeSceneViewportInset();
            const vw = Math.max(1, w - sceneViewportInset);
            renderer.setViewport(sceneViewportInset, 0, vw, h);
            const aspect = vw / h;
            if (Math.abs(camera.aspect - aspect) > 1e-4) {
                camera.aspect = aspect;
                camera.updateProjectionMatrix();
            }
        }

        // Pointer → normalized device coords, accounting for the viewport inset (so picking lines up with what's drawn).
        function pointerToSceneNDC(event, out) {
            const rect = renderer.domElement.getBoundingClientRect();
            const L = sceneViewportInset;
            const vw = Math.max(1, rect.width - L);
            const v = out || new THREE.Vector2();
            v.x = ((event.clientX - rect.left - L) / vw) * 2 - 1;
            v.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
            return v;
        }

        function getPointerWorldPoint(event) {
            if (!event) return null;
            const pointer = pointerToSceneNDC(event);
            pointerZoomRaycaster.setFromCamera(pointer, camera);

            const targetPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -controls.target.y);
            const hit = new THREE.Vector3();
            const ok = pointerZoomRaycaster.ray.intersectPlane(targetPlane, hit);
            return ok ? hit.clone() : null;
        }

        function applyCameraZoom(multiplier, event = null) {
            const before = getPointerWorldPoint(event);
            const target = controls.target.clone();
            const offset = camera.position.clone().sub(target);
            const currentDistance = offset.length();
            const nextDistance = THREE.MathUtils.clamp(currentDistance * multiplier, 12, 180);
            offset.setLength(nextDistance);
            camera.position.copy(target).add(offset);
            controls.update();

            const after = getPointerWorldPoint(event);
            if (before && after) {
                const correction = before.sub(after);
                camera.position.add(correction);
                controls.target.add(correction);
                controls.update();
            }
        }

        function getObjectWorldCenter(object) {
            if (!object) return controls.target.clone();

            const box = new THREE.Box3().setFromObject(object);
            if (box && isFinite(box.min.x) && isFinite(box.max.x) && !box.isEmpty()) {
                const center = new THREE.Vector3();
                box.getCenter(center);
                return center;
            }

            const pos = new THREE.Vector3();
            object.getWorldPosition(pos);
            return pos;
        }

        function smoothFocusCameraOnObject(object, zoomFactor = 0.78, baseView = null) {
            if (!object || !camera || !controls) return;

            const focus = getObjectWorldCenter(object);
            const startTarget = controls.target.clone();
            const startCamera = camera.position.clone();

            const baseCamera = baseView && baseView.cameraPosition ? baseView.cameraPosition.clone() : startCamera.clone();
            const baseTarget = baseView && baseView.controlsTarget ? baseView.controlsTarget.clone() : startTarget.clone();
            const baseOffset = baseCamera.clone().sub(baseTarget);
            // DISTANCE comes from the BASELINE (the pre-open view) → focus is always baseDistance·zoom, so switching
            // object→object can never compound the zoom. DIRECTION comes from the CURRENT view → switching objects
            // (or focusing after the user has orbited/panned) keeps their angle instead of snapping back to the
            // baseline orientation (which felt like a reset). At first focus current == baseline, so it's unchanged.
            const baseDistance = baseOffset.length();
            const nextDistance = THREE.MathUtils.clamp(baseDistance * zoomFactor, 10, 150);

            const curOffset = startCamera.clone().sub(startTarget);
            const direction = curOffset.length() > 0.001
                ? curOffset.normalize()
                : (baseOffset.length() > 0.001 ? baseOffset.clone().normalize() : new THREE.Vector3(0, 0.55, 1).normalize());

            const endTarget = focus.clone();
            const endCamera = focus.clone().add(direction.multiplyScalar(nextDistance));

            const startTime = performance.now();
            const duration = 520;

            function step(now) {
                const t = easeInOutCubic(clamp01((now - startTime) / duration));
                camera.position.lerpVectors(startCamera, endCamera, t);
                controls.target.lerpVectors(startTarget, endTarget, t);
                controls.update();
                if (t < 0.999) requestAnimationFrame(step);
            }

            requestAnimationFrame(step);
        }

        // Widest right edge of any visible left-side panel that overlaps the scene (px from the scene's left).
        function leftPanelOccupancyPx() {
            const sceneRect = sceneContainer.getBoundingClientRect();
            if (!sceneRect.width) return 0;
            const ids = ['playground-panel', 'animation-panel', 'inspect-panel', 'application-level-panel',
                'attribute-view-panel', 'view-controls-panel', 'plane-color-panel', 'slicing-panel'];
            let occ = 0;
            ids.forEach(id => {
                const el = document.getElementById(id);
                if (!isPanelVisible(el)) return;
                const r = el.getBoundingClientRect();
                const overlapsV = r.bottom > sceneRect.top && r.top < sceneRect.bottom;
                if (overlapsV && r.left < sceneRect.left + sceneRect.width * 0.55) {
                    occ = Math.max(occ, Math.min(r.right, sceneRect.right) - sceneRect.left);
                }
            });
            // Also count the panel STACK box itself (its right edge includes the scrollbar) + a small gap, so the
            // scene is framed to the right of the scrollbar, never under it.
            const stack = document.getElementById('visualization-panel-stack');
            if (occ > 0 && isPanelVisible(stack)) {
                const sr = stack.getBoundingClientRect();
                if (sr.bottom > sceneRect.top && sr.top < sceneRect.bottom && sr.left < sceneRect.left + sceneRect.width * 0.55) {
                    occ = Math.max(occ, Math.min(sr.right, sceneRect.right) - sceneRect.left + 14);
                }
            }
            return occ;
        }

        // Re-centre the camera on a world point, KEEPING the current zoom (distance + direction) — a pan, not a
        // fit (so it never zooms out). The render-viewport clipping already places the visible region to the right
        // of the left panel column, so we just centre the focus point in that viewport (no extra horizontal shift).
        // `radius` is accepted for API compatibility but not used (we keep the user's zoom). Used by the Level Model focus.
        function frameCameraOnSphere(center, radius, animated = true, fit = false) {
            if (!center || !camera || !controls) return;
            const offset = camera.position.clone().sub(controls.target); // panelAvoidanceOffset cancels in the diff
            if (offset.length() < 0.001) offset.set(0, 40, 70);

            let endTarget = center.clone();
            // Default = pan only (preserve the current zoom/angle). fit = true snaps to a CANONICAL vantage —
            // the top editable layer centred, viewed from a fixed front-above angle at a consistent zoom — so
            // "Focus current level" always re-frames the same way regardless of the current orbit (and follows
            // the top layer up as more levels are locked). It only zooms OUT past the base distance if a band is
            // too wide/tall to otherwise fit.
            let endCamera;
            if (fit) {
                const r = Math.max(Number(radius) || 0, 4);
                const vFov = THREE.MathUtils.degToRad(camera.fov || 50);
                const aspect = camera.aspect || 1;
                const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
                const fitDist = (r * 1.35) / Math.sin(Math.max(0.05, Math.min(vFov, hFov) / 2));
                // (0,38,70) is the default camera offset = the post-lock front-above editing angle + zoom.
                const canon = new THREE.Vector3(0, 38, 70);
                const dist = Math.max(canon.length(), fitDist);
                endCamera = center.clone().add(canon.normalize().multiplyScalar(dist));
            } else {
                endCamera = center.clone().add(offset);
            }

            panelAvoidanceOffset.set(0, 0, 0); // this focus fully owns the camera; neutralise the legacy offset

            if (!animated) {
                camera.position.copy(endCamera);
                controls.target.copy(endTarget);
                controls.update();
                return;
            }

            const startCamera = camera.position.clone();
            const startTarget = controls.target.clone();
            const startTime = performance.now();
            const duration = 520;
            function step(now) {
                const t = easeInOutCubic(clamp01((now - startTime) / duration));
                camera.position.lerpVectors(startCamera, endCamera, t);
                controls.target.lerpVectors(startTarget, endTarget, t);
                controls.update();
                if (t < 0.999) requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        }

        function captureCameraView() {
            return {
                cameraPosition: camera.position.clone(),
                controlsTarget: controls.target.clone(),
                panelAvoidanceOffset: panelAvoidanceOffset ? panelAvoidanceOffset.clone() : new THREE.Vector3()
            };
        }

        function restoreCameraView(snapshot, animated = true) {
            if (!snapshot || !camera || !controls) return;
            panelAvoidanceTweenId += 1;
            const tweenId = panelAvoidanceTweenId;
            const startCamera = camera.position.clone();
            const startTarget = controls.target.clone();
            const endCamera = snapshot.cameraPosition.clone();
            const endTarget = snapshot.controlsTarget.clone();
            const endPanelOffset = snapshot.panelAvoidanceOffset ? snapshot.panelAvoidanceOffset.clone() : new THREE.Vector3();

            if (!animated) {
                camera.position.copy(endCamera);
                controls.target.copy(endTarget);
                panelAvoidanceOffset.copy(endPanelOffset);
                controls.update();
                return;
            }

            const startTime = performance.now();
            const duration = 420;

            function step(now) {
                if (tweenId !== panelAvoidanceTweenId) return;
                const t = easeInOutCubic(clamp01((now - startTime) / duration));
                camera.position.lerpVectors(startCamera, endCamera, t);
                controls.target.lerpVectors(startTarget, endTarget, t);
                controls.update();
                if (t < 0.999) requestAnimationFrame(step);
                else panelAvoidanceOffset.copy(endPanelOffset);
            }

            requestAnimationFrame(step);
        }

        let panelAvoidanceOffset = new THREE.Vector3();
        let panelAvoidanceTweenId = 0;
        let panelAvoidanceRequestId = 0;

        function isPanelVisible(element) {
            if (!element || element.hidden || element.classList.contains('is-hidden')) return false;
            const style = window.getComputedStyle(element);
            return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
        }

        function getPanelAvoidanceOffset() {
            // The render-viewport clipping (applySceneViewport) now keeps the scene clear of the left panel column,
            // so the old camera-shift avoidance is no longer needed (and would double-offset the content). Disabled.
            return new THREE.Vector3();

            /* eslint-disable no-unreachable */
            const inspectionFocusActive =
                (typeof detailsModeEnabled !== 'undefined' && detailsModeEnabled) ||
                (typeof editAttributesModeEnabled !== 'undefined' && editAttributesModeEnabled);
            if (inspectionFocusActive) return new THREE.Vector3();

            const sceneRect = sceneContainer.getBoundingClientRect();
            if (!sceneRect.width || !sceneRect.height) return new THREE.Vector3();

            const panelIds = [
                'animation-panel',
                'inspect-panel',
                'playground-panel',
                'view-controls-panel',
                'plane-color-panel',
                'attribute-view-panel',
                'application-level-panel',
                'slicing-panel'
            ];

            let leftOccupancy = 0;

            panelIds.forEach(id => {
                const panel = document.getElementById(id);
                if (!isPanelVisible(panel)) return;
                const rect = panel.getBoundingClientRect();
                const intersects = rect.right > sceneRect.left &&
                    rect.left < sceneRect.right &&
                    rect.bottom > sceneRect.top &&
                    rect.top < sceneRect.bottom;
                if (!intersects) return;

                if (rect.left < sceneRect.left + sceneRect.width * 0.58) {
                    leftOccupancy = Math.max(leftOccupancy, Math.min(rect.right, sceneRect.right) - sceneRect.left);
                }
            });

            // Count the panel STACK box (its right edge includes the scrollbar) + a small gap, so content is framed
            // to the right of the scrollbar, never under it.
            const stack = document.getElementById('visualization-panel-stack');
            if (leftOccupancy > 0 && isPanelVisible(stack)) {
                const sr = stack.getBoundingClientRect();
                if (sr.right > sceneRect.left && sr.left < sceneRect.right && sr.bottom > sceneRect.top &&
                    sr.top < sceneRect.bottom && sr.left < sceneRect.left + sceneRect.width * 0.58) {
                    leftOccupancy = Math.max(leftOccupancy, Math.min(sr.right, sceneRect.right) - sceneRect.left + 14);
                }
            }

            // Panels are now a TOP-LEFT column, so only the horizontal (rightward) shift is needed. The vertical
            // framing comes from the lowered camera defaults (no upward avoidance any more — that was for the old
            // bottom-anchored panels and would now fight the freed bottom space).
            const shiftX = THREE.MathUtils.clamp(leftOccupancy - sceneRect.width * 0.08, 0, sceneRect.width * 0.32) * 0.55;
            const shiftY = 0;
            if (shiftX <= 0.5 && shiftY <= 0.5) return new THREE.Vector3();

            const distance = camera.position.distanceTo(controls.target);
            const worldPerPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * distance) / sceneRect.height;
            const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).normalize();
            const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).normalize();

            const desired = new THREE.Vector3();
            desired.addScaledVector(right, -shiftX * worldPerPixel);
            desired.addScaledVector(up, -shiftY * worldPerPixel);

            const maxOffset = 34;
            if (desired.length() > maxOffset) desired.setLength(maxOffset);
            return desired;
        }

        function applyPanelAvoidanceOffset(desiredOffset, animated = true) {
            if (!camera || !controls) return;
            panelAvoidanceTweenId += 1;
            const tweenId = panelAvoidanceTweenId;
            const startOffset = panelAvoidanceOffset.clone();
            const startTime = performance.now();
            const duration = animated ? 320 : 0;

            function applyOffset(nextOffset) {
                const delta = nextOffset.clone().sub(panelAvoidanceOffset);
                camera.position.add(delta);
                controls.target.add(delta);
                panelAvoidanceOffset.copy(nextOffset);
                controls.update();
            }

            if (!animated) {
                applyOffset(desiredOffset);
                return;
            }

            function step(now) {
                if (tweenId !== panelAvoidanceTweenId) return;
                const t = easeInOutCubic(clamp01((now - startTime) / duration));
                const nextOffset = startOffset.clone().lerp(desiredOffset, t);
                applyOffset(nextOffset);
                if (t < 0.999) requestAnimationFrame(step);
            }

            requestAnimationFrame(step);
        }

        function requestPanelAwareCameraFrame(animated = true) {
            if (panelAvoidanceRequestId) cancelAnimationFrame(panelAvoidanceRequestId);
            panelAvoidanceRequestId = requestAnimationFrame(() => {
                panelAvoidanceRequestId = 0;
                applyPanelAvoidanceOffset(getPanelAvoidanceOffset(), animated);
            });
        }

        // --- Camera view lock (Free / X-Z / X-Y / Y-Z) ---
        let cameraViewMode = 'free';

        function updateViewLockSelect() {
            const sel = document.getElementById('viewLockSelect');
            if (!sel) return;
            if (sel.value !== cameraViewMode) sel.value = cameraViewMode;
            sel.classList.toggle('view-locked', cameraViewMode !== 'free');
        }

        function setCameraViewMode(mode) {
            if (!camera || !controls) return;
            cameraViewMode = (mode === 'xz' || mode === 'xy' || mode === 'yz') ? mode : 'free';

            // Y is always the pole so a locked view can still be spun around the vertical axis.
            camera.up.set(0, 1, 0);

            if (cameraViewMode === 'free') {
                controls.enableRotate = true;
                controls.minPolarAngle = 0;
                controls.maxPolarAngle = Math.PI / 2 - 0.05;
                controls.update();
                updateViewLockSelect();
                return;
            }

            const overlayPlanes = (currentRenderState && currentRenderState.overlayPlanes) || [];
            const topY = overlayPlanes.length ? overlayPlanes[overlayPlanes.length - 1].targetHeight : 0;
            const cy = topY ? topY / 2 : 6;
            const D = Math.max(90, topY + 60);

            // Temporarily open the polar range so the camera can be placed at the view's elevation, then LOCK the
            // polar (elevation) while leaving azimuth free → pan + zoom + free rotation around the vertical Y axis.
            controls.minPolarAngle = 0;
            controls.maxPolarAngle = Math.PI;
            controls.target.set(0, cy, 0);
            if (cameraViewMode === 'xz') {
                camera.position.set(0, cy + D, 0.001);   // top-down (looking down Y); spin = rotate about Y
            } else if (cameraViewMode === 'xy') {
                camera.position.set(0, cy, D);            // side view; orbit horizontally about Y
            } else { // yz
                camera.position.set(D, cy, 0);
            }
            controls.enableRotate = true;
            controls.enablePan = true;
            controls.update();
            const polar = controls.getPolarAngle();
            controls.minPolarAngle = polar;               // lock elevation
            controls.maxPolarAngle = polar;
            controls.update();
            updateViewLockSelect();
        }

        function resetCameraView(animated = true) {
            if (!camera || !controls) return;

            // Reset View also unlocks any plane view back to free orbit.
            cameraViewMode = 'free';
            camera.up.set(0, 1, 0);
            controls.enableRotate = true;
            controls.minPolarAngle = 0;
            controls.maxPolarAngle = Math.PI / 2 - 0.05;
            updateViewLockSelect();

            const endCamera = defaultCameraPosition.clone();
            const endTarget = defaultControlsTarget.clone();
            panelAvoidanceOffset.set(0, 0, 0);

            if (!animated) {
                camera.position.copy(endCamera);
                controls.target.copy(endTarget);
                controls.update();
                requestPanelAwareCameraFrame(false);
                return;
            }

            const startCamera = camera.position.clone();
            const startTarget = controls.target.clone();
            const startTime = performance.now();
            const duration = 420;

            function step(now) {
                const t = easeInOutCubic(clamp01((now - startTime) / duration));
                camera.position.lerpVectors(startCamera, endCamera, t);
                controls.target.lerpVectors(startTarget, endTarget, t);
                controls.update();
                if (t < 0.999) requestAnimationFrame(step);
                else requestPanelAwareCameraFrame(true);
            }

            requestAnimationFrame(step);
        }

        function handleSceneWheel(event) {
            if (!event.shiftKey && !event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            const zoomMultiplier = THREE.MathUtils.clamp(1 + event.deltaY * 0.0012, 0.82, 1.18);
            applyCameraZoom(zoomMultiplier, event);
        }

        sceneContainer.addEventListener('wheel', handleSceneWheel, { passive: false });

        let networkGroup = new THREE.Group();
        scene.add(networkGroup);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.44);
        scene.add(ambientLight);
        const pointLight = new THREE.PointLight(0xffffff, 1.2);
        pointLight.position.set(0, 100, 0);
        scene.add(pointLight);
        const fillLight = new THREE.PointLight(0x88ccff, 0.55);
        fillLight.position.set(-60, 40, 50);
        scene.add(fillLight);
