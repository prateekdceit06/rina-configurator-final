# Agent Context — start here

> **If you're a coding agent or a developer picking this project up cold, read this first.** It carries the things that
> aren't obvious from the code alone: the mental model, the conventions you must follow, how the maintainer likes to
> work, and where things stand. It exists so the project can be continued by anyone, with **no chat history**.
> **Last verified: 2026-06-09.**

## 60-second mental model

A **standalone, single-page 3D visualizer** for the **RINA Recursive Level Model** (vanilla JS + Three.js r128, **no
bundler / no modules** — open `index.html`). You describe a physical network ("the Wire"); the app builds a **recursive
hierarchy bottom-up** (Level 1 mirrors the Wire; each higher Level relays lower links into wider-scope links) and lets
you **unbox** it to see how every high-level link is realized down to physical cables. Everything else — attributes,
QoS derivation, SLA, overlays, Application Level, slicing, Bulk Edit — exists to inspect that structure.

The model lives at **`baseTopology.attributes.levelModel`**, read via **`getLevelModel()`**. State is in a shared
**global scope** (reference by name; it's **not** on `window`). Full picture: [ARCHITECTURE.md](ARCHITECTURE.md).

## Standing conventions (follow these)

- **Color, not "colour."** American spelling everywhere — it matches the app's "Colors" panel.
- **Dark theme only.** The light theme was removed; `<body>` has no `data-theme`. Never add `body[data-theme="light"]`.
- **Refactor on a branch** off `main`, never directly on `main`.
- **⭐ Keep the help surfaces in sync.** When you add, change, or remove a feature / panel / button, update **all** of:
  tooltips (`tooltips.js`), the tour (`tour.js` `TOUR_STEPS`), the tutorials (`tutorials.js` `TUTORIALS`), and the User
  Guide (`help-content.js` `HELP_GUIDE`) — **in the same change**. After editing `HELP_GUIDE`, run **`npm run gen:guide`**
  to refresh `docs/user/user-guide.html` (drift-guarded by `npm run check`). Also update the matching `docs/developer/`
  file. A stale help surface or doc misleads the next person — treat it as part of the feature.
- **Record honest caveats in the docs.** After a task, write the unresolved/known-limitation/deliberate-scope notes into
  the durable `docs/developer/` files (not just chat).
- **Targets:** the Recursive Level Model is the only build mode (legacy "Wire + DIF" is gone). Persisted fields must be
  JSON-serializable and round-trip through save/load + export/import.

## How the maintainer likes to work

- **Design first.** For anything non-trivial, discuss the approach + trade-offs and get agreement **before** coding.
  Surface doubts and ask rather than assume.
- **One task at a time.** Implement a single task, then **stop**: summarize what changed, how to verify it, and any
  risks. Don't start the next task without explicit approval.
- **Verify after each step** with concrete steps (manual browser steps where relevant) — and run the headless suite.
- **The 0-console-error gate is real:** `npm test` must stay green with **zero** console/page errors.
- **Commit only when asked.** Don't push or commit on your own initiative.

## Where things stand (handoff)

The public repository starts from a **clean snapshot** — its prior development history was kept in a **private archive**,
so there's no `git log` here to mine. **Describe state by feature/behavior, never by commit hash.** The codebase is in a
fully-documented, all-green state (`npm test`).

Durable state:

- **User Guide** (user-facing, in-app) — complete: a reader overlay + a printable HTML download + a committed
  `docs/user/user-guide.html` mirror generated from `HELP_GUIDE`. See [SUBSYSTEMS.md](SUBSYSTEMS.md).
- **Slicing** — a slice shows **exactly** the selected link's realization (a touched relay's unrelated branches are
  excluded); regression `tests/specs/26-slicing-realization.cjs`.
- **Documentation** — this `docs/developer/` set is the single source of truth (an older `docs/base/` set was folded in
  and removed). A root `README.md` is the public front door.
- **`.claude/`** is untracked + gitignored (local agent settings).

**No open feature TODOs** — earlier deferred UI items (rotate-machine, shrink-viewport) were dropped. Next steps are
whatever the maintainer chooses.

## Read these next

- [ARCHITECTURE.md](ARCHITECTURE.md) — structure, load order, file map, key entry points.
- [RECURSIVE_MODEL_AND_AUTO_MODE.md](RECURSIVE_MODEL_AND_AUTO_MODE.md) — the rules + the auto-mode pipeline (read before
  touching the model).
- [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md) — state shapes, export schema, storage keys.
- [SUBSYSTEMS.md](SUBSYSTEMS.md) — per-feature map with `file:line`.
- [EXTENDING.md](EXTENDING.md) — how-to recipes + the keep-in-sync checklist.
- [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md) — how to run/verify, a debugging playbook, known risks.

## Keep this in sync

When a convention changes, the working agreement shifts, or the project state moves, update this file — it's the first
thing the next agent reads.
