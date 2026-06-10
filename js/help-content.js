'use strict';
// ============================================================================================
// User Guide content — the SINGLE SOURCE OF TRUTH for the in-app documentation reader
// (js/docs-viewer.js) AND the generated docs/user/ mirror (scripts/gen-user-guide.cjs).
//
// Pure data, no DOM — so it loads via a <script> tag in the browser (the app runs from file://,
// where fetch() of local files is blocked) AND can be `require()`d in Node by the mirror generator.
//
// Keep it USER-FACING (not developer): explain what a feature is FOR, WHEN to use it, and the
// rules/nuances — with short paragraphs, step workflows, example scenarios, and callouts.
//
// ⭐ KEEP THE GUIDE IN SYNC: when a feature / panel / button is added, changed, or removed, update
// the matching section here in the SAME change (sibling rule to tutorials / tooltips / the tour).
//
// SCHEMA
//   HELP_GUIDE = [ section, ... ]
//   section = { id, title, icon?, blocks:[ block, ... ] }      // id = stable TOC anchor (kebab-case)
//   block types (the `t` field):
//     { t:'p',     text }                                   paragraph — inline **bold**, `code`, _italic_
//     { t:'h',     text }                                   sub-heading inside a section
//     { t:'steps', items:[ text, ... ] }                   numbered workflow
//     { t:'list',  items:[ text, ... ] }                   bullet list
//     { t:'callout', kind:'tip'|'note'|'warn'|'example', title?, text }   highlighted box
//     { t:'table', headers:[...], rows:[[...], ...] }       comparison table
//     { t:'diagram', title?, svg:'<svg…>' }                inline SVG/CSS diagram (no bitmaps)
//     { t:'divider' }
// ============================================================================================

