# Subsystems

> **A per-feature map** — for each subsystem: what it's for, its key files/functions (`file:line`), and the gotchas.
> Use it to find where a feature lives and what to watch out for. **Last verified: 2026-06-09.**
>
> The recursive model itself is in [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md); object shapes
> in [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md); how to *add* to these in [EXTENDING.md](EXTENDING.md).

## Attributes & validation

Every object carries **attributes** defined by `getAttributeDefinitions()` (shape in
[STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md)). Values are stored as **strings** and validated by **type** at every
entry point.

- **Validation:** `validateAttributeValue(rawValue, def)` (`topology-attributes.js:252`) — the **single** pre-commit gate:
  probability 0–1, percentage 0–100, cores integer ≥1, enum ∈ options, number finite, text non-empty. It **never** changes
  storage/QoS — it only accepts/rejects. All factory defaults must keep validating (regression: `10-attributes-validation`).
- **Read-only / model-managed** attrs (Process **Role**, **Level**, **Inherited Reliability**) are computed by the model —
  locked in Edit/Bulk/Profiles and undeletable. Inherited Reliability always mirrors the host machine.
- **Gotcha:** validation is a *gate only* — don't move it into derive/render. Probability is stored 0–1 (×100 display);
  percentage stored 0–100. Process-Role display labels are friendly; the stored tokens stay `base|endpoint|bridging|application`.

## QoS derivation engine (virtual-link metrics)

A virtual-link attribute can be **derived** from a physical attribute over the realizing path.

- **Engine:** `evaluateDerivationRule` / `resolveDerivationRule` / `DERIVATION_PRESET_RULES` (in `topology-attributes.js`);
  applied per level link by `deriveLevelLayerAttributes` (`level-model.js:2265`) via `levelLayerRuleContext` (`:2213`),
  which flattens the realization to its exact cables (+ relay machines).
- **Rule shape** on a def: `derivation = { preset, sourceKind:'link'|'machine', source, perHop, op:'min|max|sum|mean|product',
  final, machineSource, machineSet }`. Presets: bottleneck / additive / best / average / reliability / loss.
- **Built-ins are rule-defined too** (bandwidth=min, latency=sum, reliability=product×relay, loss/error) but their rules
  are **canonical, backfilled at read time** in `getAttributeDefinitions` — `import`/Restore-Defaults can't break them.
- **Gotcha:** a def's `derivation` rule **wins** over the built-in name-pattern path. Sources are referenced **by id**
  (rename-safe; deleting a source leaves the metric blank until restored → auto-relinks).

## Machine→process constraints

A machine **budget** (compute/buffer + custom) shared by its processes: `Σ processAttr ≤ machineAttr × (1−headroom)`.

- **Budget:** `computeMachineBudget(machineId)` (`topology-attributes.js:617`) returns per-constraint rows (red when over).
- The rule lives on the **process** def (`def.constraint`); compute/buffer are built-in read-only constraints. Adding "a
  machine attr + a process attr + a constraint" = a new resource, no new code. Role/level filter, warn-vs-block,
  auto-allocate. See [EXTENDING.md](EXTENDING.md).

## Link SLA categories

Named pass/fail tests on a virtual-link metric.

- **Files:** `link-categories.js` — `getLinkCategories()` (`:133`), `evaluateLinkCategories(linkAttrs, linkRef, overrideMap)`
  (`:214`), `addLinkCategory` (`:682`). A category = metric + higher/lower-better + threshold bands.
- **Gotcha:** delete a category's metric attribute and it reads **"⚠ none"** until repointed. SLA targets are keyed by
  **realization signature** (`slaLinkRef` / `levelLayerSlaRef`) — a lift chain shares one target across bands.

## Overlays (Attribute View)

The **Overlays** panel paints values across the scene; it's **generated from the live attribute defs**.

- **Files:** `attribute-view.js` — `buildOverlayViews()` (`:85`) builds Link Views (numeric virtual-link metrics →
  ribbons) + Process/Machine Views (numeric process/machine attrs → halos); `attributeIsOverlayable` (`:36`) excludes
  non-numeric / deleted-source metrics; `handleAttributeViewColorChange` (`:132`) recolors from a legend swatch.
- **SLA badges gating:** `isSlaOverlayReady()` (`:1136`) requires `currentUnboxProgress >= 0.999`. Ribbon/halo overlays
  work anytime (incl. before unboxing); **SLA pass/fail badges need full unbox.**
- **Gotcha:** overlays fade with **Dim Levels** / slice dimming (`sliceOverlayDimFor`).

## Application Level

