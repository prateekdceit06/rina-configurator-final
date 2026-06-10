# Testing, Debugging & Risks

> **How to verify your changes, where to look when something breaks, and the fragile spots to respect.**
> **Last verified: 2026-06-09.** The spec list + run details live in `tests/README.md`; this doc is the developer-facing
> "how to be confident + what to watch out for."
>
> See also: [EXTENDING.md](EXTENDING.md) (how to add a spec) · [SUBSYSTEMS.md](SUBSYSTEMS.md).

## How to run

```bash
npm install     # one-time: installs playwright-core (dev dep)
npm test        # full headless suite (Playwright, dark-only, strict 0-console-error gate)
npm run check   # node --check js/*.js  +  the User-Guide mirror drift guard
npm run gen:guide   # regenerate docs/user/user-guide.html after editing HELP_GUIDE
```

The harness (`tests/run.cjs` + `tests/harness.cjs`) auto-resolves a Chromium (`CHROMIUM_PATH` → cached Playwright →
`playwright-core`) and runs the renderer under software GL (swiftshader), so it works without a GPU. Each spec runs in an
**isolated browser context** (fresh `localStorage`). **Any `console.error`/`pageerror` fails the spec.** Exit code is
non-zero on any failure — safe as a pre-commit/CI gate. The current suite size + the per-spec table are in
`tests/README.md`.

## The regression checklist (before you commit)

- [ ] `npm run check` clean (syntax + the mirror drift guard).
- [ ] `npm test` green — **0 failed, 0 console/page errors.**
- [ ] If you changed persisted data: a **save/load + export/import round-trip** preserves it (add/extend a spec).
- [ ] If you changed the model/build: the model still **builds + closes + unboxes** (a `build:true` spec covers this).
- [ ] If you added/changed a CSS-affecting element and `19-css-baseline` fails *for a legitimate reason*, re-bless:
      **`UPDATE_CSS_BASELINE=1 npm test`** (re-captures `tests/css-baseline.dark.json` — review the diff first).
- [ ] **Help surfaces + docs** updated (tooltips / tour / tutorials / User-Guide + `gen:guide`; the matching
      `docs/developer/` file). See the checklist in [EXTENDING.md](EXTENDING.md).

## Headless gotchas (read before writing a probe)

- **Build is flaky under swiftshader** — `Initialize`/unbox can drop a frame run-to-run. The build helper **retries**;
  wait on a real condition (an option enabled, `lm.closed`), not a fixed sleep.
