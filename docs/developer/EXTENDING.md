# Extending the app

> **How-to recipes** for the common extensions, each pointing at the real mechanism, plus a keep-in-sync checklist and
> notes for a future AI assistant. **Last verified: 2026-06-09.**
>
> Background: [ARCHITECTURE.md](ARCHITECTURE.md) · [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md) ·
> [SUBSYSTEMS.md](SUBSYSTEMS.md) · [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md).

## Golden rules

- **Target the Recursive Level Model only** — the legacy "Wire + DIF" build is gone; don't add to it.
- **No bundler / no modules / one global scope.** A new file is a `<script>` in `index.html`; place it so its load-time
  deps are already defined, and wire any `init*()` from `main.js` with the guarded pattern
  `if (typeof initX === 'function') initX();`.
- **Dark-only.** Don't add `body[data-theme="light"]` rules.
- **Persisted fields must be JSON-serializable** and should round-trip through save/load + export/import.
- **Keep the help surfaces in sync** (see the checklist at the end) and **add a headless check** (see
  [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md)). Verify with `npm test` + `npm run check`.

## Recipe: add a new attribute

Two ways:

- **As a factory default** (ships with the app): add one literal to the defaults array in `ui-storage.js` (near `:346`,
  alongside `machine-compute` / `link-bandwidth`):
  ```js
  { id: 'machine-gpu', scope: 'physicalNode', name: 'GPU Units', type: 'number', unit: 'units', defaultValue: '4' }
  ```
  Fields: `id` (stable, kebab), `scope` (`physicalNode`|`physicalLink`|`higherPlaneNode`|`virtualLink`), `name`, `type`
  (`number`|`probability`|`percentage`|`enum`|`boolean`|`text`), `unit`, `defaultValue` (**string**), `options?` (enum),
  `derivation?` (virtualLink), `constraint?` (process).
- **At runtime:** the user adds it via the **Attribute Management** panel (no code).

It automatically: validates (`validateAttributeValue`), shows in Edit/Bulk/Profiles, and — if **numeric** — becomes an
**overlay** (see below). Don't bypass `validateAttributeValue`.

## Recipe: a derived virtual-link metric

Give a `virtualLink`-scope def a `derivation` rule so it's computed from a physical attribute along the realizing path:

```js
derivation: { preset:'bottleneck', sourceKind:'link', source:'link-bandwidth',
              perHop:'none', op:'min', final:'none', machineSource:null, machineSet:'relay' }
```

Presets: bottleneck / additive / best / average / reliability / loss (each prefills Advanced). The engine is
`evaluateDerivationRule` (driven by `deriveLevelLayerAttributes`, `level-model.js:2265`). **Sources are by id** — safe to
rename, auto-relink on restore. Built-in metric rules are canonical (backfilled at read time) — don't mutate them.

## Recipe: a new machine resource (a constraint) — no new code

A "resource budget" is just **a machine attr + a process attr + a constraint** on the process attr:
`Σ processAttr ≤ machineAttr × (1−headroom)`, with optional role/level filter, warn-vs-block, auto-allocate. compute and
buffer are the built-in examples. Add the two attrs (above) and set `constraint` on the process def — the budget
(`computeMachineBudget`, `topology-attributes.js:617`), the Resource Inspector, and over-budget warnings all pick it up.

## Recipe: an SLA category / application requirement

Mostly data (add via the manager panels, or extend their defaults). A **SLA category** = a virtual-link metric +
higher/lower-better + threshold bands (`link-categories.js`; evaluated by `evaluateLinkCategories:214`). An **application
requirement** = a metric + at-least/at-most + target (drives the Application Level verdict). If you delete the metric an
SLA category points at, it reads "⚠ none" until repointed.

## Recipe: extend the Overlays panel

Usually **nothing to do** — `buildOverlayViews()` (`attribute-view.js:85`) generates a Link/Process view for **every
numeric** attribute whose value resolves (`attributeIsOverlayable:36` excludes non-numeric / deleted-source metrics). So:
make your attribute numeric and it appears. To customize a built-in's look, see `OVERLAY_BUILTIN_PRESENTATION`. SLA badges
gate on full unbox (`isSlaOverlayReady:1136`).

