# Development Guide

## 1. Requirements

- **Node.js 22 or newer** (`.nvmrc` pins 26, which CI uses) and **npm**.
- **just** ([installation](https://github.com/casey/just#installation)).
- A desktop browser with WebGL2 (Chrome, Firefox, Edge, Safari 17+).

## 2. Getting started

```sh
just install   # npm ci + husky hooks
just dev       # Vite dev server at http://localhost:5173 (add ?debug for the debug panel)
```

## 3. `just` recipes

| Recipe              | What it does                                                                                |
| ------------------- | ------------------------------------------------------------------------------------------- |
| `just install`      | `npm ci` (its `prepare` script installs the Husky hooks)                                    |
| `just dev`          | Start the Vite dev server                                                                   |
| `just build`        | Type-check and production build into `dist/`                                                |
| `just preview`      | Serve the production build locally                                                          |
| `just format`       | Prettier: write                                                                             |
| `just format-check` | Prettier: check only                                                                        |
| `just lint`         | ESLint                                                                                      |
| `just lint-fix`     | ESLint with `--fix`                                                                         |
| `just typecheck`    | `tsc --noEmit` (project references)                                                         |
| `just test`         | Vitest, single run                                                                          |
| `just test-watch`   | Vitest, watch mode                                                                          |
| `just coverage`     | Vitest with coverage report                                                                 |
| `just simulate`     | Run the balance bot (`scripts/simulate.ts`) and print the timeline (`--all` for every unit) |
| `just bench`        | Benchmark the grove (`scripts/bench-grove.ts`): layout, memory, spatial queries, streaming  |
| `just check`        | `format-check` + `lint` + `typecheck` + `test`. **Run before every push.**                  |

Every recipe wraps an `npm run` script, so the project also works without `just`.

## 4. Git hooks (Husky)

| Hook         | Runs                                                       |
| ------------ | ---------------------------------------------------------- |
| `pre-commit` | `lint-staged`: Prettier and ESLint `--fix` on staged files |
| `commit-msg` | `commitlint` with `@commitlint/config-conventional`        |
| `pre-push`   | `just check`                                               |

## 5. Conventions

### Code

- TypeScript `strict`, plus `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- **File names**: `kebab-case.ts`. **Types and classes**: `PascalCase`. **Functions and variables**: `camelCase`.
  **Constants**: `UPPER_SNAKE_CASE`.
- Use named exports only (no default exports).
- Every exported function, type and module gets a short JSDoc comment that explains _why_ and _what_, not _how_.
- Tests are colocated: `foo.ts` → `foo.test.ts`.
- Keep `sim/`, `core/`, `config/` and `world/` free of DOM and three.js imports.
- Balance numbers live in `config/` only. Never hard-code a price or rate elsewhere.
- Every procedural asset builder takes a `seed` and never uses `Math.random()` directly.
- **Player-facing text** lives in `src/i18n/` only: add each new text to `messages.en.ts` and `messages.es.ts` (the
  type check fails if one is missing) and show it with `t('section.key', { params })`. Static DOM labels use
  `translated()` from `ui/i18n-dom.ts` so they follow a language change. Never mix languages in one name. The debug
  panel and console logs stay in English.

### Git

- Use conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`, `chore:`, `perf:`, `style:`, `build:`,
  `ci:`.
- Use one branch per roadmap phase: `feat/phase-X-<short-name>`. See `AGENTS.md` for the full workflow (PR →
  supervisor review → squash merge → clean up).
- Pull requests tick the matching items in [ROADMAP.md](ROADMAP.md) and update any affected docs.

## 6. Continuous integration

A GitHub Actions workflow (`.github/workflows/ci.yml`) runs on pull requests and on pushes to `main`:

1. Checkout, then set up Node from `.nvmrc` with the npm cache.
2. `npm ci`.
3. Install `just`.
4. `just check`.
5. `just build`.

### Deployment

A second workflow (`.github/workflows/deploy.yml`) runs on pushes to `main` (and by hand from the Actions tab): it
repeats `just check` and `just build`, uploads `dist/` and publishes it to GitHub Pages as a project site at
**https://t1b4lt.github.io/beating-olive-trees/**.

- Vite's `base` is `/beating-olive-trees/` for `vite build` only (`vite.config.ts`); the dev server stays on `/`.
  `just preview` serves the build under that same sub-path.
- The repository must be public (GitHub Free) and _Settings → Pages → Source_ must be **GitHub Actions**.
- The site shares its origin (`t1b4lt.github.io`) with the owner's personal site, so `localStorage` and IndexedDB
  are shared too: the game's `localStorage` keys start with `bot.` and its IndexedDB database is
  `beating-olive-trees`, so they do not clash with the personal site.

## 7. Debugging tips

- Use `?debug` to open lil-gui and the Stats meter. The Economy folder has a time scale (×1…×100), "+coins" buttons and
  "Unlock next zone", which together reach any zone in seconds.
- Use `?seed=1234` to try a different world layout. The default seed is fixed. The layout (3.16 M trees) is built in a
  Web Worker behind a loading screen; the console logs how long it took.
- **Debug teleport** (Phase 4): the Player folder has a target list (the base, the middle of every zone, every
  outpost) and a Teleport button, plus a hover height (0–300 m) to look at the grove from the air. "Unlock all zones"
  in the Economy folder opens every gate and outpost. The Renderer folder shows streaming counters: close / near /
  mid tree instances, queued chunks, terrain tiles and wall segments.
- Use `?quality=low|medium|high` to pick the renderer preset. Antialiasing only changes on reload; the debug panel
  writes the choice into the URL so a reload keeps it.
- Use `?tod=0..1` to fix the time of day (0 dawn, 0.5 noon, 1 golden hour). Without it the sky follows the harvest;
  `__bot.setTimeOfDay(null)` or the panel's "follow progress" button goes back to that.
- With `?debug`, `window.__bot` holds console handles: `__bot.teleport(x, z, yaw)`, `__bot.setTimeOfDay(0.9)`,
  `__bot.player`, `__bot.renderer.renderer.info`. `__bot.state` is the live game state and `__bot.treeStore` the
  olives per tree; change them through `__bot.ctx` and the `sim/` commands, not by hand.
- Scripted runs (for example headless Chrome over the DevTools protocol, where pointer lock is not available):
  `__bot.play()` starts playing without the lock, `__bot.lookAt(x, y, z)` aims, `__bot.useTool(true)` holds the tool,
  `__bot.press('KeyE')` interacts, `__bot.setTimeScale(100)` speeds the simulation up, and `__bot.mode` tells the
  screen. The shop's buttons can be clicked through the DOM (`[data-buy=T2]`, `[data-sell]`, `[data-tab=land]`).
  Phase 4 adds `__bot.walk(forward, right)` and `__bot.wheel(steps)` (keys and the wheel need the pointer lock),
  `__bot.teleportTo('Z5')` (or any name in `__bot.teleportTargets`), `__bot.hover(height)`, `__bot.unlockAllZones()`,
  `__bot.layout` and `__bot.trees` (the grove index: `byId`, `raycast`, `treesInRadius`, `treesInCone`,
  `nearestTrees`), and `__bot.perf()` (draw calls, triangles, CPU and frame time, streaming counters). Phase 5
  adds `__bot.rig()` (the first-person rig on screen, `tool:<model>` or `ride:<model>`, and the straddle cab's camera
  lift). Phase 6 adds `__bot.area()` (the area tool's circle, target count and drawn effects) and
  `__bot.walk(forward, right, vertical)`, where `vertical` +1 holds `Space` and −1 holds `C` (the jetpack). Phase 9
  adds `__bot.harvestGrove(leave)` (every zone bought and harvested into storage, `leave` olives left on Grandpa's
  Tree; `harvestGrove()` goes straight into the ending), `__bot.ending()` (seconds into the camera flight, and
  whether the last olive waits) and the modes `stats`, `cinematic` and `final`. The final screen's buttons are
  plain DOM buttons (`.ending button`). A stored save loads at startup: click New Game first for a fresh run. Scripted runs that edit sources while a page is open lose it to the dev server's reload: run them against a
  server started with `hmr: false` (a small Vite config whose `root` is the repository).
- Headless Chrome renders with SwiftShader (on the CPU), so a frame there takes 300–500 ms: scripted runs should wait
  for frames (`requestAnimationFrame`) rather than fixed sleeps, or two teleports can land in the same frame.
- The game starts behind a "Click to play" screen because pointer lock needs a user gesture. After pressing Esc,
  Chrome refuses a new lock for about a second; the pause screen asks you to click again.
- To profile, Chrome Performance panel plus `renderer.info` (in the debug panel). Check draw calls first.
- `just bench` measures the grove on the CPU: layout build time, world-data memory, the spatial queries (the worst
  Zone 6 radius query must stay ≤ 2 ms) and the cost of a tree chunk, a terrain tile and the canopy map.
