# Test harness — RINA Recursive Level Model visualizer

A **headless regression net** for the app. The app itself is still a static, no-build site (open `index.html`);
this folder is **dev-only tooling** and changes nothing about how the app runs.

## Run it

```bash
npm install          # one-time: installs playwright-core (dev dependency)
npm test             # run the full suite headless
npm run test:headed  # same, but with a visible browser (HEADLESS=0)
npm run check        # node --check js/*.js  +  User Guide mirror drift guard
npm run gen:guide    # regenerate docs/user/user-guide.html from the User Guide source
```

Requires a Chromium that Playwright can drive. The harness auto-resolves, in order:
1. `CHROMIUM_PATH` env var (if set and exists),
2. a cached Playwright Chromium (`~/Library/Caches/ms-playwright/chromium-*` on macOS, `~/.cache/...` on Linux),
3. `playwright-core`'s own resolution.

If none is found, install one: `npx playwright install chromium` (or set `CHROMIUM_PATH`).

The renderer runs under software GL (swiftshader) so it works without a GPU. Exit code is non-zero if **any**
check fails or a spec throws — safe for a pre-commit / CI gate.

## What it covers

Each spec runs in its own **isolated browser context** (fresh `localStorage` → factory defaults every time). The
model build is **retried** (software GL can drop a frame), and **any** `console.error`/`pageerror` fails the spec.

