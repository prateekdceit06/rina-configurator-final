# Developer Documentation — RINA Recursive Level Model Visualizer

> **Purpose.** This folder is the **single source of truth for developers and coding agents.** It is written to be
> self-contained: a new developer (human or AI) should be able to read it cold — with no chat history and no other
> context — and understand the project well enough to **debug it, extend it, and continue work safely.**
>
> **Last verified: 2026-06-09.** Each doc carries its own last-verified date. Claims are checked against the live code,
> with `file:line` pointers where they help you navigate.

---

## Start here (recommended reading order)

| Order | Read | Why |
|---|---|---|
| 1 | **[AGENT_CONTEXT.md](AGENT_CONTEXT.md)** | The 60-second mental model, the **standing conventions you must follow**, the working agreement, and the current handoff (what's built / pending / next). Read this first — it's the "what every contributor must know" file. |
| 2 | **[ARCHITECTURE.md](ARCHITECTURE.md)** | What the app is, how the standalone (no-bundler, no-modules) Three.js app is wired, the **script load order**, and the file map (what each `js/*.js` owns). |
| 3 | **[RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md)** | The heart of the domain: the **Recursive Level Model rules** (the invariants) and the **auto-mode build pipeline** in technical detail. The most important doc for anyone touching the model. |
| 4 | **[STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md)** | The canonical state objects (`baseTopology`, `levelModel`, `currentRenderState`), their shapes, the export schema, and the `localStorage` keys. |
| 5 | **[SUBSYSTEMS.md](SUBSYSTEMS.md)** | A per-feature map — attributes, QoS, SLA, overlays, Application Level, slicing, Bulk Edit, save/load, export/import, UI modes/picking/unboxing — with key functions and gotchas. |
| 6 | **[EXTENDING.md](EXTENDING.md)** | How-to recipes: add an attribute, an overlay, a panel, a persisted field, a test spec — and the keep-in-sync checklist for each. |
| 7 | **[TESTING_DEBUGGING.md](TESTING_DEBUGGING.md)** | How to run/verify, the regression checklist, a symptom→cause debugging playbook, and the known risks / fragile areas / tech debt. |

**If you only have five minutes:** read [AGENT_CONTEXT.md](AGENT_CONTEXT.md), then skim
[ARCHITECTURE.md](ARCHITECTURE.md).
**If you're about to change the model or the build:** read
[RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md) end-to-end first.
**If you're adding a feature:** read [EXTENDING.md](EXTENDING.md) and the keep-in-sync rules in
[AGENT_CONTEXT.md](AGENT_CONTEXT.md).

---

## The repo at a glance

- A **standalone, single-page** RINA Recursive Level Model visualizer — **vanilla JS + Three.js (r128), no bundler, no
  framework, no modules.** Open `index.html` (works from `file://` or any static server).
- Source: `index.html` + `styles.css` + the `js/*.js` files (all share **one global scope**, loaded in order — see
  [ARCHITECTURE.md](ARCHITECTURE.md)).
- A **dev-only** `package.json` provides a headless Playwright test harness (`npm test`, `npm run check`) — it does not
  change how the app runs. See [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md) and `tests/README.md`.
- **User-facing** docs (the in-app User Guide) are a *separate* system: authored in `js/help-content.js`, rendered by
  `js/docs-viewer.js`, mirrored to `docs/user/user-guide.html`. That's for end-users; **this folder is for developers.**

## The single source of truth

`docs/developer/` is the **canonical, durable** developer reference. An older `docs/base/` set (which mixed reference
with point-in-time working logs and history) was **consolidated into this folder and removed** — its durable content
lives here now; the dated history remains in git. If you find a stray reference to `docs/base/`, treat `docs/developer/`
as authoritative.

## Keep these docs in sync

These docs describe real code. **When you add, change, or remove a feature/panel/button, update the matching doc in the
same change** — the same standing rule that applies to tooltips, the tour, the tutorials, and the User Guide (see
[AGENT_CONTEXT.md](AGENT_CONTEXT.md) → *Standing conventions*). A stale developer doc misleads the next agent; treat it
as part of the feature, not an afterthought.