- **3D picking is unreliable** — clicking exact projected positions of small meshes misses often. Prefer driving the real
  global functions + reading state; cross-check counts via the **JSON export / `getArchitectureSnapshot()` read-back**,
  not by walking THREE objects (they're in closure, not on `window`).
- **State is reachable by name** in `page.evaluate` (`getLevelModel()`, `baseTopology`, `sliceSelectedLayerIds`, …) —
  but many objects hold live Three.js refs, so read **data** through the JSON seam.
- **The export config-select dialog leaves an overlay** that can intercept canvas clicks — do scene picking before the
  first export, or wait for `#configSelectDialog.is-hidden`.
- **Screenshots render blank** at small widths under swiftshader — verify via measured geometry / computed styles /
  export read-back, not screenshots.
- **You can't read a user's real `localStorage`** from outside the page — to reproduce their state, have them Export a JSON.

## Debugging playbook (symptom → where to look)

| Symptom | Likely cause / where to look |
|---|---|
| Model won't build or unbox | Retry (swiftshader flake); check `currentRenderState`/`currentRenderState.plane1` exists; inputs must be **≥2 nodes / ≥1 density**. `autoBuildLevelModel` (`level-model.js:2743`). |
| A control is greyed out | A **precondition**: inspect/edit need a built model; Application Level / Slicing need a **closed** model; SLA badges need **full unbox**. The tooltip often says which. |
| Render lost my model | **Render = full reload** (`renderTopologyReset`) — discards unsaved build/edits, keeps typed inputs. Save/Export first. |
| A custom virtual-link metric reads blank/NaN | Its `derivation.source` was **deleted** → restore it (auto-relinks), or it's non-numeric. After a rebuild a dangling-source metric reads NaN until restored. See [SUBSYSTEMS.md](SUBSYSTEMS.md). |
| An endpoint/link isn't connected ("island") | The **loop-free invariant**: a link is built only if its realization is a simple path. Raise Wire Link Density to give it a loop-free route. ([RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md)) |
| Two processes won't combine into a bridge | The **≥2 distinct far machines** rule (`bridgeFarEndsValid`). All-same-far → only a self-loop → blocked. |
| Auto build places "only X of N" app endpoints | Too few distinct endpoint machines (`autoSelectAppEndpoints`); reduce App Endpoints / Bridge Density, or add machines. |
| Overlay/SLA badge is empty | Ribbon/halo overlays need a numeric attr whose value resolves (`attributeIsOverlayable`); **SLA pass/fail badges need full unbox** (`isSlaOverlayReady`). |
| A machine glows red (over budget) | Use the **Resource Inspector** to find the greediest process; `computeMachineBudget` (`topology-attributes.js:617`). |
| A picked click hit the wrong thing | Picking uses `pointerToSceneNDC` (`scene.js:100`); the scene is clipped right of the panel column. Machine cubes win over converging links; mid-canvas objects are most hittable. |
| Slice shows processes that don't build the link | Already fixed — `computeSliceMembers` must not blanket-add a relay's members (regression `26-slicing-realization`). If it regresses, that's the place. |

## Known risks / fragile areas / tech debt

- **SLA targets are realization-signature-keyed.** A lift chain across bands shares one target. Anything that keys SLA
  per (band, link) is wrong — don't "simplify" `slaLinkRef` / `layerRealizationSignature` without re-checking this.
- **Built-in vlink rules are backfilled at READ time** (`getAttributeDefinitions` re-attaches them; inherited-reliability
  def is mirrored). Import/Restore-Defaults can replace a def with a ruleless one, and the read-time backfill restores
  it. Don't remove these backfills.
- **Validation is a pre-commit gate only** (`validateAttributeValue`) — never move it into derive/render. Probability is
  stored 0–1 (×100 display); percentage 0–100. Process-Role display labels are friendly; stored tokens are unchanged.
- **The route cap is a BUILD cap** — "Max routes / level" does nothing until a rebuild; the warning is approximate
  (enumeration stops at the cap).
- **`routeCount` layer field** is written but never read (persisted data; not user-facing) — don't "clean it up" without
  checking saved-config shape.
- **`#unboxInitMsg` is reused** for three messages (pre-init hint / Initialize summary / hidden during unbox). The
  **Unbox button label is rebuilt every animation frame** via an *idempotent* `setHtml` — keep it idempotent (a
  non-idempotent write once swallowed the "Pause" click).
- **`.mini-primary` is overloaded** as the "next-action" glow (Initialize / Unbox / Enable-SRC-DST / Select-links) and as
  a static primary style — keep one highlight per panel.
- **Manager tab bar:** `.attribute-manager.collapsed` means `display:none`; `setActiveManagerPanel` is the single
  authority (one open at a time).
- **CSS magic numbers** tied to other rules: the panel-stack `padding-right` subtracts a hardcoded value; the responsive
  title-shrink assumes specific `#controlsTab`/panel `top` offsets; the burger breakpoint (~1000px) is tied to the
  condensed control-row width. Re-check if labels/section padding change.
- **Category preview highlight** clones geometry per object — fine for ~80 objects, heavy if categories grow a lot.
- **Legacy `aggregateVirtualLinkAttributes`** (a dead plane path) is intentionally **not** rule-aware — the level model
  uses `deriveLevelLayerAttributes`. Don't wire the legacy path into live QoS.

## Keep this in sync

When you add a spec, change the run/verify flow, or discover a new fragile spot, update this doc — and keep the spec
table in `tests/README.md` current.
