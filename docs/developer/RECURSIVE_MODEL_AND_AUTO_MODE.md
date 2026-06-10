# Recursive Level Model & Auto Mode

> **The most important doc for anyone touching the model.** Part A is the **rules/invariants** (the law). Part B is the
> **auto-mode build pipeline** in technical detail with `file:line`. Part C is a worked example + glossary + removed
> legacy. **Last verified: 2026-06-09** against `js/level-model.js` (~3100 lines), `js/bridge-split.js`,
> `js/topology-attributes.js`.
>
> See also: [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md) (the object shapes) · [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Part A — The model & its rules

### The big idea

A RINA network is **one kind of layer (a "Level"/DIF) repeated by scope**. This app builds that recursion **bottom-up**
from a physical topology:

- **The Wire** — machines + physical cables (parallel cables between a pair = separate **lanes**).
- **Level 1** — a **1:1 mirror** of the Wire: one layer per cable lane.
- **Higher Levels** — each relays lower-level links into **wider-scope** links. A relay is built by combining processes
  into a **bridge**; "lock a level" makes the relays contract and a new Level rise above.
- **Close recursion** — builds the final top **application Level**.

The objects (full shapes in [STATE_AND_PERSISTENCE.md](STATE_AND_PERSISTENCE.md)): **layer** = one link at one band;
**process** = one endpoint at one band (its `lowerProcessIds[0]` is the riser down a level); **bridge** = a relay node
combining same-machine processes; **terminal** = a non-bridge process; **transit** = a bridge member.

### The canonical rules (invariants — do not break)

1. **Per-cable Level 1 (R1).** `buildLevelModelLevel1` (`level-model.js:174`) creates **one layer per cable lane**,
   `cableId = "<pairKey>#<lane>"`, `realization.type:'physical'`, `realizedBy:[]` (base case). Level 2 is an editable
   1:1 clone (`buildLevelModelLevel2` `:203`).

2. **Bridge validity = reach ≥2 distinct far machines.** `bridgeFarEndsValid(lm, procs)` (`:1121`) returns
   `union(far machines of the members).size >= 2` (`:1128`), where `procFarMachines` (`:1098`) is a process's
   different-machine endpoints. If every member leads to the *same* far machine, the "relay" would only self-loop — there's
   nothing to relay *between* — so it's blocked. (This **replaced** the older, too-strict "pairwise disjoint / share-any"
   rule, which silently lost parallel routes — e.g. A–B + B–C×2 legitimately yields **two A–C routes**.)

3. **Rise & merge.** Locking a level runs `generateNextLevel` (`:1255`):
   - **Survived layers** (both endpoints are terminals) rise to band N+1 unchanged.
   - **Consumed layers** (≥1 transit endpoint) stay at band N and become the **`realizedBy`** of the new contractions.
   - **One risen process per terminal — "Option A"** (`:1340`): a terminal reachable by many routes becomes **one**
     endpoint at N+1 carrying **many** links (routes multiply *links*, not endpoint *processes* — this stops the
     application-endpoint count from exploding). The band-N terminal stays as the realization the riser points down to.
   - `mergeRedundantLevels` (`:1440`) collapses redundant intermediate copies.

4. **Per-route contractions.** The route-graph DFS enumerates every loop-free terminal→terminal route through ≥1 bridge;
   **each distinct route becomes ONE contraction** at N+1 whose `realizedBy` = exactly the band-N layers it consumed
   (`:1379`). So parallel cables and alternate bridge paths each get their own link, and a higher link composes its
   QoS/SLA from the **exact** cables it uses.

5. **Loop-free realization invariant.** `realizationIsLoopFree(lm, layerIds)` (`:1157`) = the flattened realization is a
   **simple machine path**: `s.machines.size >= 2 && s.cables === s.machines.size - 1` (`:1159`). Every route is
   *enumerated* (so its endpoints rise and app endpoints never strand), but **only loop-free routes become real links**
   (`:1384` skips building a loopy one). Trade-off: in a sparse topology an endpoint whose only route would loop is left
   **unconnected ("island")** — raising Wire Link Density usually gives it a clean route.

6. **Realization signature.** `layerRealizationSignature` (`:1411`) gives "the same underlying link" a stable identity
   (physical → `cableId`; lift → the thing it lifted; contraction → `route:` + sorted child signatures). It drives the
   merge dedupe **and** SLA keying: **SLA targets are keyed by signature**, so a lift chain across bands shares ONE
   target. Don't re-key SLA per (band, link).

