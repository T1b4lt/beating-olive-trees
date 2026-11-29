# Architecture

## 1. Tech stack

| Concern       | Choice                                                             | Notes                                                                                                |
| ------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Language      | **TypeScript** (strict)                                            | The repo was scaffolded with the Vite React-TS template. Types catch most economy and indexing bugs. |
| Bundler / dev | **Vite**                                                           | Already present                                                                                      |
| 3D            | **three.js** (+ `three/addons`)                                    | WebGL2 renderer, InstancedMesh, BufferGeometryUtils                                                  |
| UI            | **Plain DOM + CSS**, no framework                                  | The HUD and shop are small. **React is removed in Phase 0** so there is no second render loop.       |
| Tests         | **Vitest**                                                         | Pure logic in `sim/`, `core/` and `world/`. Balance tests.                                           |
| Lint / format | **ESLint** (typescript-eslint) + **Prettier**                      | `eslint-config-prettier` avoids rule conflicts                                                       |
| Git hooks     | **Husky** + lint-staged + commitlint                               | Conventional commits                                                                                 |
| Task runner   | **just**                                                           | `just check` is the gate before pushing                                                              |
| Debug UI      | **lil-gui** + three.js `Stats`                                     | Loaded only with `?debug`                                                                            |
| Persistence   | `localStorage` (state JSON) + **IndexedDB** (compressed tree data) | `CompressionStream('gzip')`                                                                          |
| Hosting       | GitHub Pages (static build)                                        | Deployed through GitHub Actions                                                                      |

### Why remove React

The game runs one `requestAnimationFrame` loop that owns rendering, input and simulation. The HUD updates at
about 10 Hz from game state, which is a handful of DOM nodes with `textContent` writes. React would add a second
scheduler, reconciliation cost and state-sync bugs without any real benefit. If the UI grows a lot later, this
decision can be revisited for the menus only.

## 2. Module layout

