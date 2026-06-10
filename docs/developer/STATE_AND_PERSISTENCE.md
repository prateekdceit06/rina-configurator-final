# State & Persistence

> **What this covers:** the canonical in-memory state objects (`baseTopology`, the level model, `currentRenderState`,
> attribute definitions) with their real shapes; the clean serialize/snapshot seam; the export-v6 file format; and the
> full list of browser-storage keys. **Last verified: 2026-06-09.**
>
> See also: [ARCHITECTURE.md](ARCHITECTURE.md) · [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md)
> (how the level model is built) · [SUBSYSTEMS.md](SUBSYSTEMS.md) (attributes/derivation/export UI).

## Where state lives — and how to read it

All state is in the **shared global scope**, reachable **by bare name** — it is **not** on `window` (see
[ARCHITECTURE.md](ARCHITECTURE.md) → one-global-scope). So:

- In app code, you reference `baseTopology`, `currentRenderState`, etc. directly, or via accessors like
  `getLevelModel()`.
- In **tests / a headless probe**, the same names are referenceable inside `page.evaluate(() => …)`. But many objects
  carry **live Three.js references** (not JSON), so the reliable way to inspect *data* is the **JSON snapshot seam**
  below (or the Export read-back), not by walking the scene graph. See [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md).

## The canonical state objects

### 1. `baseTopology` — the root (`visual-state.js:135`)

The physical network plus everything derived from it. Shape (live):

```
baseTopology = {
  adjacency:    [[neighborIdx, …], …],   // a[i] = machine i's neighbors
  multiplicity: { "<pairKey>": laneCount } // parallel-cable count per machine pair
  positions:    [THREE.Vector3, …]        // live; one per machine  (serialized → {x,y,z})
  attributes: {
    physicalNodes: { "<machineId>": { "<attrId>": value, … } },   // Machine attrs
    physicalLinks: { "<pairKey>":   { "<attrId>": value, … } },   // Physical-Link attrs
    levelModel:    { … },                                         // ⭐ the recursive model (below)
    // (+ attribute defaults / recycle bin / view settings ride here on save where applicable)
  }
}
```

`pairKey` is the canonical machine-pair id (e.g. `"1_2"`); a cable lane is `"<pairKey>#<lane>"` (the **`cableId`**).

### 2. `baseTopology.attributes.levelModel` — the recursive model

The single most important object. Created by `createEmptyLevelModel()` (`topology-attributes.js:489`), read everywhere
via **`getLevelModel()`** (`level-model.js:42`). Shape:

```
{
  schema: 'rina-level-model-v1',
  nextId: 1,                 // monotonic id source for processes/layers/bridges
  processes: {               // id -> process
    "<id>": { id, machineId, band, role, layerId,
              coveredScopes:[scopeId],
              lowerProcessIds:[id],      // the riser: process one realization-step below (0 or 1 elem in practice)
              marks:{ exposed, appMarked, bridgeGroupId } }
  },
  layers: {                  // id -> link (a "layer" = one link at one band)
    "<id>": { id, band, endA, endB,            // endpoint process ids
              realizedBy:[layerId],            // the lower-level layers this one is built from (DFS root for slicing/QoS)
              realization:{ type:'physical'|'lift'|'contracted'|'bridge', … },
              cableId, coveredScopes:[scopeId] }
  },
  bridges: {                 // id -> relay
    "<id>": { id, band, machineId, memberProcessIds:[id], producedLayerIds:[id], coveredScopes:[…] }
  },
  levelMarks:    { <band>: <snapshot of that band's user marks> },
  bandSnapshots: { <band>: <deep copy of the editable state of a locked band> },  // enables re-editing a locked Level
  topBand: 2,                // highest generated band (0/empty = physical only; 1 = Level 1; ≥2 = real Levels)
  closed: false,             // true once closeRecursionCore succeeds
  appBand: <n>               // set when closed = the top application band (appBand >= topBand)
}
```

- A **process** is one endpoint at one band; its `lowerProcessIds[0]` is the riser down toward Level 1 (continuous
  lineage). A process with `marks.bridgeGroupId` is a **bridge member** — it is *not* drawn as its own sphere (the relay
  diamond represents it).
- A **layer** is one link at one band. `realizedBy` is the chain it's built from — the spine of slicing, QoS derivation,
  and the realization signature. `realization.type`: `physical` (a Level-1 cable), `lift` (carried up unchanged),
  `contracted` (a relayed route), `bridge`.
- A **bridge** is a relay node; `producedLayerIds` are the layers it relays; `memberProcessIds` the combined processes.

Full semantics (rise-&-merge, the loop-free invariant, signatures) are in
[RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md).

### 3. `currentRenderState` — the live render state (`visual-state.js:113`)

A **live** holder (carries Three.js meshes, **not** JSON) for the currently-rendered scene. It's the gate for
level-model operations — code guards with `if (!currentRenderState || !currentRenderState.plane1) return;`. Key fields
you'll meet: `plane1.cubes` (machine cubes), `plane1.cubeEdgeLines`. It is rebuilt on each render and is **never
serialized** — treat it as derived/disposable, not a source of truth.

### 4. Attribute definitions — the schema for everything

The list of attributes objects can carry, from `getAttributeDefinitions()` (backed by
`localStorage['rina-attribute-definitions-v1']`, with factory defaults + read-time backfill). Each def:

```
{ id, scope, name, type, unit, defaultValue,   // values are stored as STRINGS, parsed/validated per type
  options?,        // enum: the allowed values
  derivation?,     // virtualLink: how to compute it from a physical attr over the realizing path
  constraint? }    // process attr: a machine→process aggregate-capacity rule
```