7. **Never lift Level 1.** `mergeRedundantLevels` may collapse redundant copies at band ≥2 but **never removes the
   band-1 substrate** — Level 1 is the only Level that touches the Wire and is always kept.

8. **Derived QoS (R3).** A level link's metrics come from the **exact realizing cables** (+ relay machines), not just its
   covered scopes. `deriveLevelLayerAttributes(layer)` (`:2265`) flattens the realization (`levelLayerRuleContext`
   `:2213`) and composes via the **derivation rule engine** (`evaluateDerivationRule` / `DERIVATION_PRESET_RULES`, in
   `topology-attributes.js`). Built-ins: bandwidth = min, latency = sum, reliability = product × relay reliability, etc.
   See [SUBSYSTEMS.md](SUBSYSTEMS.md).

9. **App endpoints rise to the top.** Processes marked `appMarked` carry up to the top band (even as strays if all their
   routes were loop-rejected, `:1393`), so application endpoints never strand below the top.

10. **Unbox is view chrome, not state.** How far you've unboxed (`setUnboxProgress`, `bridge-split.js:153`) is not part of
    the saved model — collapsing/expanding never changes structure.

11. **SLA / overlays are unboxed-only** for SLA pass/fail (the verdicts are evaluated on the final per-link realization);
    ribbon/halo overlays work anytime. See [SUBSYSTEMS.md](SUBSYSTEMS.md).

---

## Part B — The auto-mode pipeline (the centerpiece)

### Inputs

The Wire comes from the configurator (Physical Nodes, Wire Link Density, Topology Seed) via `renderRINA`
(`rendering.js:158`). The auto build then reads:

- **Bridge Density `k`** — `getBridgeDensityK()` (`:2621`); seeded default if the user hasn't set it.
- **Bridge Seed** — seeds the relay/endpoint PRNG (defaults to the topology seed).
- **App Endpoints `n`** — `getAutoAppCount()` (`:2626`), clamped to `[2, autoAppMax()]`; `autoAppMax = max(2, floor(0.5
  × pool))` (`:2608`).

### The call chain

```
autoBuildLevelModel()            level-model.js:2743   validate + reset + Level 1/2 + read k,n
  ├─ buildLevelModelLevel1()      :174                 one layer per cable lane (1:1 Wire mirror)
  ├─ buildLevelModelLevel2()      :203                 editable clone
  └─ autoFinishBuild(lm, k, …)    :2824                the per-band loop ↓
       ├─ autoEligibleBridgeMachines(lm, band)  :2720  machines with ≥2 combinable procs spanning ≥2 far
       ├─ autoMachineCombinableProcs(lm, …)     :2726  the untouched procs that span ≥2 far machines
       ├─ pickCount = min(eligible, max(1, ceil(eligible/k)))  :2839   ← the density formula
       │   pickCount = min(pickCount, cand − Nfloor)           :2840   ← floor guard (keep ≥ n app candidates)
       ├─ autoShuffle(eligible, autoRng(`auto-bridge-L${band}`))  :2842   seeded pick
       ├─ combineProcessesIntoBridgeCore(lm, ids)  :1162   make the relay (re-checks bridgeFarEndsValid)
       └─ generateNextLevel()      :1255                rise & merge → next band
       (loop until no more bridges form)
  ├─ autoSelectAppEndpoints(lm, n) :2669               LATE: mark ≤n app endpoints on the top band
  └─ closeRecursionCore(lm)        :1533               final auto-bridge + roles + allocate + appBand
  (then collapse to the Wire; the user Unboxes to reveal)
```

### Step detail

- **Bridge density** — `pickCount = ⌈eligible ÷ k⌉` (`:2839`), so **smaller k ⇒ more relays per Level** (a taller, more
  contracted model). It's then capped by `cand − Nfloor` (`:2840`) so bridging never consumes the machines needed for
  the `n` app endpoints — at most one candidate is lost per bridge.

- **Seeded determinism** — `autoRng(context)` (`:2634`) + `autoShuffle` (`:2639`, seeded Fisher–Yates) make the relay and
  endpoint choices reproducible from the **Bridge Seed**. Same inputs + seeds ⇒ identical model. (Tests use this to build
  deterministically — e.g. `tests/specs/26-slicing-realization.cjs` sets seeds, then `renderRINA` + `autoBuildLevelModel`.)

