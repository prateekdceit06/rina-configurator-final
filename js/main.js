        // --- 5. INITIALIZATION & ANIMATION LOOP ---
        // T10 — on page load, render the Wire and (in the default auto mode) auto-build the level model.
        setTimeout(() => {
            // Restore any config inputs preserved by a "Render Topology" reset (keeps the user's typed inputs
            // across the reset reload; no-op on a genuine fresh load) BEFORE the first render reads them.
            if (typeof restoreRenderResetInputs === 'function') restoreRenderResetInputs();
            // Cross-session build inputs (Physical Nodes / Wire Link Density / Topology Seed / Bridge Seed / Bridge
            // Density / App Endpoints): persist each on edit so they survive a full browser close. (restoreRenderResetInputs
            // above already restored them on a fresh session.)
            if (typeof initConfiguratorInputPersistence === 'function') initConfiguratorInputPersistence();
            if (typeof initTooltips === 'function') initTooltips();   // uniform custom tooltips (delegated; absorbs native title=)
            if (typeof initTour === 'function') initTour();           // guided "Start Tour" button + visibility
            if (typeof initTutorials === 'function') initTutorials();  // interactive "Tutorials" menu button
            if (typeof initDocsViewer === 'function') initDocsViewer(); // "User Guide" documentation reader
            if (typeof renderTopologyAuto === 'function') renderTopologyAuto();
            else renderRINA();
            // Apply persisted View-Controls slider values (halo / path spread / gap / spacing / dim / anim speed)
            // after the first render so the setters act on a live scene.
            if (typeof loadVizSliderPrefs === 'function') loadVizSliderPrefs();
        }, 100);

        window.addEventListener('resize', () => {
            const size = getSceneSize();
            camera.aspect = size.width / size.height;
            camera.updateProjectionMatrix();
            renderer.setSize(size.width, size.height);
        });

        function animate(now) {
            requestAnimationFrame(animate);
            const delta = Math.min((now - lastTick) / 1000, 0.1);
            lastTick = now;

            if (autoUnboxPlaying && currentRenderState) {
                const nextProgress = currentUnboxProgress + (delta * unboxSpeedScale) / 11;
                if (nextProgress >= 1) {
                    autoUnboxPlaying = false;
                    setUnboxProgress(1);
                } else {
                    setUnboxProgress(nextProgress);
                }
            }

            controls.update();
            if (typeof applySceneViewport === 'function') applySceneViewport();
            if (typeof pulseBulkCopySourceHalo === 'function') pulseBulkCopySourceHalo(now);
            renderer.render(scene, camera);
        }

        animate(performance.now());
