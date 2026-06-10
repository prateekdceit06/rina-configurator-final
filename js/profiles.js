        // --- ATTRIBUTE PRESET PROFILES ---
        // A profile is a named bundle of attribute values for one category (scope).
        // Editable fields are drawn live from the current attribute definitions of the
        // selected scope, so profiles stay in sync with the Attribute Management panel.
        const PROFILE_STORAGE_KEY = 'rina-attribute-profiles-v1';
        const PROFILE_DEFAULTS_KEY = 'rina-attribute-profiles-defaults-v1';   // curated "Reset to Defaults" snapshot

        const profileManager = document.getElementById('profileManager');
        const profilePanelToggleBtn = document.getElementById('profilePanelToggleBtn');
        const profileScopeInput = document.getElementById('profileScope');
        const profileNameInput = document.getElementById('profileName');
        const addProfileBtn = document.getElementById('addProfileBtn');
        const resetProfileDefaultsBtn = document.getElementById('resetProfileDefaultsBtn');
        const profileValueInputs = document.getElementById('profileValueInputs');
        const profileList = document.getElementById('profileList');

        // Demo preset profiles, keyed by the default attribute-definition ids.
        // These are always present (like the default attribute definitions) and are
        // restored by the "Reset Defaults" button.
        const defaultAttributeProfiles = [
            // Machine / Node (physicalNode)
            { id: 'profile-default-powerful-machine', scope: 'physicalNode', name: 'Powerful machine', values: { 'machine-compute': 64, 'machine-buffer': 512, 'machine-reliability': 0.9999 } },
            { id: 'profile-default-balanced-machine', scope: 'physicalNode', name: 'Balanced machine', values: { 'machine-compute': 8, 'machine-buffer': 64, 'machine-reliability': 0.999 } },
            { id: 'profile-default-low-resource-machine', scope: 'physicalNode', name: 'Low resource machine', values: { 'machine-compute': 2, 'machine-buffer': 8, 'machine-reliability': 0.99 } },

            // Process (higherPlaneNode)
            { id: 'profile-default-heavy-process', scope: 'higherPlaneNode', name: 'Heavy process', values: { 'process-allocated-compute': 8, 'process-allocated-buffer': 64 } },
            { id: 'profile-default-lightweight-process', scope: 'higherPlaneNode', name: 'Lightweight process', values: { 'process-allocated-compute': 1, 'process-allocated-buffer': 4 } },

            // Physical Link (physicalLink)
            { id: 'profile-default-high-bw-low-latency-link', scope: 'physicalLink', name: 'High bandwidth / low latency', values: { 'link-bandwidth': 1000, 'link-latency': 1, 'link-loss-rate': 0.0001, 'link-undetected-error': 1e-12 } },
            { id: 'profile-default-balanced-link', scope: 'physicalLink', name: 'Balanced link', values: { 'link-bandwidth': 100, 'link-latency': 10, 'link-loss-rate': 0.001, 'link-undetected-error': 1e-9 } },
            { id: 'profile-default-unreliable-link', scope: 'physicalLink', name: 'Unreliable link', values: { 'link-bandwidth': 50, 'link-latency': 80, 'link-loss-rate': 0.1, 'link-undetected-error': 1e-6 } }
            // applicationRequirement profiles removed: app requirements are global comparison rules evaluated from
            // their attribute definitions in the dedicated Application Requirements panel — they aren't applied to
            // inspected entities, so a preset value-bundle (profile) for them has no consumer.
        ];

        // Curated "Reset to Defaults" snapshot for profiles (seeded once from the factory list, then user-managed).
        function getAttributeProfilesSnapshot() {
            try {
                const raw = localStorage.getItem(PROFILE_DEFAULTS_KEY);
                if (!raw) {
                    const seed = defaultAttributeProfiles.slice();
                    safeLocalSet(PROFILE_DEFAULTS_KEY, JSON.stringify(seed));
                    return seed.map(p => ({ ...p }));
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return defaultAttributeProfiles.map(p => ({ ...p }));
                return parsed.filter(p => p && p.id && p.scope && p.name);
            } catch (error) {
                console.warn('Could not read profile defaults snapshot:', error);
                return defaultAttributeProfiles.map(p => ({ ...p }));
            }
        }
        function setAttributeProfilesSnapshot(list) {
            try { safeLocalSet(PROFILE_DEFAULTS_KEY, JSON.stringify(list || [])); }
            catch (error) { console.warn('Could not write profile defaults snapshot:', error); }
        }
        function profileIdInDefaults(id) {
            return getAttributeProfilesSnapshot().some(p => p && p.id === id);
        }
        function toggleProfileDefaultMembership(id) {
            if (!id) return;
            const snap = getAttributeProfilesSnapshot();
            const idx = snap.findIndex(p => p && p.id === id);
            if (idx >= 0) {
                snap.splice(idx, 1);
                setAttributeProfilesSnapshot(snap);
                setStatus('Removed profile from the Reset-to-Defaults set.');
            } else {
                const prof = getAttributeProfiles().find(p => p.id === id);
                if (!prof) return;
                snap.push(JSON.parse(JSON.stringify(prof)));
                setAttributeProfilesSnapshot(snap);
                setStatus('Added profile to the Reset-to-Defaults set.');
            }
            renderAttributeProfiles();
        }

        // Working list is the SOURCE OF TRUTH now (no "defaults always win" re-merge) so deletes/edits stick.
        // We still purge deprecated scopes (virtualLink → Link SLA Categories; applicationRequirement → own panel).
        function getAttributeProfiles() {
            try {
                const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
                if (!raw) {
                    const seed = getAttributeProfilesSnapshot();
                    safeLocalSet(PROFILE_STORAGE_KEY, JSON.stringify(seed));
                    return seed.map(p => ({ ...p }));
                }
                const parsed = JSON.parse(raw);
                if (!Array.isArray(parsed)) return getAttributeProfilesSnapshot().map(p => ({ ...p }));
                const cleaned = parsed.filter(p => p && p.id && p.scope && p.name && p.scope !== 'virtualLink' && p.scope !== 'applicationRequirement');
                if (cleaned.length !== parsed.length) safeLocalSet(PROFILE_STORAGE_KEY, JSON.stringify(cleaned));
                return cleaned;
            } catch (error) {
                console.warn('Could not read attribute profiles:', error);
                return defaultAttributeProfiles.map(p => ({ ...p }));
            }
        }

        function setAttributeProfiles(profiles) {
            try {
                safeLocalSet(PROFILE_STORAGE_KEY, JSON.stringify(profiles || []));
            } catch (error) {
                console.warn('Could not save attribute profiles:', error);
            }
        }

        function makeProfileId(name, scope) {
            const slug = `${scope}-${name}`
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '');
            return `profile-${slug || scope}-${Date.now().toString(36)}`;
        }

        function profileScopeLabel(scope) {
            const labels = (typeof attributeScopeLabels !== 'undefined') ? attributeScopeLabels : {};
            return labels[scope] || scope;
        }

        function definitionsForScope(scope) {
            const defs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            // Profiles only hold USER-SETTABLE values — exclude model-managed read-only attributes (Process Role,
            // Level, Inherited Machine Reliability) using the SAME predicate the Edit panel + Bulk Edit use, so the
            // three flows stay consistent. (virtualLink/applicationRequirement scopes are already excluded entirely.)
            return defs
                .filter(def => (def.scope || 'physicalNode') === scope)
                .filter(def => !(typeof isReadOnlyEditAttribute === 'function' && isReadOnlyEditAttribute(def, { readOnly: false })));
        }

        function renderProfileScopeOptions() {
            if (!profileScopeInput) return;
            const labels = (typeof attributeScopeLabels !== 'undefined') ? attributeScopeLabels : {};
            const previous = profileScopeInput.value;
            // virtualLink (evaluated via Link SLA Categories) and applicationRequirement (managed in the Application
            // Requirements panel) are excluded — neither is applied to inspected entities as a profile.
            profileScopeInput.innerHTML = Object.keys(labels)
                .filter(scope => scope !== 'virtualLink' && scope !== 'applicationRequirement')
                .map(scope => `<option value="${escapeHtml(scope)}">${escapeHtml(labels[scope])}</option>`)
                .join('');
            if (previous && labels[previous]) profileScopeInput.value = previous;
        }

        // Build the per-scope value inputs, reusing the exact markup/classes of the
        // Edit Attributes form so styling and both themes are inherited.
        function renderProfileValueInputs(scope) {
            if (!profileValueInputs) return;
            const definitions = definitionsForScope(scope);
            if (definitions.length === 0) {
                profileValueInputs.innerHTML = '<div class="attribute-empty">No attributes defined for this category yet. Add some in Attribute Management above.</div>';
                return;
            }

            profileValueInputs.innerHTML = `<div class="attribute-edit-form">${definitions.map(def => {
                const rec = { id: def.id, name: def.name, type: def.type, unit: def.unit, value: def.defaultValue };
                const unitText = def.unit ? ` · ${escapeHtml(def.unit)}` : '';
                return `
                    <div class="attribute-edit-row">
                        <div class="attribute-edit-label">
                            <strong>${escapeHtml(def.name)}</strong>
                            <small>${escapeHtml(def.type || 'value')}${unitText}</small>
                        </div>
                        ${editControlForAttribute(rec, false)}
                    </div>
                `;
            }).join('')}</div>`;
        }

        function collectProfileValuesFromInputs(scope) {
            const definitions = definitionsForScope(scope);
            const typeById = {};
            definitions.forEach(def => { typeById[def.id] = String(def.type || '').toLowerCase(); });
            const values = {};
            if (!profileValueInputs) return values;
            profileValueInputs.querySelectorAll('[data-attr-id]').forEach(input => {
                const attrId = input.getAttribute('data-attr-id');
                if (!attrId) return;
                let value = input.value;
                const type = typeById[attrId] || '';
                // Only coerce a NON-empty numeric entry — keep '' empty so the missing-value check can catch it
                // (Number('') === 0 would otherwise silently turn a blank field into 0).
                if ((type.includes('number') || type.includes('probability')) && String(value).trim() !== '') {
                    const parsed = Number(value);
                    value = Number.isFinite(parsed) ? parsed : value;
                }
                values[attrId] = value;
            });
            return values;
        }

        function profileValueSummary(profile) {
            const defs = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            const nameById = {};
            defs.forEach(def => { nameById[def.id] = def.name; });
            const entries = Object.entries(profile.values || {});
            if (entries.length === 0) return 'No values';
            return entries
                .map(([id, val]) => `${escapeHtml(nameById[id] || id)}: ${escapeHtml(val)}`)
                .join(' · ');
        }

        // --- Inline (edit-on-demand) editing of a profile: name + per-scope values ---
        let editingProfileId = null;
        function beginEditProfile(id) { editingProfileId = id || null; renderAttributeProfiles(); }
        function cancelEditProfile() { editingProfileId = null; renderAttributeProfiles(); }

        function collectProfileValuesFromContainer(container, scope) {
            const definitions = definitionsForScope(scope);
            const typeById = {}; definitions.forEach(d => { typeById[d.id] = String(d.type || '').toLowerCase(); });
            const values = {};
            if (!container) return values;
            container.querySelectorAll('[data-attr-id]').forEach(input => {
                const attrId = input.getAttribute('data-attr-id'); if (!attrId) return;
                let value = input.value; const type = typeById[attrId] || '';
                if ((type.includes('number') || type.includes('probability')) && String(value).trim() !== '') {
                    const p = Number(value); value = Number.isFinite(p) ? p : value;
                }
                values[attrId] = value;
            });
            return values;
        }

        function renderProfileEditRow(profile) {
            const defs = definitionsForScope(profile.scope);
            const valuesHtml = defs.map(def => {
                const v = (profile.values && profile.values[def.id] !== undefined) ? profile.values[def.id] : def.defaultValue;
                const rec = { id: def.id, name: def.name, type: def.type, unit: def.unit, value: v };
                const unitText = def.unit ? ` · ${escapeHtml(def.unit)}` : '';
                return `
                    <div class="attribute-edit-row">
                        <div class="attribute-edit-label"><strong>${escapeHtml(def.name)}</strong><small>${escapeHtml(def.type || 'value')}${unitText}</small></div>
                        ${editControlForAttribute(rec, false)}
                    </div>`;
            }).join('');
            return `
                <div class="attribute-chip attribute-chip-editing">
                    <label class="attribute-edit-grid" style="grid-template-columns:1fr;">Profile name<input class="ae-field pae-name" type="text" value="${escapeHtml(profile.name || '')}"></label>
                    <div class="pae-values attribute-edit-form">${valuesHtml || '<div class="attribute-empty">No attributes for this category.</div>'}</div>
                    <div class="attribute-edit-actions">
                        <button class="pae-cancel" type="button">Cancel</button>
                        <button class="pae-save" type="button" data-save-id="${escapeHtml(profile.id)}">Save</button>
                    </div>
                </div>`;
        }

        function saveEditProfile(id) {
            const profiles = getAttributeProfiles();
            const profile = profiles.find(p => p.id === id);
            if (!profile) { editingProfileId = null; renderAttributeProfiles(); return; }
            const card = profileList.querySelector('.attribute-chip-editing');
            if (!card) return;
            const nameEl = card.querySelector('.pae-name');
            const name = nameEl ? String(nameEl.value).trim() : profile.name;
            if (!name) { showNotification('Profile name required', 'Please enter a profile name.'); return; }
            const dup = profiles.some(p => p.id !== id && (p.scope || '') === (profile.scope || '')
                && String(p.name || '').trim().toLowerCase() === name.toLowerCase());
            if (dup) { showNotification('Duplicate profile', `A profile named "${name}" already exists under ${profileScopeLabel(profile.scope)}.`); return; }
            const values = collectProfileValuesFromContainer(card.querySelector('.pae-values'), profile.scope);
            const defs = definitionsForScope(profile.scope);
            const missing = defs.filter(d => { const v = values[d.id]; return v === undefined || v === null || String(v).trim() === ''; });
            if (missing.length) { showNotification('Values required', `Please set a value for every attribute. Missing: ${missing.map(d => d.name).join(', ')}.`); return; }
            const invalid = defs.map(d => { const verdict = (typeof validateAttributeValue === 'function') ? validateAttributeValue(values[d.id], d) : { ok: true }; return verdict.ok ? null : `${d.name}: ${verdict.message}`; }).filter(Boolean);
            if (invalid.length) { showNotification('Invalid values', `Fix these profile values — ${invalid.join('; ')}`); return; }
            profile.name = name;
            profile.values = values;
            setAttributeProfiles(profiles);
            editingProfileId = null;
            renderAttributeProfiles();
            setStatus(`Updated profile <strong>${escapeHtml(name)}</strong>.`);
        }

        function renderAttributeProfiles() {
            if (typeof updateManagerTabCounts === 'function') updateManagerTabCounts();
            if (!profileList) return;
            const profiles = getAttributeProfiles();
            if (profiles.length === 0) {
                profileList.innerHTML = '<div class="attribute-empty">No profiles yet. Pick a category, set values, and add one above.</div>';
                return;
            }

            const labels = (typeof attributeScopeLabels !== 'undefined') ? attributeScopeLabels : {};
            const grouped = {};
            Object.keys(labels).forEach(scope => grouped[scope] = []);
            profiles.forEach(profile => {
                const scope = profile.scope || 'physicalNode';
                if (!grouped[scope]) grouped[scope] = [];
                grouped[scope].push(profile);
            });

            profileList.innerHTML = Object.entries(grouped)
                .filter(([, items]) => items.length > 0)
                .map(([scope, items]) => `
                    <div class="attribute-scope-group">
                        <div class="attribute-scope-title">
                            <span>${escapeHtml(profileScopeLabel(scope))}</span>
                            <span>${items.length}</span>
                        </div>
                        <div class="attribute-items">
                            ${items.map(profile => {
                                if (editingProfileId === profile.id) return renderProfileEditRow(profile);
                                const inDef = profileIdInDefaults(profile.id);
                                return `
                                <div class="attribute-chip">
                                    <div>
                                        <strong>${escapeHtml(profile.name)}</strong>
                                        <span>${profileValueSummary(profile)}</span>
                                    </div>
                                    <div class="attribute-chip-actions">
                                        <button class="attr-edit" type="button" data-edit-id="${escapeHtml(profile.id)}" title="Edit this profile">✎</button>
                                        <button class="attr-default-toggle${inDef ? ' is-on' : ''}" type="button" data-default-id="${escapeHtml(profile.id)}" title="${inDef ? 'In Reset-to-Defaults set — click to remove' : 'Add to the Reset-to-Defaults set'}">${inDef ? '−' : '+'}</button>
                                        <button class="attribute-delete" type="button" data-profile-id="${escapeHtml(profile.id)}" title="Delete profile">×</button>
                                    </div>
                                </div>
                            `; }).join('')}
                        </div>
                    </div>
                `).join('');

            profileList.querySelectorAll('.attribute-delete').forEach(button => {
                button.addEventListener('click', (event) => requestDeleteAttributeProfile(button.dataset.profileId, event));
            });
            profileList.querySelectorAll('.attr-default-toggle').forEach(button => {
                button.addEventListener('click', (event) => {
                    event.preventDefault(); event.stopPropagation();
                    toggleProfileDefaultMembership(button.dataset.defaultId);
                });
            });
            profileList.querySelectorAll('.attr-edit').forEach(button => {
                button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); beginEditProfile(button.dataset.editId); });
            });
            profileList.querySelectorAll('.pae-cancel').forEach(button => {
                button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); cancelEditProfile(); });
            });
            profileList.querySelectorAll('.pae-save').forEach(button => {
                button.addEventListener('click', (event) => { event.preventDefault(); event.stopPropagation(); saveEditProfile(button.dataset.saveId); });
            });
        }

        let profileAddInProgress = false;

        function addAttributeProfile(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (profileAddInProgress) return;
            profileAddInProgress = true;
            setTimeout(() => { profileAddInProgress = false; }, 0);

            const scope = profileScopeInput ? profileScopeInput.value : 'physicalNode';
            const name = (profileNameInput && profileNameInput.value ? profileNameInput.value : '').trim();
            if (!name) {
                showNotification('Profile name required', 'Please enter a profile name before adding it.');
                return;
            }

            const normalized = name.trim().toLowerCase().replace(/\s+/g, ' ');
            const profiles = getAttributeProfiles();
            const duplicate = profiles.some(p =>
                (p.scope || 'physicalNode') === scope &&
                String(p.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === normalized
            );
            if (duplicate) {
                showNotification('Duplicate profile', `A profile named "${name}" already exists under ${profileScopeLabel(scope)}. Choose a different name or delete the existing one first.`);
                setStatus(`Profile <strong>${escapeHtml(name)}</strong> already exists for this category.`, false);
                return;
            }

            // Every attribute in this scope must have a value (no blank profile entries).
            const values = collectProfileValuesFromInputs(scope);
            const missing = definitionsForScope(scope).filter(d => {
                const v = values[d.id];
                return v === undefined || v === null || String(v).trim() === '';
            });
            if (missing.length) {
                showNotification('Values required', `Please set a value for every attribute before adding this profile. Missing: ${missing.map(d => d.name).join(', ')}.`);
                return;
            }
            const invalid = definitionsForScope(scope).map(d => { const verdict = (typeof validateAttributeValue === 'function') ? validateAttributeValue(values[d.id], d) : { ok: true }; return verdict.ok ? null : `${d.name}: ${verdict.message}`; }).filter(Boolean);
            if (invalid.length) { showNotification('Invalid values', `Fix these values before adding the profile — ${invalid.join('; ')}`); return; }

            const profile = {
                id: makeProfileId(name, scope),
                scope,
                name,
                values
            };
            profiles.push(profile);
            setAttributeProfiles(profiles);

            if (profileNameInput) profileNameInput.value = '';
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('profileManager');
            else if (profileManager) profileManager.classList.remove('collapsed');
            updateProfilePanelToggle();
            renderAttributeProfiles();
            setStatus(`Added preset profile: <strong>${escapeHtml(profile.name)}</strong>.`);
        }

        function requestDeleteAttributeProfile(id, event) {
            if (event) { event.preventDefault(); event.stopPropagation(); }
            if (!id) return;
            const prof = getAttributeProfiles().find(p => p.id === id);
            if (!prof) return;
            const esc = (typeof escapeHtml === 'function') ? escapeHtml : (s) => String(s);
            const msg = `Delete profile <strong>${esc(prof.name || id)}</strong>? This cannot be undone.`;
            if (typeof showConfirm === 'function') showConfirm('Delete profile?', msg, () => deleteAttributeProfile(id), 'Delete', { html: true });
            else deleteAttributeProfile(id);
        }

        function deleteAttributeProfile(id, event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (!id) return;
            const before = getAttributeProfiles();
            const next = before.filter(p => p.id !== id);
            setAttributeProfiles(next);
            renderAttributeProfiles();
            setStatus(next.length < before.length ? 'Deleted preset profile.' : 'Profile was not found.');
        }

        function resetAttributeProfilesToDefaults(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            setAttributeProfiles(getAttributeProfilesSnapshot().map(p => ({ ...p })));
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel('profileManager');
            else if (profileManager) profileManager.classList.remove('collapsed');
            updateProfilePanelToggle();
            renderAttributeProfiles();
            setStatus('Reset preset profiles to your curated default set.');
        }

        function profilesForScope(scope) {
            return getAttributeProfiles().filter(p => (p.scope || '') === scope);
        }

        // Step 3: a selector shown in the Edit Attributes panel for the selected
        // object's scope. Returns '' when no profiles match (e.g. read-only links).
        function renderProfilePickerForScope(scope) {
            const profiles = profilesForScope(scope);
            if (profiles.length === 0) return '';
            const options = profiles
                .map(p => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)}</option>`)
                .join('');
            return `
                <div class="attribute-profile-picker">
                    <label for="applyProfileSelect">Apply preset profile</label>
                    <select id="applyProfileSelect">
                        <option value="">Select a profile…</option>
                        ${options}
                    </select>
                </div>
            `;
        }

        // Fill the currently open Edit Attributes form with a profile's values.
        // Skips disabled (read-only) inputs and attribute ids not present in the form.
        function applyProfileToCurrentEditForm(profileId) {
            if (!profileId) return;
            const profile = getAttributeProfiles().find(p => p.id === profileId);
            if (!profile) return;
            const container = document.getElementById('inspectionContent');
            if (!container) return;
            const values = profile.values || {};
            let applied = 0;
            container.querySelectorAll('[data-attr-id]').forEach(input => {
                if (input.disabled) return;
                const attrId = input.getAttribute('data-attr-id');
                if (Object.prototype.hasOwnProperty.call(values, attrId)) {
                    input.value = values[attrId];
                    applied++;
                }
            });
            if (applied > 0) {
                setStatus(`Applied profile <strong>${escapeHtml(profile.name)}</strong> to the form. Review the values and click Save Changes.`);
            } else {
                setStatus(`Profile <strong>${escapeHtml(profile.name)}</strong> has no values that match this object's editable attributes.`, false);
            }
        }

        function updateProfilePanelToggle() {
            if (typeof syncManagerTabs === 'function') syncManagerTabs();
        }

        function toggleProfilePanel(event) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            if (!profileManager) return;
            const isOpen = !profileManager.classList.contains('collapsed');
            if (typeof setActiveManagerPanel === 'function') setActiveManagerPanel(isOpen ? null : 'profileManager');
            else profileManager.classList.toggle('collapsed');
            if (!profileManager.classList.contains('collapsed') && profileScopeInput) {
                // Refresh value inputs from the current attribute definitions on open.
                renderProfileValueInputs(profileScopeInput.value);
            }
        }

        // Keep the profile value inputs in sync when attribute definitions change
        // while the profile panel is open.
        function refreshProfileValueInputsIfOpen() {
            if (profileManager && !profileManager.classList.contains('collapsed') && profileScopeInput) {
                renderProfileValueInputs(profileScopeInput.value);
            }
        }

        function initProfileManager() {
            renderProfileScopeOptions();
            renderProfileValueInputs(profileScopeInput ? profileScopeInput.value : 'physicalNode');
            renderAttributeProfiles();
            if (profileManager) profileManager.classList.add('collapsed');
            updateProfilePanelToggle();
        }