- **`generateNextLevel` internals** (`:1255`):
  - terminals vs transit by `marks.bridgeGroupId`; survived = both terminals (`:1266`).
  - a **route-graph** where bridges are single nodes (`R:<bridgeGroupId>`) and terminals are `T:<procId>`; band-N layers
    are edges; DFS enumerates terminal→terminal routes through ≥1 bridge (`:1295`).
  - **`ROUTE_SAFETY = getMaxRoutesPerLevel()` (default 64, `:1290`)** is a **build cap**: when contractions hit it, a new
    route is dropped and `routeCapHit` is flagged (`:1316`) + logged (`:1334`). Raise "Max routes / level" and rebuild.
  - each route → a contraction with `realizedBy` = consumed layers; **only loop-free routes build a link** (`:1384`);
    endpoints rise either way (lineage preserved). Then `mergeRedundantLevels`.

- **Late application endpoints** — `autoSelectAppEndpoints(lm, n)` (`:2669`) runs **after all bridging**, on the **top
  band**. Round 1 prefers **distinct machines** (≤1 endpoint per machine, seeded); round 2 is a round-robin fallback if
  `n` exceeds the distinct-machine count. If it can't place `n`, a soft warning surfaces — *"only X of Y application
  endpoints could be placed — too few distinct endpoint machines"* (`:2791`, with a fuller line in the Details report
  `:2803`). Apps are selected late (not pre-marked on band 2) so bridging runs on the full pool first.

- **Close recursion** — `closeRecursionCore` (`:1533`): auto-bridges any remaining stragglers, assigns roles
  (application vs stray), **allocates per-process resources** (machine budgets), sets `appBand`, and validates ≥1
  endpoint. After this `closed = true`.

- **Reveal** — the model starts collapsed onto the Wire; `setUnboxProgress(p)` (`bridge-split.js:153`,
  `applyUnboxProgress` `:210`) animates the Levels rising. This is pure view state.

### Partial / manual builds

The Playground does the same operations by hand: Lock Physical Plane → mark **Application** / **Select Bridge → Combine**
(re-checks `bridgeFarEndsValid`) → **Lock Level** (`generateNextLevel`) → **Close Recursion**. `Initialize` on a partial
build *continues* per-process (preserves touched marks, fills the rest, additive apps). Same invariants throughout.

---

## Part C — Worked example, glossary, legacy

### A worked example (the User-Guide diagram, made concrete)

Wire `A–B–C–D–E` (single cables). Mark B, C, D's processes and bridge them:
- **Level 1**: four cables A–B, B–C, C–D, D–E (one layer each).
- **Level 2**: B relays A↔C, D relays C↔E → links **A–C** and **C–E** (`realizedBy` = their two L1 cables each).
- **Level 3**: C relays A↔E → link **A–E** (`realizedBy` = the two L2 links).

Each higher link's realization is a simple path (cables = machines − 1), so all are loop-free and built. Slicing A–E
reveals exactly this chain down to the four cables (and only the relays on the path — see
[SUBSYSTEMS.md](SUBSYSTEMS.md) → Slicing).

### Glossary

**Wire** physical machines+cables · **cable/lane** one physical link (`cableId = pairKey#lane`) · **Level/band** one DIF
layer · **layer** one link at one band · **process** one endpoint at one band · **riser** `lowerProcessIds[0]`, the link
down a level · **bridge/relay** a combined-process transit node · **terminal/transit** non-bridge / bridge-member ·
**survived/consumed** rose unchanged / became a contraction's `realizedBy` · **contraction** one link per loop-free route
· **realizedBy** the lower layers a link is built from · **signature** stable "same underlying link" id · **app endpoint**
a marked process that rises to the top · **island** an endpoint left unconnected because its only route would loop.

### Design rationale (why it's like this)

- **Loop-free** guarantees valid forwarding (no machine revisited) — at the cost of some islands in sparse topologies.
- **Per-route contractions + exact `realizedBy`** let a high-level link's QoS/SLA come from the precise cables it uses,
  and let parallel/alternate paths each be their own link.
- **One risen process per terminal (Option A)** keeps the application-endpoint count sane when many routes exist.

### Removed legacy — do not resurrect

- The legacy **"Wire + DIF" build** (`calculateOverlayHubs` / `buildRecursivePlanesFromSelection` / `randomEndpoints`)
  was deleted; the Recursive Level Model is the only mode.
- The old **"disjoint far ends / share-any"** bridge rule (superseded by rule A.2 above).
- The **Path Count** attribute (the `×count` overlay badge remains, but the stored attribute is gone).

## Keep this in sync

When you change the build pipeline, a rule, or an invariant, update this doc **and** verify the `file:line` anchors in
the same change (line numbers drift — re-grep the function names). Pair structural changes with a headless check that the
model still builds + closes (see [TESTING_DEBUGGING.md](TESTING_DEBUGGING.md)).