```
src/
├── main.ts                 # Bootstrap: create Game, attach to #app, start loop
├── game.ts                 # Composition root: wires systems, world, renderer, UI
├── game-mode.ts            # Screens (start, playing, shop, resuming, paused) and what each allows
├── launch-options.ts       # URL options: ?debug, ?seed, ?quality, ?tod
├── core/                   # Generic, engine-agnostic utilities (no three.js)
│   ├── loop.ts             # Fixed-timestep simulation clock + FrameTimer (clamped rAF deltas)
│   ├── events.ts           # Typed event bus
│   ├── rng.ts              # Seeded PRNG (mulberry32) + hash helpers
│   ├── format.ts           # formatNumber(), formatRate(), formatDuration()
│   ├── math.ts             # clamp, lerp, floorWithTolerance, ring area helpers
│   ├── noise.ts            # Seeded 2D value noise + fBm (terrain hills, colour patches)
│   └── collision.ts        # 2D circle / oriented-box colliders and push-out resolution
├── config/                 # Pure data tables, typed. Single source of truth for balance
│   ├── zones.ts
│   ├── tools.ts
│   ├── nets.ts
│   ├── carrying.ts
│   ├── movement.ts
│   ├── workers.ts
│   ├── value.ts            # value multipliers + the weighbridge auto-sell contract
│   ├── land.ts             # zone prices
│   ├── milestones.ts       # harvest milestones (toasts)
│   ├── balance.ts          # balance bot parameters and pacing targets
│   ├── item.ts             # ItemConfig: fields shared by every shop item
│   ├── player.ts           # Eye height, collision radius, gravity, jump, mouse sensitivity
│   └── constants.ts        # OLIVES_PER_KG, KG_PER_LITRE, WORKER_PRICE_GROWTH, SIM_HZ…
├── sim/                    # Game rules. Pure TypeScript, no DOM/three.js, fully unit-tested
│   ├── state.ts            # GameState type + createInitialState()
│   ├── context.ts          # SimContext = { state, store, events }, what every command works on
│   ├── events.ts           # SimEvents payload types + createSimEventBus()
│   ├── economy.ts          # price per olive, rates, capacity, workerPrice, canAfford
│   ├── shop.ts             # Catalogue, unlock rules, visible/next items, buy() and equip()
│   ├── harvest.ts          # Apply tool rate to targets, capacity, accumulators, harvestBlock() for prompts
│   ├── income.ts           # Estimated income and "time until affordable" for the shop
│   ├── workers.ts          # Worker frontier harvesting
│   ├── inventory.ts        # carried / storage / deposit / sell / auto-deposit / auto-sell
│   ├── progression.ts      # Zone completion, milestones, end condition, time-of-day factor
│   ├── tick.ts             # simTick(): one fixed step in the order of § 3
│   ├── softlock.ts         # The no-softlock table of ECONOMY.md § 6, from config
│   ├── stats.ts            # Statistics conversions (kg, litres), walked distance
│   ├── debug.ts            # Debug commands (?debug): grant coins, unlock the next zone
│   └── balance-bot.ts      # Greedy balance bot used by scripts/simulate.ts and balance.test.ts
├── world/                  # The grove as data (no rendering)
│   ├── layout.ts           # Deterministic tree positions, zone id ranges, chunk index
│   ├── layout.worker.ts    # Builds the layout off the main thread at startup
│   ├── tree-store.ts       # TreeStore interface (what sim/ depends on)
│   ├── memory-tree-store.ts    # Uint32Array of remaining olives per tree + per-zone aggregates
│   ├── aggregate-tree-store.ts # One virtual tree per zone, for the balance simulator
│   ├── tree-registry.ts    # Phase 3: the trees placed around the base (Z0 + Z1) mapped to store ids
│   └── spatial.ts          # Queries: nearest tree on a ray (Phase 3); trees in radius / cone (Phase 4)
├── render/                 # Everything three.js
│   ├── renderer.ts         # WebGLRenderer, resize, quality presets
│   ├── scene.ts            # Scene graph root, fog
│   ├── sky.ts              # Gradient sky dome, sun (camera-following shadows), hemisphere light
│   ├── time-of-day.ts      # Pure keyframe blend: sun, sky, fog and hemisphere colours from 0..1
│   ├── terrain.ts          # Ground chunks + canopy progress map shader
│   ├── trees.ts            # Near/mid LOD InstancedMeshes, chunk streaming
│   ├── olives.ts           # Representative olive instances on near trees
│   ├── base.ts             # Cortijo, hopper, shop, silo, props, Grandpa's Tree (merged / instanced)
│   ├── base-layout.ts      # Pure placement data: buildings, props, spawn, Z1 ring, interaction spots
│   ├── walls.ts            # Ring walls, gates, outposts
│   ├── viewmodel.ts        # First-person tool layer (separate pass)
│   ├── workers.ts          # Representative worker/robot/drone actors
│   └── effects.ts          # Particles, rings, beams, pour streams
├── assets/                 # Procedural geometry builders (seeded, pure functions → geometry)
│   ├── geometry.ts         # Shared helpers: non-indexed coloured parts, jitter, merge, smoke-test checks
│   ├── palette.ts          # ART_DIRECTION palette + supporting tones
│   ├── olive-slots.ts      # Seeded points on a tree's canopy for the representative olives
│   ├── tree.ts  olive.ts  buildings.ts  hands.ts  tools.ts  vehicles.ts  characters.ts
├── player/
│   ├── input.ts            # Keyboard/mouse state, pointer lock
│   ├── controller.ts       # Movement, sprint, jump, jetpack, simple collision
│   ├── bindings.ts         # E, 1–9 and wheel → actions; tool cycling
│   └── interaction.ts      # Look ray, nearest interaction spot, which prompt to show
├── ui/
│   ├── overlay.ts          # Click-to-play start screen and pause overlay (Phase 2, minimal)
│   ├── debug-panel.ts      # lil-gui + Stats, loaded with a dynamic import() only with ?debug
│   ├── hud.ts  hud-view.ts # HUD DOM + its pure view model (formatting, levels, prompt texts)
│   ├── shop.ts  shop-view.ts   # Shop overlay DOM + its pure view model (cards, key stats, Sell tab)
│   ├── toasts.ts  toast-messages.ts # Toast stack DOM + event → message mapping
│   ├── dom.ts              # Tiny DOM helpers
│   ├── menus.ts  stats-overlay.ts  ending.ts
│   └── styles.css          # (today: src/style.css)
├── audio/
│   └── audio.ts            # WebAudio: procedural SFX and ambient layers
└── persistence/
    ├── save.ts             # Serialise/deserialise GameState (versioned) + migrations
    └── storage.ts          # localStorage + IndexedDB adapters

scripts/
└── simulate.ts             # Greedy balance bot (see ECONOMY.md), run with `just simulate`
```