- **Scopes** (UI label → internal id): Machine → `physicalNode` · Physical Link → `physicalLink` · Process →
  `higherPlaneNode` · Virtual Link → `virtualLink` · (Application Requirement defs → `applicationRequirement`).
- **Types:** `number` · `probability` (0–1) · `percentage` (0–100) · `enum` · `boolean` · `text`. Validation lives in
  `validateAttributeValue` (`topology-attributes.js:252`); see [SUBSYSTEMS.md](SUBSYSTEMS.md).

## The serialize / snapshot seam

Two pure-JSON exits — **prefer these over reading live state**:

- **`serializeBaseTopology()`** (`topology-attributes.js:1`) → `{ schema:'rina-playground-topology-v1', positions,
  adjacency, edges, multiplicity, attributes }` (the `attributes` deep-cloned, including `levelModel`). This is what
  save/export and the topology round-trip use.
- **`getArchitectureSnapshot()`** (`topology-attributes.js:24`) → `{ schema:'rina-architecture-snapshot-v1', topology,
  attributeDefinitions, linkCategories, attributeProfiles, config:{recursiveLevelModel, physicalPlaneLocked, closed,
  topBand, appBand} }`, **deep-cloned** so no live refs leak. This is the **clean read-only seam** — the intended entry
  point for any external/automated consumer (e.g. a future read-only AI assistant): *read this, never the scene graph*.

## Export / import file format (v6)

`Export JSON` builds a payload via `buildConfigExportPayload` (`ui-storage.js`):

```
{ version: 6, schema: 'rina-playground-export-v6', exportedAt,
  // ── "Global configuration" (the shared vocabulary) ──
  attributeDefinitions, attributeProfiles, linkCategories, slaColors, appLevelViz,
  appRequirementRemoved, attributeViewSettings,
  attributeDefaults, profileDefaults, linkCategoryDefaults, appRequirementDefaults,  // curated Reset snapshots
  deletedAttributes,                                                                 // recycle bin
  // ── "Architectures" ──
  currentConfig,   // the live playground config (serialized topology + name)
  configs }        // { name: config } for the saved configs the user ticked
```

On **import**, globals **merge by id** (same id updates, new id adds, the rest of yours untouched), grouped *Global
configuration* vs *Architectures*, with a **per-entry conflict choice** and a version-mismatch warning. Old files load
(fields are additive). Details + the dialog: [SUBSYSTEMS.md](SUBSYSTEMS.md).

## Browser-storage keys

**`localStorage`** (persist across sessions). Note these are **storage keys**, distinct from the **schema ids** above
(`rina-level-model-v1`, `rina-playground-topology-v1`, `rina-assigned-attributes-v1`, `rina-architecture-snapshot-v1`,
`rina-playground-export-v6`) which name *object shapes*, not storage slots.

| Key | Holds |
|---|---|
| `rina-attribute-definitions-v1` | the working attribute definitions |
| `rina-attribute-profiles-v1` | Profile Management bundles |
| `rina-link-categories-v1` | Link SLA categories |
| `rina-sla-colors-v1` | SLA pass/fail/none swatch colors |
| `rina-applevel-viz-v1` | Application-Level viz settings (SRC/DST colors, label scale) *(STRUCTURE.md's `rina-appdif-viz-v1` is the old name)* |
| `rina-app-req-removed-v1` | ids of removed default app requirements |
| `rina-attribute-view-settings-v1` | Overlays panel state (active views, sizes) |
| `rina-slice-prefs-v1` | Slicing prefs (dim opacity, badge pos/size/color, show-physical) |
| `rina-configurator-inputs-v1` | the six cross-session build inputs (Physical Nodes · Wire Link Density · Topology Seed · Bridge Seed · Bridge Density · App Endpoints) |
| `rina-bulk-range-seed-v1` | Bulk-Edit random-in-range seed |
| `rina-tutorials-done-v1` | completed interactive tutorials (menu ✓) |
| `rina-attribute-defaults-v1` · `rina-attribute-profiles-defaults-v1` · `rina-link-categories-defaults-v1` · `rina-app-requirements-defaults-v1` | the curated **Reset-to-Defaults** snapshots per manager panel |
| `rina-attribute-recycle-v1` | Attribute-Management recycle bin (restorable deleted defs) |
| `rinaTopologySavedConfigsV1` | saved configs (Save / Load) |
| `rinaThemePreferenceV1` | **legacy** — no longer written (dark-only); may exist in old browsers |

**`sessionStorage`** (one key): `rina-render-reset-inputs-v1` (`RENDER_RESET_INPUTS_KEY`) — stashes the typed
configurator inputs across the **Render-Topology reload** so a full page reset keeps them.

## Gotchas

- **State is closure-not-`window`.** Reference by name; don't expect `window.baseTopology`.
- **Positions are `THREE.Vector3` live, `{x,y,z}` serialized** — don't assume one form.
- **The level model rides save/export automatically** — it's a plain JSON sub-object of `baseTopology.attributes`, so
  new per-object fields (e.g. a `manual` flag) persist with no extra serialization code. Keep added fields JSON-safe.
- **SLA targets are keyed by realization signature** (a lift chain across bands shares one target) — don't re-key SLA
  per (band, link). See [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md).
- **You can't read a user's `localStorage` from outside the page.** To load someone's saved config in a
  headless/support session, have them **Export a JSON** and import that.

## Keep this in sync

When you add/rename a state field, a storage key, or an export payload field, update this doc in the same change. New
persisted fields must be JSON-serializable and should round-trip through save/load + export/import (add a check — see
[TESTING_DEBUGGING.md](TESTING_DEBUGGING.md)).
