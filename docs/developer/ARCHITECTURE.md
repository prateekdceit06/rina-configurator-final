# Architecture

> **What this covers:** what the app is, the constraints that shape every design choice, the script load order and
> one-global-scope model, a map of what each `js/*.js` file owns, and where the key entry-point functions live.
> **Last verified: 2026-06-09.**
>
> See also: [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md) (the domain logic) ·
> [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md) (state shapes + storage) · [SUBSYSTEMS.md](SUBSYSTEMS.md)
> (per-feature detail) · [AGENT_CONTEXT.md](AGENT_CONTEXT.md) (conventions + handoff).

## What it is

A **standalone, single-page 3D visualizer** for the **RINA Recursive Level Model**. You describe a physical network
(machines + cables — "the Wire"), and the app builds a **recursive hierarchy bottom-up** on top of it: Level 1 mirrors
the Wire one-to-one, and each higher Level relays lower-level links into wider-scope links. You then **unbox** the model
to watch the Levels rise out of the network and see exactly how each higher-level link is realized from the links
beneath it, down to physical cables.

The whole point is to make recursion **visible**. Everything else (attributes, QoS derivation, SLA, overlays,
Application Level, slicing) exists to inspect and reason about that recursive structure.

## The constraints that shape everything

- **Vanilla JS + Three.js r128. No bundler, no framework, no ES modules.** The app is `index.html` + `styles.css` +
  **21 files in `js/`**. Open `index.html` directly (`file://`) or from any static server — there is no build step.
- **One global scope.** Each `js/*.js` is a plain `<script>` (the code is cosmetically indented ~8 spaces, but it is
  *not* wrapped in a per-file IIFE). So:
  - top-level **`function`** declarations are global (and on `window`);
  - top-level **`let`/`const`** are global *lexical* bindings — referenceable **by bare name** from any later script
    (and from `page.evaluate` in tests), but **not** properties of `window`.
  - There is **no import/export** — a file simply uses names defined by files loaded before it. **Load order matters.**
- **`file://` means no runtime `fetch()` of local files.** Anything the app needs at runtime must be **embedded in JS**.
  (This is why the user-facing User Guide is a JS data module, `js/help-content.js`, not a Markdown file fetched at
  runtime — see [SUBSYSTEMS.md](SUBSYSTEMS.md).)
- **Dark theme only.** The light theme + toggle were removed; `<body>` carries no `data-theme`. Never re-add
  `body[data-theme="light"]` rules.
- **A dev-only `package.json`** provides a headless Playwright test harness (`npm test`, `npm run check`). It changes
  nothing about how the app runs — see [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md).

## Script load order

From `index.html` (after `three.min.js` r128 + `OrbitControls` from CDN), in order:

```
scene.js · ui-storage.js · profiles.js · visual-state.js · attribute-view.js · link-categories.js ·
bridge-split.js · topology-attributes.js · rendering.js · level-model.js · slicing.js · app-communication.js ·
interaction-inspection.js · bulk-edit.js · resource-inspector.js · main.js ·
tooltips.js · tour.js · tutorials.js · help-content.js · docs-viewer.js
```

- **`main.js` is the wire-up:** it calls the `init*()` functions and runs the `requestAnimationFrame` **animate loop**.
- The four "help-surface" files (`tooltips.js`, `tour.js`, `tutorials.js`, `help-content.js` + `docs-viewer.js`) load
  **after** `main.js`.
- **Dependency rule:** a file may call any global defined by a file **above** it at load time (and any global once
  everything is loaded, since they share one scope). When you add a file, place its `<script>` so its load-time needs
  are already defined. Tests assert this order (`tests/specs/12-static-html.cjs`).

## File map — what each file owns

