# RINA Recursive Level Model Visualizer

An interactive, single-page **3D visualizer** for the **RINA Recursive Level Model**. Describe a physical network ("the
Wire"), and the app builds the recursive layer hierarchy on top of it — then **unbox** it to see how every higher-level
link is realized from lower-level links, all the way down to physical cables.

**🌐 [Live site](https://mled.bu.edu)**

## Quick start

It's a **static, no-build site** — just open it:

```bash
# either: open the file directly
open index.html            # macOS  (or double-click it)

# or: serve it (any static server works)
python3 -m http.server     # then visit http://localhost:8000
```

No bundler, no framework, no install needed to run. (The `package.json` is **dev-only** — it provides the test harness;
see *Development*.)

## What's in here

```
index.html        the app (loads js/*.js in order)
styles.css        all styling (dark theme)
js/               the application (vanilla JS + Three.js r128, one global scope, no modules)
docs/
  developer/      ⭐ developer & coding-agent documentation (start at AGENT_CONTEXT.md)
  user/           user-guide.html — a generated, printable copy of the in-app User Guide
tests/            headless Playwright regression harness (dev-only) + tests/README.md
scripts/          build-free helper scripts (e.g. the User-Guide mirror generator)
package.json      dev-only: the test harness (changes nothing about how the app runs)
```

## Documentation

- **Using the app?** Click **User Guide** in the top-right of the running app (or open `docs/user/user-guide.html`) — a
  full reference manual with a printable download.
- **Working on the code (human or AI agent)?** Read **[`docs/developer/`](docs/developer/)** — a self-contained set that
  explains the architecture, the recursive-model rules + auto-mode pipeline, the state/persistence, every subsystem, how
  to extend it, and how to test/debug it. **Start at [`docs/developer/AGENT_CONTEXT.md`](docs/developer/AGENT_CONTEXT.md).**

## Development

```bash
npm install        # one-time: installs playwright-core (dev dependency)
npm test           # run the full headless suite (strict: 0 console errors)
npm run check      # node --check js/*.js  +  the User-Guide mirror drift guard
npm run gen:guide  # regenerate docs/user/user-guide.html from the in-app guide source
```

See [`tests/README.md`](tests/README.md) for the spec list and how to add a test.

### Keeping the User Guide mirror in sync

`docs/user/user-guide.html` is **generated** from the in-app User Guide source (`js/help-content.js`). It does **not**
update automatically — after editing the guide content, run **`npm run gen:guide`** and commit the result. The drift
guard in **`npm run check`** fails if the committed mirror is stale, so it can't silently fall behind.

## AI-Assisted Development

This project was created using Claude Code as an AI-assisted development tool. The author defined the project vision, 
requirements, architecture, functionality, and design direction, and reviewed and approved the resulting implementation.

## License

MIT.