Dependency rules, enforced by review and kept simple:

- `core` and `config` depend on nothing.
- `sim` depends on `core`, `config`, and **interfaces** from `world` (never on `render`, `ui` or `player`).
- `render`, `ui`, `audio` and `player` read state and listen to events. They never change economy state directly;
  they call `sim` functions or send commands.
- `game.ts` is the only module that knows about everything.

## 3. Game loop

```
requestAnimationFrame(frame)
  ├─ input.sample()
  ├─ controller.update(dtFrame)          # movement is per frame for smoothness
  ├─ interaction.updateAim()             # raycast → current targets
  ├─ simClock.advance(dtFrame) → n fixed steps of 1/20 s:
  │     harvest.step(state, targets, dt)
  │     workers.step(state, treeStore, dt)
  │     inventory.step(state, dt)        # auto-deposit, auto-sell
  │     progression.step(state, dt)      # zone completion, end condition
  ├─ render.update(state, dtFrame)       # LOD streaming, olive visuals, effects, sky
  ├─ ui.update(state)                    # throttled to ~10 Hz
  └─ renderer.render()
```

- **Fixed timestep, 20 Hz** for the simulation: deterministic, testable, and cheap. Rendering runs at display rate.
- While the shop is open or the game is paused, input to the world stops. The simulation keeps running in the shop
  but **stops in the pause menu**.