Line counts are approximate (drift is fine; they're orientation, not contracts).

| File | ~lines | Owns |
|---|---|---|
| **`scene.js`** | 550 | Three.js camera / renderer / `OrbitControls`; **render-viewport clipping** (`applySceneViewport`) so the scene draws only right of the panel column; **picking calibration** `pointerToSceneNDC` (`scene.js:100`); camera focus/restore, `frameCameraOnSphere`. |
| **`ui-storage.js`** | 2350 | Attribute **definitions** + the shared validator wiring, type/unit fixups; **saved configs**; **export/import v6** (the checklist dialog + merge-by-id); **Render-Topology reset** (a full page reload preserving typed inputs via `sessionStorage`); the colour pickers; the **seeded PRNG**; the four **manager panels** as a tab bar (`setActiveManagerPanel`). |
| **`profiles.js`** | 519 | **Profile Management** panel — reusable bundles of attribute values per scope. |
| **`visual-state.js`** | 476 | The core **global state holders** `baseTopology` (`:135`) and `currentRenderState` (`:113`), plus view-state getters (seeds, max-routes, plane labels). |
| **`attribute-view.js`** | 1218 | The **Overlays** panel: `buildOverlayViews` (generated from live attribute defs), ribbons/halos/badges, **SLA pass/fail badges** (full-unbox only), the legend + recolor. |
| **`link-categories.js`** | 795 | **Link SLA Categories** manager + `evaluateLinkCategories`. |
| **`bridge-split.js`** | 319 | The **unbox animation** driver — `setUnboxProgress` (`:153`) / `applyUnboxProgress`; bridge label sync. |
| **`topology-attributes.js`** | 1422 | The **attribute model**: scopes/types, `validateAttributeValue` (`:252`), the **derivation engine** (`evaluateDerivationRule` / `DERIVATION_PRESET_RULES`), machine→process **constraints**, `createEmptyLevelModel` + the levelModel shape, and the **persistence boundary** `serializeBaseTopology` (`:1`) / `getArchitectureSnapshot` (`:24`). |
| **`rendering.js`** | 287 | The **Wire** render — `renderRINA` (`:158`): machine cubes + physical links (parallel cables as arced lanes) from the configurator inputs. |
| **`level-model.js`** | 3127 | **THE recursive build/render/edit** — Level 1 mirror, `generateNextLevel` (rise-&-merge + route contractions, `:1255`), bridges, app endpoints, the **auto-build pipeline** (`autoBuildLevelModel` `:2743` → `autoFinishBuild` → `closeRecursionCore`), QoS derivation `deriveLevelLayerAttributes` (`:2265`), the unbox view, marking tools, `getLevelModel` (`:42`). |
| **`slicing.js`** | 1128 | The **Slicing** workspace — `computeSliceMembers`, Dim-others / Extract / Merge, standalone slice export, app-import mode. |
| **`app-communication.js`** | 1273 | The **Application Level** workspace (Application Plane, SRC/DST, the verdict, Export to Slice) + the **Application Requirements** manager. |
| **`interaction-inspection.js`** | 2682 | Picking; **Show Details** / **Edit** panels + the budget read-out; **Move Nodes**; image export; the Controls tab; event binding; the **workspace controller** `setActiveWorkspace` (`:2271`). |
| **`bulk-edit.js`** | 1259 | The **Bulk Edit** subsystem (category / scene-pick targeting, fixed / random-in-range / copy-from-object, apply + undo). |
| **`resource-inspector.js`** | 421 | The **Resource Inspector** — a read-only over-budget diagnostic. |
| **`main.js`** | 50 | **Wire-up**: the `init*()` calls + the `requestAnimationFrame` animate loop. |
| **`tooltips.js`** | 237 | The uniform custom **tooltip** system (`TOOLTIPS` map / `TIP` + `data-tip`; native `title` absorbed). |
| **`tour.js`** | 255 | The guided **Start Tour** (`TOUR_STEPS`, modal spotlight); snapshot/restore of view-chrome on end (no reset). |
| **`tutorials.js`** | 1042 | The interactive **Tutorials** (`TUTORIALS`, action-gated, restore-on-finish). |
| **`help-content.js`** | 473 | **User Guide** content (`HELP_GUIDE`) — *user-facing*, pure data. |
| **`docs-viewer.js`** | 257 | **User Guide** reader overlay + printable-HTML download — *user-facing*. |

(`styles.css` owns the dark theme + the whole layout, incl. the bottom-left panel stack and the manager tab bar.)

## Where to look first (key entry points)

| To… | Start at |
|---|---|
| Build the Wire | `renderRINA` — `rendering.js:158` |
| Auto-build the whole model | `autoBuildLevelModel` → `autoFinishBuild` — `level-model.js:2743` |
| Generate the next Level (rise & merge) | `generateNextLevel` — `level-model.js:1255` |
| Get the model object | `getLevelModel()` — `level-model.js:42` → `baseTopology.attributes.levelModel` |
| Drive the unbox reveal | `setUnboxProgress` — `bridge-split.js:153` |
| Validate an attribute value | `validateAttributeValue` — `topology-attributes.js:252` |
| Derive a virtual-link metric | `deriveLevelLayerAttributes` — `level-model.js:2265` |
| Serialize / snapshot state | `serializeBaseTopology` / `getArchitectureSnapshot` — `topology-attributes.js:1` / `:24` |
| Switch analysis workspace | `setActiveWorkspace` — `interaction-inspection.js:2271` |
| Screen→world picking | `pointerToSceneNDC` — `scene.js:100` |

## One-screen mental model

```
configurator inputs ─renderRINA─▶  THE WIRE  ─autoBuildLevelModel─▶  RECURSIVE LEVEL MODEL
(nodes/density/seed)                (machines + cables)               (baseTopology.attributes.levelModel)
                                                                              │
        ┌──────────────────────────┬───────────────────────┬─────────────────┴───────────────┐
   Overlays (attribute-view)   Application Level        Slicing (slicing.js)        Inspect/Edit/Bulk/Resource
   ribbons·halos·SLA badges    (app-communication.js)   reveal/extract realization  (interaction-inspection +
                               verdict · Export-to-Slice                              bulk-edit + resource-inspector)

   Persistence + managers: ui-storage.js (save/load, export/import v6, attribute defs) · profiles.js · link-categories.js
   Scene/camera: scene.js     Animate loop + init: main.js
```

The model lives at **`baseTopology.attributes.levelModel`** and is read everywhere via **`getLevelModel()`**. State is
in the shared global scope (reachable by name), **not** on `window` — see [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md).

## Layout, styling & responsive

- **`styles.css`** owns the whole layout + the **dark-only** theme — it opens with a banner stating dark-only; never add
  `body[data-theme="light"]`.
- **Panel system:** the bottom-left **`.viz-group`** stack — uniform 440px panels, collapsible, reusable pill toggles
  (`.pill-toggle` / `.pill-toggle-btn`). The **Controls tab** (`#controlsTab` → `togglePanelStack`,
  `interaction-inspection.js`) slides the whole panel column off-screen (purely visual, exact restore).
- **Render-viewport clipping:** the 3D scene is drawn only **right of the panel column** via `applySceneViewport()`
  (`scene.js:84`, every frame); picking is recalibrated by `pointerToSceneNDC` (`scene.js:100`). Don't compute NDC
  naively — the canvas isn't full-window.
- **Responsive breakpoints** (`styles.css`): **≤1340px** hides the instructions, shrinks the title, condenses the
  control row (`:3458`); **≤1000px** the control buttons collapse into a **burger** `#vizBurger` (`.viz-controls-open`
  dropdown, `:3478`). The burger breakpoint is tied to the condensed control-row width (see TESTING_DEBUGGING → CSS magic
  numbers).
- **Dialog helpers:** `showNotification(title, message, opts)` and `showConfirm(title, message, onConfirm, confirmLabel,
  opts)` (`interaction-inspection.js:5` / `:22`) — both accept `opts.html` for rich content; the standard prompt/confirm.

## Removed legacy — do not resurrect

- The **legacy "Wire + DIF" build** (`calculateOverlayHubs`, `buildRecursivePlanesFromSelection`, the `randomEndpoints`
  panel) — deleted. The Recursive Level Model is the **only** mode.
- The **light theme** + toggle — removed (dark-only).
- The **Path Count** attribute and the old **"disjoint far ends"** bridge rule — superseded (the live bridge rule is
  "members reach ≥2 distinct far machines"; see [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md)).

## Keep this in sync

When a file's responsibility changes, or a file/`<script>` is added or removed, update **this map and the load-order
list in the same change** — same standing rule as tooltips / tour / tutorials / the User Guide (see
[AGENT_CONTEXT.md](AGENT_CONTEXT.md)).