## Recipe: a new viz panel

1. **Markup:** add a `.viz-group` block in the bottom-left stack in `index.html` (clone an existing panel's
   header/body/chevron structure).
2. **CSS:** reuse the panel system in `styles.css` (uniform 440px width, dark, pill toggles `.pill-toggle` /
   `.pill-toggle-btn`).
3. **Logic:** a new `js/your-panel.js` `<script>` (placed after its deps) + an `initYourPanel()` called from `main.js`
   with the guarded pattern. Collapse/expand is handled by the shared viz-group behavior.
4. If it's an analysis **workspace** (mutually exclusive with Playground/Slicing/App Level), route it through
   `setActiveWorkspace` (`interaction-inspection.js:2271`).

## Recipe: persist a new setting

- **A global UI setting:** pick a versioned key `rina-<thing>-v1`, write through **`safeLocalSet(key, value)`**
  (`ui-storage.js:65`, survives a throwing localStorage), and (if it should travel) add it to the export payload
  `buildConfigExportPayload` (`:1997`) + the import merge. List the key in [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md).
- **A per-object field** (e.g. a flag on a process/layer): just set a **JSON-safe** property on the object inside
  `baseTopology.attributes.levelModel` — it rides `serializeBaseTopology` (and thus save/export) automatically, no extra
  code (this is how the `manual` resource-edit flag persists). Verify the round-trip.

## Recipe: add a regression test spec

Create `tests/specs/NN-name.cjs` (runs in filename order):

```js
module.exports = {
  build: true,                 // runner builds + unboxes the model before run()
  async run({ page, t }) {
    const v = await page.evaluate(() => getLevelModel().topBand);  // globals are referenceable by name
    t.ge('topBand >= 1', v, 1);
    // API: t.ok(name, cond, detail) · t.eq · t.ge · t.match(str, re) · t.skip · t.fail
  },
};
```

Read state via `getLevelModel()` / the JSON export read-back (not the scene graph); **0 console errors** is enforced
automatically. For a model with specific structure, set inputs + call `renderRINA()` then `autoBuildLevelModel()` (see
`tests/specs/26-slicing-realization.cjs`). Add a one-line row to `tests/README.md`. Full guidance:
[TESTING_DEBUGGING.md](TESTING_DEBUGGING.md).

## Notes for a future AI assistant

- **Read `getArchitectureSnapshot()`** (`topology-attributes.js:24`) — a pure-JSON, deep-cloned snapshot
  (topology + attribute defs + SLA categories + profiles + config). It's the **designed seam** for an external consumer:
  read this, **never** the scene graph or live mutable state.
- It mutates nothing. For *changes*, go through the real functions (e.g. `validateAttributeValue` before writing a value,
  `autoBuildLevelModel` to rebuild) — don't hand-mutate the level model and hope render/derive keep up.
- Everything is in **one global scope** (not `window`) — reference by name. State lives in `baseTopology` /
  `currentRenderState` (closures in `visual-state.js`).

## ⭐ Keep-in-sync checklist (run this for every feature change)

When you add, change, or remove a feature / panel / button:

- [ ] **Tooltips** — add/update `TOOLTIPS` or `data-tip` (`tooltips.js`).
- [ ] **Tour** — update `TOUR_STEPS` if it's main-workflow (`tour.js`).
- [ ] **Tutorials** — update `TUTORIALS` (+ its `prepare`/restore hooks) (`tutorials.js`).
- [ ] **User Guide** — update `HELP_GUIDE` (`help-content.js`), then **`npm run gen:guide`** (drift-guarded by `npm run check`).
- [ ] **Developer docs** — update the matching file in `docs/developer/` (this set).
- [ ] **Tests** — add/adjust a spec; `npm test` green (0 console errors); `npm run check` clean.
- [ ] **Persistence** — if you added a field/key, confirm save/load + export/import round-trip.
