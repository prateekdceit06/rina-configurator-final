        // --- LINK SLA CATEGORIES ---
        // A "category" is a banded classification of ONE derived link metric (e.g. Throughput
        // from effective bandwidth). Each virtual / Application-Level link is auto-classified into
        // its achieved band per category and checked pass/fail against a target band.
        // These are checks, NOT profiles (you don't apply them; you evaluate against them).
        const LINK_CATEGORY_STORAGE_KEY = 'rina-link-categories-v1';
        const LINK_CATEGORY_DEFAULTS_KEY = 'rina-link-categories-defaults-v1';   // curated "Reset to Defaults" snapshot

        const linkCategoryManager = document.getElementById('linkCategoryManager');
        const linkCategoryPanelToggleBtn = document.getElementById('linkCategoryPanelToggleBtn');
        const resetLinkCategoryDefaultsBtn = document.getElementById('resetLinkCategoryDefaultsBtn');
        const linkCategoryNameInput = document.getElementById('linkCategoryName');
        const linkCategoryAttributeInput = document.getElementById('linkCategoryAttribute');
        const linkCategoryDirectionInput = document.getElementById('linkCategoryDirection');
        const addLinkCategoryBtn = document.getElementById('addLinkCategoryBtn');
        const linkCategoryList = document.getElementById('linkCategoryList');
        // SLA is surfaced inside the Attribute View panel as per-category checkboxes.
        let activeSlaCategories = new Set();

        // Configurable badge colors for the three verdict states (set from the legend pickers).
        const SLA_COLOR_STORAGE_KEY = 'rina-sla-colors-v1';
        const defaultSlaStateColors = { pass: '#34d399', fail: '#fb7185', none: '#7dd3fc' };
        let slaStateColors = { ...defaultSlaStateColors };

        function loadSlaStateColors() {
            try {
                const raw = localStorage.getItem(SLA_COLOR_STORAGE_KEY);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && typeof parsed === 'object') slaStateColors = { ...defaultSlaStateColors, ...parsed };
                }
            } catch (error) { /* ignore */ }
        }

        function saveSlaStateColors() {
            try { safeLocalSet(SLA_COLOR_STORAGE_KEY, JSON.stringify(slaStateColors)); } catch (error) { /* ignore */ }
        }

        function syncSlaColorInputs() {
            document.querySelectorAll('.sla-state-color').forEach(inp => {
                const st = inp.dataset.state;
                if (st && slaStateColors[st]) inp.value = slaStateColors[st];
            });
        }

        function handleSlaColorChange(event) {
            const inp = event.target;
            if (!inp || !inp.classList || !inp.classList.contains('sla-state-color')) return;
            const st = inp.dataset.state;
            if (!st) return;
            slaStateColors[st] = inp.value;
            saveSlaStateColors();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }

        function getSlaStateColors() {
            return { ...slaStateColors };
        }

        function applyImportedSlaStateColors(obj) {
            if (!obj || typeof obj !== 'object') return;
            slaStateColors = { ...defaultSlaStateColors, ...obj };
            saveSlaStateColors();
            syncSlaColorInputs();
        }

        const defaultLinkCategories = [
            {
                id: 'cat-throughput', name: 'Throughput', patterns: ['effective bandwidth', 'bandwidth'],
                direction: 'higher', unit: 'Mbps',
                bands: [{ name: 'Low', threshold: 0 }, { name: 'High', threshold: 100 }, { name: 'Very High', threshold: 1000 }],
                defaultTarget: 'High'
            },
            {
                id: 'cat-latency', name: 'Latency', patterns: ['end to end latency', 'latency'],
                direction: 'lower', unit: 'ms',
                bands: [{ name: 'High', threshold: 1000 }, { name: 'Low', threshold: 20 }, { name: 'Very Low', threshold: 5 }],
                defaultTarget: 'Low'
            },
            {
                id: 'cat-integrity', name: 'Integrity', patterns: ['reliability'],
                direction: 'higher', unit: '0-1',
                bands: [{ name: 'Low', threshold: 0 }, { name: 'High', threshold: 0.99 }, { name: 'Very High', threshold: 0.999 }],
                defaultTarget: 'High'
            }
        ];

        function cloneLinkCategories(list) {
            return JSON.parse(JSON.stringify(list || []));
        }

        // Curated "Reset to Defaults" snapshot for SLA categories (seeded once from the factory list).
        function getLinkCategoriesSnapshot() {
            try {
                const raw = localStorage.getItem(LINK_CATEGORY_DEFAULTS_KEY);
                if (!raw) {
                    safeLocalSet(LINK_CATEGORY_DEFAULTS_KEY, JSON.stringify(defaultLinkCategories));
                    return cloneLinkCategories(defaultLinkCategories);
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return cloneLinkCategories(defaultLinkCategories);
                return parsed.filter(c => c && c.id && c.name && Array.isArray(c.bands));
            } catch (error) {
                console.warn('Could not read link category defaults snapshot:', error);
                return cloneLinkCategories(defaultLinkCategories);
            }
        }
        function setLinkCategoriesSnapshot(list) {
            try { safeLocalSet(LINK_CATEGORY_DEFAULTS_KEY, JSON.stringify(list || [])); }
            catch (error) { console.warn('Could not write link category defaults snapshot:', error); }
        }
        function categoryIdInDefaults(id) {
            return getLinkCategoriesSnapshot().some(c => c && c.id === id);
        }
        function toggleCategoryDefaultMembership(id) {
            if (!id) return;
            const snap = getLinkCategoriesSnapshot();
            const idx = snap.findIndex(c => c && c.id === id);
            if (idx >= 0) {
                snap.splice(idx, 1);
                setLinkCategoriesSnapshot(snap);
                setStatus('Removed category from the Reset-to-Defaults set.');
            } else {
                const cat = getLinkCategories().find(c => c.id === id);
                if (!cat) return;
                snap.push(JSON.parse(JSON.stringify(cat)));
                setLinkCategoriesSnapshot(snap);
                setStatus('Added category to the Reset-to-Defaults set.');
            }
            renderLinkCategories();
        }

        function getLinkCategories() {
            try {
                const raw = localStorage.getItem(LINK_CATEGORY_STORAGE_KEY);
                if (!raw) {
                    const seed = getLinkCategoriesSnapshot();
                    safeLocalSet(LINK_CATEGORY_STORAGE_KEY, JSON.stringify(seed));
                    return cloneLinkCategories(seed);
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return getLinkCategoriesSnapshot();
                return parsed.filter(c => c && c.id && c.name && Array.isArray(c.bands));
            } catch (error) {
                console.warn('Could not read link categories:', error);
                return cloneLinkCategories(defaultLinkCategories);
            }
        }

        function setLinkCategories(list) {
            try {
                safeLocalSet(LINK_CATEGORY_STORAGE_KEY, JSON.stringify(list || []));
            } catch (error) {
                console.warn('Could not save link categories:', error);
            }
        }

        function makeLinkCategoryId(name) {
            const slug = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
            return `cat-${slug || 'metric'}-${Date.now().toString(36)}`;
        }

        // --- Evaluation helpers (used by Phase B/C overlay + report card) ---
        function bandRankForValue(category, value) {
            if (!category || !Array.isArray(category.bands) || !Number.isFinite(value)) return 0;
            let rank = 0;
            category.bands.forEach((band, i) => {
                const thr = Number(band.threshold);
                if (!Number.isFinite(thr)) return;
                const ok = category.direction === 'lower' ? value <= thr : value >= thr;
                if (ok) rank = Math.max(rank, i);
            });
            return rank;
        }

        function bandRankByName(category, bandName) {
            if (!category || !Array.isArray(category.bands)) return -1;
            return category.bands.findIndex(b => b.name === bandName);
        }

        function achievedBandName(category, value) {
            const rank = bandRankForValue(category, value);
            return category.bands[rank] ? category.bands[rank].name : '—';
        }

        // Stable per-link key used for target overrides (Phase C) and badges.
        function slaLinkRef(meta) {
            if (!meta) return '';
            if (meta.inspectType === 'levelLink') return meta.slaRef || `lm_${meta.levelLayerId}`; // R4 — stable realization-keyed ref
            if (meta.inspectType === 'applicationLink') return `app_${meta.linkKey}`;
            if (meta.inspectType === 'physicalLink') return `p_${meta.linkKey}`;
            return `v${meta.dataLayer}_${meta.linkKey}`;
        }

        // A real unit (Mbps, ms) — but not a range descriptor like "0-1" (Issue 3).
        function slaRealUnit(unit) {
            if (!unit) return '';
            if (/^[0-9.]+\s*-\s*[0-9.]+$/.test(String(unit).trim())) return '';
            return unit;
        }

        // Human range a band represents, e.g. "≥ 100 Mbps" / "≤ 20 ms" (Issue 4).
        function bandRangeLabel(category, bandName) {
            if (!category) return '';
            const idx = bandRankByName(category, bandName);
            if (idx < 0 || !category.bands[idx]) return '';
            const op = category.direction === 'lower' ? '≤' : '≥';
            const unit = slaRealUnit(category.unit);
            return `${op} ${formatSlaNumber(category.bands[idx].threshold)}${unit ? ' ' + unit : ''}`;
        }

        // Evaluate every category for one link. overrideMap (optional) replaces the stored
        // per-link targets — used to preview staged edits before they're saved.
        function evaluateLinkCategories(linkAttrs, linkRef, overrideMap) {
            const cats = getLinkCategories();
            const overridesAll = (baseTopology && baseTopology.attributes && baseTopology.attributes.linkSlaTargets) || {};
            const overrides = overrideMap || overridesAll[linkRef] || {};
            return cats.map(cat => {
                let value = (typeof findNumericAttribute === 'function') ? findNumericAttribute(linkAttrs, cat.patterns, null) : null;
                // Integrity-style categories: physical links store loss, not reliability — derive 1 − loss.
                if (!Number.isFinite(value) && (cat.patterns || []).some(p => String(p).toLowerCase().includes('reliab'))) {
                    const loss = (typeof findNumericAttribute === 'function') ? findNumericAttribute(linkAttrs, ['loss'], null) : null;
                    if (loss !== null) value = clamp01(1 - loss);
                }
                const hasValue = Number.isFinite(value);
                const achievedRank = hasValue ? bandRankForValue(cat, value) : -1;
                const achievedBand = hasValue ? (cat.bands[achievedRank] ? cat.bands[achievedRank].name : '—') : 'NaN';
                const targetBand = overrides[cat.id] || cat.defaultTarget || null;
                const targetRank = targetBand ? bandRankByName(cat, targetBand) : -1;
                const hasTarget = targetRank >= 0;
                const pass = (hasTarget && hasValue) ? (achievedRank >= targetRank) : null;
                return { catId: cat.id, name: cat.name, unit: cat.unit, value, hasValue, achievedBand, achievedRank, targetBand, targetRank, hasTarget, pass };
            });
        }

        // --- SLA badges (rendered inside the Attribute View overlay so they share its
        //     label-size slider, lifecycle, and clearing). ---
        // Render one badge per active category per link, stacked ABOVE the ribbon lanes.
        function renderSlaBadges() {
            if (!currentRenderState || !baseTopology || !baseTopology.attributes) return;
            if (!activeSlaCategories || activeSlaCategories.size === 0) return;
            if (currentUnboxProgress < 0.999) return;
            const cats = getLinkCategories().filter(c => activeSlaCategories.has(c.id));
            if (cats.length === 0) return;
            if (!currentRenderState.attributeOverlayObjects) currentRenderState.attributeOverlayObjects = [];
            // Match the size of the Attribute View link/process labels (Issue 1).
            const scale = Math.max(0.6, attributeLabelScale);
            const spriteH = 1.55 * scale;
            // When link-view ribbons/labels are also on, lift the SLA stack above them (Issue 2).
            const linkViewsActive = (typeof activeAttributeViews !== 'undefined') && Array.from(activeAttributeViews).some(k => {
                const cfg = (typeof ATTRIBUTE_VIEW_CONFIG !== 'undefined') ? ATTRIBUTE_VIEW_CONFIG[k] : null;
                return cfg && (cfg.kind === 'link' || cfg.kind === 'both');
            });
            const baseY = linkViewsActive ? (2.0 + spriteH) : 1.3;
            const step = spriteH * 0.82;

            const seen = new Set();
            Object.values(currentRenderState.linkVisuals || {}).forEach(list => {
                (list || []).forEach(item => {
                    if (!item || !item.object || !item.object.visible) return;
                    const meta = item.object.userData || {};
                    // SLA classification applies to Level flows (virtual links) only, not the Wire (A7).
                    if (!['virtualLink', 'applicationLink'].includes(meta.inspectType)) return;
                    if (seen.has(item.object.uuid)) return;
                    seen.add(item.object.uuid);

                    const attrs = getLinkAttributesForOverlay(item);
                    const results = evaluateLinkCategories(attrs, slaLinkRef(meta)).filter(r => activeSlaCategories.has(r.catId));
                    if (results.length === 0) return;
                    const localPoints = getLocalGeometryPoints(item.object);
                    if (localPoints.length < 2) return;
                    const worldPoints = localPoints.map(p => item.object.localToWorld(p.clone()));
                    const center = getPointAtPolylineFraction(worldPoints, 0.5);

                    results.forEach((res, i) => {
                        const verdict = res.pass === null ? '' : (res.pass ? ' ✓' : ' ✗');
                        const color = res.pass === null ? slaStateColors.none : (res.pass ? slaStateColors.pass : slaStateColors.fail);
                        // Keep badges short so the category name isn't clipped; ranges live in the report card.
                        const text = `${res.name}: ${res.achievedBand}${verdict}`;
                        const sprite = createTextSprite(text, color, 0.98, scale);
                        sprite.position.copy(center).add(new THREE.Vector3(0, baseY + i * step, 0));
                        sprite.renderOrder = 1002;
                        sprite.userData.attributeOverlay = true;
                        scene.add(sprite);
                        currentRenderState.attributeOverlayObjects.push(sprite);
                    });
                });
            });
        }

        // A category's metric resolves to "none" when no current virtual-link attribute matches its patterns, or the
        // matched attribute is itself not overlayable (deleted / its derivation source was removed → NaN). Such a
        // category is dropped from the Overlays SLA list (a pass/fail badge would always be "no target").
        function slaCategoryResolvable(cat) {
            if (!cat) return false;
            const pats = (Array.isArray(cat.patterns) ? cat.patterns : []).filter(Boolean);
            if (!pats.length) return false;
            if (typeof getAttributeDefinitions !== 'function') return true;
            const norm = (typeof normalizeAttributeKey === 'function') ? normalizeAttributeKey : (s) => String(s || '').toLowerCase();
            const normPats = pats.map(norm).filter(Boolean);
            const defs = getAttributeDefinitions();
            const idSet = new Set(defs.map(d => d && d.id).filter(Boolean));
            return defs.some(d => {
                if (!d || (d.scope || '') !== 'virtualLink') return false;
                const n = norm(d.name);
                if (!normPats.some(p => n.includes(p))) return false;
                return (typeof attributeIsOverlayable === 'function') ? attributeIsOverlayable(d, 'link', idSet) : true;
            });
        }

        function renderSlaCategoryChecks() {
            const container = document.getElementById('slaCategoryChecks');
            if (!container) return;
            // Drop categories whose metric resolves to "none" (deleted/unresolvable attribute) + sanitize the active set.
            const cats = getLinkCategories().filter(slaCategoryResolvable);
            Array.from(activeSlaCategories).forEach(id => { if (!cats.some(c => c.id === id)) activeSlaCategories.delete(id); });
            if (cats.length === 0) {
                container.innerHTML = '<span class="attribute-view-hint">No SLA categories with a resolvable metric.</span>';
                return;
            }
            // Task J: SLA classifies Level flows, so it's unbox-only — disable the checks until fully unboxed.
            const ready = (typeof isSlaOverlayReady === 'function') ? isSlaOverlayReady() : true;
            container.innerHTML = cats.map(c =>
                `<label><input type="checkbox" class="sla-view-check" value="${escapeHtml(c.id)}" ${activeSlaCategories.has(c.id) ? 'checked' : ''} ${ready ? '' : 'disabled'}> ${escapeHtml(c.name)}</label>`
            ).join('') + (ready ? '' : '<span class="attribute-view-hint">Unbox the architecture to use SLA overlays.</span>');
            container.querySelectorAll('.sla-view-check').forEach(cb => cb.addEventListener('change', handleSlaCheckboxChange));
        }

        function handleSlaCheckboxChange(event) {
            // Guard: SLA overlays are unbox-only (the checks are disabled pre-unbox, but stay defensive).
            if (typeof isSlaOverlayReady === 'function' && !isSlaOverlayReady()) { event.target.checked = false; return; }
            const id = event.target.value;
            if (event.target.checked) activeSlaCategories.add(id); else activeSlaCategories.delete(id);
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }

        function refreshSlaChecksAndOverlay() {
            renderSlaCategoryChecks();
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
        }

        function resetSlaSelection() {
            if (activeSlaCategories) activeSlaCategories.clear();
        }

        // --- Report card (Details = read-only, Edit = editable targets) ---
        function formatSlaNumber(n) {
            const num = Number(n);
            if (!Number.isFinite(num)) return 'NaN';
            const r = Math.round(num * 10000) / 10000;
            return String(r);
        }

        function renderLinkSlaCardHtml(linkRef, linkAttrs, opts) {
            const editable = !!(opts && opts.editable);
            const stagedTargets = (opts && opts.stagedTargets) || null;
            const cats = getLinkCategories();
            if (cats.length === 0) return '';
            const results = evaluateLinkCategories(linkAttrs, linkRef, editable ? stagedTargets : null);
            const overridesAll = (baseTopology && baseTopology.attributes && baseTopology.attributes.linkSlaTargets) || {};
            const overrides = editable ? (stagedTargets || {}) : (overridesAll[linkRef] || {});

            const rows = results.map(res => {
                const cat = cats.find(c => c.id === res.catId) || { bands: [], unit: '' };
                const unit = slaRealUnit(cat.unit);
                const valTxt = res.hasValue ? `${formatSlaNumber(res.value)}${unit ? ' ' + escapeHtml(unit) : ''}` : 'NaN';
                const achievedTxt = `${escapeHtml(res.achievedBand)}${res.hasValue ? ` <span class="sla-range">(${escapeHtml(bandRangeLabel(cat, res.achievedBand))})</span>` : ''}`;
                const verdict = res.pass === null
                    ? '<span class="sla-cell-none">—</span>'
                    : (res.pass ? '<span class="sla-cell-pass">✓ pass</span>' : '<span class="sla-cell-fail">✗ fail</span>');
                let targetCell;
                if (editable) {
                    const defLabel = cat.defaultTarget ? ` (default: ${escapeHtml(cat.defaultTarget)})` : '';
                    const opts2 = [`<option value="">Use default${defLabel}</option>`]
                        .concat((cat.bands || []).map(b => {
                            const range = bandRangeLabel(cat, b.name);
                            return `<option value="${escapeHtml(b.name)}" ${overrides[res.catId] === b.name ? 'selected' : ''}>${escapeHtml(b.name)}${range ? ` (${escapeHtml(range)})` : ''}</option>`;
                        }))
                        .join('');
                    targetCell = `<select class="sla-target-select" data-cat-id="${escapeHtml(res.catId)}">${opts2}</select>`;
                } else {
                    targetCell = res.targetBand
                        ? `${escapeHtml(res.targetBand)} <span class="sla-range">(${escapeHtml(bandRangeLabel(cat, res.targetBand))})</span>`
                        : '—';
                }
                return `<tr><td>${escapeHtml(res.name)}</td><td>${valTxt}</td><td>${achievedTxt}</td><td>${targetCell}</td><td>${verdict}</td></tr>`;
            }).join('');

            return `
                <div class="sla-card">
                    <div class="sla-card-title">SLA Classification${editable ? ' · set per-link targets' : ''}</div>
                    <table class="sla-table">
                        <thead><tr><th>Category</th><th>Value</th><th>Achieved</th><th>Target</th><th>Status</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            `;
        }

        // --- Per-link target staging: edits live here until "Save Changes" commits them (Issue 2). ---
        let slaEditStaging = null; // { ref, targets: { catId: band } }

        function beginSlaStaging(linkRef) {
            if (!slaEditStaging || slaEditStaging.ref !== linkRef) {
                const stored = (baseTopology && baseTopology.attributes && baseTopology.attributes.linkSlaTargets && baseTopology.attributes.linkSlaTargets[linkRef]) || {};
                slaEditStaging = { ref: linkRef, targets: { ...stored } };
            }
            return slaEditStaging;
        }

        function getSlaStagedTargets(linkRef) {
            return (slaEditStaging && slaEditStaging.ref === linkRef) ? slaEditStaging.targets : {};
        }

        function setSlaStagedTarget(linkRef, catId, bandName) {
            const s = beginSlaStaging(linkRef);
            if (bandName) s.targets[catId] = bandName; else delete s.targets[catId];
        }

        function randomizeSlaStagedTargets(linkRef) {
            const s = beginSlaStaging(linkRef);
            getLinkCategories().forEach(cat => {
                const bands = cat.bands || [];
                if (!bands.length) return;
                s.targets[cat.id] = bands[Math.floor(Math.random() * bands.length)].name;
            });
        }

        function commitSlaStaging(linkRef) {
            if (!baseTopology || !baseTopology.attributes) return;
            if (!slaEditStaging || slaEditStaging.ref !== linkRef) return;
            if (!baseTopology.attributes.linkSlaTargets) baseTopology.attributes.linkSlaTargets = {};
            const all = baseTopology.attributes.linkSlaTargets;
            const clean = {};
            Object.entries(slaEditStaging.targets).forEach(([k, v]) => { if (v) clean[k] = v; });
            if (Object.keys(clean).length) all[linkRef] = clean; else delete all[linkRef];
        }

        function clearSlaStaging() {
            slaEditStaging = null;
        }

        // Assign a random target band per category to every link (used when "Randomize attributes" is on).
        // onlyMissing=true preserves links that already have a target (so node moves don't re-randomize).
        function assignRandomSlaTargetsToAllLinks(onlyMissing) {
            if (!baseTopology || !baseTopology.attributes || !currentRenderState) return;
            const cats = getLinkCategories();
            if (cats.length === 0) return;
            if (!baseTopology.attributes.linkSlaTargets) baseTopology.attributes.linkSlaTargets = {};
            const all = baseTopology.attributes.linkSlaTargets;
            const seen = new Set();
            Object.values(currentRenderState.linkVisuals || {}).forEach(list => {
                (list || []).forEach(item => {
                    const meta = item && item.object && item.object.userData;
                    // SLA targets only for Level flows (virtual links), not the Wire (A7).
                    if (!meta || !['virtualLink', 'applicationLink'].includes(meta.inspectType)) return;
                    const ref = slaLinkRef(meta);
                    if (!ref || seen.has(ref)) return;
                    seen.add(ref);
                    if (onlyMissing && all[ref]) return;
                    const targets = {};
                    cats.forEach(cat => {
                        const bands = cat.bands || [];
                        if (bands.length) targets[cat.id] = bands[Math.floor(Math.random() * bands.length)].name;
                    });
                    all[ref] = targets;
                });
            });
        }

        function clearAllLinkSlaTargets() {
            if (baseTopology && baseTopology.attributes) baseTopology.attributes.linkSlaTargets = {};
        }

        // --- Management UI ---
        function virtualLinkAttributeDefs() {
            const defs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            return defs.filter(d => (d.scope || '') === 'virtualLink');
        }

        function guessDirectionFromName(name) {
            const n = String(name || '').toLowerCase();
            if (n.includes('latency') || n.includes('loss') || n.includes('error') || n.includes('delay')) return 'lower';
            return 'higher';
        }

        function renderLinkCategoryAttributeOptions() {
            if (!linkCategoryAttributeInput) return;
            const defs = virtualLinkAttributeDefs();
            linkCategoryAttributeInput.innerHTML = defs
                .map(d => `<option value="${escapeHtml(d.name)}" data-unit="${escapeHtml(d.unit || '')}">${escapeHtml(d.name)}</option>`)
                .join('');
        }

        function renderLinkCategories() {
            if (typeof updateManagerTabCounts === 'function') updateManagerTabCounts();
            if (!linkCategoryList) return;
            const categories = getLinkCategories();
            if (categories.length === 0) {
                linkCategoryList.innerHTML = '<div class="attribute-empty">No categories yet. Add one above or reset defaults.</div>';
                return;
            }

            linkCategoryList.innerHTML = categories.map(cat => {
                const dirLabel = cat.direction === 'lower' ? 'lower is better' : 'higher is better';
                const bandRows = (cat.bands || []).map((b, i) => `
                    <div class="band-row">
                        <input type="text" class="band-name" data-cat-id="${escapeHtml(cat.id)}" data-band-index="${i}" value="${escapeHtml(b.name)}" placeholder="Band name">
                        <input type="number" step="any" class="band-threshold" data-cat-id="${escapeHtml(cat.id)}" data-band-index="${i}" value="${escapeHtml(String(b.threshold))}" placeholder="Threshold">
                        <button class="attribute-delete band-remove" type="button" data-cat-id="${escapeHtml(cat.id)}" data-band-index="${i}" title="Remove band">×</button>
                    </div>
                `).join('');
                const targetOptions = (cat.bands || []).map(b =>
                    `<option value="${escapeHtml(b.name)}" ${b.name === cat.defaultTarget ? 'selected' : ''}>${escapeHtml(b.name)}</option>`
                ).join('');
                const inDef = categoryIdInDefaults(cat.id);
                // Inline-editable Metric dropdown built from the current virtual-link attributes. If the category's
                // stored metric no longer matches any attribute (deleted/renamed), show a selected "none" option.
                const vlDefs = (typeof getAttributeDefinitions === 'function')
                    ? getAttributeDefinitions().filter(d => d && (d.scope || '') === 'virtualLink') : [];
                const matchDef = categoryMetricMatch(cat);
                const metricOptions = vlDefs.map(d =>
                    `<option value="${escapeHtml(d.name)}" data-unit="${escapeHtml(d.unit || '')}" ${matchDef && matchDef.id === d.id ? 'selected' : ''}>${escapeHtml(d.name)}</option>`
                ).join('');
                const noneOption = matchDef ? '' : `<option value="" selected>⚠ none — pick a metric</option>`;
                const metricSelect = `<select class="category-metric${matchDef ? '' : ' is-missing'}" data-cat-id="${escapeHtml(cat.id)}" title="${matchDef ? 'Virtual-link attribute this category measures' : 'The metric attribute was deleted — pick a new one'}">${noneOption}${metricOptions}</select>`;
                return `
                    <div class="attribute-scope-group category-card">
                        <div class="attribute-scope-title">
                            <input type="text" class="category-name" data-cat-id="${escapeHtml(cat.id)}" value="${escapeHtml(cat.name)}" title="Rename category" aria-label="Category name">
                            <div class="attribute-chip-actions">
                                <button class="attr-default-toggle${inDef ? ' is-on' : ''}" type="button" data-default-id="${escapeHtml(cat.id)}" title="${inDef ? 'In Reset-to-Defaults set — click to remove' : 'Add to the Reset-to-Defaults set'}">${inDef ? '−' : '+'}</button>
                                <button class="attribute-delete category-delete" type="button" data-cat-id="${escapeHtml(cat.id)}" title="Delete category">×</button>
                            </div>
                        </div>
                        <div class="category-body">
                            <div class="category-meta">
                                <label>Metric${metricSelect}</label>
                                <label>Direction
                                    <select class="category-direction" data-cat-id="${escapeHtml(cat.id)}">
                                        <option value="higher" ${cat.direction !== 'lower' ? 'selected' : ''}>Higher is better</option>
                                        <option value="lower" ${cat.direction === 'lower' ? 'selected' : ''}>Lower is better</option>
                                    </select>
                                </label>
                                <label>Default target
                                    <select class="category-target" data-cat-id="${escapeHtml(cat.id)}">${targetOptions}</select>
                                </label>
                            </div>
                            <div class="category-bands">
                                <div class="category-bands-title">Bands (worst → best, ${escapeHtml(dirLabel)})</div>
                                ${bandRows}
                                <button class="mini-action band-add" type="button" data-cat-id="${escapeHtml(cat.id)}">Add Band</button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            bindLinkCategoryListEvents();
        }

        function bindLinkCategoryListEvents() {
            if (!linkCategoryList) return;
            linkCategoryList.querySelectorAll('.category-delete').forEach(btn =>
                btn.addEventListener('click', () => requestDeleteLinkCategory(btn.dataset.catId)));
            linkCategoryList.querySelectorAll('.attr-default-toggle').forEach(btn =>
                btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); toggleCategoryDefaultMembership(btn.dataset.defaultId); }));
            linkCategoryList.querySelectorAll('.category-name').forEach(inp =>
                inp.addEventListener('change', () => {
                    const v = inp.value.trim();
                    if (!v) { renderLinkCategories(); return; }   // don't allow an empty name → restore
                    updateCategoryField(inp.dataset.catId, 'name', v);
                }));
            linkCategoryList.querySelectorAll('.category-metric').forEach(sel =>
                sel.addEventListener('change', () => {
                    const opt = sel.selectedOptions[0];
                    updateCategoryMetric(sel.dataset.catId, sel.value, opt ? (opt.getAttribute('data-unit') || '') : '');
                }));
            linkCategoryList.querySelectorAll('.category-direction').forEach(sel =>
                sel.addEventListener('change', () => updateCategoryField(sel.dataset.catId, 'direction', sel.value)));
            linkCategoryList.querySelectorAll('.category-target').forEach(sel =>
                sel.addEventListener('change', () => updateCategoryField(sel.dataset.catId, 'defaultTarget', sel.value)));
            linkCategoryList.querySelectorAll('.band-add').forEach(btn =>
                btn.addEventListener('click', () => addBand(btn.dataset.catId)));
            linkCategoryList.querySelectorAll('.band-remove').forEach(btn =>
                btn.addEventListener('click', () => removeBand(btn.dataset.catId, Number(btn.dataset.bandIndex))));
            linkCategoryList.querySelectorAll('.band-name').forEach(inp =>
                inp.addEventListener('change', () => updateBand(inp.dataset.catId, Number(inp.dataset.bandIndex), 'name', inp.value)));
            linkCategoryList.querySelectorAll('.band-threshold').forEach(inp =>
                inp.addEventListener('change', () => updateBand(inp.dataset.catId, Number(inp.dataset.bandIndex), 'threshold', inp.value)));
        }

        function withCategory(id, mutator) {
            const categories = getLinkCategories();
            const cat = categories.find(c => c.id === id);
            if (!cat) return;
            mutator(cat, categories);
            setLinkCategories(categories);
            renderLinkCategories();
            refreshSlaChecksAndOverlay();
        }

        function updateCategoryField(id, field, value) {
            withCategory(id, (cat) => {
                cat[field] = value;
                if (field === 'defaultTarget' && bandRankByName(cat, value) < 0 && cat.bands[0]) cat.defaultTarget = cat.bands[0].name;
            });
        }

        // The virtual-link attribute definition a category's metric currently maps to (by name), or null when its
        // metric attribute was deleted/renamed (→ the manager shows "none" and the Overlays panel drops the category).
        function categoryMetricMatch(cat) {
            const pats = (cat && Array.isArray(cat.patterns) ? cat.patterns : []).filter(Boolean);
            if (!pats.length || typeof getAttributeDefinitions !== 'function') return null;
            const norm = (typeof normalizeAttributeKey === 'function') ? normalizeAttributeKey : (s) => String(s || '').toLowerCase();
            const normPats = pats.map(norm);
            return getAttributeDefinitions().find(d => d && (d.scope || '') === 'virtualLink'
                && normPats.some(p => norm(d.name).includes(p))) || null;
        }

        // Inline metric edit: set the category's metric (patterns) + unit from a chosen virtual-link attribute.
        function updateCategoryMetric(id, name, unit) {
            withCategory(id, (cat) => {
                cat.patterns = name ? [name] : [];
                cat.unit = unit || '';
            });
        }

        function addBand(id) {
            withCategory(id, (cat) => {
                cat.bands = cat.bands || [];
                cat.bands.push({ name: `Band ${cat.bands.length + 1}`, threshold: 0 });
            });
        }

        function removeBand(id, index) {
            withCategory(id, (cat) => {
                if (!Array.isArray(cat.bands) || cat.bands.length <= 1) return;
                const removed = cat.bands[index];
                cat.bands.splice(index, 1);
                if (removed && cat.defaultTarget === removed.name) cat.defaultTarget = cat.bands[0] ? cat.bands[0].name : null;
            });
        }

        function updateBand(id, index, key, value) {
            // Bands must keep a name and a VALID threshold — numeric, and within range for a probability metric
            // (0–1) / percentage metric (0–100), reusing the shared validator. Reject + revert + notify otherwise.
            if (key === 'threshold') {
                const cat = getLinkCategories().find(c => c.id === id);
                const u = String(cat && cat.unit || '').trim();
                const isProbUnit = /^(0-1|probability)$/i.test(u);
                const synthDef = { type: isProbUnit ? 'probability' : 'number', unit: isProbUnit ? '0-1' : u };
                const verdict = (typeof validateAttributeValue === 'function')
                    ? validateAttributeValue(value, synthDef)
                    : { ok: String(value == null ? '' : value).trim() !== '' && Number.isFinite(Number(value)), message: 'A band threshold must be a number.' };
                if (!verdict.ok) {
                    showNotification('Invalid threshold', `Band threshold: ${verdict.message}`);
                    renderLinkCategories();
                    return;
                }
            } else if (key === 'name') {
                if (String(value == null ? '' : value).trim() === '') {
                    showNotification('Band name required', 'A band must have a name.');
                    renderLinkCategories();
                    return;
                }
            }
            withCategory(id, (cat) => {
                if (!cat.bands || !cat.bands[index]) return;
                if (key === 'threshold') {
                    cat.bands[index].threshold = Number(value);
                } else {
                    const old = cat.bands[index].name;
                    cat.bands[index].name = value;
                    if (cat.defaultTarget === old) cat.defaultTarget = value;
                }
            });
        }

        let linkCategoryAddInProgress = false;

        function addLinkCategory(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (linkCategoryAddInProgress) return;
            linkCategoryAddInProgress = true;
            setTimeout(() => { linkCategoryAddInProgress = false; }, 0);

            const name = (linkCategoryNameInput && linkCategoryNameInput.value ? linkCategoryNameInput.value : '').trim();
            if (!name) {
                showNotification('Category name required', 'Please enter a category name before adding it.');
                return;
            }
            const attrName = linkCategoryAttributeInput ? linkCategoryAttributeInput.value : '';
            if (!attrName) {
                showNotification('Metric required', 'Define a virtual-link attribute first (Attribute Management), then pick it as the category metric.');
                return;
            }
            const categories = getLinkCategories();
            const normalized = name.trim().toLowerCase();
            if (categories.some(c => String(c.name || '').trim().toLowerCase() === normalized)) {
                showNotification('Duplicate category', `A category named "${name}" already exists.`);
                return;
            }
            const selectedOption = linkCategoryAttributeInput ? linkCategoryAttributeInput.selectedOptions[0] : null;
            const unit = selectedOption ? (selectedOption.getAttribute('data-unit') || '') : '';
            const direction = linkCategoryDirectionInput ? linkCategoryDirectionInput.value : guessDirectionFromName(attrName);

            // Seed three starter bands the user can tune.
            const bands = direction === 'lower'
                ? [{ name: 'High', threshold: 1000 }, { name: 'Low', threshold: 100 }, { name: 'Very Low', threshold: 10 }]
                : [{ name: 'Low', threshold: 0 }, { name: 'High', threshold: 100 }, { name: 'Very High', threshold: 1000 }];

            categories.push({
                id: makeLinkCategoryId(name),
                name,
                patterns: [attrName],
                direction,
                unit,
                bands,
                defaultTarget: bands[1].name
            });
            setLinkCategories(categories);
            if (linkCategoryNameInput) linkCategoryNameInput.value = '';
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('linkCategoryManager');
            else if (linkCategoryManager) linkCategoryManager.classList.remove('collapsed');
            updateLinkCategoryPanelToggle();
            renderLinkCategories();
            // Reflect the new category in the Overlays SLA list immediately (mirrors delete/reset/edit, which go
            // through withCategory → refreshSlaChecksAndOverlay). Without this it only appeared on the next panel sync.
            refreshSlaChecksAndOverlay();
            setStatus(`Added link SLA category: <strong>${escapeHtml(name)}</strong>. Tune its bands below.`);
        }

        function requestDeleteLinkCategory(id) {
            const cat = getLinkCategories().find(c => c.id === id);
            if (!cat) return;
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const msg = `Delete SLA category <strong>${esc(cat.name || id)}</strong>? Any per-link SLA targets for it will be cleared. This cannot be undone.`;
            if (typeof showConfirm === 'function') showConfirm('Delete category?', msg, () => deleteLinkCategory(id), 'Delete', { html: true });
            else deleteLinkCategory(id);
        }

        function deleteLinkCategory(id) {
            const before = getLinkCategories();
            const next = before.filter(c => c.id !== id);
            setLinkCategories(next);
            if (activeSlaCategories) activeSlaCategories.delete(id);
            // Clean up any saved per-link SLA targets keyed by this category id (avoid dangling targets).
            const targets = baseTopology && baseTopology.attributes && baseTopology.attributes.linkSlaTargets;
            if (targets) {
                Object.keys(targets).forEach(ref => {
                    if (targets[ref] && Object.prototype.hasOwnProperty.call(targets[ref], id)) {
                        delete targets[ref][id];
                        if (Object.keys(targets[ref]).length === 0) delete targets[ref];
                    }
                });
            }
            renderLinkCategories();
            refreshSlaChecksAndOverlay();
            setStatus(next.length < before.length ? 'Deleted link SLA category.' : 'Category not found.');
        }

        function resetLinkCategoriesToDefaults(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            setLinkCategories(cloneLinkCategories(getLinkCategoriesSnapshot()));
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('linkCategoryManager');
            else if (linkCategoryManager) linkCategoryManager.classList.remove('collapsed');
            updateLinkCategoryPanelToggle();
            renderLinkCategories();
            refreshSlaChecksAndOverlay();
            setStatus('Reset link SLA categories to your curated default set.');
        }

        function updateLinkCategoryPanelToggle() {
            if (typeof syncManagerTabs === 'function') syncManagerTabs();
        }

        function toggleLinkCategoryPanel(event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (!linkCategoryManager) return;
            const isOpen = !linkCategoryManager.classList.contains('collapsed');
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(isOpen ? null : 'linkCategoryManager');
            else linkCategoryManager.classList.toggle('collapsed');
        }

        function initLinkCategoryManager() {
            renderLinkCategoryAttributeOptions();
            renderLinkCategories();
            renderSlaCategoryChecks();
            loadSlaStateColors();
            syncSlaColorInputs();
            document.querySelectorAll('.sla-state-color').forEach(inp => inp.addEventListener('input', handleSlaColorChange));
            if (linkCategoryManager) linkCategoryManager.classList.add('collapsed');
            updateLinkCategoryPanelToggle();
        }