| Spec | Covers |
|---|---|
| `01-boot` | Global API surface (functions) + key DOM ids + factory attribute defs all present (canary for refactors). |
| `02-themes` | Light/dark both apply and actually re-skin the page; render runs under each. |
| `03-lifecycle` | Build → close → full unbox; Level-1 substrate kept; `serializeBaseTopology` carries the level model. |
| `04-buttons` | Inspect-tool enable/disable; Resource-Inspector/Bulk-Edit active glow + mutual-exclusion cross-refresh; Details active class; Initialize glow off once built. |
| `05-panels` | viz-group collapse/expand; inspection drawer open/close; Controls-tab hide/show. |
| `06-manager-tabs` | One-open-at-a-time controller + tab click; all-closed default; counts. |
| `07-dim-hide-overlays` | Dim-opacity slider drives the global; overlay checkbox toggles the active set + legend. |
| `08-resource-inspector` | Scope, full-width dropdown, empty-level→nothing, row drill-down + scene highlight, Edit→Back-to-Inspector. |
| `09-bulk-edit` | Drawer opens, category picker + affected-count, drawer mutual-exclusion with the Resource Inspector. |
| `10-attributes-validation` | `validateAttributeValue` type rules + **no factory default is a false positive**. |
| `11-persistence` | Export schema v6; topology JSON round-trip + re-hydrate; attribute defs persist to localStorage. |
| `12-static-html` | (no browser) inspect tools ship `disabled`; script load order is correct. |
| `13-state-reset` | `clearNetwork()` resets ALL interaction modes/drawer/selection state; app rebuilds after teardown (T2). |
| `14-persistence-hardening` | `safeLocalSet` survives a throwing localStorage; import warns on version mismatch but still loads; malformed import fails gracefully (T3). |
| `15-architecture-snapshot` | `getArchitectureSnapshot()` is pure JSON, matches `serializeBaseTopology()`, and mutating it doesn't change live state (T5). |
| `16-machine-picking` | A machine-cube click selects the machine (not a converging physical link); mid-body link clicks still select the link. |
| `17-ri-button-glow` | Resource Inspector "Edit this process" green glow + "Close" red glow (dark-only since the light theme was removed). |
| `19-css-baseline` | Dark-theme computed-style baseline (42 elements × 21 props) — the gate that proves the B2 CSS cleanup didn't change the dark appearance. Re-bless with `UPDATE_CSS_BASELINE=1`. |
| `20-min-allocation` | Process-attribute constraint auto-allocate **minimums**: `minAllocation` floor per included process + `leftOutMin` for role/level-excluded processes; built-ins unchanged; builder round-trips both fields + tooltips. |
| `21-tooltips` | Uniform custom tooltip: `#appTooltip` created + `pointer-events:none`; hover (after delay) + focus show; mousedown hides; native `title` absorbed → `data-tip`; delegation works on dynamically-added controls; static `TOOLTIPS` map stamps a control. |
| `22-tour` | Guided tour: `#startTourBtn` present + `.scene-hidden` toggles with viz visibility; Start opens overlay/card/spotlight; role=dialog + focus + counter; Next/Back navigate; steps reveal panels (Playground/Overlays); Esc & Finish tear down, **restore panels to their pre-tour state, and do NOT reset the page** (mid-build work preserved; the `renderTopologyReset` stub asserts it's never called). |
| `23-late-app-endpoints` | Auto-mode application endpoints are selected LATE + on DISTINCT machines: build yields exactly N `application` endpoints on N distinct machines (floor guard), total ≥ N, bridging happened, Level-1 substrate intact; N=2 minimum honored; never exceeds N. |
| `24-tutorials` | Interactive tutorials: `#tutorialsBtn` in `#siteHelpToggles` + `.scene-hidden` toggles with viz; menu opens + lists tutorials; starting one shows the card/spotlight; manual step advances on Next; **guided-focus** blocks clicks outside the spotlight but allows the target; a click-gated step advances only on the real action (blocked click doesn't); Esc exits + RESTORES the user's pre-tutorial work (applyConfig spy); `tutEnsureModel` auto-builds + unboxes. |
| `25-docs` | **User Guide** reader: `#userGuideBtn` in `#siteHelpToggles`, labelled; opens `#docOverlay` with one TOC link per `HELP_GUIDE` section + all sections rendered; opening writes nothing to storage; TOC navigable; **Download** builds a self-contained printable HTML doc (full `<!DOCTYPE>`, inline CSS only, Print action, every section); ×/Esc/backdrop all close. |
| `26-slicing-realization` | **Slicing membership** is exactly the selected link's realization: builds a dense model in-place (`renderRINA`→`autoBuildLevelModel`) so relays have multiple branches, then for every realization-bearing layer asserts `computeSliceMembers().procs` == the link's independently-computed realization (no bridge-sibling extras); on a partial-relay link, the relay node is kept while the off-path branch is excluded. Guards the relay-fan-out regression. |

(Spec `18-panel-dark-in-light` was removed when the light theme was deleted — the floating panel is now simply dark.)

## User Guide & its in-repo mirror

The user-facing **User Guide** is authored as data in `js/help-content.js` (`HELP_GUIDE`) and rendered by the
in-app reader (`js/docs-viewer.js`). A committed, browsable copy lives at **`docs/user/user-guide.html`** — the same
self-contained, light-themed HTML the reader's **Download** button produces, generated from the same source.

**It does not regenerate automatically.** After editing `HELP_GUIDE`, run **`npm run gen:guide`** and commit the
updated `docs/user/user-guide.html`. If you forget, the drift guard in **`npm run check`**
(`node scripts/gen-user-guide.cjs --check`) fails with a reminder — so a stale mirror can't ship silently as long as
`check` runs before a commit/merge. (The live in-app reader + Download are always current; only the committed file
needs the regen.)

## Add a spec

Create `tests/specs/NN-name.cjs`:

```js
module.exports = {
  build: true,            // runner builds + unboxes the model before run() (omit/false if not needed)
  // allowConsoleErrors: true,   // only for specs that deliberately trigger errors (e.g. malformed-input tests)
  async run({ page, t, h }) {
    const value = await page.evaluate(() => /* read DOM / call a global / inspect state */ 42);
    t.eq('my check', value, 42);
    // t.ok(name, cond, detail) · t.eq · t.ge · t.match(str, regex) · t.fail · t.skip
  },
};
```

Specs run in filename order. The runner adds a `model builds + unboxes` check (for `build:true`) and a
`no console/page errors` check automatically.

## Notes / known constraints
- App state lives in the page's global scope (no modules), so specs read it via `page.evaluate` (globals are
  directly referenceable) and verify effects through the DOM, computed styles, globals, and the JSON export.
- 3D mouse-picking is intentionally avoided (unreliable headless); behaviors are driven through the real global
  functions and DOM handlers instead.