A render-only **Application Plane** of machine nodes above the top Level; pick **source**/**destination** machines and
get a verdict.

- **Files:** `app-communication.js` — `appLevelReady()` (`:369`, needs a **closed** model; opening auto-expands),
  `computeAppCommEvaluation()` (`:1004`, the **4-way** verdict: `allpass` / `somepass` / `fail` / `none`),
  `evaluateOneCandidate` (`:934`, checks **Application Requirements**), `exportAppCommToSlice()` (`:782`).
- **Verdict** is computed over the **direct** top-Level links between the two machines; a per-link list lets you **exclude**
  links (`−/+`) and re-judge. **Export to Slice** hands the kept links (pass/fail-tagged) to Slicing — **immediate, no
  confirm dialog.**
- **Gotcha:** SRC/DST colors are separate from the shared Selection Highlight (semantic).

## Slicing

Select virtual links → reveal/extract their **recursive realization** down to Level 1.

- **Files:** `slicing.js` — `computeSliceMembers(seed)` (`:116`, the membership = realizedBy DFS ∪ riser lineage),
  `applySliceStyling()` (`:193`), `setSliceExtracted` (`:417`, Extract/Merge), `sliceImportFromAppLevel` (`:678`,
  app-import view), `buildSliceStandaloneTopology` (`:734`, Save Slice → self-contained JSON).
- **⭐ Gotcha (recent fix):** a slice is **exactly the selected link's realization**. `computeSliceMembers` must **not**
  blanket-add every member of a touched relay — only the on-path members (already reached via the route's consumed
  layers) belong; the relay node stays, its unrelated branches don't. Regression: `tests/specs/26-slicing-realization.cjs`.
  Everything (Extract, Dim-others, Wire-dim, overlay-dim) reads this one membership function.

## Bulk Edit

Change many objects at once.

- **Files:** `bulk-edit.js` — `enumerateBulkTargets(catId, level)` (`:169`, category targeting) + scene multi-select;
  `applyBulkEdit` (`:1119`) → `commitBulkEdit` (`:1180`); `undoBulkEdit` (`:1079`, single-step).
- Values: fixed / **Random-in-range** (seeded, reproducible) / **Copy-from-object**. Writes `value`+`manual:true`.
- **Gotcha:** only attribute **values** change (never topology); read-only/derived attrs excluded; SLA writes dedupe by
  realization ref. Renders into the shared `#inspectionPanel` (mutually exclusive with the Resource Inspector).

## Resource Inspector

Read-only diagnostic: which process over-uses a machine budget.

- **Files:** `resource-inspector.js` — `renderCapacityInspector()` (`:222`), `refreshCapacityInspectorIfOpen()` (`:339`);
  reads `computeMachineBudget` (`topology-attributes.js:617`). Scope by machine|level, Over-budget-only, drill +
  jump-to-scene, "Edit this process".
- **Gotcha:** in its edit form, **Save Changes** saves *and* returns; **← Back to Inspector** returns *without* saving.
  (In-code names keep the old `capacity*`/`ci*` prefix; the UI label is "Resource Inspector".)

## Save/Load · Export/Import · Manager panels

- **Save/Load** = `localStorage` (`rinaTopologySavedConfigsV1`) — **this browser only**; to share you must Export a file.
- **Export/Import** (`ui-storage.js`): `buildConfigExportPayload` (`:1997`) → the **v6** payload (see
  [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md)); a checklist picks Global config (always) + Architectures.
  Import **merges by id** — `mergeById` (`:2159`) / `mergeByIdSelective` (`:2171`, protected ids) — with a **per-entry
  conflict choice** + version-mismatch warning.
- **Manager panels** (Attribute · Link SLA · App Req · Profile) = a tab bar, one open at a time:
  `setActiveManagerPanel(id)` (`:1315`). Each keeps a curated Reset-to-Defaults snapshot + (Attributes) a recycle bin.
- **Gotcha:** the working list is the source of truth (deleting a default sticks); `STRUCTURAL_ATTRIBUTE_IDS` are always kept.

## UI modes · picking · unboxing · interaction

- **Workspaces** (Playground / Slicing / Application Level) are mutually exclusive via `setActiveWorkspace(target)`
  (`interaction-inspection.js:2271`); opening an analysis workspace on a closed-but-boxed model snaps it expanded.
- **Inspect/Edit:** `getEditTarget(meta)` (`:1098`) resolves a picked object to its attributes; Move Nodes =
  `setMoveNodesMode` (`:1832`).
- **Picking:** screen→world via `pointerToSceneNDC(event,out)` (`scene.js:100`) — the **one** helper used everywhere
  (the scene is clipped to the right of the panel column, so naive NDC is wrong). Machine cubes win over converging links;
  mid-canvas links/processes are the most reliably hittable.
- **Unboxing:** `setUnboxProgress(value, syncSlider)` (`bridge-split.js:153`) drives the reveal; it's **view chrome**, not
  persisted. Its label write is idempotent (don't break that — it once swallowed the "Pause" click).

## Help surfaces (keep all four in sync)

Four parallel systems, each data-driven and each with a **standing keep-in-sync rule** (see [AGENT_CONTEXT.md](AGENT_CONTEXT.md)):

- **Tooltips** — `tooltips.js` (`TOOLTIPS` map / `TIP` + `data-tip`; native `title` absorbed).
- **Start Tour** — `tour.js` (`TOUR_STEPS`, narrated spotlight). Passive: it only expands panels / switches the
  manager tab / scrolls, and on end **restores that view-chrome to its pre-tour state** (`captureTourViewState` /
  `restoreTourViewState`) — **never** a full `renderTopologyReset()`, so touring mid-build doesn't discard work.
- **Tutorials** — `tutorials.js` (`TUTORIALS`, hands-on, action-gated, restore-on-finish).
- **User Guide** — `help-content.js` (`HELP_GUIDE`, *user-facing* content) + `docs-viewer.js` (reader + printable HTML
  download). After editing `HELP_GUIDE`, run **`npm run gen:guide`** to refresh `docs/user/user-guide.html` (drift-guarded
  by `npm run check`).

## Keep this in sync

When a subsystem's key functions or behavior change, update its entry here (and re-grep the `file:line` — line numbers
drift). When you add a feature, also hit the four help surfaces above.