const HELP_GUIDE = [
    {
        id: 'welcome', title: 'Welcome', icon: '👋',
        blocks: [
            { t: 'p', text: 'This is the **RINA Recursive Level Model visualizer** — a tool for building a network topology and watching how its higher-level connections are *recursively* constructed from lower-level ones, in 3D.' },
            { t: 'p', text: 'This guide is the **reference manual**: it explains what each feature is for, when to use it, and the rules and subtleties behind the scenes. For a hands-on, click-along walkthrough, use the **Tutorials** button instead — the two complement each other.' },
            { t: 'callout', kind: 'tip', title: 'Four ways to get help', text: 'The **Tutorials** button runs interactive, action-gated walkthroughs · the **Start Tour** button narrates the main workflow · hovering most controls shows a **tooltip** · and this **User Guide** is the full reference. You can open and close this guide anytime without affecting your work.' },
        ],
    },
    {
        id: 'what-is-rina', title: 'Understanding RINA', icon: '🧩',
        blocks: [
            { t: 'p', text: 'You don’t need to know RINA to use this site, but a little background makes everything click. **RINA** — short for **Recursive InterNetwork Architecture** — grows from one idea, captured by Robert Metcalfe back in 1972: **networking is just inter-process communication (IPC)**. If every layer is really only helping processes talk to each other, you don’t need many *different* layers — you need **one kind of layer, used over and over**.' },
            { t: 'h', text: 'The traditional view: a stack of different layers' },
            { t: 'p', text: 'Classic networks (the OSI / TCP-IP stack) are a fixed pile of *unlike* layers — link, network (IP), transport (TCP), and so on — each a separate protocol with its own job. A lot of networking’s friction comes from stitching these different layers together.' },
            { t: 'h', text: 'The RINA view: one layer, repeated by scope' },
            { t: 'p', text: 'RINA replaces them with a single repeating building block: the **DIF** (Distributed IPC Facility) — a set of cooperating processes that provide communication over a certain **scope** (a single link, a region, end-to-end…). Every DIF uses the **same mechanisms**; only its **policies** are tuned to its scope’s conditions — capacity, delay, loss.' },
            { t: 'p', text: 'Crucially, a DIF doesn’t carry bits itself — it uses the **DIFs beneath it** as its “wires”, exactly as an app uses the network. In fact the processes that *make up* a DIF are themselves just applications of the DIF below. Stack that, and you get the **recursion**.' },
            { t: 'diagram', title: 'Each higher-level link is realized by the two below it — so scope widens as rank rises (rank ↑ ⇒ scope ↑).', svg:
                `<svg viewBox="0 0 680 280" width="100%" style="max-width:660px" fill="none" stroke="currentColor" font-family="system-ui,sans-serif" aria-hidden="true">
  <!-- scope guide on the right -->
  <line x1="650" y1="240" x2="650" y2="66" stroke="currentColor" stroke-width="1.5" stroke-opacity="0.55"/>
  <text x="666" y="153" fill="currentColor" stroke="none" font-size="11" opacity="0.7" text-anchor="middle" transform="rotate(90 666 153)">scope &amp; rank increase ↑</text>
  <!-- physical machines + links -->
  <g stroke-width="1.5">
    <line x1="110" y1="232" x2="210" y2="232"/><line x1="240" y1="232" x2="340" y2="232"/>
    <line x1="370" y1="232" x2="470" y2="232"/><line x1="500" y1="232" x2="600" y2="232"/>
    <circle cx="95" cy="232" r="14" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="225" cy="232" r="14" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="355" cy="232" r="14" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="485" cy="232" r="14" fill="currentColor" fill-opacity="0.12"/>
    <circle cx="615" cy="232" r="14" fill="currentColor" fill-opacity="0.12"/>
  </g>
  <g fill="currentColor" stroke="none" font-size="11" font-weight="700" text-anchor="middle">
    <text x="95" y="236">A</text><text x="225" y="236">B</text><text x="355" y="236">C</text><text x="485" y="236">D</text><text x="615" y="236">E</text>
  </g>
  <text x="345" y="262" fill="currentColor" stroke="none" font-size="10" text-anchor="middle" opacity="0.65">physical links — B, C, D relay between the lower DIFs (built as “bridges”)</text>
  <!-- Level 1: four narrow per-link DIFs -->
  <g stroke-width="1.5">
    <rect x="80" y="158" width="160" height="30" rx="7" fill="currentColor" fill-opacity="0.07"/>
    <rect x="210" y="158" width="160" height="30" rx="7" fill="currentColor" fill-opacity="0.07"/>
    <rect x="340" y="158" width="160" height="30" rx="7" fill="currentColor" fill-opacity="0.07"/>
    <rect x="470" y="158" width="160" height="30" rx="7" fill="currentColor" fill-opacity="0.07"/>
  </g>
  <g fill="currentColor" stroke="none" font-size="10" text-anchor="middle">
    <text x="160" y="177">L1 · A–B</text><text x="290" y="177">L1 · B–C</text><text x="420" y="177">L1 · C–D</text><text x="550" y="177">L1 · D–E</text>
  </g>
  <!-- Level 2: two DIFs, each over two L1 links -->
  <g stroke-width="1.5">
    <rect x="80" y="108" width="290" height="30" rx="7" fill="currentColor" fill-opacity="0.13"/>
    <rect x="340" y="108" width="290" height="30" rx="7" fill="currentColor" fill-opacity="0.13"/>
  </g>
  <g fill="currentColor" stroke="none" font-size="11" text-anchor="middle">
    <text x="225" y="127">Level 2 · A–C</text><text x="485" y="127">Level 2 · C–E</text>
  </g>
  <!-- Level 3: one DIF over the whole path -->
  <rect x="80" y="58" width="550" height="30" rx="7" fill="#14b8a6" fill-opacity="0.18" stroke="#14b8a6" stroke-width="1.5"/>
  <text x="355" y="77" fill="#0d9488" stroke="none" font-size="12" font-weight="700" text-anchor="middle">Level 3 — host-to-host DIF · A → E (widest scope)</text>
</svg>` },
            { t: 'callout', kind: 'note', title: 'DIF = “Level”, relay = “bridge” in this app', text: 'This site calls each DIF a **Level**. **Level 1** mirrors the physical links one-to-one (narrow, per-hop); each higher Level relays them into **wider-scope** links — in the picture above, every Level-2 link is realized by two Level-1 links, and the Level-3 link by two Level-2 links, down to the Wire. A relay — a router-like element that forwards between the lower DIFs — is built here by combining processes into a **bridge**.' },
            { t: 'h', text: 'Higher layers have wider scope' },
            { t: 'p', text: 'Each layer has a **rank** and a **scope**. As you go **up**, the scope gets **wider** — a top-Level link can span the whole path, while a bottom-Level link covers just one physical hop. You add more layers exactly where you want *more control* over a tricky stretch (say a lossy wireless segment): a narrower-scope layer can apply policies tuned to it. More layers, more control.' },
            { t: 'h', text: 'An everyday analogy' },
            { t: 'p', text: 'A **national courier** promises “a parcel anywhere in the country.” It keeps that promise using **regional hubs**, which use **local vans**, which drive the **actual roads**. The same service — *deliver a parcel* — offered at national, regional, and local scope. The widest scope sits on top; the physical roads are at the bottom. RINA is that idea, for networks.' },
            { t: 'h', text: 'Why visualize it?' },
            { t: 'p', text: 'Recursion is elegant, but it is genuinely hard to *picture* how one top-level connection is actually realised through layers of relays and links, down to physical cables. This site builds that recursive structure from a physical topology and lets you **unbox** it — watch the Levels rise out of the network and see exactly how each higher-level link maps to the links beneath it.' },
            { t: 'callout', kind: 'tip', title: 'The one mental model to keep', text: 'A link on a higher Level is **not a wire** — it’s a service provided by the Level below, itself built from the Level below that, down to the physical **Wire**. Making that chain visible is what this whole app is for.' },
        ],
    },
    {
        id: 'layout', title: 'The screen at a glance', icon: '🗺️',
        blocks: [
            { t: 'p', text: 'The window has three areas you’ll keep returning to.' },
            { t: 'diagram', title: 'Where everything lives', svg:
                `<svg viewBox="0 0 520 230" width="100%" style="max-width:520px" fill="none" stroke="currentColor" aria-hidden="true">
  <rect x="14" y="14" width="492" height="40" rx="7" fill="currentColor" fill-opacity="0.10" stroke-width="1.5"/>
  <rect x="14" y="64" width="150" height="152" rx="7" fill="currentColor" fill-opacity="0.07" stroke-width="1.5"/>
  <rect x="176" y="64" width="330" height="152" rx="7" fill="#14b8a6" fill-opacity="0.10" stroke="#14b8a6" stroke-width="1.5"/>
  <g fill="currentColor" stroke="none" font-size="12" font-family="system-ui,sans-serif">
    <text x="26" y="39">Configurator — nodes, density, seed, Render, Save / Export…</text>
    <text x="26" y="92" font-weight="700">Control</text><text x="26" y="108" font-weight="700">panels</text>
    <text x="26" y="132">Playground</text><text x="26" y="148">Unboxing</text>
    <text x="26" y="164">Inspect &amp; Edit</text><text x="26" y="180">Overlays …</text>
    <text x="300" y="144" fill="#0d9488" font-weight="700" text-anchor="middle">3D visualization</text>
  </g>
  <g fill="currentColor" stroke="none" font-size="11" font-family="system-ui,sans-serif" opacity="0.7">
    <text x="430" y="36">help cluster ↗</text>
  </g>
</svg>` },
            { t: 'list', items: [
                'The **configurator** (top) — set up and render a topology; also Save / Load and Export / Import live here.',
                'The **control panels** (bottom-left, collapsible) — build, inspect, edit, overlay, recolour, and analyse the model.',
                'The **3D visualization** — the model itself; orbit, zoom, and click things to inspect them.',
            ] },
            { t: 'p', text: 'Up in the top-right corner sits a small **help cluster** — the **User Guide** (this manual), **Tutorials** (hands-on), and **Start Tour** (a narrated walkthrough). It tucks away when the visualization fills the screen.' },
            { t: 'steps', items: [
                'In the configurator, set the number of machines and the link density, then click **Render Topology**.',
                'Open the **Unboxing** panel, click **Initialize**, then **Unbox** to reveal the recursive Levels.',
                'Use **Inspect & Edit**, **Overlays**, and the analysis panels to explore the result.',
            ] },
            { t: 'callout', kind: 'example', title: 'A typical first session', text: 'Render a small topology → Initialize → Unbox → turn on a bandwidth overlay to spot the weakest links → open the **Application Level** and check whether a connection between two machines meets its requirements.' },
        ],
    },
    {
        id: 'configure', title: 'Configure & render a topology', icon: '⚙️',
        blocks: [
            { t: 'p', text: 'Everything starts from the **configurator** at the top. Here you describe the physical network — **the Wire**: a set of machines connected by cables. The recursive Levels are built *on top of* this later.' },
            { t: 'h', text: 'The three topology inputs' },
            { t: 'table', headers: ['Input', 'What it does', 'Range (default)'], rows: [
                ['**Physical Nodes**', 'How many machines sit on the Wire.', '2–150 (5)'],
                ['**Wire Link Density**', 'How many nearby machines each one connects to. Higher = a meshier network with more redundant paths between machines.', '1–10 (1)'],
                ['**Topology Seed**', 'Fixes the otherwise-random layout so it’s reproducible. The **↻** button next to it re-rolls just the seed.', '≥ 1 (1001)'],
            ] },
            { t: 'callout', kind: 'tip', title: 'Reproducibility', text: 'Two people who enter the **same** Physical Nodes, Wire Link Density, and Topology Seed get the **exact same** Wire. Share those three values (or just the seed, if the other two match) to reproduce a layout precisely — handy for comparing notes or reporting an issue.' },
            { t: 'h', text: 'Render Topology' },
            { t: 'p', text: '**Render Topology** (re)builds the Wire from the current inputs and gives you a clean starting point. It resets to a fresh state — so it **discards any unsaved build or edits** — while keeping your typed configurator values. Use it to start over, or after changing the inputs.' },
            { t: 'callout', kind: 'warn', title: 'Render clears unsaved work', text: 'Because Render starts fresh, any model you’ve built and not saved is lost. If you want to keep it, **Save** it (browser) or **Export** it (file) first — see *Saving, sharing, import/export*.' },
            { t: 'callout', kind: 'note', title: 'Sensible minimums', text: 'A topology needs at least **2 machines** and a density of at least **1** to build anything. If you enter less, those values are nudged up to the minimum and you’re told what changed.' },
            { t: 'steps', items: [
                'Set **Physical Nodes** (how many machines).',
                'Set **Wire Link Density** (how connected they are).',
                'Optionally set or **↻** re-roll the **Topology Seed**.',
                'Click **Render Topology** — the Wire appears in the 3D view, ready to build on.',
            ] },
            { t: 'callout', kind: 'example', title: 'Want visible multipath?', text: 'If you want several routes between machines (so higher-level links have interesting realizations to explore), raise **Wire Link Density** to 3–4 before rendering. A density of 1 gives a sparse, mostly single-path network.' },
        ],
    },
    {
        id: 'camera', title: 'Moving around the 3D view', icon: '🎥',
        blocks: [
            { t: 'p', text: 'Once a topology is rendered, the 3D view is yours to explore. The controls just above the visualization move the **camera** — they never change the model, so explore freely.' },
            { t: 'h', text: 'Orbit, pan, zoom' },
            { t: 'list', items: [
                '**Orbit** — drag anywhere on the model to rotate around it.',
                '**Zoom** — hold **Alt/Option** or **Shift** and scroll, to zoom toward the pointer. (A plain scroll just scrolls the page.)',
                '**Pan** — turn on **Pan Mode**, then drag to slide the whole scene sideways instead of orbiting. The button reads **Rotate Mode** while panning is on — click it to switch back.',
            ] },
            { t: 'callout', kind: 'tip', title: 'Why the scroll modifier', text: 'Plain scrolling moves the *page*; **Alt/Shift + scroll** zooms the *scene*. That split means you won’t accidentally zoom while scrolling down to read a panel.' },
            { t: 'h', text: 'Lock, reset, snapshot, hide' },
            { t: 'list', items: [
                '**View lock** — lock the camera to a flat plane: **Top**, **Front**, or **Side** (or **Free Orbit**). Great for a clean, undistorted read; pan, zoom, and Move Nodes still work while locked.',
                '**Reset View** — snap the camera back to the default framing and unlock it. Use it whenever you’ve lost your bearings.',
                '**Save image** — export the current view as a **PNG**. A small dialog lets you include the overlay layer, use a transparent background, and pick the quality.',
                '**Hide Control Panels** — slide the whole panel column off-screen for an unobstructed view. Every panel keeps its exact state; click the tab again to bring them back.',
            ] },
            { t: 'callout', kind: 'example', title: 'A paper-ready diagram', text: 'Lock to the **Top** view, **Hide Control Panels** for an uncluttered scene, frame it nicely, then **Save image** — a clean top-down picture of the topology you can drop into a report.' },
        ],
    },
    {
        id: 'building', title: 'Building the recursive model', icon: '🏗️',
        blocks: [
            { t: 'p', text: 'With a Wire in place, you build the recursive Levels on top of it. There are two ways: **automatically** from seeds (fast), or **by hand** in the Playground (full control). Either way you end up with a model you can **unbox** to reveal its Levels.' },
            { t: 'h', text: 'Build automatically — the Unboxing panel' },
            { t: 'p', text: 'The Unboxing panel builds the whole recursive model in one step. A few inputs shape it:' },
            { t: 'table', headers: ['Input', 'What it does'], rows: [
                ['**Bridge Density (k)**', 'How aggressively processes are combined into relays at each Level — about **⌈eligible machines ÷ k⌉** relays per Level. A *smaller* k means *more* relays (a taller, more contracted model).'],
                ['**Bridge Seed** (↻)', 'Makes the random relay + endpoint choices reproducible. Defaults to the topology seed; re-roll to get a different selection.'],
                ['**App Endpoints**', 'The minimum number of application endpoints to place (at least **2**), spread across **distinct** machines.'],
            ] },
            { t: 'steps', items: [
                '**Initialize** — builds the entire recursive model from the seeds. It starts collapsed onto the Wire, and a short summary appears (with a **Details** link for the full per-machine report).',
                '**Unbox** — reveals the Levels rising out of the Wire, one band at a time. The same button becomes **Pause / Continue** while it plays, and **Restart** once fully revealed.',
            ] },
            { t: 'list', items: [
                'The **slider** scrubs the reveal by hand — collapsed at 0, fully unboxed at 100.',
                '**Collapse** / **Expand** snap the model fully down or fully open instantly (no animation).',
                '**Move Nodes** lets you drag machines (and their whole stack) to rearrange the layout — the button reads **Done Moving** while active.',
                'The reveal/animation **speed** lives in the View Controls panel.',
            ] },
            { t: 'callout', kind: 'note', title: 'Unboxing is just a view', text: 'How far you’ve unboxed is *view chrome* — it isn’t part of the saved model. Collapsing or expanding never changes the structure, only how much of it you’re looking at.' },
            { t: 'h', text: 'Build by hand — the Playground' },
            { t: 'p', text: 'The Playground gives you full control: lay out the Wire yourself, then mark and combine processes Level by Level.' },
            { t: 'steps', items: [
                '*(Optional)* **Clear Topology** to start from an empty plane, then **Add Node** to drop machines and **Add Link** to connect them (**Delete Node / Delete Link** fix mistakes).',
                '**Lock Physical Plane** — freezes the Wire and generates **Level 1** (the 1:1 mirror) plus an editable **Level 2**. The button then becomes **Reset Physical Plane**.',
                'On the editable Level, mark processes: **Application** turns a process into an application endpoint; **Select Bridge → Combine** merges two-or-more *same-machine* processes into a relay. **Clear marks** removes a mark.',
                '**Lock Level → Next** — the relays contract and a new Level rises above; unchanged links carry up.',
                'Repeat marking and locking until you’re done, then **Close Recursion** — it builds the final top application Level, finishing the model.',
            ] },
            { t: 'callout', kind: 'tip', text: '**Focus current level** recenters the camera on the Level you’re editing. You can also go back and **re-edit a locked Level** if you change your mind.' },
            { t: 'divider' },
            { t: 'h', text: 'Three rules that shape the model' },
            { t: 'p', text: 'The build follows a few invariants. Knowing them explains *why* the model sometimes looks the way it does.' },
            { t: 'callout', kind: 'note', title: '1 · Why some processes won’t bridge', text: 'A bridge merges same-machine processes into one **relay**. It’s only valid if, between them, the combined processes reach **at least two different far machines**. If every selected process leads to the *same* far machine, the “relay” would just loop back to one place — there’s nothing to relay *between* — so it’s blocked. **Example:** two processes on B that both go to C can’t bridge (B↔C loop); but one going to A and one to C *can* — that becomes a real **A–C** relay.' },
            { t: 'callout', kind: 'note', title: '2 · Why some endpoints stay unconnected (“islands”)', text: 'When forming a higher-level link, the app expands it into the chain of lower-level links it would ride on, all the way down. It keeps the link **only if that chain is a simple path — it never passes through the same machine twice**. Routes that would loop are dropped, which guarantees loop-free forwarding. The trade-off: in a sparse or awkward topology, an endpoint whose *only* route would loop can end up **unconnected**. Adding links (higher Wire Link Density) usually gives endpoints a loop-free route.' },
            { t: 'callout', kind: 'note', title: '3 · Level 1 is special', text: '**Level 1 is the one Level that mirrors the physical Wire exactly** — one process per link-end, one layer per cable. Every Level above it is an *abstraction* built from the Levels below; higher Levels never reference physical cables directly. That’s why Level 1 is always present and never merged away.' },
        ],
    },
    {
        id: 'inspect-edit', title: 'Inspecting & editing the model', icon: '🔎',
        blocks: [
            { t: 'p', text: 'The **Inspect & Edit** panel holds four tools for reading and changing the model you’ve built. Click an object in the 3D view to work with it.' },
            { t: 'list', items: [
                '**Show Details** — turn it on and click any object (machine, link, process, or virtual link) to read its full attributes, including derived QoS. Read-only — nothing changes.',
                '**Edit** — click an object to change its attribute values in a form. For a machine or process, a capacity read-out updates live and warns if you exceed the machine’s budget.',
                '**Bulk Edit** — change many objects at once (see below).',
                '**Resource Inspector** — a read-only diagnostic that finds which process is over-using a machine’s budget (see below).',
            ] },
            { t: 'h', text: 'Bulk Edit' },
            { t: 'p', text: 'Bulk Edit changes a whole group in one go. You choose the targets two ways:' },
            { t: 'list', items: [
                'By **category + level** — e.g. all physical links, all processes on a Level, all bridges, all application endpoints, or all SLA targets.',
                'By **picking objects in the scene** — multi-select exactly the ones you want.',
            ] },
            { t: 'p', text: 'Then set the values one of three ways: a single **fixed value** for everything; **Random in range** (min/max + a seed → a reproducible spread of values); or **Copy from object** (lift the values off one object you click). **Apply** writes to every target (after a confirm); **Undo last** reverts the most recent batch.' },
            { t: 'h', text: 'Resource Inspector' },
            { t: 'p', text: 'When a machine is over budget, the Resource Inspector tells you *which process* is responsible. Scope it **by machine** or **by Level**, optionally filter to **Over-budget only**, then drill into a process to see its allocation vs the machine’s capacity — and jump to it in the 3D view. From there, **Edit this process** opens the edit form so you can fix the allocation.' },
            { t: 'callout', kind: 'tip', title: 'Save vs “Back to Inspector”', text: 'In the Resource Inspector’s edit form, **Save Changes** writes your new value *and* returns you to the inspector. **← Back to Inspector** returns *without* saving. So if you lower an allocation to fix an over-budget, you must click **Save** — going Back discards it.' },
        ],
    },
    {
        id: 'attributes', title: 'Attributes — the deep dive', icon: '🏷️',
        blocks: [
            { t: 'p', text: 'Attributes are the properties every object carries — a machine’s compute, a link’s bandwidth, a virtual link’s latency. This chapter is the reference for how they behave, including the parts that surprise people.' },
            { t: 'h', text: 'Scopes & types' },
            { t: 'p', text: 'Every attribute has a **scope** (what it describes) and a **type** (what kind of value it holds).' },
            { t: 'list', items: [
                '**Scopes:** Machine / Node · Physical Link · Process · Virtual Link.',
                '**Types:** number · probability · percentage · enum · boolean · text.',
            ] },
            { t: 'callout', kind: 'note', title: 'Values are validated by type', text: 'Each type enforces its own rule before a value is saved: a **probability** must be 0–1, a **percentage** 0–100, a **cores** number must be a whole number ≥ 1, an **enum** must be one of its listed options, and so on. Invalid values are rejected at the point of entry — they never reach the model.' },
            { t: 'h', text: 'Read-only (model-managed) attributes' },
            { t: 'p', text: 'A few attributes are **computed by the model** and shown read-only — you can’t edit them in Edit/Bulk/Profiles, and you can’t delete or rename them in Attribute Management:' },
            { t: 'list', items: [
                '**Process Role** — ingress/egress port, application endpoint, or bridging. Set by *how you marked and built* the process, not by hand.',
                '**Level** — which Level a process lives on. Determined by the build.',
                '**Inherited Machine Reliability** — a process always mirrors its host machine’s reliability. It’s inherited, not set per-process — change the machine’s reliability and every process on it follows.',
            ] },
            { t: 'callout', kind: 'note', title: 'Why they’re locked', text: 'These are read-only because the model *derives* them. If you could edit them, the picture could contradict the build (a process labelled “Level 3” while sitting on Level 2, say). They update automatically as you build and mark — which is exactly what you want.' },
            { t: 'h', text: 'Attributes that can’t be deleted' },
            { t: 'p', text: 'A set of **structural** attributes are load-bearing — the build and the QoS calculations depend on them (bandwidth, latency, the derived link metrics, the built-in resources, and so on). They can’t be deleted, and **Reset to defaults** always keeps them. Your own custom attributes can be deleted freely.' },
            { t: 'h', text: 'Delete, recycle bin & restore' },
            { t: 'p', text: 'Deleting a custom attribute doesn’t lose its data: the definition goes to the **Deleted attributes** recycle bin, and each object’s saved value is kept. **Restore** brings it back — same id, same values. **Reset to defaults** restores the curated default set; the **+/−** toggle on each row decides whether Reset keeps that attribute.' },
            { t: 'callout', kind: 'warn', title: 'Re-creating a deleted attribute’s name', text: 'Attributes are tracked by an **id derived from their name**. If you add a new attribute with the **same name and scope** as one you deleted, the app asks you to choose: **Restore** the old one (recovers its id *and* its saved values) or **Create new** (a fresh attribute with a new id, leaving the deleted one in the bin). So re-typing a deleted name does **not** silently resurrect the old attribute — you decide whether it’s the same attribute or a new one.' },
            { t: 'h', text: 'Custom virtual-link attributes (derivation formulas)' },
            { t: 'p', text: 'A **virtual-link** attribute can be **derived** — computed automatically from a physical attribute along the path that realizes the link. When you add one (scope = Virtual Link), a formula builder appears. Start from a **preset**:' },
            { t: 'table', headers: ['Preset', 'Meaning', 'Typical use'], rows: [
                ['**Bottleneck**', 'The worst (minimum) value along the path.', 'Effective bandwidth'],
                ['**Additive**', 'The sum along the path.', 'End-to-end latency'],
                ['**Best**', 'The best (maximum) value.', '—'],
                ['**Average**', 'The mean across the hops.', '—'],
                ['**Reliability / Loss**', 'Combine per-hop probabilities (product / complement).', 'Path reliability, loss rate'],
            ] },
            { t: 'p', text: 'Or open **Advanced** to choose the source attribute, how to treat each hop, the fold operation (min / max / sum / mean / product), an optional final step, and even fold over the relay machines. A **live preview** shows the result on a sample link as you build the rule.' },
            { t: 'callout', kind: 'note', title: 'If the source attribute is deleted', text: 'A derivation points at its source attribute **by id**. If you delete that source, the derived attribute reads as blank (no value) until you **restore** the source or pick a new one — restoring **auto-re-links** it. (The built-in link metrics are derived too, but their formulas are canonical and shown read-only, so you can’t break them.)' },
            { t: 'h', text: 'Machine resources & constraints' },
            { t: 'p', text: 'A machine has a **budget** — compute and buffer — shared by the processes on it. Those built-ins are **constraints**: the sum of every process’s allocation must stay within the machine’s capacity (minus a small headroom). You can define **your own** resource the same way: add a machine attribute and a process attribute, and link them with a constraint (a GPU pool, say). A constraint can limit to certain roles/Levels, **warn or hard-block** on overflow, and **auto-allocate** a fair share.' },
            { t: 'callout', kind: 'example', title: 'Find and fix an over-allocation', text: 'A machine glows red (over budget). Open the **Resource Inspector**, drill into the greediest process, **Edit this process**, lower its allocation, and **Save** — the red clears and the machine is back within budget.' },
        ],
    },
    {
        id: 'overlays', title: 'Overlays (Attribute View)', icon: '🎨',
        blocks: [
            { t: 'p', text: 'The **Overlays** panel paints the model with information. Instead of clicking objects one at a time, you switch on an overlay and *see* a value across the whole network — thick ribbons for fast links, big halos for heavy processes, pass/fail badges where requirements are met or missed. It’s how you spot patterns and outliers at a glance.' },
            { t: 'p', text: 'The panel is **built from your attributes**, not a fixed list: every numeric attribute that can be shown turns into a toggle. Add a custom numeric metric and it appears here automatically; attributes that can’t be mapped to a value (text, enums, or a derived metric whose source was deleted) are left out.' },
            { t: 'h', text: 'The two kinds of overlay' },
            { t: 'list', items: [
                '**Link Views** — color **ribbons** drawn along the links, sized by a **virtual-link** metric (bandwidth, latency, reliability, or any custom derived link metric). Thicker = larger value.',
                '**Process/Machine Views** — color **halos** around processes and glow boxes on machines, sized by a **process or machine** numeric attribute (compute, buffer, reliability, or your own). Bigger = larger value.',
            ] },
            { t: 'callout', kind: 'tip', title: 'Turn on more than one', text: 'You can enable several views at once — say a bandwidth ribbon *and* a compute halo — to see how two metrics line up across the model. The **Controls** at the bottom of the panel tune label size, ribbon thickness/opacity, and halo size so a busy scene stays readable.' },
            { t: 'h', text: 'Badges' },
            { t: 'p', text: 'Separate from the value overlays, four text **badges** label the scene:' },
            { t: 'table', headers: ['Badge', 'Shows'], rows: [
                ['**Link name**', 'Each link’s endpoint machines (e.g. *N0–N3*). On expanded lanes only.'],
                ['**×count**', 'The number of routes a clubbed link stands for — shown only when *Show Possible Paths* is off.'],
                ['**Machine name**', 'The machine names (*Node N*) beside the nodes.'],
                ['**Level name**', 'The Level label (*Level N*) at the left of each band.'],
            ] },
            { t: 'h', text: 'SLA pass/fail badges' },
            { t: 'p', text: 'Under **SLA Categories** you can switch on a badge that marks each link **pass / fail / no-target** against an SLA category you’ve defined (see *Defining the model — the manager panels*). It’s the quickest way to see where the network meets its service levels and where it falls short.' },
            { t: 'callout', kind: 'note', title: 'Link & Process overlays anytime — SLA needs full unboxing', text: 'The ribbon and halo overlays (and the badges) work at any time, **including before you unbox** — they show on the Wire too. **SLA pass/fail badges are different:** they only appear once the model is **fully unboxed**, because the verdicts are evaluated on the final per-link realization. If the SLA badges look empty, unbox the model all the way (slider to 100, or **Expand**).' },
            { t: 'h', text: 'The legend & recoloring' },
            { t: 'p', text: 'A **legend** at the bottom of the panel lists every active view with its color swatch and scale (ribbon thickness / halo size = relative value). **Click a swatch to recolor** that overlay — useful when two overlays clash or you want a specific metric to stand out.' },
            { t: 'callout', kind: 'note', title: 'Plays nicely with Dim Levels', text: 'When you dim a Level (in **View Controls**) or view a slice, the overlays on the dimmed bands fade right along with them — so the overlay you care about stays bright on the Level you’re focused on, instead of the whole model competing for attention.' },
            { t: 'callout', kind: 'example', title: 'Spot the bottleneck links', text: 'Unbox the model, switch on the **bandwidth** Link View, and let the ribbons render. The thinnest ribbons are your lowest-bandwidth links — the likely bottlenecks. Add the **SLA** badge for a throughput category and the failing links light up directly.' },
        ],
    },
    {
        id: 'manager-panels', title: 'Defining the model — the manager panels', icon: '🗂️',
        blocks: [
            { t: 'p', text: 'Tucked in the configurator is a row of four **manager panels** — a tab bar where only one opens at a time. This is where you define the *vocabulary* of your model: what attributes exist, what service levels mean, what an application connection requires, and reusable value bundles. Changes here ripple through the whole app — Edit forms, Overlays, the Application Level verdict, and import/export.' },
            { t: 'list', items: [
                '**Attribute Management** — define the attributes objects carry.',
                '**Link SLA Categories** — define pass/fail service-level bands for link metrics.',
                '**Application Requirements** — define what a connection between machines must satisfy.',
                '**Profile Management** — define reusable bundles of attribute values.',
            ] },
            { t: 'h', text: 'Attribute Management' },
            { t: 'p', text: 'The home of every attribute. **Add** a new one (name, scope, type, unit, default); **✎ edit** a row inline; **delete** a custom attribute (it goes to the recycle bin, values kept); and **Reset Defaults** to restore the curated default set.' },
            { t: 'list', items: [
                'The **+/−** toggle on each row controls whether **Reset Defaults** keeps it — your curated snapshot, not a fixed factory list.',
                'A **recycle bin** holds deleted attributes; **Restore** brings one back with its id and saved values, or delete it forever.',
                'Model-managed rows (**Role**, **Level**, **Inherited Reliability**) are fully **locked**; structural built-ins lock their **name & type** but let you tweak units/defaults. (See *Attributes — the deep dive* for the full rules.)',
            ] },
            { t: 'h', text: 'Link SLA Categories' },
            { t: 'p', text: 'An **SLA category** is a named service-level test on a **virtual-link metric** — pick the metric, say whether **higher or lower is better**, and set the threshold bands. Once defined, it shows up as a togglable **pass/fail badge** in Overlays and as a target you can bulk-assign per link.' },
            { t: 'callout', kind: 'warn', title: 'If a category’s metric is deleted', text: 'A category points at an attribute. Delete that attribute and the category’s metric reads **“⚠ none”** — the category survives but can’t evaluate until you pick a new metric (or restore the deleted one). The **Metric** is editable inline so you can repoint it.' },
            { t: 'h', text: 'Application Requirements' },
            { t: 'p', text: 'A **requirement** is a named condition a connection must meet — a metric, a direction (**at least** / **at most**), and a target value (e.g. *“Min Bandwidth ≥ 50 Mbps”*). These drive the **Application Level** verdict: when you pick a source and destination, each underlying link is checked against the active requirements to decide pass / partial / fail.' },
            { t: 'h', text: 'Profile Management' },
            { t: 'p', text: 'A **profile** is a reusable **bundle of attribute values** for one scope — e.g. a *“high-end machine”* profile carrying its compute/buffer/reliability, or a *“fiber link”* profile carrying bandwidth/latency/loss. Apply it to objects to set them all at once instead of typing values repeatedly. Read-only model-managed attributes are excluded (the model owns those).' },
            { t: 'h', text: 'Resetting & sharing your definitions' },
            { t: 'p', text: 'Each panel keeps its **own curated-defaults snapshot**, and its **Reset** restores from that snapshot. The reset dialog lists exactly what will be removed or restored and warns that it **can’t be undone**.' },
            { t: 'callout', kind: 'note', title: 'These definitions travel with Export', text: 'Everything you define here is part of the **Global configuration** in Export/Import (separate from your saved *Architectures*). On import, globals **merge by id** — a matching id updates, a new id is added, the rest of yours is untouched — and you get a **per-entry choice** on each conflict, so importing a colleague’s setup never silently clobbers yours. See *Saving, sharing, import/export*.' },
        ],
    },
    {
        id: 'app-level-slicing', title: 'Application Level & Slicing', icon: '🛰️',
        blocks: [
            { t: 'p', text: 'Two analysis workspaces sit on top of a finished model. **Application Level** answers *“can these two machines talk well enough?”* **Slicing** answers *“show me exactly how this one link is built.”* They’re mutually exclusive with the Playground and with each other — opening one tidies the others away.' },
            { t: 'callout', kind: 'note', title: 'Both need a closed model', text: 'These workspaces operate on a **closed** (fully built) model. If your model is closed but collapsed, opening one **expands it instantly** so you can see what you’re analysing — no need to unbox by hand first.' },
            { t: 'h', text: 'Application Level' },
            { t: 'p', text: 'Open the **Application Level** panel and a render-only **Application Plane** appears above the top Level — one node per machine that hosts an application endpoint. Click **Enable SRC/DST selection**, then pick a **source** machine and a **destination** machine on that plane. The app evaluates the connection between them.' },
            { t: 'p', text: 'The verdict is one of four, computed over the underlying top-Level links that directly connect the two machines, checked against your **Application Requirements**:' },
            { t: 'table', headers: ['Verdict', 'Meaning'], rows: [
                ['**All pass**', 'Every candidate link meets all requirements.'],
                ['**Some pass**', 'At least one — but not all — links meet the requirements.'],
                ['**Fail**', 'No candidate link meets the requirements.'],
                ['**None**', 'There’s nothing to judge — no connecting links, or none left after exclusions.'],
            ] },
            { t: 'p', text: 'Below the verdict is a **per-link list**: each candidate link shows a *met X / Y* badge, and clicking it opens a detail view with the actual metric values lined up against each requirement. A **− / +** button lets you **exclude** a link from the verdict (it stays visible but greyed) — useful for ruling out a path you don’t care about and re-judging on the rest.' },
            { t: 'callout', kind: 'tip', title: 'Requirements come from the manager panel', text: 'The conditions checked here are the **Application Requirements** you defined in the manager panel (a metric + *at least* / *at most* + a target). Add or tighten a requirement there and the Application Level verdict updates against it.' },
            { t: 'h', text: 'Export to Slice' },
            { t: 'p', text: '**Export to Slice** hands the connection you’re looking at — its kept (non-excluded) underlying links, tagged pass/fail — straight to the **Slicing** workspace. It switches you over and shows those links in an *app-import* view, where you can filter to just the **passing** or **failing** ones and read the requirement chips. It’s the bridge from *“this connection partly fails”* to *“let me see how the failing links are actually built.”*' },
            { t: 'divider' },
            { t: 'h', text: 'Slicing' },
            { t: 'p', text: 'A higher-level link is never a real wire — it’s realized by a chain of lower-level links, down to the physical Wire. **Slicing** makes that chain visible. Click **Select links**, pick one or more virtual links in the scene, and the app reveals their full **recursive realization** — every lower-level link, process, and bridge that builds them, all the way to Level 1.' },
            { t: 'list', items: [
                '**Extract Slice** — fades the rest of the model away and frames just the slice, so you can study it in isolation. A draggable **“Viewing a slice”** badge marks the mode.',
                '**Merge** — fades the rest of the model back in and returns to the full view (your selection is kept).',
                '**Dim others** — a slider that controls how much the non-slice parts fade while a slice is selected.',
                '**Physical** — a toggle that keeps the whole physical Wire bright even while slicing, so you always see the cables underneath.',
                '**Save Slice** — exports just the slice as a **self-contained JSON** (its own little model that unboxes on its own), named like `rina-slice-12links-5nodes.json`.',
            ] },
            { t: 'callout', kind: 'example', title: 'Trace a failing connection to the cable', text: 'In Application Level, a connection comes back **Some pass**. Click **Export to Slice**, filter to the **failing** links, then **Extract Slice** — now you’re looking at exactly the lower-level links and relays that build the part that fell short, down to the physical hops you might need to upgrade.' },
        ],
    },
    {
        id: 'saving-sharing', title: 'Saving, sharing, import/export', icon: '💾',
        blocks: [
            { t: 'p', text: 'There are two ways to keep your work: **Save** it in this browser, or **Export** it to a file. The difference matters when you want to share.' },
            { t: 'h', text: 'Save & Load (this browser)' },
            { t: 'list', items: [
                '**Save as New** — stores the current model and configuration in this browser.',
                '**Load Saved Config & Render** — picks a saved configuration and renders it.',
            ] },
            { t: 'callout', kind: 'warn', title: 'Saved configs don’t leave this browser', text: 'Save / Load use the browser’s local storage, so a saved configuration is **only on this computer, in this browser** — another person (or another browser) can’t see it. To **share** a model or send it for help, you must **Export** it to a JSON file and have them **Import** it.' },
            { t: 'h', text: 'Export JSON' },
            { t: 'p', text: '**Export JSON** opens a checklist so you choose what goes in the file:' },
            { t: 'list', items: [
                '**Global configuration** — always included (your attribute definitions, SLA categories, application requirements, profiles, the recycle bin, and view/overlay settings). It’s the shared *vocabulary* of your models.',
                '**Current playground** — checked by default; the model you’re working on now.',
                '**Architectures** — your other saved configurations; tick the ones you want.',
            ] },
            { t: 'callout', kind: 'tip', title: 'Globals-only export', text: 'Untick every architecture and you export **just the Global configuration** — a clean way to share your attribute/SLA/requirement setup without sending any specific topology. The file is named meaningfully (e.g. `rina-global-config-2026-06-09.json`, or after the architecture name when you include one).' },
            { t: 'h', text: 'Import JSON' },
            { t: 'p', text: '**Import JSON** lets you pick, row by row, what to bring in — grouped **Global configuration** first, then **Architectures**. Nothing is forced on you: every row is opt-in.' },
            { t: 'callout', kind: 'note', title: 'How merging works (merge by id)', text: 'Imported globals **merge by id**: an entry whose id matches one of yours **updates** it, a new id is **added**, and everything else of yours is **left alone**. Where an import would overwrite something you have, you get a **per-entry choice** — keep yours or take theirs — so a colleague’s import never silently clobbers your setup. If the file came from a different version, you’ll see a **version-mismatch warning** (it still imports — just check the result).' },
            { t: 'callout', kind: 'example', title: 'Share a setup without clobbering', text: 'You’ve refined your SLA categories and want a teammate to use them. **Export** globals-only and send the file. They **Import**, see each category as a row (with a heads-up on any that collide with theirs), accept the ones they want, and keep their own architectures untouched.' },
        ],
    },
    {
        id: 'colors-view', title: 'Colors & View Controls', icon: '🎚️',
        blocks: [
            { t: 'p', text: 'Two panels fine-tune how the model *looks*, without changing what it *is*. The **Colors** panel sets the palette; **View Controls** sets the layout, line styles, multipath display, dimming, and grids. Both are purely visual — nothing here alters attributes or structure.' },
            { t: 'h', text: 'Colors' },
            { t: 'p', text: 'Recolor any part of the scene to suit your eye or a report’s style. The panel has a **per-Level color** for each band (the Wire, each Level, and the Application Level) plus a few special-purpose colors:' },
            { t: 'table', headers: ['Color', 'What it tints'], rows: [
                ['**Selection Highlight**', 'Every object you select — across **Show Details, Edit, Bulk Edit, and Slicing**. One color for all selection feedback.'],
                ['**Bridging Process**', 'Processes combined into a relay (a bridge).'],
                ['**Application Plane**', 'The machine nodes on the Application Plane.'],
                ['**Auto-selected Endpoint**', 'Endpoints the build chose automatically (e.g. stray survivors).'],
            ] },
            { t: 'callout', kind: 'note', title: 'Some colors are deliberately separate', text: 'The **Application Level Source / Destination** colors live with the Application Level panel, and Playground marking has its own colors. They’re kept distinct from the Selection Highlight on purpose — they carry *meaning* (which machine is the source, which process is a bridge), so they shouldn’t share the generic “you clicked this” color.' },
            { t: 'h', text: 'View Controls' },
            { t: 'p', text: 'Layout and spacing:' },
            { t: 'list', items: [
                '**Process gap** — spacing between split processes on the same machine.',
                '**Level spacing** — vertical gap between Levels (0 = a flat stack on the Wire).',
                '**Path spread** — fans overlapping multipath routes apart in 3D so parallel paths don’t overlap (0% = flat).',
            ] },
            { t: 'p', text: 'Line styles:' },
            { t: 'list', items: [
                '**Virtual link line** & **Strut line** — each a **Solid / Dashed / Dotted / Remove** dropdown. **Remove** hides those lines entirely (handy for decluttering). The physical Wire cables are always solid.',
                '**Animation speed** — how fast the unbox reveal and the level-rise play. (This is the speed the Unboxing panel uses.)',
            ] },
            { t: 'h', text: 'Multipath, dimming & grids' },
            { t: 'p', text: 'A higher-level link can stand for several underlying routes. These controls manage how many you draw and what’s emphasized:' },
            { t: 'table', headers: ['Control', 'Type', 'Effect'], rows: [
                ['**Max paths / pair**', 'Display cap', 'How many routes are kept per machine pair — redraws **live**.'],
                ['**Max lanes / link**', 'Display cap', 'How many parallel lanes are drawn per link — redraws **live**.'],
                ['**Max routes / level**', '**Build cap**', 'How many virtual links each Level may create — takes effect **on the next Lock Level / Initialize**, not live.'],
            ] },
            { t: 'callout', kind: 'warn', title: 'Max routes / level needs a rebuild', text: 'Unlike the two display caps, **Max routes / level** changes the *build*, so it does nothing until you rebuild (Lock Level or Initialize). A small note appears in the panel reminding you to rebuild when you change it.' },
            { t: 'list', items: [
                '**Show Possible Paths** — expands each link into the underlying multipath fan (capped by the two display caps). You can choose which Levels show the fan.',
                '**Dim Levels** — fade selected bands (or the Wire) so the Level you care about stands out; **Dim opacity** sets how faint dimmed bands get (0 = hidden, 1 = no fade).',
                '**Grid planes** — show a reference grid at the Wire and/or each band; **Grid opacity** controls all of them.',
            ] },
            { t: 'callout', kind: 'tip', text: 'Dimming pairs well with **Overlays** — dim every band except one, switch on a metric overlay, and you get an uncluttered read of a single Level.' },
        ],
    },
    {
        id: 'help-systems', title: 'Getting help — which to use', icon: '🧭',
        blocks: [
            { t: 'p', text: 'There are four ways to learn this tool, each suited to a different moment. Three sit in the **help cluster** at the top-right; the fourth is everywhere you hover.' },
            { t: 'table', headers: ['Help', 'Best when you want to…'], rows: [
                ['**Tutorials**', '*do* — a hands-on, click-along walkthrough that advances only when you perform each action. Each tutorial has a completion ✓, and you can reset or mark them done.'],
                ['**Start Tour**', '*be shown* — a narrated, spotlighted sweep of the main workflow. Sit back and watch; it doesn’t require you to act.'],
                ['**User Guide**', '*understand* — this reference manual: the why, the rules, and the nuances, with example scenarios. Skim the TOC or read end-to-end.'],
                ['**Tooltips**', '*a quick reminder* — hover almost any control for a one-line explanation. No clicking away from your work.'],
            ] },
            { t: 'callout', kind: 'tip', title: 'A good order', text: 'New here? Take the **Start Tour** for the lay of the land, run a couple of **Tutorials** to build muscle memory, and keep this **User Guide** open for the details. Lean on **tooltips** whenever you forget what a button does.' },
            { t: 'callout', kind: 'note', text: 'The help cluster tucks away when the visualization fills the screen, so it never blocks the model. Bring it back by widening the window or showing the control panels.' },
        ],
    },
    {
        id: 'faq', title: 'Tips, gotchas & FAQ', icon: '❓',
        blocks: [
            { t: 'p', text: 'Quick answers to the things that most often trip people up.' },
            { t: 'h', text: 'Why is a button greyed out?' },
            { t: 'p', text: 'Most controls have a **precondition**. Inspect/edit and the analysis tools need a **built model**; **Application Level** and **Slicing** need a **closed** model; **SLA pass/fail overlays** need a **fully unboxed** model. If something’s disabled, you usually need to build, close, or unbox first — the tooltip on the control often says which.' },
            { t: 'h', text: 'I rendered and lost my model!' },
            { t: 'p', text: '**Render Topology starts fresh** — it rebuilds the Wire and discards any unsaved build or edits (it keeps your typed inputs). Before rendering, **Save** (this browser) or **Export** (a file) anything you want to keep.' },
            { t: 'h', text: 'My colleague can’t see my saved model.' },
            { t: 'p', text: 'Saved configs live in **this browser’s local storage** — they don’t travel. To share, **Export JSON** and have them **Import JSON**. (This is also why, in a support chat, you’ll be asked to export a file rather than “share your save”.)' },
            { t: 'h', text: 'How do I reproduce someone’s exact topology?' },
            { t: 'p', text: 'Match the **Physical Nodes**, **Wire Link Density**, and **Topology Seed** (and **Bridge Seed** for the auto build). The same seeds + counts always produce the same structure — that’s what seeds are for.' },
            { t: 'h', text: 'My unbox progress wasn’t saved.' },
            { t: 'p', text: 'That’s by design — **how far you’ve unboxed is just view chrome**, not part of the model. Saving/exporting stores the structure and attributes; reopen it and unbox again to any point.' },
            { t: 'h', text: 'A link or endpoint isn’t connected.' },
            { t: 'p', text: 'The build keeps a higher-level link only if its full realization is a **simple path** (it never revisits a machine), which guarantees loop-free forwarding. In a sparse topology, an endpoint whose only route would loop is left **unconnected**. Raising **Wire Link Density** usually gives it a clean route. (See *Building the recursive model*.)' },
            { t: 'h', text: 'Two processes won’t combine into a bridge.' },
            { t: 'p', text: 'A bridge needs something to relay *between*: the combined processes must reach **at least two different far machines**. If they all lead to the same place, there’s nothing to bridge and it’s blocked. (See *Building the recursive model*.)' },
            { t: 'h', text: 'An overlay or SLA badge is empty.' },
            { t: 'p', text: 'Ribbon/halo overlays work anytime, but **SLA pass/fail badges need a fully unboxed model**. Unbox all the way (slider to 100 or **Expand**). If a metric overlay is missing, its attribute may be non-numeric or its derivation source may have been deleted (restore the source).' },
            { t: 'callout', kind: 'tip', title: 'Still stuck?', text: 'Run the matching **Tutorial** for a hands-on walkthrough, hover the control for its **tooltip**, or find its chapter here in the **User Guide**. Between them, almost every question is a click away.' },
        ],
    },
];

// Browser global + Node export (for the docs/user mirror generator).
if (typeof window !== 'undefined') { window.HELP_GUIDE = HELP_GUIDE; }
if (typeof module !== 'undefined' && module.exports) { module.exports = { HELP_GUIDE }; }
