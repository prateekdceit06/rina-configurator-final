        function serializeBaseTopology() {
            if (!baseTopology) return null;
            const edges = [];
            (baseTopology.adjacency || []).forEach((neighbors, i) => {
                (neighbors || []).forEach(j => {
                    if (i < j) edges.push([i, j]);
                });
            });
            return {
                schema: 'rina-playground-topology-v1',
                positions: baseTopology.positions.map(p => ({ x: p.x, y: p.y || 0, z: p.z })),
                adjacency: baseTopology.adjacency.map(list => list.slice()),
                edges,
                multiplicity: { ...baseTopology.multiplicity },
                attributes: baseTopology.attributes ? JSON.parse(JSON.stringify(baseTopology.attributes)) : null
            };
        }

        // Read-only, pure-JSON snapshot of the whole architecture — no Three.js objects, no live references, safe to
        // serialize/inspect/diff. This is the single clean seam for any external/automated consumer (e.g. a future
        // read-only "RINA AI assistant"): it should read THIS, never the scene graph or internal mutable state.
        // It mutates nothing and touches no scene/UI state; the result is deep-cloned so a caller can't reach back
        // into internals. Returns null-ish fields gracefully before a topology exists.
        function getArchitectureSnapshot() {
            const topology = (typeof serializeBaseTopology === 'function') ? serializeBaseTopology() : null;
            const definitions = (typeof getAttributeDefinitions === 'function') ? getAttributeDefinitions() : [];
            const linkCategories = (typeof getLinkCategories === 'function') ? getLinkCategories() : [];
            const profiles = (typeof getAttributeProfiles === 'function') ? getAttributeProfiles() : [];
            const lm = topology && topology.attributes ? topology.attributes.levelModel : null;
            const snapshot = {
                schema: 'rina-architecture-snapshot-v1',
                topology,                       // positions / adjacency / multiplicity / attributes (incl. levelModel)
                attributeDefinitions: definitions,   // incl. derivation + machine→process constraint rules
                linkCategories,                 // SLA categories (metric + bands + targets)
                attributeProfiles: profiles,    // preset attribute-value bundles
                config: {
                    recursiveLevelModel: (typeof recursiveLevelModel !== 'undefined') ? !!recursiveLevelModel : null,
                    physicalPlaneLocked: (typeof physicalPlaneLocked !== 'undefined') ? !!physicalPlaneLocked : null,
                    closed: lm ? !!lm.closed : false,
                    topBand: lm ? (lm.topBand != null ? lm.topBand : null) : null,
                    appBand: lm ? (lm.appBand != null ? lm.appBand : null) : null,
                }
            };
            // Deep-clone so the result is a true detached snapshot (no shared refs into internal state) and is
            // guaranteed pure JSON (this would throw if any non-serializable/Three.js value leaked in).
            try { return JSON.parse(JSON.stringify(snapshot)); }
            catch (e) { try { console.warn('getArchitectureSnapshot: non-serializable value encountered:', e && e.message); } catch (_) {} return snapshot; }
        }

        function hydrateTopology(raw) {
            if (!raw || !Array.isArray(raw.positions)) return null;
            const positions = raw.positions.map(p => new THREE.Vector3(Number(p.x) || 0, 0, Number(p.z) || 0));
            const adjacency = Array.from({ length: positions.length }, () => []);

            if (Array.isArray(raw.adjacency)) {
                raw.adjacency.forEach((neighbors, i) => {
                    if (!Array.isArray(neighbors) || i >= positions.length) return;
                    neighbors.forEach(v => {
                        const j = Number(v);
                        if (Number.isFinite(j) && j >= 0 && j < positions.length && j !== i) {
                            adjacency[i].push(j);
                        }
                    });
                });
            }

            if (Array.isArray(raw.edges)) {
                raw.edges.forEach(edge => {
                    if (!Array.isArray(edge) || edge.length < 2) return;
                    const a = Number(edge[0]);
                    const b = Number(edge[1]);
                    if (Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 && a < positions.length && b < positions.length && a !== b) {
                        adjacency[a].push(b);
                        adjacency[b].push(a);
                    }
                });
            }

            const multiplicity = raw.multiplicity && typeof raw.multiplicity === 'object' ? { ...raw.multiplicity } : {};
            const attributes = raw.attributes && typeof raw.attributes === 'object'
                ? JSON.parse(JSON.stringify(raw.attributes))
                : null;
            for (let i = 0; i < adjacency.length; i++) {
                adjacency[i] = Array.from(new Set(adjacency[i]));
                adjacency[i].forEach(j => {
                    if (!adjacency[j]) adjacency[j] = [];
                    if (!adjacency[j].includes(i)) adjacency[j].push(i);
                    multiplicity[pairKey(i, j)] = multiplicity[pairKey(i, j)] || 1;
                });
            }
            return { positions, adjacency, multiplicity, attributes };
        }


        function hashStringToSeed(value) {
            let hash = 2166136261;
            const text = String(value ?? '');
            for (let i = 0; i < text.length; i++) {
                hash ^= text.charCodeAt(i);
                hash = Math.imul(hash, 16777619);
            }
            return Math.max(1, hash >>> 0);
        }

        function seededRandomFor(contextKey) {
            return createSeededRandom(hashStringToSeed(`${normalizeSeed(topologySeedInput.value)}-${contextKey}`));
        }

        function normalizeAttributeKey(name) {
            return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        }

        function parseAttributeNumber(value, fallback = 0) {
            const parsed = Number(value);
            return Number.isFinite(parsed) ? parsed : fallback;
        }

        function clamp01(value) {
            return Math.max(0, Math.min(1, value));
        }

        // ---- User-defined virtual-link derivation rules (see plan: option-2-attribute-linked-wilkinson.md) ----
        // A custom virtual-link attribute may carry `def.derivation`, describing how to compose it from a physical
        // link / machine attribute over the realizing path. Built-ins (the 5 structural vlink attrs) do NOT use
        // this — they stay on the name-pattern path in deriveLevelLayerAttributes.
        const DERIVATION_PRESET_RULES = {
            bottleneck:  { sourceKind: 'link', op: 'min',     perHop: 'none',       final: 'none' },
            additive:    { sourceKind: 'link', op: 'sum',     perHop: 'none',       final: 'none' },
            best:        { sourceKind: 'link', op: 'max',     perHop: 'none',       final: 'none' },
            average:     { sourceKind: 'link', op: 'mean',    perHop: 'none',       final: 'none' },
            reliability: { sourceKind: 'link', op: 'product', perHop: 'complement', final: 'none', machineSource: 'machine-reliability', machineSet: 'relay' },
            loss:        { sourceKind: 'link', op: 'product', perHop: 'complement', final: 'complement' }
        };
        // Resolve a definition's derivation into a concrete rule (preset fills defaults; explicit fields win).
        function resolveDerivationRule(def) {
            const d = def && def.derivation;
            if (!d || typeof d !== 'object') return null;
            const base = (d.preset && d.preset !== 'custom' && DERIVATION_PRESET_RULES[d.preset]) ? DERIVATION_PRESET_RULES[d.preset] : {};
            const clean = {};
            Object.keys(d).forEach(k => { if (d[k] !== undefined && d[k] !== null && d[k] !== '') clean[k] = d[k]; });
            const r = Object.assign({ sourceKind: 'link', perHop: 'none', op: 'min', final: 'none', machineSet: 'relay' }, base, clean);
            return r.source ? r : null;   // a rule needs a source attribute to mean anything
        }

        // ===== Machine→Process attribute CONSTRAINTS (configurable machine-budget) =====
        // A process (higherPlaneNode) attribute may carry `def.constraint` describing how it is bounded by a host
        // MACHINE (physicalNode) attribute — generalizing the hardcoded compute/buffer budget. v1 supports one type:
        // 'aggregate-capacity' = Σ(processAttr over the machine's processes, optionally role/level filtered)
        //   ≤ machineAttr × (1 − headroom). Built-in compute/buffer carry this read-only (see ensureBuiltinConstraints
        // in ui-storage.js). Shape: { type, machineAttr, aggregate:'sum', comparison:'lte', headroom, filter,
        //   enforcement:'warn'|'block', autoAllocate }.
        // minAllocation: auto-allocate floor per included process (null = built-in default — 1 core / a small buffer).
        // leftOutMin: value assigned to role/level-excluded ("left-out") processes (null/0 = the old behaviour, 0).
        const CONSTRAINT_DEFAULTS = { type: 'aggregate-capacity', aggregate: 'sum', comparison: 'lte', headroom: 0, filter: null, enforcement: 'warn', autoAllocate: false, minAllocation: null, leftOutMin: null };
        function resolveConstraintRule(def) {
            const c = def && def.constraint;
            if (!c || typeof c !== 'object') return null;
            const clean = {};
            Object.keys(c).forEach(k => { if (c[k] !== undefined && c[k] !== null && c[k] !== '') clean[k] = c[k]; });
            const r = Object.assign({}, CONSTRAINT_DEFAULTS, clean);
            return r.machineAttr ? r : null;   // a constraint needs a host machine attribute to mean anything
        }
        function attributeIsNumericType(def) {
            const t = String((def && def.type) || '').toLowerCase();
            return t === 'number' || t === 'percentage' || t === 'probability';
        }
        // The active machine→process constraints to enforce: process attrs with a RESOLVABLE aggregate-capacity
        // constraint whose host machine attribute still exists and both ends are numeric. Returns
        // [{ processDef, machineDef, rule }]. (A constraint whose machineAttr was deleted is "unresolved" → skipped.)
        function activeProcessConstraints() {
            if (typeof getAttributeDefinitions !== 'function') return [];
            const defs = getAttributeDefinitions() || [];
            const byId = new Map(defs.map(d => [d && d.id, d]));
            const out = [];
            defs.forEach(def => {
                if (!def || (def.scope || '') !== 'higherPlaneNode') return;
                const rule = resolveConstraintRule(def);
                if (!rule || rule.type !== 'aggregate-capacity') return;
                const machineDef = byId.get(rule.machineAttr);
                if (!machineDef) return;                                  // host machine attr deleted → unresolved
                if (!attributeIsNumericType(def) || !attributeIsNumericType(machineDef)) return;
                out.push({ processDef: def, machineDef, rule });
            });
            return out;
        }
        function derivationAggregate(op, vals) {
            if (!vals.length) return null;
            switch (op) {
                case 'min': return Math.min.apply(null, vals);
                case 'max': return Math.max.apply(null, vals);
                case 'sum': return vals.reduce((a, b) => a + b, 0);
                case 'mean': return vals.reduce((a, b) => a + b, 0) / vals.length;
                case 'product': return vals.reduce((a, b) => a * b, 1);
                default: return null;
            }
        }
        // ctx = { cables:[attrMap...], relayMachines:[attrMap...], allMachines:[attrMap...] }
        // Returns the composed number, or null when there is no usable source value (caller → default → NaN).
        function evaluateDerivationRule(rule, ctx) {
            if (!rule || !rule.source || !ctx) return null;
            const machines = (rule.machineSet === 'all') ? (ctx.allMachines || []) : (ctx.relayMachines || []);
            const readVal = (m, id) => { const rec = m && m[id]; const v = rec ? Number(rec.value) : NaN; return Number.isFinite(v) ? v : NaN; };
            const primary = (rule.sourceKind === 'machine')
                ? machines.map(m => readVal(m, rule.source))
                : (ctx.cables || []).map(c => readVal(c, rule.source));
            let vals = primary.filter(Number.isFinite);
            if (rule.perHop === 'complement') vals = vals.map(v => 1 - clamp01(v));
            // Optional secondary machine fold (link-primary only): machine values folded in as extra hops (no perHop).
            if (rule.sourceKind === 'link' && rule.machineSource) {
                const mvals = machines.map(m => readVal(m, rule.machineSource)).filter(Number.isFinite);
                vals = vals.concat(mvals);
            }
            if (!vals.length) return null;
            let result = derivationAggregate(rule.op || 'min', vals);
            if (rule.final === 'complement' && Number.isFinite(result)) result = 1 - clamp01(result);
            return Number.isFinite(result) ? result : null;
        }

        function formatAttributeNumber(value) {
            if (!Number.isFinite(value)) return value;
            if (Math.abs(value) > 0 && Math.abs(value) < 0.0001) return Number(value.toExponential(3));
            return Number(value.toFixed(6));
        }

        // Round a stored value by its attribute TYPE: probabilities (reliability, loss rate, undetected-error)
        // keep FULL precision; cores/compute become integers (>=1); all other numbers are limited to 2 decimals.
        function roundAttributeValueTyped(value, def) {
            const num = Number(value);
            if (!Number.isFinite(num)) return value;
            const type = String((def && def.type) || '').toLowerCase();
            if (type.includes('probability')) return formatAttributeNumber(num);   // full precision
            if (type.includes('percentage')) return Number(num.toFixed(2));        // 0–100, 2 dp
            if (type.includes('number')) {
                const unit = String((def && def.unit) || '').toLowerCase();
                const name = String((def && def.name) || '').toLowerCase();
                if (unit.includes('core') || name.includes('core') || name.includes('compute')) return Math.max(1, Math.round(num));
                return Number(num.toFixed(2));
            }
            return value;
        }

        // Whether a Number attribute represents integer cores (compute). Shared by validation + rounding.
        function attributeIsCoreCount(def) {
            const unit = String((def && def.unit) || '').toLowerCase();
            const name = String((def && def.name) || '').toLowerCase();
            return unit.includes('core') || name.includes('core') || name.includes('compute');
        }
        // ⭐ Single source of truth for value validation by attribute TYPE (used by every entry point: attribute
        // add/edit, app-requirements, single-object Edit, profiles, Link-SLA thresholds, Bulk Edit). Returns
        // { ok, message, normalized }. Does NOT change storage/QoS semantics — probabilities stay 0–1 internally;
        // a '%' unit is display-only EXCEPT on a Number attribute whose unit is literally %/percent (then 0–100).
        function validateAttributeValue(rawValue, def) {
            const type = String((def && def.type) || 'text').toLowerCase();
            const unit = String((def && def.unit) || '');
            const unitLc = unit.toLowerCase();
            const v = (rawValue === undefined || rawValue === null) ? '' : String(rawValue).trim();
            if (v === '') return { ok: false, message: 'Enter a value.' };

            if (type.includes('boolean')) {
                const lc = v.toLowerCase();
                if (lc === 'true' || lc === 'false') return { ok: true, normalized: lc };
                return { ok: false, message: 'Use true or false.' };
            }
            if (type.includes('enum')) {
                const opts = unit.split('|').map(x => x.trim()).filter(Boolean);
                if (opts.length === 0) return { ok: true, normalized: v };   // malformed enum (no options) → accept
                const match = opts.find(o => o.toLowerCase() === v.toLowerCase());
                if (match) return { ok: true, normalized: match };
                return { ok: false, message: `Choose one of: ${opts.join(', ')}.` };
            }
            if (type.includes('probability')) {
                const n = Number(v);
                if (!Number.isFinite(n)) return { ok: false, message: 'Enter a number.' };
                if (n < 0 || n > 1) return { ok: false, message: 'Probability must be between 0 and 1.' };
                return { ok: true, normalized: roundAttributeValueTyped(n, def) };
            }
            if (type.includes('percentage')) {
                const n = Number(v);
                if (!Number.isFinite(n)) return { ok: false, message: 'Enter a number.' };
                if (n < 0 || n > 100) return { ok: false, message: 'Percentage must be between 0 and 100.' };
                return { ok: true, normalized: roundAttributeValueTyped(n, def) };
            }
            if (type.includes('number')) {
                const n = Number(v);
                if (!Number.isFinite(n)) return { ok: false, message: 'Enter a number.' };
                if (/%|percent/.test(unitLc) && (n < 0 || n > 100)) return { ok: false, message: 'Percentage must be between 0 and 100.' };
                if (attributeIsCoreCount(def) && (!Number.isInteger(n) || n < 1)) return { ok: false, message: 'Must be a whole number ≥ 1.' };
                return { ok: true, normalized: roundAttributeValueTyped(n, def) };
            }
            // text (and any other type) — any non-empty string is valid.
            return { ok: true, normalized: v };
        }

        function enumOptions(definition) {
            const source = definition.unit || definition.defaultValue || 'low|medium|high';
            return String(source)
                .split('|')
                .map(x => x.trim())
                .filter(Boolean);
        }

        function defaultValueForAttribute(definition) {
            const type = definition.type || 'text';
            const defaultRaw = definition.defaultValue ?? '';

            if (type === 'number') {
                const unit = String(definition.unit || '').toLowerCase();
                const name = String(definition.name || '').toLowerCase();
                const fallback = (unit.includes('core') || name.includes('core') || name.includes('compute')) ? 4 : 100;
                const value = parseAttributeNumber(defaultRaw, fallback);
                if (unit.includes('core') || name.includes('core') || name.includes('compute')) {
                    return Math.max(1, Math.round(value));
                }
                return formatAttributeNumber(value);
            }

            if (type === 'probability') {
                return formatAttributeNumber(clamp01(parseAttributeNumber(defaultRaw, 0.999)));
            }

            if (type === 'percentage') {
                const n = parseAttributeNumber(defaultRaw, 50);
                return Number(Math.max(0, Math.min(100, n)).toFixed(2));
            }

            if (type === 'enum') {
                const options = enumOptions(definition);
                return defaultRaw || options[0] || 'medium';
            }

            if (type === 'boolean') {
                if (String(defaultRaw).toLowerCase() === 'false') return false;
                if (String(defaultRaw).toLowerCase() === 'true') return true;
                return false;
            }

            return defaultRaw || '';
        }

        function unassignedValueForAttribute(definition) {
            return 'NaN';
        }

        function isUnassignedAttributeValue(value) {
            if (value === null || value === undefined || value === '') return true;
            if (typeof value === 'string' && value.trim().toLowerCase() === 'nan') return true;
            return Number.isNaN(value);
        }

        function makeUnassignedAttributesForScope(scope, derived = false) {
            const attributes = {};
            getAttributeDefinitions()
                .filter(def => def.scope === scope)
                .forEach(def => {
                    const value = unassignedValueForAttribute(def);
                    const record = makeAttributeRecord(def, value, derived);
                    record.unassigned = true;
                    attributes[def.id] = record;
                });
            return attributes;
        }

        function initialValueForAttribute(definition, contextKey) {
            // Attribute assignment is always on (the Randomize toggle was removed) — seed-based random values.
            return randomValueForAttribute(definition, contextKey);
        }

        function randomValueForAttribute(definition, contextKey) {
            const random = seededRandomFor(`${contextKey}-${definition.id || definition.name}`);
            const r = random();
            const type = definition.type || 'text';
            const defaultRaw = definition.defaultValue ?? '';

            if (type === 'number') {
                const base = parseAttributeNumber(defaultRaw, 100);
                const value = base === 0 ? r * 100 : base * (0.5 + r);
                const unit = String(definition.unit || '').toLowerCase();
                const name = String(definition.name || '').toLowerCase();
                if (unit.includes('core') || name.includes('core') || name.includes('compute')) {
                    return Math.max(1, Math.round(value));
                }
                return Number(value.toFixed(2));   // plain numbers: 2 decimals
            }

            if (type === 'probability') {
                const base = clamp01(parseAttributeNumber(defaultRaw, 0.001));
                let value;
                if (base <= 0.01) value = clamp01(base * (0.5 + 1.5 * r));
                else if (base >= 0.9) value = clamp01(0.9 + 0.099 * r);
                else value = clamp01(base * (0.75 + 0.5 * r));
                return formatAttributeNumber(value);
            }

            if (type === 'percentage') {
                const base = Math.max(0, Math.min(100, parseAttributeNumber(defaultRaw, 50)));
                const value = Math.max(0, Math.min(100, base === 0 ? r * 100 : base * (0.5 + r)));
                return Number(value.toFixed(2));
            }

            if (type === 'enum') {
                const options = enumOptions(definition);
                return options[Math.floor(r * options.length)] || defaultRaw || 'medium';
            }

            if (type === 'boolean') {
                return r >= 0.5;
            }

            return defaultRaw || `${definition.name || 'value'}-${Math.floor(r * 1000)}`;
        }

        function makeAttributeRecord(definition, value, derived = false) {
            return {
                id: definition.id,
                name: definition.name,
                scope: definition.scope,
                type: definition.type,
                unit: definition.unit || '',
                value,
                derived,
                unassigned: isUnassignedAttributeValue(value)
            };
        }

        function assignRandomAttributesForScope(scope, contextKey) {
            const attributes = {};
            getAttributeDefinitions()
                .filter(def => def.scope === scope)
                .forEach(def => {
                    attributes[def.id] = makeAttributeRecord(def, initialValueForAttribute(def, contextKey), false);
                });
            return attributes;
        }

        // Backfill any newly-added scope attributes that an EXISTING record is missing (preserve existing values).
        // Lets a machine/link attribute added after the topology was built get a value on already-assigned objects
        // (e.g. a custom machine capacity like GPU) instead of staying absent → reading 0 in the budget.
        function backfillMissingScopeAttrs(record, scope, contextKey) {
            if (!record) return false;
            let changed = false;
            getAttributeDefinitions()
                .filter(def => def.scope === scope)
                .forEach(def => {
                    if (!record[def.id]) { record[def.id] = makeAttributeRecord(def, initialValueForAttribute(def, contextKey), false); changed = true; }
                });
            return changed;
        }

        function findAttributeByName(attributeSet, patterns) {
            if (!attributeSet) return null;
            const normalizedPatterns = patterns.map(normalizeAttributeKey);
            return Object.values(attributeSet).find(attr => {
                const name = normalizeAttributeKey(attr.name);
                return normalizedPatterns.some(pattern => name.includes(pattern));
            }) || null;
        }

        function findNumericAttribute(attributeSet, patterns, fallback = null) {
            const attr = findAttributeByName(attributeSet, patterns);
            if (!attr) return fallback;
            const parsed = Number(attr.value);
            return Number.isFinite(parsed) ? parsed : fallback;
        }

        function findSecurityLevel(attributeSet, fallback = 'medium') {
            const attr = findAttributeByName(attributeSet, ['security']);
            return attr && attr.value !== undefined && !isUnassignedAttributeValue(attr.value) ? String(attr.value).toLowerCase() : fallback;
        }

        function securityRank(level) {
            const normalized = String(level || '').toLowerCase();
            if (normalized.includes('high')) return 3;
            if (normalized.includes('medium')) return 2;
            if (normalized.includes('low')) return 1;
            return 2;
        }

        function securityFromRank(rank) {
            if (rank <= 1) return 'low';
            if (rank === 2) return 'medium';
            return 'high';
        }

        // Recursive Level Model (Pre-Phase-C). A level-independent lineage hierarchy of
        // processes / bridges / layers. "level"/band is a DERIVED render attribute, never identity.
        // Stored inside baseTopology.attributes so it auto-persists via serializeBaseTopology /
        // hydrateTopology (deep-clone of the whole attributes tree). Sets are persisted as arrays
        // (e.g. coveredScopes) because JSON cannot serialize Set. See docs/developer/STATE_AND_PERSISTENCE.md.
        function createEmptyLevelModel() {
            return {
                schema: 'rina-level-model-v1',
                nextId: 1,          // monotonic id source for processes/layers/bridges
                processes: {},      // id -> { id, machineId, role, layerId, coveredScopes:[scopeId], lowerProcessIds:[id], marks:{exposed,appMarked,bridgeGroupId} }
                layers: {},         // id -> { id, endA, endB, coveredScopes:[scopeId], realization:{type:'physical'|'lift'|'bridge', ...} }
                bridges: {},         // id -> { id, machineId, memberProcessIds:[id], producedLayerIds:[id] }
                levelMarks: {},     // bandIndex -> snapshot of per-level user marks (bridge groups, app marks)
                bandSnapshots: {},  // bandIndex -> deep copy of the editable state of that band (T9: re-edit older level)
                topBand: 0,         // highest generated band (0 = physical only)
                closed: false       // recursion closed?
            };
        }

        function makeEmptyAttributeData() {
            return {
                schema: 'rina-assigned-attributes-v1',
                attributeDefinitions: getAttributeDefinitions(),
                physicalNodes: {},
                physicalLinks: {},
                higherPlaneNodes: {},
                virtualLinks: {},
                applicationLevel: {},
                levelModel: createEmptyLevelModel(),
                generatedAt: new Date().toISOString()
            };
        }

        function ensureBaseAttributes(force = false) {
            if (!baseTopology) return;
            if (force || !baseTopology.attributes) baseTopology.attributes = makeEmptyAttributeData();

            const attributeData = baseTopology.attributes;
            if (!attributeData.physicalNodes) attributeData.physicalNodes = {};
            if (!attributeData.physicalLinks) attributeData.physicalLinks = {};
            if (!attributeData.higherPlaneNodes) attributeData.higherPlaneNodes = {};
            if (!attributeData.higherPlaneNodeExplanations) attributeData.higherPlaneNodeExplanations = {};
            if (!attributeData.virtualLinks) attributeData.virtualLinks = {};
            if (!attributeData.virtualLinkExplanations) attributeData.virtualLinkExplanations = {};
            if (!attributeData.applicationLevel) attributeData.applicationLevel = {};
            if (!attributeData.levelModel) attributeData.levelModel = createEmptyLevelModel();
            attributeData.attributeDefinitions = getAttributeDefinitions();

            baseTopology.positions.forEach((_, nodeId) => {
                if (force || !attributeData.physicalNodes[nodeId]) {
                    attributeData.physicalNodes[nodeId] = assignRandomAttributesForScope('physicalNode', `physical-node-${nodeId}`);
                } else {
                    backfillMissingScopeAttrs(attributeData.physicalNodes[nodeId], 'physicalNode', `physical-node-${nodeId}`);
                }
            });

            const existingNodeIds = new Set(baseTopology.positions.map((_, i) => String(i)));
            Object.keys(attributeData.physicalNodes).forEach(id => {
                if (!existingNodeIds.has(String(id))) delete attributeData.physicalNodes[id];
            });

            const validLinkKeys = new Set();
            const mult = baseTopology.multiplicity || {};
            (baseTopology.adjacency || []).forEach((neighbors, i) => {
                (neighbors || []).forEach(j => {
                    if (i < j) {
                        const key = pairKey(i, j);
                        // Each PARALLEL cable (lane) gets its OWN attribute record so they can be edited
                        // independently. Lane 0 keeps the plain pairKey (back-compat / representative); lanes
                        // 1..m-1 are keyed `pairKey#lane`.
                        const m = Math.max(1, mult[key] || 1);
                        for (let lane = 0; lane < m; lane++) {
                            const lk = physicalLaneAttrKey(key, lane);
                            validLinkKeys.add(lk);
                            if (force || !attributeData.physicalLinks[lk]) {
                                attributeData.physicalLinks[lk] = assignRandomAttributesForScope('physicalLink', `physical-link-${lk}`);
                            } else {
                                backfillMissingScopeAttrs(attributeData.physicalLinks[lk], 'physicalLink', `physical-link-${lk}`);
                            }
                        }
                    }
                });
            });

            Object.keys(attributeData.physicalLinks).forEach(key => {
                if (!validLinkKeys.has(key)) delete attributeData.physicalLinks[key];
            });
        }


        function getMachineResource(machineId, patterns, fallback) {
            const attrs = baseTopology && baseTopology.attributes && baseTopology.attributes.physicalNodes
                ? baseTopology.attributes.physicalNodes[machineId]
                : null;
            return findNumericAttribute(attrs, patterns, fallback);
        }

        function makeProcessAttributesFor(machineId, planeNumber, role, totalProcessWeight = 1, roleWeight = 1) {
            const definitions = getAttributeDefinitions().filter(def => def.scope === 'higherPlaneNode');
            const machineAttrs = baseTopology && baseTopology.attributes && baseTopology.attributes.physicalNodes
                ? baseTopology.attributes.physicalNodes[machineId]
                : null;

            // Reliability is inherited from the host machine. Compute/buffer are seeded with a
            // fixed baseline (the attribute default) so each machine retains free capacity to
            // allot manually; they are NOT proportionally split from the machine total.
            const reliability = findNumericAttribute(machineAttrs, ['machine reliability', 'reliability'], 0.999);

            const attrs = {};
            definitions.forEach(def => {
                const key = normalizeAttributeKey(def.name);
                let value;
                if (key.includes('role') || def.id === 'process-role') {
                    value = role;
                } else if (key.includes('plane') || key === 'level' || def.id === 'process-plane') {
                    // The band/level attribute (renamed "Plane" → "Level"); detect by id so the rename is safe.
                    value = planeNumber;
                } else if (key.includes('allocated') && (key.includes('compute') || key.includes('buffer') || key.includes('storage'))) {
                    const baseline = Number(def.defaultValue);
                    value = Number.isFinite(baseline) ? baseline : initialValueForAttribute(def, `process-${planeNumber}-${role}-${machineId}`);
                } else if (key.includes('inherited') && key.includes('reliability')) {
                    value = formatAttributeNumber(reliability);
                } else {
                    value = initialValueForAttribute(def, `process-${planeNumber}-${role}-${machineId}`);
                }
                attrs[def.id] = makeAttributeRecord(def, value, true);
            });

            return attrs;
        }

        // Capacity-budget accounting for a machine: Total (from physical node), Allotted
        // (sum of its processes' allocations across all planes), and Free (Total - Allotted).
        function computeMachineBudget(machineId) {
            const data = baseTopology && baseTopology.attributes ? baseTopology.attributes : null;
            const machineAttrs = data && data.physicalNodes ? data.physicalNodes[machineId] : null;
            // Backfill any newly-added machine attribute (e.g. a custom capacity like GPU) onto this machine so its
            // capacity Total isn't read as 0 just because the attribute was added after the topology was assigned.
            if (machineAttrs && typeof backfillMissingScopeAttrs === 'function') backfillMissingScopeAttrs(machineAttrs, 'physicalNode', `physical-node-${machineId}`);
            const totalCompute = findNumericAttribute(machineAttrs, ['total compute', 'compute capacity'], 0);
            const totalBuffer = findNumericAttribute(machineAttrs, ['total buffer', 'storage', 'buffer'], 0);
            let allottedCompute = 0;
            let allottedBuffer = 0;
            const addRec = (rec) => {
                if (!rec) return;
                allottedCompute += findNumericAttribute(rec, ['allocated compute'], 0) || 0;
                allottedBuffer += findNumericAttribute(rec, ['allocated buffer', 'allocated storage'], 0) || 0;
            };
            // When the Recursive Level Model is engaged, ITS per-process allocations consume the machine budget
            // (each split process / bridge is an independent IPC process). Otherwise use the legacy per-plane records.
            const lm = (typeof getLevelModel === 'function') ? getLevelModel() : null;
            const levelActive = !!(lm && typeof levelModelEngaged === 'function' && levelModelEngaged());
            // Make sure every process carries the current process-scope attributes (incl. any newly-added custom
            // resource) so the capacity sums below are consistent with what the inspect/edit panels show.
            if (levelActive && typeof ensureLevelProcessAttributes === 'function') ensureLevelProcessAttributes(lm);
            if (levelActive) {
                Object.values(lm.processes || {}).forEach(p => { if (Number(p.machineId) === Number(machineId)) addRec(p.attributes); });
                Object.values(lm.bridges || {}).forEach(r => { if (Number(r.machineId) === Number(machineId)) addRec(r.attributes); });
            } else {
                const processes = data && data.processes ? data.processes : {};
                Object.keys(processes).forEach(plane => { addRec(processes[plane] ? processes[plane][machineId] : null); });
            }
            // ---- Generic per-constraint rows (configurable machine→process aggregate-capacity) ----
            // One row per active constraint: total = host machine attr value; used = Σ process attr over the
            // machine's consumers (role/level filtered); free = total − used. Built-in compute/buffer reproduce the
            // legacy fields above exactly (same records, same values). headroom is NOT applied to the displayed free
            // (it only affects the auto-allocator). The legacy compute/buffer fields are kept for back-compat readers.
            const recVal = (attrs, def) => {
                if (!attrs || !def) return 0;
                const r = attrs[def.id];
                if (r && Number.isFinite(Number(r.value))) return Number(r.value);
                const v = findNumericAttribute(attrs, [normalizeAttributeKey(def.name)], null);
                return Number.isFinite(v) ? v : 0;
            };
            const consumers = [];
            // A consumer's role for the constraint role-filter = its Process Role enum value (In-/E-gress incl.
            // strays = 'endpoint' · 'application' · 'bridging'), read from the object's own process-role record so it
            // matches the builder's role options. (The structural p.role uses a different vocabulary.)
            const roleOf = (attrs, fb) => { const r = attrs && attrs['process-role']; return (r && r.value != null) ? String(r.value) : fb; };
            if (levelActive) {
                Object.values(lm.processes || {}).forEach(p => {
                    if (Number(p.machineId) !== Number(machineId)) return;
                    // A bridge-member process is subsumed by its bridge (which holds the combined allocation), so it
                    // must NOT be counted separately — otherwise a custom resource double-counts members + bridge.
                    // (Built-in compute/buffer set members to 0, so excluding them keeps those sums identical.)
                    if (p.role === 'bridge-member' || (p.marks && p.marks.bridgeGroupId)) return;
                    consumers.push({ attrs: p.attributes, role: roleOf(p.attributes, p.role), band: p.band });
                });
                Object.values(lm.bridges || {}).forEach(r => { if (Number(r.machineId) === Number(machineId)) consumers.push({ attrs: r.attributes, role: roleOf(r.attributes, 'bridging'), band: r.band }); });
            } else {
                const processes = data && data.processes ? data.processes : {};
                Object.keys(processes).forEach(plane => { const rec = processes[plane] ? processes[plane][machineId] : null; if (rec) consumers.push({ attrs: rec, role: null, band: Number(plane) }); });
            }
            const rows = (typeof activeProcessConstraints === 'function' ? activeProcessConstraints() : []).map(({ processDef, machineDef, rule }) => {
                const total = recVal(machineAttrs, machineDef);
                let used = 0;
                consumers.forEach(c => {
                    const f = rule.filter;
                    if (f) {
                        if (Array.isArray(f.roles) && f.roles.length && !f.roles.includes(c.role)) return;
                        if (Array.isArray(f.levels) && f.levels.length && !f.levels.includes(c.band)) return;
                    }
                    used += recVal(c.attrs, processDef) || 0;
                });
                const free = total - used;
                return {
                    processAttrId: processDef.id, machineAttrId: machineDef.id, machineName: machineDef.name,
                    unit: machineDef.unit || '', total, used, free, over: free < -1e-9,
                    enforcement: rule.enforcement || 'warn', headroom: rule.headroom || 0
                };
            });
            return {
                totalCompute,
                totalBuffer,
                allottedCompute,
                allottedBuffer,
                freeCompute: totalCompute - allottedCompute,
                freeBuffer: totalBuffer - allottedBuffer,
                rows
            };
        }

        function processRoleWeight(role) {
            if (role === 'bridging') return 1.2;
            if (role === 'application') return 0.9;
            return 1;
        }

        function allocateAllProcessAttributes(processRegistry) {
            if (!baseTopology || !baseTopology.attributes || !processRegistry) return;
            const totals = {};

            Object.entries(processRegistry).forEach(([plane, entries]) => {
                Object.entries(entries || {}).forEach(([machineId, meta]) => {
                    const id = String(machineId);
                    const w = processRoleWeight(meta.role);
                    if (!totals[id]) totals[id] = 0;
                    totals[id] += w;
                });
            });

            const previous = baseTopology.attributes.processes || {};
            const processAttrs = {};
            Object.entries(processRegistry).forEach(([plane, entries]) => {
                processAttrs[plane] = {};
                Object.entries(entries || {}).forEach(([machineId, meta]) => {
                    const id = String(machineId);
                    const role = meta.role || 'endpoint';
                    const fresh = makeProcessAttributesFor(Number(machineId), Number(plane), role, totals[id] || 1, processRoleWeight(role));
                    // Preserve manually-allotted capacity values across rebuilds (render/unbox/load).
                    const prev = previous[plane] ? previous[plane][id] : null;
                    if (prev) {
                        Object.values(fresh).forEach(attr => {
                            const name = normalizeAttributeKey(attr.name);
                            const isAllocation = name.includes('allocated') && (name.includes('compute') || name.includes('buffer') || name.includes('storage'));
                            if (isAllocation && prev[attr.id] && prev[attr.id].manual) {
                                attr.value = prev[attr.id].value;
                                attr.manual = true;
                                attr.derived = false;
                            }
                        });
                    }
                    processAttrs[plane][id] = fresh;
                });
            });

            baseTopology.attributes.processes = processAttrs;
        }

        function registerProcess(processRegistry, planeNumber, machineId, role) {
            if (!processRegistry[planeNumber]) processRegistry[planeNumber] = {};
            processRegistry[planeNumber][machineId] = { role };
        }


        function getLinkAttributeSet(linkAttributes, u, v) {
            return linkAttributes ? linkAttributes[pairKey(u, v)] : null;
        }

        // Per-lane attribute key for parallel physical links. Lane 0 keeps the plain pairKey (so single-cable
        // reads + legacy QoS, which use pairKey, see the representative cable); extra cables are `pairKey#lane`.
        function physicalLaneAttrKey(key, laneIndex) {
            return (laneIndex && Number(laneIndex) > 0) ? `${key}#${Number(laneIndex)}` : key;
        }

        function getPathMetrics(pathEdges, bridgeNodeIds, lowerNodeAttributes, lowerLinkAttributes) {
            let bandwidths = [];
            let latency = 0;
            let reliabilityProduct = 1;
            let survivalProductForLoss = 1;
            let survivalProductForError = 1;
            let weakestSecurityRank = 3;

            pathEdges.forEach(([u, v]) => {
                const attrs = getLinkAttributeSet(lowerLinkAttributes, u, v);
                if (!attrs) return;

                const bandwidth = findNumericAttribute(attrs, ['bandwidth', 'effective bandwidth'], null);
                if (bandwidth !== null) bandwidths.push(bandwidth);

                const linkLatency = findNumericAttribute(attrs, ['latency', 'end to end latency'], 0);
                latency += linkLatency || 0;

                const loss = findNumericAttribute(attrs, ['loss'], null);
                const reliability = findNumericAttribute(attrs, ['reliability'], loss !== null ? (1 - clamp01(loss)) : null);
                if (reliability !== null) reliabilityProduct *= clamp01(reliability);

                if (loss !== null) survivalProductForLoss *= (1 - clamp01(loss));

                const error = findNumericAttribute(attrs, ['undetected error', 'error probability'], null);
                if (error !== null) survivalProductForError *= (1 - clamp01(error));

                weakestSecurityRank = Math.min(weakestSecurityRank, securityRank(findSecurityLevel(attrs, 'medium')));
            });

            bridgeNodeIds.forEach(nodeId => {
                const attrs = lowerNodeAttributes ? lowerNodeAttributes[nodeId] : null;
                if (!attrs) return;

                const reliability = findNumericAttribute(attrs, ['inherited machine reliability', 'machine reliability', 'reliability'], null);
                if (reliability !== null) reliabilityProduct *= clamp01(reliability);
            });

            return {
                bandwidth: bandwidths.length ? Math.min(...bandwidths) : null,
                latency,
                reliability: reliabilityProduct,
                lossRate: 1 - survivalProductForLoss,
                errorProbability: 1 - survivalProductForError,
                security: securityFromRank(weakestSecurityRank)
            };
        }

        // Returns one entry per DISTINCT lower-plane route, each carrying a `weight` = how many
        // parallel realizations it represents (directCount, or a bridge route's product count).
        // We deliberately do NOT materialize `weight` identical copies — with combinatorial
        // multipath the counts compound and would blow up into millions of objects (stack
        // overflow on Math.min(...)). Aggregation below is weight-aware, giving identical results.
        function pathsFromBundleEndpoints(u, v, bundle) {
            const paths = [];

            if ((bundle.directCount || 0) > 0) {
                paths.push({ edges: [[u, v]], bridges: [], weight: bundle.directCount });
            }

            (bundle.bridgeContribs || []).forEach(item => {
                const route = Array.isArray(item.route) && item.route.length > 0
                    ? item.route.slice()
                    : (item.bridge !== null && item.bridge !== undefined ? [item.bridge] : []);
                const nodes = [u, ...route, v];
                const edges = [];
                for (let i = 0; i < nodes.length - 1; i++) {
                    edges.push([nodes[i], nodes[i + 1]]);
                }
                paths.push({ edges, bridges: route.slice(), weight: Math.max(1, item.count || 1) });
            });

            return paths;
        }

        function aggregateVirtualLinkAttributes(bundle, u, v, lowerNodeAttributes, lowerLinkAttributes, contextKey) {
            const definitions = getAttributeDefinitions().filter(def => def.scope === 'virtualLink');
            const paths = pathsFromBundleEndpoints(u, v, bundle);
            // Each metric entry carries its route's weight (= number of parallel realizations).
            const pathMetrics = paths.map(path => ({
                ...getPathMetrics(path.edges, path.bridges, lowerNodeAttributes, lowerLinkAttributes),
                weight: Math.max(1, path.weight || 1)
            }));

            const finite = (arr, pick) => arr.map(pick).filter(x => Number.isFinite(x));
            const bandwidthEntries = pathMetrics.filter(m => Number.isFinite(m.bandwidth));
            const latencies = finite(pathMetrics, m => m.latency);
            const reliabilityEntries = pathMetrics.filter(m => Number.isFinite(m.reliability));
            const losses = finite(pathMetrics, m => m.lossRate);
            const errors = finite(pathMetrics, m => m.errorProbability);
            const securityRanks = finite(pathMetrics, m => securityRank(m.security));

            const aggregated = {};
            definitions.forEach(def => {
                const key = normalizeAttributeKey(def.name);
                let value;

                if (key.includes('bandwidth')) {
                    // Parallel links add: weighted sum over distinct routes (weight identical copies).
                    value = bandwidthEntries.length ? formatAttributeNumber(bandwidthEntries.reduce((sum, m) => sum + m.bandwidth * m.weight, 0)) : randomValueForAttribute(def, contextKey);
                } else if (key.includes('latency')) {
                    value = latencies.length ? formatAttributeNumber(Math.min(...latencies)) : randomValueForAttribute(def, contextKey);
                } else if (key.includes('reliability')) {
                    // 1 - Π (1 - r_i)^weight_i  (parallel reliability combination).
                    value = reliabilityEntries.length
                        ? formatAttributeNumber(1 - reliabilityEntries.reduce((prod, m) => prod * Math.pow(1 - clamp01(m.reliability), m.weight), 1))
                        : randomValueForAttribute(def, contextKey);
                } else if (key.includes('loss')) {
                    value = losses.length ? formatAttributeNumber(Math.min(...losses)) : randomValueForAttribute(def, contextKey);
                } else if (key.includes('error')) {
                    value = errors.length ? formatAttributeNumber(Math.min(...errors)) : randomValueForAttribute(def, contextKey);
                } else if (key.includes('security')) {
                    value = securityRanks.length ? securityFromRank(Math.min(...securityRanks)) : randomValueForAttribute(def, contextKey);
                } else {
                    value = randomValueForAttribute(def, contextKey);
                }

                aggregated[def.id] = makeAttributeRecord(def, value, true);
            });

            return aggregated;
        }


        function describeAttributeValue(attrs, patterns, fallback = 'n/a') {
            const attr = findAttributeByName(attrs, patterns);
            if (!attr) return fallback;
            if (isUnassignedAttributeValue(attr.value)) return 'NaN';
            return formatAttributeValueForExplanation(attr);
        }

        function formatExplanationNumber(value) {
            const num = Number(value);
            if (!Number.isFinite(num)) return String(value);
            if (num !== 0 && Math.abs(num) < 0.000001) return num.toExponential(2);
            if (Math.abs(num) >= 1000) return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
            return Number(num.toFixed(6)).toString();
        }

        function formatExplanationPercent(value) {
            const num = Number(value);
            if (!Number.isFinite(num)) return String(value);
            const percent = num * 100;
            if (percent > 0 && percent < 0.01) return `${percent.toExponential(2)}%`;
            return `${Number(percent.toFixed(3)).toString()}%`;
        }

        function isProbabilityLikeExplanationAttribute(attr) {
            const type = String(attr && attr.type || '').toLowerCase();
            const unit = String(attr && attr.unit || '').toLowerCase();
            return type.includes('probability') || unit === '0-1' || unit === 'probability';
        }

        function formatAttributeValueForExplanation(attr) {
            if (!attr) return '';
            if (isUnassignedAttributeValue(attr.value)) return 'NaN';
            const name = normalizeAttributeKey(attr.name || attr.id);
            if (name === 'plane' || name.includes('plane number')) return planeDisplayLabel(Number(attr.value));
            if (isProbabilityLikeExplanationAttribute(attr)) {
                if (name.includes('error')) return formatExplanationNumber(attr.value);
                return formatExplanationPercent(attr.value);
            }
            const value = String(attr.type || '').toLowerCase().includes('number')
                ? formatExplanationNumber(attr.value)
                : String(attr.value);
            const showUnit = attr.unit &&
                !isProbabilityLikeExplanationAttribute(attr) &&
                !(name === 'plane' || name.includes('plane number'));
            return `${value}${showUnit ? ' ' + attr.unit : ''}`;
        }

        function describePathForAggregation(path, lowerNodeAttributes, lowerLinkAttributes) {
            const nodeSequence = [];
            if (path.edges.length > 0) {
                nodeSequence.push(path.edges[0][0]);
                path.edges.forEach(edge => nodeSequence.push(edge[1]));
            }

            const linkLines = path.edges.map(([u, v]) => {
                const attrs = getLinkAttributeSet(lowerLinkAttributes, u, v);
                const pieces = [];
                const bw = describeAttributeValue(attrs, ['bandwidth', 'effective bandwidth'], '');
                const lat = describeAttributeValue(attrs, ['latency'], '');
                const loss = describeAttributeValue(attrs, ['loss'], '');
                const err = describeAttributeValue(attrs, ['undetected error', 'error probability'], '');
                if (bw) pieces.push(`bandwidth ${bw}`);
                if (lat) pieces.push(`latency ${lat}`);
                if (loss) pieces.push(`loss ${loss}`);
                if (err) pieces.push(`error ${err}`);
                return `• Link ${u}–${v}: ${pieces.join(', ') || 'no matching attributes'}`;
            });

            const bridgeLines = (path.bridges || []).map(nodeId => {
                const attrs = lowerNodeAttributes ? lowerNodeAttributes[nodeId] : null;
                return `• Bridging process on machine ${nodeId}: inherited reliability ${describeAttributeValue(attrs, ['inherited machine reliability', 'machine reliability', 'reliability'])}`;
            });

            return {
                nodeSequence,
                text: [`Path: ${nodeSequence.join(' → ')}`, ...linkLines, ...bridgeLines].join('\n')
            };
        }

        function makeVirtualLinkExplanation(layer, key, bundle, lowerNodeAttributes, lowerLinkAttributes, aggregatedAttributes) {
            const [u, v] = key.split('_').map(Number);
            const sourcePlane = planeDisplayLabel(layer);
            const targetPlane = planeDisplayLabel(layer + 1);
            const paths = pathsFromBundleEndpoints(u, v, bundle);
            const totalRealizations = paths.reduce((sum, p) => sum + Math.max(1, p.weight || 1), 0);
            const pathTexts = paths.slice(0, 3).map(path => describePathForAggregation(path, lowerNodeAttributes, lowerLinkAttributes).text);

            const compactRules = Object.values(aggregatedAttributes || {}).map(attr => {
                const name = normalizeAttributeKey(attr.name);
                const value = formatAttributeValueForExplanation(attr);
                if (name.includes('bandwidth')) return `• ${attr.name}: bottleneck bandwidth of lower path(s) → ${value}`;
                if (name.includes('latency')) return `• ${attr.name}: sum of lower-plane link latencies → ${value}`;
                if (name.includes('reliability')) return `• ${attr.name}: lower-link reliability/loss + bridging-process inherited reliability → ${value}`;
                if (name.includes('loss')) return `• ${attr.name}: combined lower-plane loss behavior → ${value}`;
                if (name.includes('error')) return `• ${attr.name}: combined lower-plane undetected error probability → ${value}`;
                if (name.includes('path') && name.includes('count')) return `• ${attr.name}: number of lower-plane realizations → ${value}`;
                return `• ${attr.name}: derived for this virtual abstraction → ${value}`;
            });

            return [
                `${targetPlane} virtual link ${u}–${v}`,
                `Derived only from ${sourcePlane}.`,
                `Realized by ${totalRealizations || 1} lower-plane path(s)${paths.length !== totalRealizations ? ` across ${paths.length} distinct route(s)` : ''}.`,
                '',
                'Lower-plane realization:',
                pathTexts.join('\n\n'),
                '',
                'Aggregation:',
                compactRules.join('\n')
            ].join('\n');
        }

        function makePhysicalExplanation(kind, idLabel) {
            const isLink = /link/i.test(kind);
            if (isLink) {
                return [
                    `Physical link ${idLabel} is a Wire cable — the physical medium directly connecting these two machines.`,
                    `It is a base (leaf) object: every higher-level virtual link that routes over this hop derives its QoS from this cable (latency adds, bandwidth takes the min, reliability multiplies).`,
                    `Parallel cables on the same machine pair each have their own editable attributes (lane 0, lane 1, …).`,
                    `Its attributes are seeded deterministically from the topology seed and are editable in the Playground.`
                ].join('\n');
            }
            return [
                `Machine ${idLabel} is a physical node on the Wire — NOT a DIF/level. It hosts the IPC processes of every level above it.`,
                `Its Total Compute / Buffer is the capacity budget those processes (and any bridges) on this machine draw from; per-process allocations must fit within it.`,
                `Machine reliability is inherited by the processes it hosts and folds into the QoS of any virtual link whose route passes through it.`,
                `Its attributes are seeded deterministically from the topology seed and are editable in the Playground.`
            ].join('\n');
        }


        function deriveLayerAttributes(layer, nextEndpoints, bridges, pathBundles, lowerNodeAttributes, lowerLinkAttributes) {
            const nodeAttributes = {};
            const linkAttributes = {};
            const nodeExplanations = {};
            const linkExplanations = {};

            Array.from(nextEndpoints || []).forEach(nodeId => {
                nodeAttributes[nodeId] = {};
                nodeExplanations[nodeId] = `${planeDisplayLabel(layer + 1)} process ${nodeId} is an endpoint/member process running on machine ${nodeId}. Its compute and buffer are allocated from that machine's total resources.`;
            });

            Array.from(bridges || []).forEach(nodeId => {
                nodeAttributes[nodeId] = {};
                nodeExplanations[nodeId] = `${planeDisplayLabel(layer + 1)} bridging process ${nodeId} runs on machine ${nodeId}. It consumes a share of that machine's compute and buffer resources and helps realize one or more virtual links on this plane.`;
            });

            Object.entries(pathBundles || {}).forEach(([key, bundle]) => {
                const [u, v] = key.split('_').map(Number);
                const attrs = aggregateVirtualLinkAttributes(
                    bundle,
                    u,
                    v,
                    lowerNodeAttributes,
                    lowerLinkAttributes,
                    `layer-${layer}-virtual-link-${key}`
                );
                linkAttributes[key] = attrs;
                linkExplanations[key] = makeVirtualLinkExplanation(layer, key, bundle, lowerNodeAttributes, lowerLinkAttributes, attrs);
            });

            return { nodeAttributes, linkAttributes, nodeExplanations, linkExplanations };
        }

        function deriveApplicationLevelAttributes(appEndpointArray, adjacency, lowerLinkAttributes) {
            const virtualLinks = {};
            const explanations = {};
            for (let i = 0; i < appEndpointArray.length; i++) {
                for (let j = i + 1; j < appEndpointArray.length; j++) {
                    const u = appEndpointArray[i];
                    const v = appEndpointArray[j];
                    if (adjacency[u] && adjacency[u].includes(v)) {
                        const key = pairKey(u, v);
                        virtualLinks[key] = lowerLinkAttributes[key]
                            ? JSON.parse(JSON.stringify(lowerLinkAttributes[key]))
                            : assignRandomAttributesForScope('virtualLink', `application-level-link-${key}`);
                        explanations[key] = `Application Level link ${u}–${v} is the final service abstraction exposed to the application. Its attributes are copied from the highest recursive plane's virtual link ${u}–${v}; that lower virtual link already summarizes its own immediately lower plane. This preserves recursive abstraction instead of exposing every lower-plane bridge at the application level.`;
                    }
                }
            }

            return {
                virtualLinks,
                explanations,
                requirements: assignRandomAttributesForScope('applicationRequirement', 'application-level-requirements')
            };
        }


        function resetNetworkGroupOnly() {
            scene.remove(networkGroup);
            networkGroup = new THREE.Group();
            scene.add(networkGroup);
        }

        function rebuildPlane1FromBaseTopology(message = '') {
            if (!baseTopology) return;
            if (typeof clearAppCommObjects === 'function') clearAppCommObjects();
            if (typeof resetAppCommSelectionState === 'function') resetAppCommSelectionState();
            ensureBaseAttributes(false);
            resetNetworkGroupOnly();
            currentRenderState = createEmptyRenderState();
            recursiveOverlaysBuilt = false;
            if (typeof updateApplicationLevelButton === 'function') updateApplicationLevelButton();

            const colorInput = document.getElementById('colorPlane0');
            const plane1Color = colorInput ? colorInput.value : defaultColors[0];
            buildPlane1(baseTopology.positions, baseTopology.adjacency, plane1Color, currentRenderState, baseTopology.multiplicity);

            selectedAppEndpoints = new Set(Array.from(selectedAppEndpoints).filter(id => id >= 0 && id < baseTopology.positions.length));
            // Any topology edit dismisses a stale connectivity warning (it reappears only on the next failed build).
            const lpm = document.getElementById('lockPlaneMsg');
            if (lpm) lpm.style.display = 'none';
            setUnboxProgress(0);
            if (typeof refreshAppCommPanel === 'function') refreshAppCommPanel();
            // Redraw machine overlays on the freshly rebuilt Wire cubes if a Process view is active (T4).
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
            if (message) setStatus(message);
        }

        function getWorldPointFromPointer(event, y = 0) {
            pointerToSceneNDC(event, appSelectionPointer);
            appSelectionRaycaster.setFromCamera(appSelectionPointer, camera);
            playgroundGroundPlane.constant = -y;
            const point = new THREE.Vector3();
            return appSelectionRaycaster.ray.intersectPlane(playgroundGroundPlane, point) ? point : null;
        }

        function pickPlane1Cube(event) {
            if (!currentRenderState || !currentRenderState.plane1) return null;
            pointerToSceneNDC(event, appSelectionPointer);
            appSelectionRaycaster.setFromCamera(appSelectionPointer, camera);
            const hits = appSelectionRaycaster.intersectObjects(currentRenderState.plane1.cubes, false);
            return hits.length ? hits[0].object : null;
        }

        function hasLink(a, b) {
            return !!(baseTopology && baseTopology.adjacency[a] && baseTopology.adjacency[a].includes(b));
        }

        // Adding a link to a pair that already has one INCREMENTS its multiplicity (a parallel physical
        // cable), drawn as a separate arced lane by buildPlane1. Returns the new multiplicity (>=1) or 0 on no-op.
        function addPhysicalLink(a, b) {
            if (!baseTopology || a === b) return 0;
            const key = pairKey(a, b);
            if (hasLink(a, b)) {
                baseTopology.multiplicity[key] = (baseTopology.multiplicity[key] || 1) + 1;
            } else {
                baseTopology.adjacency[a].push(b);
                baseTopology.adjacency[b].push(a);
                baseTopology.multiplicity[key] = 1;
            }
            ensureBaseAttributes(false);
            return baseTopology.multiplicity[key];
        }

        // Removing DECREMENTS multiplicity (drops one parallel lane); only when it reaches 0 is the pair
        // removed from adjacency + attributes. Returns the remaining multiplicity, or -1 on no-op.
        function removePhysicalLink(a, b) {
            if (!baseTopology || a === b || !hasLink(a, b)) return -1;
            const key = pairKey(a, b);
            const m = baseTopology.multiplicity[key] || 1;
            const links = baseTopology.attributes && baseTopology.attributes.physicalLinks;
            if (m > 1) {
                // Drop the TOP lane's attribute record (lanes 0..m-2 keep their own values independently).
                if (links) delete links[physicalLaneAttrKey(key, m - 1)];
                baseTopology.multiplicity[key] = m - 1;
                return m - 1;
            }
            baseTopology.adjacency[a] = baseTopology.adjacency[a].filter(x => x !== b);
            baseTopology.adjacency[b] = baseTopology.adjacency[b].filter(x => x !== a);
            delete baseTopology.multiplicity[key];
            if (links) delete links[key];
            return 0;
        }

        // Pick the physical-link line (Wire lane) under the pointer — used by the Delete-Link tool, which now
        // removes the clicked link directly (no node-pair selection). Raycasts the registered plane-1 lines.
        function pickPhysicalLink(event) {
            if (!currentRenderState) return null;
            const links1 = (currentRenderState.linkVisuals && currentRenderState.linkVisuals[1]) || [];
            const objs = links1.map(it => it && it.object).filter(o => o && o.visible !== false && o.userData && o.userData.inspectType === 'physicalLink');
            if (!objs.length) return null;
            pointerToSceneNDC(event, appSelectionPointer);
            appSelectionRaycaster.setFromCamera(appSelectionPointer, camera);
            const prev = appSelectionRaycaster.params.Line ? appSelectionRaycaster.params.Line.threshold : undefined;
            if (appSelectionRaycaster.params.Line) appSelectionRaycaster.params.Line.threshold = 1.2; // lines are thin
            const hits = appSelectionRaycaster.intersectObjects(objs, false);
            if (appSelectionRaycaster.params.Line && prev !== undefined) appSelectionRaycaster.params.Line.threshold = prev;
            return hits.length ? hits[0].object : null;
        }

        function addNodeAt(point) {
            if (!baseTopology || !point) return;
            baseTopology.positions.push(new THREE.Vector3(point.x, 0, point.z));
            baseTopology.adjacency.push([]);
            ensureBaseAttributes(false);
            rebuildPlane1FromBaseTopology(`Added node <strong>${baseTopology.positions.length - 1}</strong>.`);
        }

        function deleteNode(nodeId) {
            if (!baseTopology || nodeId < 0 || nodeId >= baseTopology.positions.length) return;
            const oldCount = baseTopology.positions.length;
            const remap = new Map();
            let nextId = 0;
            for (let i = 0; i < oldCount; i++) {
                if (i !== nodeId) remap.set(i, nextId++);
            }
            const positions = [];
            for (let i = 0; i < oldCount; i++) {
                if (i !== nodeId) positions.push(baseTopology.positions[i].clone());
            }
            const adjacency = Array.from({ length: positions.length }, () => []);
            const multiplicity = {};
            for (let i = 0; i < oldCount; i++) {
                if (i === nodeId) continue;
                (baseTopology.adjacency[i] || []).forEach(j => {
                    if (j === nodeId || i > j) return;
                    const ni = remap.get(i);
                    const nj = remap.get(j);
                    if (ni === undefined || nj === undefined) return;
                    adjacency[ni].push(nj);
                    adjacency[nj].push(ni);
                    multiplicity[pairKey(ni, nj)] = baseTopology.multiplicity[pairKey(i, j)] || 1;
                });
            }
            selectedAppEndpoints = new Set(
                Array.from(selectedAppEndpoints)
                    .filter(id => id !== nodeId && remap.has(id))
                    .map(id => remap.get(id))
            );
            baseTopology = { positions, adjacency, multiplicity, attributes: null };
            ensureBaseAttributes(true);
            rebuildPlane1FromBaseTopology(`Deleted node <strong>${nodeId}</strong> and remapped node IDs.`);
        }

        // Clear the entire Wire so the user can build a new topology from scratch (Add Node / Add Link). Confirms
        // first when there is something to lose. Blocked while the physical plane is locked (the Wire is frozen
        // then — the modify tools are disabled too). buildPlane1/resetCameraView handle the empty (0-node) state
        // (just a bare grid), and the build guard (topologyConnectivityForBuild) prevents locking/initializing an
        // empty/under-connected topology.
        function clearTopology() {
            if (!baseTopology) return;
            if (typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked) {
                setStatus('Unlock the physical plane (Reset Physical Plane) before clearing the topology.', false);
                return;
            }
            const run = () => {
                // Leave any topology paint mode — there's nothing to add/delete on while we rebuild the empty Wire.
                if (typeof setPlaygroundMode === 'function' && playgroundMode && playgroundMode !== 'none' && playgroundMode !== 'move') setPlaygroundMode('none');
                selectedAppEndpoints = new Set();
                baseTopology = { positions: [], adjacency: [], multiplicity: {}, attributes: null };
                ensureBaseAttributes(true);
                rebuildPlane1FromBaseTopology('Topology cleared. Use <strong>Add Node</strong> / <strong>Add Link</strong> to build a new topology from scratch, then <strong>Lock Physical Plane</strong>.');
                if (typeof updateLevelModelControls === 'function') updateLevelModelControls();
            };
            if ((baseTopology.positions || []).length > 0 && typeof showConfirm === 'function') {
                showConfirm('Clear the topology?',
                    '⚠ This removes every node and link so you can build a new topology from scratch. This cannot be undone. Continue?',
                    run, 'Clear topology');
            } else {
                run();
            }
        }

        function setPlaygroundMode(mode) {
            playgroundMode = mode;
            clearLinkStartHighlight();
            document.querySelectorAll('.pg-tool').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.mode === mode);
            });
            if (playgroundPanel && typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
            const hints = {
                move: 'Move mode: drag a cube to reposition its Wire machine (works on the level model too).',
                addNode: 'Add Node mode: click empty ground on the Wire to add a machine.',
                addLink: 'Add Link mode: click node A, then node B to create a physical link (repeat a pair to add a parallel link).',
                deleteLink: 'Delete Link mode: click directly on a physical link to remove it (one parallel lane at a time).',
                deleteNode: 'Delete Node mode: click a cube to remove that machine.'
            };
            if (playgroundHint) playgroundHint.innerHTML = hints[mode] || '';
        }


        function setVizGroupCollapsed(group, collapsed) {
            if (!group) return;
            group.classList.toggle('viz-collapsed', collapsed);
            const header = group.querySelector('.viz-group-header');
            if (header) {
                header.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
                const titleEl = header.querySelector('.viz-group-title');
                const title = titleEl ? titleEl.textContent.trim().toLowerCase() : 'panel';
                header.title = (collapsed ? 'Expand ' : 'Collapse ') + title + ' panel';
            }
        }

        function updateUnboxPanelVisibility() {
            if (!animationPanel) return;
            setVizGroupCollapsed(animationPanel, unboxPanelCollapsed);
            // Unboxing is now ALWAYS visible (also in the Playground); Unboxing and Playground are mutually exclusive
            // — only one is expanded at a time (handled in toggleUnboxPanel / setPlaygroundOpen).
            animationPanel.classList.remove('playground-hidden');
            updateDetailsModeButtonLabel();
            // Details/Edit can target the Wire while the Playground is open (T3), so refresh both
            // buttons' enabled state whenever playground open/close changes.
            if (typeof updateEditAttributesButtonLabel === 'function') updateEditAttributesButtonLabel();
        }

        function toggleUnboxPanel() {
            unboxPanelCollapsed = !unboxPanelCollapsed;
            // Mutual exclusivity: EXPANDING Unboxing collapses the Playground (only one open at a time).
            // setPlaygroundOpen(false) runs its own updateUnboxPanelVisibility, so we don't double-call it here.
            if (!unboxPanelCollapsed && typeof playgroundOpen !== 'undefined' && playgroundOpen && typeof setPlaygroundOpen === 'function') {
                setPlaygroundOpen(false);
            } else {
                updateUnboxPanelVisibility();
            }
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
        }

        function clearLinkStartHighlight() {
            linkStartNode = null;
        }

        function refreshLinkStartHighlight() {
            if (linkStartNode === null || linkStartNode === undefined) return;
            if (!currentRenderState || !currentRenderState.plane1) return;
            const edge = currentRenderState.plane1.cubeEdgeLines[linkStartNode];
            const cube = currentRenderState.plane1.cubes[linkStartNode];
            if (edge) {
                edge.material.color.set('#ffd166');
                edge.material.opacity = 1;
                edge.scale.setScalar(1.45);
            }
            if (cube) cube.scale.setScalar(1.36);
        }

        function setPlaygroundOpen(open) {
            playgroundOpen = open;
            // Mutual exclusivity: OPENING the Playground collapses the Unboxing panel; CLOSING the Playground
            // re-opens Unboxing (only one open at a time). updateUnboxPanelVisibility() later applies it.
            if (typeof unboxPanelCollapsed !== 'undefined') unboxPanelCollapsed = !!open;
            // Closing the Playground disables "Dim Locked" (its button lives in the Playground).
            if (!open && typeof levelDimLockedMode !== 'undefined' && levelDimLockedMode && typeof setLevelDimLockedMode === 'function') {
                setLevelDimLockedMode(false);
            }
            const levelMode = (typeof recursiveLevelModel !== 'undefined' && recursiveLevelModel
                && typeof physicalPlaneLocked !== 'undefined' && physicalPlaneLocked);
            const levelClosed = levelMode && (typeof levelUnboxActive === 'function') && levelUnboxActive();
            if (levelMode) {
                if (typeof autoUnboxPlaying !== 'undefined') autoUnboxPlaying = false; // editing cancels autoplay
                if (open) {
                    // 1a: opening the Playground EXPANDS the bands back for editing.
                    currentUnboxProgress = 1;
                    if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.value = 100;
                    if (typeof animateLevelUnboxTo === 'function') animateLevelUnboxTo(1);
                } else if (levelClosed) {
                    // Closed architecture → closing the Playground COLLAPSES onto the Wire (ready to unbox).
                    currentUnboxProgress = 0;
                    if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.value = 0;
                    if (typeof animateLevelUnboxTo === 'function') animateLevelUnboxTo(0);
                } else {
                    // Locked but NOT closed → an open architecture can't be unboxed. Keep it expanded + tell the
                    // user to Close Recursion first (Unbox controls stay disabled via updateUnboxButtonLabel).
                    currentUnboxProgress = 1;
                    if (typeof unboxSlider !== 'undefined' && unboxSlider) unboxSlider.value = 100;
                    if (typeof levelUnboxProgress !== 'undefined') levelUnboxProgress = 1;
                    if (typeof renderLevelModelScene === 'function') renderLevelModelScene();
                    setStatus('This architecture isn\'t closed yet — open the Playground and click <strong>Close Recursion</strong> before unboxing. Application Level & SLA stay disabled until it\'s closed.', false);
                }
                if (typeof updateUnboxButtonLabel === 'function') updateUnboxButtonLabel();
                if (typeof updateAnimationUI === 'function') updateAnimationUI();
            } else if (open && baseTopology && (recursiveOverlaysBuilt || currentUnboxProgress > 0.001)) {
                rebuildPlane1FromBaseTopology('Returned to the editable Wire. You can now update topology, app endpoints, or bridge locks.');
            }
            // Playground is a collapsible viz-group now: open == expanded.
            if (playgroundPanel && typeof setVizGroupCollapsed === 'function') setVizGroupCollapsed(playgroundPanel, !open);
            updateUnboxPanelVisibility();
            if (typeof requestPanelAwareCameraFrame === 'function') requestPanelAwareCameraFrame(true);
            if (open) {
                setPlaygroundMode(playgroundMode && playgroundMode !== 'move' ? playgroundMode : 'none');
                setStatus('Playground is open. Edit the Wire, select app endpoints, and optionally choose bridges from the possible bridge list before Build & Unbox.');
            }
            // Machine overlays are available in the playground too (T4) — refresh them on open/close.
            if (typeof applyAttributeViewOverlay === 'function') applyAttributeViewOverlay();
            if (typeof updateSlicingPanelAvailability === 'function') updateSlicingPanelAvailability(); // slicing disabled in playground
            // Application Level: clearing its selection on a structural edit is now owned by the active-workspace
            // controller (setActiveWorkspace → applyWorkspace, with a confirm) — NOT silently here. setPlaygroundOpen
            // just refreshes the panel's availability (it disables/collapses while the Playground is open).
            if (typeof updateAppCommControls === 'function') updateAppCommControls();
            if (typeof refreshAppCommReadout === 'function') refreshAppCommReadout();
        }

        function handleNodePairTool(nodeId) {
            if (linkStartNode === null || linkStartNode === undefined) {
                linkStartNode = nodeId;
                refreshLinkStartHighlight();
                setStatus(`Selected node <strong>${nodeId}</strong>. It is highlighted now. Click the second node.`);
                return;
            }
            const a = linkStartNode;
            const b = nodeId;
            clearLinkStartHighlight();
            if (a === b) {
                setStatus('Choose two different nodes.', false);
                return;
            }
            if (playgroundMode === 'addLink') {
                const m = addPhysicalLink(a, b); // returns the (new) multiplicity; >1 means a parallel link was added
                if (m) {
                    const note = m > 1 ? ` (parallel link ${m})` : '';
                    rebuildPlane1FromBaseTopology(`Added physical link <strong>${a}—${b}</strong>${note}.`);
                } else setStatus('Could not add that link.', false);
            }
            // Delete Link is now click-on-link (handled in the pointerdown dispatcher), not node-pair selection.
        }


        function addProcessHitTarget(parentGroup, position, userData, radius = 0.82) {
            const hitMat = new THREE.MeshBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0,
                depthWrite: false
            });
            const hit = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 12), hitMat);
            hit.position.copy(position);
            hit.userData = { ...userData, inspectable: true, hitTarget: true };
            parentGroup.add(hit);
            return hit;
        }