- When the tab is hidden, the loop stops (rAF stops) and there is no offline catch-up, by design.
- The screens live in `game-mode.ts`: `start` → `playing` ⇄ `paused`, and `playing` → `shop` → `resuming` →
  `playing`. Opening the shop releases the pointer lock on purpose (it does not pause); closing it with `E` or the
  close button takes the lock back (a key press or click is a user gesture). `Esc` is not a gesture for pointer lock,
  so closing with `Esc` lands on the pause screen, which asks for a click. Losing the lock while `resuming` (for
  example the shop's own release landing late) also pauses, so the game never waits in `resuming` without input.
- A debug **time scale** (×1 … ×100) multiplies `dtFrame` for the simulation.

## 4. Game state

`GameState` is a plain, serialisable object. The large tree array lives outside it, in `TreeStore`.

```ts
interface GameState {
  version: number; // save schema version
  seed: number; // world seed
  timePlayedS: number;
  coins: number;
  storage: number;
  carried: number;
  owned: {
    zones: number; // highest owned zone index
    tool: number; // highest tool index (all lower ones are owned too)
    equippedTool: number;
    net: number;
    carrying: number;
    movement: number;
    value: number;
    autoSell: boolean;
    workers: number[]; // units owned per worker type
  };
  accumulators: { active: number; workers: number }; // fractional olives
  timers: { autoDepositS: number; autoSellS: number }; // seconds since the last auto-deposit / auto-sale
  workerFrontier: number; // first tree id that may still have olives
  zonesCompleted: number[]; // zones already reported as completed
  milestones: string[]; // milestone ids already reached
  stats: { harvested: number; earned: number; distanceM: number; purchases: number };
  completedAt: number | null;
  settings: Settings;
}
```

`tool`, `carrying` and `movement` hold the index of the best item owned (index 0 is the starting gear), while `net`
and `value` count the items owned.

Commands (`buy(ctx, itemId)`, `deposit(ctx)`, `sellAll(ctx)`, `equip(ctx, toolIndex)`) are plain functions in `sim/`
that take a `SimContext` (`{ state, store, events }`). They validate the request, change state, and send events
(`purchase`, `equipped`, `harvested`, `workersHarvested`, `deposited`, `sold`, `zoneCompleted`, `gameCompleted`,
`milestone`). `buy()` returns a result type: `{ ok: true, item, price }`, or `{ ok: false, reason }` where the reason
is one of `unknown-item`, `already-owned`, `out-of-order`, `locked` and `unaffordable`. One fixed step is
`simTick(ctx, { targets, playerZone }, dt)` in `sim/tick.ts`, driven by `FixedStepClock` from `core/loop.ts`.

## 5. World at scale (3.16 M trees)

### 5.1 Layout (deterministic)

The layout is built once at startup inside a **Web Worker**, behind a short loading screen (target < 1 s):

1. Make grid candidates: a 7 m grid for Z1–Z5 and a 10 m grid for Z6, each with a seeded ±1 m jitter. The base
   clearing (r < 30 m) is left out. Z0 is a single hand-placed tree in the courtyard.
2. Sort candidates by distance to the origin. Give **exact** tree counts per zone by taking the first `N₁` for Z1,
   the next `N₂` for Z2, and so on (Z6 draws from the 10 m grid, beyond Z5's outer radius).
3. **Tree ids are given in radial order.** As a result:
   - every zone is a **contiguous id range** `[start, end)`,
   - the **worker frontier** is just the lowest id with olives left (workers harvest outward from the base).
4. Build a **chunk index** (64 m chunks) in CSR form: `chunkOffsets: Uint32Array`, `chunkTreeIds: Uint32Array`.

Memory: positions (`Float32Array`, 2 × 3.16 M) ≈ 25 MB, chunk index ≈ 13 MB, remaining olives
(`Uint32Array`) ≈ 13 MB. That totals about 51 MB, which is acceptable on desktop.

### 5.2 TreeStore

`sim/` depends only on the `TreeStore` interface in `world/tree-store.ts` (`zoneOf`, `zoneRange`, `remaining`,
`zoneRemaining`, `totalRemaining`, `take`). Phase 1 ships two in-memory implementations: a per-tree store (the shape
below, without chunks) used by the tests, and a zone-level store with one virtual tree per zone used by the balance
simulator, where tracking 3.16 M individual trees would add nothing.

Phase 3 runs the game on the per-tree memory store over **all** zones (3.16 M entries, about 16 MB), so the main
counter, the zone aggregates and the end condition are right from the first frame. Only Grandpa's Tree and the 20
Backyard Orchard trees exist in the 3D world (`world/tree-registry.ts` gives them ids 0 and 1–20); Phase 4 adds the
layout for the rest.

- `remaining: Uint32Array` holds olives per tree. Z6's 3 M per tree fits easily.
- Per-zone aggregates (`zoneRemaining: Float64Array`) are updated on every change. The global `remaining` is their
  sum. Aggregates are never recomputed by scanning, except in tests and save validation.
- `take(treeId, amount): number` returns the amount actually taken and marks the tree's chunk as **dirty** for
  rendering.
- Workers (`sim/workers.ts`) walk ids from `workerFrontier` with `take()`, up to the end of the owned zones. This is
  amortised O(1), because most trees on the way get emptied completely.

### 5.3 Spatial queries

- `raycastTree(origin, dir, reach)`: walks the chunks along the ray and tests each tree's bounding cylinder.
- `treesInRadius(center, r)` and `treesInCone(origin, dir, angle, range)`: iterate the chunks that overlap the
  shape. Area tools in Z6 (r up to 1.5 km, about 70 K trees) need to stay under 2 ms. The rate is split, so
  iterating trees with olives left is enough. If needed, a per-chunk "has olives" bitset lets empty chunks be
  skipped.

### 5.4 Rendering LOD

| Ring around the camera | What is drawn                                                                                                                                                                                                                  |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 0–150 m                | **Near trees**: full low-poly InstancedMesh per variant, plus representative olives on the 200 nearest trees                                                                                                                   |
| 150 m–1.2 km           | **Mid trees**: very low-poly instances, tinted by remaining fraction (instance colour)                                                                                                                                         |
| > 1.2 km               | **Canopy progress map**: a terrain shader samples a world-space DataTexture (2048², ≈ 9 m/texel) storing remaining fraction, and draws faux canopy blobs (noise) that are coloured "loaded" or "harvested"; fog hides the rest |

- Chunks stream in and out as the camera moves, and are rebuilt on a time budget (≤ 2 ms per frame).
- Dirty chunks update instance colours, olive instances and canopy-map texels. Canopy-map uploads are throttled
  to ≤ 4 Hz.
- From the jetpack (Z5+) the canopy map makes progress readable from the air.

## 6. Interaction and harvesting

- `interaction.updateAim()` turns the equipped tool's targeting mode into a list of `treeIds`: a ray for
  `single`, a cone for `cone`, a sphere around the player or the aim point for `area` and `zone`.
- `harvest.step()` only runs while LMB is held and targets exist. It applies the formulas in
  [ECONOMY.md](ECONOMY.md): it splits the rate across targets, clamps to capacity, takes from `TreeStore`, and adds
  to `carried`.
- Feedback (particles, olive pops, tree shake) comes from `harvested` events carrying `{treeIds, amount}`.
- **Phase 3**: every tool aims with the single ray (`world/spatial.ts`) against a canopy-shaped volume per tree: an
  ellipsoid as wide as the canopy, cut flat at the lowest leaves and at the top (a rounded barrel), plus a thin trunk
  cylinder (at least 0.3 m), so the bare ground around a tree is not a hit. The ray stops at the buildings (their colliders, as tall as the
  geometry above them, from `render/base.ts`) and at the terrain, within the tool's reach (6 m for "self" tools). Cone, area and zone targeting arrive
  with the spatial index in Phase 4 and the tools themselves in Phase 5–6. `sim/harvest.ts` exports `harvestBlock()`,
  so the HUD prompts ("Zone locked", "Basket full", "This tree is bare") use the same rules as the harvest.
- Representative olives (`render/olives.ts`): up to 60 per tree, `ceil(60 · remaining / initial)`, so the last olive
  stays until the tree is truly empty. Their positions come from `assets/olive-slots.ts`, which samples the tree's leaf
  faces and rejects points buried inside other canopy blobs. The slots are cached per geometry, so trees that share a
  variant are sampled once and each tree shuffles them with its own seed. Olives that disappear pop off as particles
  (`render/effects.ts`, one pooled InstancedMesh for pops, picks and the hopper pour).

## 7. Persistence

- **State JSON** in `localStorage` under `bot.save.v{n}`. It is small, holding numbers and settings.
- **Tree data** in IndexedDB: `remaining` compressed with `CompressionStream('gzip')`. Mostly-full and
  mostly-empty arrays compress to well under 1 MB.
- Autosave every 15 s, on `visibilitychange` (hidden), and after purchases. Writes are debounced.
- **Versioned schema** with a migration chain (`migrations[v] = (old) => new`). Unknown or corrupt saves fall back
  to a new game, with a toast that offers to download the broken save.
- **Export/import**: a single `.bot-save` file (JSON + base64 tree blob).
- On load, the per-zone aggregates are recomputed once from the array and checked against the saved totals.

## 8. Testing strategy

| Area               | Tests                                                                                     |
| ------------------ | ----------------------------------------------------------------------------------------- |
| `core/format`      | Suffix boundaries, rounding, full-digit mode                                              |
| `core/rng`         | Determinism per seed                                                                      |
| `core/events`      | Delivery order, unsubscribe (also during delivery)                                        |
| `core/loop`        | Fixed steps, accumulator, time scale, long-frame clamp                                    |
| `config`           | Unique ids, sorted prices and unlocks, totals, net rule, starting gear                    |
| `sim/economy`      | Prices, multipliers, worker price growth, cannot buy unaffordable/locked items            |
| `sim/harvest`      | Rate split, capacity clamp, net multiplier rules, fractional accumulators, locked zones   |
| `sim/inventory`    | Deposit, sell, auto-deposit, auto-sell                                                    |
| `sim/progression`  | Zone completion, milestones, end condition (remaining = 0 and carried = 0), time of day   |
| `sim/workers`      | Frontier order, owned-zone boundary, trees emptied by the player, accumulators            |
| `sim/shop`         | Catalogue, buy() validation, worker stacking, shop entry statuses                         |
| `world/layout`     | Exact tree counts per zone, contiguous id ranges, radial ordering, determinism per seed   |
| `world/tree-store` | Aggregates stay consistent under random operations (property-style test)                  |
| `persistence/save` | Round-trip, migrations, corrupt-input handling                                            |
| **Balance**        | Bot completes in 45–70 min, no gap > 5 min, every item bought, softlock table margins > 0 |

Rendering and three.js code is kept thin and covered by manual playtests and the debug overlay. Asset builders
get smoke tests: they return a geometry with a vertex count within budget and no NaN positions.

## 9. Debug mode (`?debug`)

- lil-gui panel: add coins, set owned tiers, unlock zones, time scale, teleport to zone, toggle LOD rings,
  wireframe, show chunk borders.
- three.js `Stats` (fps, ms, memory). Renderer info shows draw calls and triangles.
- `window.__bot` exposes handles in the console (only with `?debug`). Phase 2: `game`, `renderer`, `scene`,
  `camera`, `player` (live snapshot), `setTimeOfDay(f)`, `setQuality(name)` and `teleport(x, z, yaw?)`. Phase 3 adds
  `state`, `treeStore`, `ctx`, `trees` (the tree registry), `mode`, and the scripted-run helpers `play()` (play without
  pointer lock), `useTool(on)`, `press(code)`, `lookAt(x, y, z)` and `setTimeScale(n)`.
- `ui/debug-panel.ts` is loaded with a dynamic `import()`, so lil-gui and Stats live in their own chunk.
- Panel: time-of-day slider, quality preset, fog density, teleport to the base, player position, renderer info, and
  (Phase 3) an Economy folder: time scale ×1…×100, +100 / +10 K / +1 M coins, unlock the next zone, and a coins /
  load / storage read-out. Economy cheats go through `sim/debug.ts`. Setting owned tiers directly is left for later.

## 10. Rendering notes (Phase 2)

- **Two passes per frame**: the world, then `clearDepth()`, then the viewmodel scene (hands) with its own camera and
  lights. `renderer.autoClear` and `renderer.info.autoReset` are off; `game.ts` clears and resets them per frame.
- **Static base**: all buildings and props are merged into one geometry with one shared vertex-coloured,
  flat-shaded `MeshStandardMaterial`. The chalkboard sign is the only textured mesh. Decorative trees are one
  `InstancedMesh` per seeded variant. The base view is about 25 draw calls (including the shadow pass) and
  65 K triangles, most of them terrain.
- **Collision** is 2D (`core/collision.ts`): circles for trunks and posts, oriented boxes for buildings. Builders
  return colliders in local space; `render/base.ts` moves them to world space.
- **Ground height** comes from the pure `terrainHeight()` in `render/terrain.ts`, injected into the controller, so
  `player/` does not depend on `render/`.
