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
| Hosting       | GitHub Pages (static build)                                        | Project site at `t1b4lt.github.io/beating-olive-trees/`, deployed by GitHub Actions (`deploy.yml`)   |

### Why remove React

The game runs one `requestAnimationFrame` loop that owns rendering, input and simulation. The HUD updates at
about 10 Hz from game state, which is a handful of DOM nodes with `textContent` writes. React would add a second
scheduler, reconciliation cost and state-sync bugs without any real benefit. If the UI grows a lot later, this
decision can be revisited for the menus only.

## 2. Module layout

```
src/
├── main.ts                 # Bootstrap: loading screen, layout (worker), create Game, start loop
├── game.ts                 # Composition root: wires systems, world, renderer, UI
├── game-mode.ts            # Screens (start, playing, shop, resuming, paused, map, travel, stats, cinematic, final)
├── launch-options.ts       # URL options: ?debug, ?seed, ?quality, ?tod
├── layout-client.ts        # Builds the layout in world/layout.worker.ts (main-thread fallback)
├── debug-targets.ts        # Debug teleport targets: the base, every zone, every outpost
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
│   ├── settings.ts         # Player settings schema, defaults, bounds and sanitisation (QualityName, FOV, volumes…)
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
│   ├── softlock.ts         # The no-softlock table of ECONOMY.md § 6, and the out-of-olives check (`landShortfall`)
│   ├── stats.ts            # Statistics conversions (kg, litres), walked distance, the statistics summary
│   ├── debug.ts            # Debug commands (?debug): grant coins, unlock the next zone
│   └── balance-bot.ts      # Greedy balance bot used by scripts/simulate.ts and balance.test.ts
├── world/                  # The grove as data (no rendering)
│   ├── layout.ts           # Deterministic tree positions, zone id ranges, rings, outposts, chunk index, traits
│   ├── layout.worker.ts    # Builds the layout off the main thread at startup
│   ├── tree-store.ts       # TreeStore + ChunkedTreeStore + WorkSites interfaces (what sim/ and render/ depend on)
│   ├── work-sites.ts       # The crews' parcels (layout chunks): next tree in a parcel, nearest free parcel
│   ├── memory-tree-store.ts    # Uint32Array of remaining olives per tree + zone aggregates + dirty chunks
│   ├── aggregate-tree-store.ts # One virtual tree per zone, for the balance simulator
│   ├── walls.ts            # Ring walls, gates and their colliders (pure geometry)
│   ├── beacons.ts          # Blink beacon pads (base + owned outposts) and the pad under the player (M7)
│   ├── scenery.ts          # Zone scenery as data: Z1 field walls, Z4 terrace arcs (lazy index), landmark colliders
│   ├── pipeline.ts         # Pneumatic pipeline inlets beside the owned outposts from Z3 (C10)
│   └── spatial.ts          # Aim volumes, ray against trees, and the chunked grove index (ray, radius, cone)
├── render/                 # Everything three.js
│   ├── renderer.ts         # WebGLRenderer, resize, quality presets
│   ├── scene.ts            # Scene graph root, fog
│   ├── sky.ts              # Gradient sky dome, sun (camera-following shadows), hemisphere light
│   ├── time-of-day.ts      # Pure keyframe blend: sun, sky, fog and hemisphere colours from 0..1
│   ├── terrain.ts          # Quadtree ground tiles + canopy progress map shader
│   ├── canopy-map.ts       # The canopy progress map data (2048² RG bytes), refreshed per dirty chunk
│   ├── canopy-refresh.ts   # Budgeted catch-up of the canopy map: dirty chunks grouped by block
│   ├── tree-catalog.ts     # Shared tree variants (grove + Elder, near + mid) and per-tree placement
│   ├── trees.ts            # Near/mid LOD InstancedMeshes, chunk streaming, remaining-fraction tint
│   ├── olives.ts           # Representative olive instances on the nearest 200 trees
│   ├── base.ts             # Cortijo, hopper, shop, silo, props, Grandpa's Tree (merged)
│   ├── base-layout.ts      # Pure placement data: buildings, props, spawn, Grandpa's Tree, interaction spots
│   ├── walls.ts            # Ring walls, gates, outposts
│   ├── viewmodel.ts        # First-person layer (separate pass): hands, handheld tools, tool cabs, ride rigs
│   ├── tree-shake.ts       # Shake slots read by the tree shader: beaten and shaken trees sway on the GPU
│   ├── nets.ts             # The net sheet under the worked tree, and the N3 roller machines
│   ├── followers.ts        # Carry followers (wheelbarrow ahead; mule, trailer, truck, road train on the trail)
│   ├── workers.ts          # Worker crews (A1–A7) at their sites, walking or driving to the next tree
│   ├── area-effects.ts     # Area tools (T11–T15): ground ring, sound rings, spirals, drones, beam, ghosts
│   ├── pipeline.ts         # The pipeline inlets (instanced)
│   ├── beacons.ts          # Blink beacon pads and their light columns
│   ├── scenery.ts          # Z1 well and field walls, Z2 chapel (static), Z4 terrace walls (instanced, streamed)
│   ├── ending-camera.ts    # The ending's camera flight (pure): rise, aerial view, descent to Grandpa's Tree
│   ├── last-olive.ts       # The last olive on Grandpa's Tree: its spot, the landing pose, the pick test, the mesh
│   ├── screen-shake.ts     # Trauma-based camera shake for the heavy tools (Phase 10)
│   └── effects.ts          # Particles: pops, picks, falling olives, pour streams
├── assets/                 # Procedural geometry builders (seeded, pure functions → geometry)
│   ├── geometry.ts         # Shared helpers: non-indexed coloured parts, jitter, merge, smoke-test checks
│   ├── palette.ts          # ART_DIRECTION palette + supporting tones
│   ├── olive-slots.ts      # Seeded points on a tree's canopy for the representative olives
│   ├── tree.ts  olive.ts  buildings.ts  walls.ts  hands.ts  grips.ts  tools.ts  vehicles.ts  characters.ts  nets.ts
├── player/
│   ├── input.ts            # Keyboard/mouse state, pointer lock
│   ├── controller.ts       # Movement, sprint, jump, jetpack, simple collision
│   ├── bindings.ts         # E, 1–9 and wheel → actions; tool cycling
│   ├── interaction.ts      # Look ray, nearest interaction spot, which prompt to show
│   └── targeting.ts        # The equipped tool's targets: single ray, forward cone (T10), area and zone circles
├── ui/
│   ├── debug-panel.ts      # lil-gui + Stats, loaded with a dynamic import() only with ?debug
│   ├── hud.ts  hud-view.ts # HUD DOM + its pure view model (formatting, levels, prompt texts)
│   ├── shop.ts  shop-view.ts   # Shop overlay DOM + its pure view model (cards, key stats, Sell tab)
│   ├── toasts.ts  toast-messages.ts # Toast stack DOM + event → message mapping (with optional action button)
│   ├── grove-map.ts  grove-map-view.ts # The grove map (M): canvas overlay + its pure view model
│   ├── minimap.ts  minimap-view.ts # The always-on minimap (top right) + its pure rim and distance maths
│   ├── fast-travel.ts  fast-travel-view.ts # The blink beacons' fast-travel list + its pure key handling
│   ├── menus.ts  menus-view.ts # Title screen, pause menu, settings, credits and New Game confirmation
│   ├── save-indicator.ts   # Subtle top-left "Saving…" / "Saved" / "Save failed" badge
│   ├── i18n-dom.ts         # translated(): static labels marked with data-i18n, rewritten on a language change
│   ├── loading.ts          # Loading screen while the layout worker plants the grove
│   ├── dom.ts              # Tiny DOM helpers
│   ├── stats-overlay.ts  stats-view.ts # The statistics overlay (Tab) + its pure lines (also the final screen's)
│   ├── celebration.ts      # Zone-completion banner and its pure text
│   ├── number-pops.ts      # "+12" pops near the crosshair for olives, stored loads and coins (Phase 10)
│   ├── ending.ts  ending-view.ts # The ending's captions, final statistics screen and credits + the timed captions
│   └── styles.css          # (today: src/style.css)
├── i18n/                   # Languages (Phase 8): English and Spanish catalogues, active language, t()
│   ├── i18n.ts             # setLanguage(), t(key, params), itemName(), zoneName(), milestoneText(), number styles
│   ├── messages.en.ts      # English catalogue: the reference shape (`Messages`)
│   └── messages.es.ts      # Spanish catalogue, typed as `Messages` (same keys, checked by tsc)
├── audio/                  # Phase 10: everything procedural, no audio files
│   ├── audio.ts            # The WebAudio graph: buses, unlock, voice cap, music scheduler, per-frame update
│   ├── mix.ts              # Bus gains from the volume settings; ambient levels from the game's situation (pure)
│   ├── sfx.ts              # One-shot recipes: olive pop, thwack, coins, purchase, fanfare, UI click…
│   ├── layers.ts           # Sustained loops (comb, shaker, swarm, beam, hum, jetpack) and ambient beds
│   ├── synth.ts            # Building blocks: enveloped tone, filtered noise burst, sample playback
│   ├── samples.ts          # White/pink noise and Karplus-Strong plucked strings (pure Float32Arrays)
│   ├── music.ts            # The generative guitar loop over the Andalusian cadence (pure)
│   ├── tool-sounds.ts      # Each tool's beat and loop; beat counting (pure)
│   ├── throttle.ts         # Per-sound rate limits (pure)
│   └── fake-audio-context.ts # A recording AudioContext stand-in for tests
└── persistence/
    ├── save.ts             # Versioned SaveRecord, migration chain, validation, gzip trees, .bot-save export/import
    └── storage.ts          # localStorage + IndexedDB adapters and debounced/serialised autosave scheduler

scripts/
└── simulate.ts             # Greedy balance bot (see ECONOMY.md), run with `just simulate`
```

Dependency rules, enforced by review and kept simple:

- `core` and `config` depend on nothing.
- `i18n` depends on `core` and `config` only. `ui`, `game.ts`, `main.ts` and `scripts/` use it; `sim`, `world` and
  `render` never do (they deal in ids and numbers, and `game.ts` passes texts in, such as the shop sign).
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
- The screens live in `game-mode.ts`: `start` → `playing` ⇄ `paused`, `playing` ⇄ `map` (the grove map keeps the
  pointer lock; losing it pauses), `playing` ⇄ `travel` (the blink beacons' list, Phase 5, same rules as the map), and `playing` → `shop` → `resuming` → `playing`. Opening the shop releases the pointer lock on purpose (it does not pause); closing it with `E` or the
  close button takes the lock back (a key press or click is a user gesture). `Esc` is not a gesture for pointer lock,
  so closing with `Esc` lands on the pause screen, which asks for a click. Losing the lock while `resuming` (for
  example the shop's own release landing late) also pauses, so the game never waits in `resuming` without input.
- Phase 9 adds `playing` ⇄ `stats` (the statistics overlay, `Tab`, same rules as the map) and the ending:
  `start-ending` takes any screen where the simulation runs to `cinematic` (the camera flight; no input, and pointer
  lock changes do not interrupt it), `end-cinematic` returns to `playing` beside Grandpa's Tree (or to `paused` when
  the lock is gone), `show-final` opens `final` (the final statistics and credits, pointer free), and
  `quit-to-title` leaves it for `start`. `hudShown(mode)` hides the HUD on the title, in the flight and on the final
  screen.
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
  workerSites: number[][]; // the tree of each worker crew, by worker type then crew (-1: none yet)
  zonesCompleted: number[]; // zones already reported as completed
  milestones: string[]; // milestone ids already reached
  stats: { harvested: number; earned: number; distanceM: number; purchases: number };
  completedAt: number | null;
  lastOlivePicked: boolean; // the ending's final action is done (Phase 9)
  settings: Settings;
}
```

`tool`, `carrying` and `movement` hold the index of the best item owned (index 0 is the starting gear), while `net`
and `value` count the items owned.

Commands (`buy(ctx, itemId)`, `sellWorker(ctx, workerIndex)`, `deposit(ctx)`, `sellAll(ctx)`,
`equip(ctx, toolIndex)`, `pickLastOlive(ctx)`) are plain functions in `sim/` that take a `SimContext`
(`{ state, store, events }`). They validate the request, change state, and send events (`purchase`, `workerSold`,
`equipped`, `harvested`, `workersHarvested`, `deposited`, `sold`, `zoneCompleted`, `gameCompleted`, `milestone`,
`lastOlivePicked`). `buy()` returns a result
type: `{ ok: true, item, price }`, or `{ ok: false, reason }` where the reason is one of `unknown-item`,
`already-owned`, `out-of-order`, `locked` and `unaffordable`; `sellWorker()` refuses `unknown-worker` and
`none-owned`. One fixed step is `simTick(ctx, { targets, playerZone }, dt)` in `sim/tick.ts`, driven by
`FixedStepClock` from `core/loop.ts`.

## 5. World at scale (3.16 M trees)

### 5.1 Layout (deterministic)

The layout is built once at startup inside a **Web Worker** (`world/layout.worker.ts`, started by
`layout-client.ts`), behind a short loading screen (target < 1 s; measured about 0.45–0.6 s in Chrome and Node).
The main thread builds it instead only when the worker cannot be created or loaded; a build that fails inside a
working worker (`ok: false`) is shown on the loading screen, since retrying on the main thread would freeze the page
and fail the same way:

1. Make grid candidates: a 7 m grid for Z1–Z5 and a 10 m grid for Z6, each with a seeded offset and a seeded
   ±1 m jitter per point. The base clearing (r < 30 m) is left out, and so is a 6 m clearing around every outpost
   (its position comes from the analytic ring radii, `estimateRings`) and a clearing around each **landmark**
   (Phase 5: the Z1 well, 3.5 m, south-west, and the Z2 chapel, 9 m, north-west, on their zones' middle radius;
   `landmarkSites`, `layout.landmarks`). Z0 is a single hand-placed tree in the
   courtyard (Grandpa's Tree, id 0).
2. Sort candidates by distance to the origin (a numeric sort of `round(r · 10⁴) · 2²² + index` keys in a
   `Float64Array`). Give **exact** tree counts per zone by taking the first `N₁` for Z1, the next `N₂` for Z2, and
   so on. Between two zones a **4 m lane** is left empty for the ring wall (`wall = (outer₍k−1₎ + inner_k) / 2`; the
   Z1 wall is the 30 m clearing edge). Z6 draws from the 10 m grid, starting a lane beyond Z5's outer radius.
3. **Tree ids are given in radial order.** As a result:
   - every zone is a **contiguous id range** `[start, end)`,
   - the **worker frontier** is just the lowest id with olives left (workers harvest outward from the base).
4. Build a **chunk index** (64 m chunks, a 286 × 286 grid over ±9.15 km) in CSR form: `chunkOffsets: Uint32Array`,
   `chunkTreeIds: Uint32Array`, ids ascending within a chunk.
5. Per-tree looks (variant, rotation, scale; Elder trees at 2.5–3×) are hashed from the seed and the id
   (`treeTraits`), never stored. The ground height comes from `terrainHeight` when needed.

Measured rings with seed 1 (inner / outer / wall, metres; the landmark clearings of Phase 5 push Z1 and Z2 out by
a few decimetres): Z1 32.4 / 36.9 / 30, Z2 40.9 / 89.3 / 38.9, Z3 93.3 / 365.5 / 91.3, Z4 369.5 / 1,573.7 / 367.5,
Z5 1,577.7 / 4,252.8 / 1,575.7, Z6 4,256.8 / 9,043.3 / 4,254.8, and the outer wall at about 9,045 m.

Memory: positions (`Float32Array`, 2 × 3.16 M) 25.3 MB, chunk index 12.9 MB, remaining olives (`Uint32Array`)
12.6 MB plus 0.4 MB of per-chunk counters: **51.3 MB** of world data (`just bench`). The per-tree zone array of
Phase 3 is gone (zones are found by binary search over the seven ranges). The canopy map adds 8.4 MB (§ 5.4).

### 5.2 TreeStore

`sim/` depends only on the `TreeStore` interface in `world/tree-store.ts` (`zoneOf`, `zoneRange`, `remaining`,
`zoneRemaining`, `totalRemaining`, `take`, `takeFromFrontier`). There are two in-memory implementations: the per-tree
store below, used by the game and most tests, and a zone-level store with one virtual tree per zone used by the
balance simulator, where tracking 3.16 M individual trees would add nothing.

- `remaining: Uint32Array` holds olives per tree. Z6's 3 M per tree fits easily.
- Per-zone aggregates (`zoneRemaining: Float64Array`) are updated on every change. The global `remaining` is their
  sum. Aggregates are never recomputed by scanning, except in tests and save validation.
- `take(treeId, amount): number` returns the amount actually taken.
- **Work sites** (`world/work-sites.ts`, the `WorkSites` interface): the worker crews treat the layout's 64 m chunks
  as parcels. `nextInParcel` scans a chunk's slice of `chunkTreeIds` (ids ascending, so the owned trees are a
  prefix); `nearestParcel` searches square rings of chunks round the crew (up to 6), skipping chunks with no live
  trees (`chunkLiveTrees`), chunks already holding 4 crews (`MAX_CREWS_PER_PARCEL`) and chunks beyond the owned
  zones' outer ring, and returns the closest centre; both pass over the trees other crews work on (`busy`). The game passes it to the simulation in `SimContext.sites`; without it (the balance
  simulator) the workers sweep the frontier below. Up to 29 crews (`maxCrews` per type in `config/workers.ts`). Measured on the full grove with
  every worker type hired in Z6: 0.14 ms per simulation step on average, 3.3 ms at worst (a rare parcel search).
- `takeFromFrontier(frontier, end, amount)` is the workers' walk (`sim/workers.ts`): it takes from ids upward,
  passing emptied trees, and returns the new frontier. Amortised O(1), because most trees on the way get emptied
  completely. The zone-level store runs the same generic walk (`walkFrontier`), so the balance bot is unchanged.
- `ChunkedTreeStore` (the per-tree store with the layout's `chunkOf`) marks the chunk of every tree that changes as
  **dirty**; `drainDirtyChunks()` hands them to the renderer once per frame. It also counts the trees with olives
  left per chunk (`chunkLiveTrees`), so area queries skip empty chunks.

### 5.3 Spatial queries

`createGroveIndex` in `world/spatial.ts` runs every query on the chunk index (the aiming shape of a tree comes from
the render catalog through an injected `boundsOf`):

- `raycast(origin, dir, reach)`: stops at buildings and terrain first (§ 6), then visits the chunks under the ray's
  footprint widened by the largest canopy, and tests the trees near the footprint against their aim volume.
- `treesInRadius(x, z, r)` and `treesInCone(origin, dir, halfAngle, range)` (a sector on the ground plane) iterate the
  chunks that overlap the circle; chunks entirely inside are copied without distance tests. The cone works for any
  half-angle: up to π/2 it rejects the trees behind the origin, beyond it (up to π) it also takes the ones behind
  within the half-angle. With `{ withOlives: true }` chunks without olives are skipped (the per-chunk counters) and
  empty trees filtered out. The olive data comes from one `olives: { hasOlives, chunkLiveTrees? }` option; a
  `withOlives` query on an index built without it throws instead of silently returning every tree.
- `nearestTrees(x, z, n, maxRadius)`: the `n` nearest trees, for the olive pool.
- The id lists are views into one reused buffer, so a query allocates nothing in steady state.

Measured (`just bench`, Node 26 on the development machine, median / worst of 25 runs): r = 1.5 km in the middle of
Z6 (70,680 trees) 0.24 / 1.45 ms; the same with olives only 0.23 / 1.06 ms; r = 1.5 km on the Z5/Z6 edge
(104,524 trees) 0.33 / 0.92 ms; the same Z6 disc after emptying it 0.06 / 0.35 ms; 200 nearest trees 0.04 ms; a
10 m aim ray 0.01 ms. All within the 2 ms target, so the "has olives" skip is a bonus rather than a necessity.

### 5.4 Rendering LOD

| Distance from the camera | What is drawn                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0–35 m                   | **Close trees**: near LOD, the only shadow casters (the sun's shadow frustum is 60 m across)                                                                                                            |
| 35–150 m                 | **Near trees**: near LOD (≈ 450 triangles), culled tree by tree against the view frustum; representative olives on the 200 nearest trees                                                                |
| 150 m–1.2 km             | **Mid trees** (48 triangles), whole chunks in a widened frustum, all of them up to 300 m and then thinned as `(300 / d)²`, tinted by remaining fraction                                                 |
| > ≈ 400 m                | **Canopy progress map**: the terrain shader samples a world-space DataTexture (2048², 9 m per texel) and draws faux canopy blobs on the tree grid, coloured "loaded" or "harvested"; fog hides the rest |

- **Trees** (`render/trees.ts`): every chunk within 1.2 km is built once into a cache entry (matrices sorted by
  variant, then by a per-tree thinning key, so a thinned chunk draws a prefix of each variant). Chunks are built
  nearest first within a **2 ms** budget per frame (about 0.05 ms for a 87-tree Z5 chunk); after a teleport the near
  chunks are built at once. Each frame the cached chunks are sorted into near and mid by distance and copied into one
  `InstancedMesh` per variant and group ("compaction"): the near trees whenever the camera moves 1 m or turns about
  1°, the mid chunks at most 10 times a second. A chunk crossing the 150 m line keeps its old LOD until the mid
  meshes have been rebuilt (`drawsNear`), so it is never missing or drawn twice in between, and no extra mid
  rebuild is needed: the held chunk only stays in the cheap near sort for up to 0.1 s. 12 variants (8 grove, 4 Elder) × 3 groups = 36 meshes; empty ones
  cost nothing.
- **Tint**: the instance colour's red channel carries the remaining fraction; `createTreeMaterial` patches the
  vertex colour so leaves go from dark, slightly purple green (loaded) to plain silver-green (harvested). A dirty
  chunk rewrites only its own slice.
- **Terrain** (`render/terrain.ts`): a quadtree of 32 × 32-cell tiles over a 32.8 km root, 128 m tiles (4 m cells)
  under the camera up to 4 km tiles at the horizon, split while the camera is within 0.8 × the tile size. 50–75
  tiles, each with skirts to hide cracks between levels, built within a 1.5 ms budget (about 0.5 ms per tile),
  nearest first. An old tile is removed as soon as the wanted tiles over its area are built (`removableTiles`), so a
  level change never leaves a hole and old tiles do not pile up while the camera outruns the builds. If more than a
  quarter as many stale tiles as wanted ones remain anyway, the queue builds first the tile that frees the most of
  them (`nextTileToBuild`). Simulated at 300 m/s with one tile per frame, the scene peaks at about 135 tiles (it
  peaked near 490 when old tiles waited for an empty queue).
- **Canopy map** (`render/canopy-map.ts`): two bytes per texel, `G` = canopy cover and `R` = `G` × remaining
  fraction (premultiplied, so linear filtering is right at the grove's edges). Every tree is splatted bilinearly onto
  the four texels around it. The full map takes about 0.2 s at startup; a dirty chunk recomputes only its texels
  (about 0.01 ms each). **Refresh** (`render/canopy-refresh.ts`): dirty chunks are queued by 64 × 64-texel block
  (576 m); each block is one unit of work, refreshed chunk by chunk or, when that scans fewer trees, as the bounding
  rectangle of its dirty chunks in one pass. A block dirtied again while queued keeps its place, so the backlog never
  exceeds one full map, however fast the workers sweep. Blocks run in queue order within a **1.5 ms** frame budget
  (at least one per frame): emptying all of Z6 at once queues 692 blocks, caught up in about 55 frames (83 ms of
  CPU in total). A completed zone, the completed game and opening the grove map flush the whole queue at once.
  Texture **uploads** run at most **4 times a second**: partial, row by row, or the whole texture in one call when
  the dirty rectangles cover a quarter of it or more. (Before, a fixed 256 chunks per refresh, 1,024 chunks a
  second, fell tens of seconds behind a fast Zone 6 sweep at the debug time scale.)
- **Fog** (`render/scene.ts`): density 0.0013 on the ground, thinning to a third at 300 m up; the camera's far plane
  and the terrain's range follow it.
- **Walls** (`render/walls.ts`): segments within 700 m of the camera, refilled every 40 m of movement; all 24 gates and
  the owned outposts are always drawn.
- From the jetpack (Z5+, or the debug hover) the canopy map makes progress readable from the air.

## 6. Interaction and harvesting

- `interaction.updateAim()` turns the equipped tool's targeting mode into a list of `treeIds`: a ray for
  `single`, a cone for `cone`, a sphere around the player or the aim point for `area` and `zone`. Since Phase 5 this
  is `resolveTargets` in `player/targeting.ts` (pure, with the grove queries injected): `single` is the aim ray
  within the tool's `reachM`; `cone` (the straddle harvester, T10) takes the `trees` nearest trees **with olives in
  owned zones** inside a 120° forward wedge on the ground plane (`CONE_HALF_ANGLE` = 60°) within the reach (10 m),
  and falls back to the tree under the crosshair when the wedge holds none, so the prompts still say "Zone locked"
  or "This tree is bare". Since Phase 6, `area` and `zone` take the trees with olives within the tool's radius of a
  centre: the player for "self" tools, else the **aim point** (`aimPoint`): the trunk of the tree under the
  crosshair (the crosshair ray is capped at 150 m, `AREA_RAY_MAX_M`), else where the ray meets the ground within the
  reach (`groundDistance`, a march whose step grows with the distance: about 300 height samples for 2 km), else the
  ground under the ray's end. The radius query (up to 70,000 ids for the chrono-vara) is copied into an array and
  cached for 0.25 s or until the centre moves 2 % of the radius (`createRadiusCache`); a stale list is harmless, since
  trees never gain olives. With no tree in the circle the tree under the crosshair is returned for the prompts.
- `harvest.step()` only runs while LMB is held and targets exist. It applies the formulas in
  [ECONOMY.md](ECONOMY.md): it splits the rate across targets, clamps to capacity, takes from `TreeStore`, and adds
  to `carried`. Phase 6 made it fit the area tools: the owned check is an id comparison (zones are contiguous id
  ranges), duplicates are only removed from lists up to 1,024 ids (`DEDUPE_LIMIT`; the radius queries never repeat a
  tree), and `takeSplit` works on parallel arrays, reading each tree once. A 70,000-tree chrono-vara step went from
  about 17 ms to 4–5 ms (Node, the development machine); it runs at most 20 times a second, only while harvesting.
  The `harvested` event of a step over more than 8 trees is left to the area effects (`render/area-effects.ts`),
  which shake and drop olives from a few trees near the player instead of all of them.
- Feedback (particles, olive pops, tree shake) comes from `harvested` events carrying `{treeIds, amount}`. Since
  Phase 5: hands and the rake fly olives to the hand; beating tools (the vara onward) make them fall to the ground
  (`effects.fall`); every harvested tree shakes on the GPU (`render/tree-shake.ts`: up to 6 shake slots in uniforms,
  the tree shader sways the instances standing on a slot's trunk, more the higher the vertex), harder with the
  heavier tools (`TOOL_SHAKE`). The shadow pass of the close trees uses a depth material with the same sway
  (`createTreeDepthMaterial`), so the shadows sway too. The worker crews shake their trees only within 60 m of the
  player and at a lower priority (`SHAKE_PRIORITY`): a crew shake never takes a slot from one of the player's targets.
  The sway clock wraps at a multiple of 2π (`SHAKE_TIME_WRAP_S`), so the phase never jumps.
- **Phase 3–4**: every tool aims with the single ray (`world/spatial.ts`, on the grove index since Phase 4) against a canopy-shaped volume per tree: an
  ellipsoid as wide as the canopy, cut flat at the lowest leaves and at the top (a rounded barrel), plus a thin trunk
  cylinder (at least 0.3 m), so the bare ground around a tree is not a hit. The ray stops at the buildings (their colliders, as tall as the
  geometry above them, from `render/base.ts`), at the Z2 chapel and the Z1 well (`sceneryOccluders` in
  `world/scenery.ts`; the low field and terrace walls do not block the aim) and at the terrain, within the tool's reach (6 m for "self" tools). The
  cone and radius queries exist since Phase 4; the tools that use them arrive in Phase 5–6. `sim/harvest.ts` exports `harvestBlock()`,
  so the HUD prompts ("Zone locked", "Basket full", "This tree is bare") use the same rules as the harvest.
- Representative olives (`render/olives.ts`): up to 60 per tree on a pool of the 200 trees nearest the player
  (re-picked every 0.25 s or 2 m; trees entering or leaving the pool never pop), `ceil(60 · remaining / initial)`,
  so the last olive stays until the tree is truly empty. Their positions come from `assets/olive-slots.ts`, which samples the tree's leaf
  faces and rejects points buried inside other canopy blobs. The slots are cached per geometry, so trees that share a
  variant are sampled once and each tree shuffles them with its own seed. Olives that disappear pop off as particles
  (`render/effects.ts`, one pooled InstancedMesh for pops, picks and the hopper pour).

## 7. Persistence

- **State JSON** in `localStorage` under `bot.save.v{n}` (`SaveRecord`: `version`, `savedAt`, `state`, `player` pose
  so reloading in any zone restores the exact spot, and `zoneRemaining` totals). Standalone settings are mirrored under
  `bot.settings.v1` so changes made on the title screen persist across New Game and reloads; on load they take
  precedence over the settings stored in the record (they are always the newest copy).
- **Tree data** in IndexedDB (`beating-olive-trees` / `blobs` / `trees.<generation>`): `remaining` (`Uint32Array`,
  little-endian) compressed with `CompressionStream('gzip')`. Mostly-full and mostly-empty arrays compress to well
  under 1 MB. Every save is a two-phase commit: the blob is written under a fresh generation key and its IndexedDB
  transaction must complete, then the JSON record (which names that key in `treesKey`) is written to `localStorage`,
  and only then are older blobs deleted. A tab closed or a quota error part-way leaves the previous record pointing at
  its own intact blob, so the last good save always loads. Records without `treesKey` (early Phase 7 saves) read the
  legacy `trees` key.
- Autosave every 15 s while the simulation runs, on `visibilitychange` (hidden), and after purchases / worker
  sell-backs (`createAutosaver`: 500 ms debounce and serialised in-flight writes), with a top-right save indicator
  (`ui/save-indicator.ts`).
- **Versioned schema** with a migration chain (`MIGRATIONS[v] = (old) => new`). Unknown or corrupt saves fall back
  to a new game, with a toast that offers a "Download broken save" button.
- **Export/import**: a single `.bot-save` file (`format: 'bot-save'`, JSON + base64 gzipped tree blob). Importing
  suspends the autosaver (waiting for any in-flight write) so the running game cannot overwrite the import. A save
  with a different world seed is written to storage and the page reloads without `?seed=`, so startup picks the
  save's seed and the layout worker builds the matching grove.
- **Seed mismatch**: when `?seed=` in the URL differs from the stored save, the save is left untouched and the title
  screen still offers Continue, which reloads into the save's grove instead of playing the fresh one.
- On load, the per-zone aggregates are recomputed once from the array (`validateTreeData`) and checked against the
  saved `zoneRemaining` totals.
- Phase 9 adds `lastOlivePicked` to the state without a version bump: like `workersSold`, a missing field reads as
  the default (`false`, so the last olive of an older completed save still waits on Grandpa's Tree), and the flag only
  counts once the game is complete. The save is written at once when the game completes and when the last olive is
  picked.

## 8. Testing strategy

| Area               | Tests                                                                                                           |
| ------------------ | --------------------------------------------------------------------------------------------------------------- |
| `core/format`      | Suffix boundaries, rounding, full-digit mode                                                                    |
| `core/rng`         | Determinism per seed                                                                                            |
| `core/events`      | Delivery order, unsubscribe (also during delivery)                                                              |
| `core/loop`        | Fixed steps, accumulator, time scale, long-frame clamp                                                          |
| `config`           | Unique ids, sorted prices and unlocks, totals, net rule, starting gear                                          |
| `sim/economy`      | Prices, multipliers, worker price growth, cannot buy unaffordable/locked items                                  |
| `sim/harvest`      | Rate split, capacity clamp, net multiplier rules, fractional accumulators, locked zones                         |
| `sim/inventory`    | Deposit, sell, auto-deposit, auto-sell                                                                          |
| `sim/progression`  | Zone completion, milestones, end condition, the last olive, time of day (dawn hold, midday in Z3)               |
| `sim/workers`      | Frontier order, crews keep their tree and parcel, one crew per parcel, same total, owned boundary, fallback     |
| `world/work-sites` | First owned free live tree of a parcel, nearest parcel with olives, full parcels and busy trees skipped, rings  |
| `sim/shop`         | Catalogue, buy() validation, worker stacking, shop entry statuses                                               |
| `world/layout`     | Exact tree counts per zone, contiguous id ranges, radial ordering, determinism per seed, chunk index, clearings |
| `world/tree-store` | Aggregates, live-tree counts and dirty chunks stay consistent under random operations (property-style test)     |
| `world/spatial`    | Grove index radius / cone / nearest / ray queries match brute force                                             |
| `world/walls`      | Segments cover each ring but the gate openings; closed gates block, open gates let through                      |
| `persistence/save` | Round-trip, migrations, corrupt-input handling                                                                  |
| `player/targeting` | Single ray within reach, the cone's nearest trees, area and zone circles, aim point, radius cache, fallbacks    |
| `world/beacons`    | Pads beside the outposts, listing order, arrival facing, the pad under the player                               |
| `world/scenery`    | Field walls and terraces clear of trunks and outposts, lazy terrace cache, landmark colliders                   |
| `render/*` (pure)  | Viewmodel poses and rig swap, follower trail, net spread, crew travel, shake slots, area effect motion          |
| `render/ending-*`  | The flight's phases, start and landing poses, steady rise; the last olive's spot, landing and pick test         |
| `ui/*-view`        | HUD, shop, menus, map, minimap rim and distances, travel, statistics, celebration and ending texts              |
| **Balance**        | Bot completes in 45–70 min, no gap > 5 min, every item bought, softlock table margins > 0                       |

Rendering and three.js code is kept thin and covered by manual playtests and the debug overlay. Asset builders
get smoke tests: they return a geometry with a vertex count within budget and no NaN positions.

## 9. Debug mode (`?debug`)

- lil-gui panel: add coins, set owned tiers, unlock zones, time scale, teleport to zone, toggle LOD rings,
  wireframe, show chunk borders. Phase 4 ships the teleport (base, every zone, every outpost), a hover height and
  streaming counters; LOD rings, wireframe and chunk borders are still to come.
- three.js `Stats` (fps, ms, memory). Renderer info shows draw calls and triangles.
- `window.__bot` exposes handles in the console (only with `?debug`). Phase 2: `game`, `renderer`, `scene`,
  `camera`, `player` (live snapshot), `setTimeOfDay(f)`, `setQuality(name)` and `teleport(x, z, yaw?)`. Phase 3 adds
  `state`, `treeStore`, `ctx`, `trees` (the tree registry), `mode`, and the scripted-run helpers `play()` (play without
  pointer lock), `useTool(on)`, `press(code)`, `lookAt(x, y, z)` and `setTimeScale(n)`.
- `ui/debug-panel.ts` is loaded with a dynamic `import()`, so lil-gui and Stats live in their own chunk.
- Phase 4 adds `layout`, `teleportTargets`, `teleportTo(name)`, `hover(height)`, `unlockAllZones()`, `walk(f, r)`,
  `wheel(steps)` and `perf()`; `trees` is now the grove index. Phase 5 adds `rig()` (the first-person rig on screen
  and the straddle cab's camera lift). Phase 6 adds `area()` (the area tool's circle, its target count and what
  the area effects draw) and a third `walk` argument, `vertical` (+1 holds `Space`, −1 holds `C`, for the jetpack).
  Phase 9 adds `harvestGrove(leave?)` (buys every zone and harvests the whole grove into storage, leaving `leave`
  olives on Grandpa's Tree; with none left the ending starts) and `ending()` (seconds into the camera flight, and
  whether the last olive waits); `setTimeOfDay(null)` lets the sky follow the progress again.
- Panel: time-of-day slider, quality preset, fog density, teleport targets, hover height, player position, renderer info, and
  (Phase 3) an Economy folder: time scale ×1…×100, +100 / +10 K / +1 M coins, unlock the next zone, and a coins /
  load / storage read-out. Economy cheats go through `sim/debug.ts`. Setting owned tiers directly is left for later.
  Phase 9 adds "Time of day: follow progress" (the slider fixes the sky until then) and two buttons that harvest the
  grove (`harvestGrove`): with one olive left on Grandpa's Tree, or straight into the ending.

## 10. Rendering notes (Phase 2)

- **Two passes per frame**: the world, then `clearDepth()`, then the viewmodel scene (hands) with its own camera and
  lights. `renderer.autoClear` and `renderer.info.autoReset` are off; `game.ts` clears and resets them per frame.
- **Static base**: all buildings and props are merged into one geometry with one shared vertex-coloured,
  flat-shaded `MeshStandardMaterial`. The chalkboard sign is the only textured mesh. The base itself is about 25
  draw calls (including the shadow pass) and 65 K triangles; since Phase 4 the grove's trees around it come from
  `render/trees.ts`.
- **Collision** is 2D (`core/collision.ts`): circles for trunks and posts, oriented boxes for buildings. Builders
  return colliders in local space; `render/base.ts` moves them to world space.
- **Ground height** comes from the pure `terrainHeight()` in `render/terrain.ts`, injected into the controller, so
  `player/` does not depend on `render/`. Phase 4 makes the bowl of hills level out (it grew without bound) and adds
  broad valleys beyond 400 m; heights stay between 0 and about 45 m over the whole grove.
- **Colliders** (Phase 4): the controller gets the colliders within 6 m of the player each frame: the base, the
  trunks from the grove index, the wall segments and closed gates (`world/walls.ts`) and the owned outposts.

## 11. Upgrade visuals (Phase 5)

Every real upgrade is drawn, and each layer stays cheap: shared vertex-coloured material, merged geometries, one
mesh or one instanced mesh per layer, built once and toggled.

| Layer                   | Module                 | What                                                                                              | Draw calls |
| ----------------------- | ---------------------- | ------------------------------------------------------------------------------------------------- | ---------- |
| Tool viewmodels         | `render/viewmodel.ts`  | Hands + a handheld tool (T2–T7), or a cab in camera space (T8–T10, hands hidden; T10 lifts 2.2 m) | 2–4        |
| Ride rigs               | `render/viewmodel.ts`  | Bicycle / moped / quad handlebars held by both hands, the pickup's cab, while moving              | 1–3        |
| Tree shake              | `render/tree-shake.ts` | Uniform shake slots read by the tree shader                                                       | 0          |
| Nets (N1–N3)            | `render/nets.ts`       | A ground-following sheet under the worked tree, two roller machines with N3                       | 1–2        |
| Carry followers (C5–C9) | `render/followers.ts`  | Wheelbarrow ahead; mule, tractor + trailer, tipper truck, road train (3 cars) on the trail        | 2–6        |
| Worker crews (A1–A4)    | `render/workers.ts`    | One instanced mesh per kind: every crew within 300 m, at its own site                             | ≤ 4        |
| Blink beacons (M7)      | `render/beacons.ts`    | Instanced pads + additive light columns at the base and the owned outposts                        | 2          |
| Base upgrades           | `render/base.ts`       | Washer (V2), weighbridge (W1), own oil mill (V4): hidden meshes shown on purchase, with colliders | ≤ 3        |
| Zone scenery            | `render/scenery.ts`    | Z1 well and field walls + Z2 chapel (one merged mesh), Z4 terrace walls (instanced within 350 m)  | 2          |

- **Viewmodel rigs**: the viewmodel shows a rig, `tool:<model>` or `ride:<model>`. The ride shows while the player
  moves faster than 1 m/s and does not use the tool (held 0.6 s after stopping); vehicle tools keep their cab.
  Switching lowers the old rig out of view and raises the new one (`swapStep`, 0.16 s each way). The handheld use
  loops (`actionPose`), the cab motion (`cabPose`: the trunk shakers clamp in the first fifth of a loop and shake
  for the rest, the umbrella opens with the clamp, the straddle harvester rumbles) and the ride bounce (`ridePose`)
  are pure and tested.
- **Followers** walk a breadcrumb trail of the player's path (`trailPush`, `trailSample`, `followerSegments`):
  every car stands a fixed distance back along it, which steers smoothly round corners at no cost. They do not
  collide. A teleport (or a beacon jump) starts a fresh trail behind the player.
- **Worker crews** stand at the trees the simulation gives them (`state.workerSites`, see § 5.2), never chosen
  from the player's position. When a crew's site changes it travels there at its own speed (`CREW_SPEED`, facing
  where it goes) or appears there when the tree is over 80 m away (`crewStep`, pure). A new crew sets out from the
  courtyard (`SPAWN`) when its first tree is within 200 m. Each kind is one `InstancedMesh` (the hive adds one for
  all its drones; the nanite mists are one `Points` per crew, at most 2), filled each frame with the crews within
  300 m of the player (`CREW_DRAW_RADIUS_M`); the others keep working and show on the minimap. A crew shakes its
  tree only while the tree has olives, so once the grove is harvested the crews stand still at their last trees.
- **Terraces**: the arcs are worked out lazily per arc slot and cached (`createTerraceIndex`): the first fill round a
  Z4 point takes 12–20 ms (once per area), later refills 1–4 ms. About 2,400 pieces (115 K triangles) are drawn.
- **Blink beacons**: `E` on a pad opens the `travel` screen; `1`–`9`, W/S or the wheel and `E` pick a pad and the
  player is teleported there (`world/beacons.ts`, `ui/fast-travel-view.ts`).

## 12. Fantasy and sci-fi (Phase 6)

| Layer                 | Module                         | What                                                                                      | Draw calls |
| --------------------- | ------------------------------ | ----------------------------------------------------------------------------------------- | ---------- |
| Fantasy viewmodels    | `render/viewmodel.ts`          | T11–T15 in the right hand, their glowing parts in a second, unlit mesh (pulsing)          | 3–4        |
| Area effects          | `render/area-effects.ts`       | Area ring, 3 pulse rings, the orbital beam, olive streams, 40 drones, up to 16 ghosts     | 1–6        |
| Jetpack rig           | `render/viewmodel.ts`          | Two control arms held by both hands while moving (a ride rig like the handlebars)         | 1          |
| Pipeline inlets (C10) | `render/pipeline.ts`           | Instanced inlets beside the owned outposts from Z3, with colliders                        | 1          |
| Worker crews A5–A7    | `render/workers.ts`            | Harvest robot; hive tower + 12 instanced drones; nanite mist (`Points`, additive)         | ≤ 4        |
| Base upgrades V5–V6   | `render/base.ts`               | PDO bottling stand, interplanetary olive exchange (rocket and dish)                       | ≤ 2        |
| Zone 5 and 6 looks    | `render/trees.ts`, `olives.ts` | Z5 deeper loaded tint (trunk radius in the shader); Z5 dark, big olives; Z6 gold, glowing | 0          |

- **Area effects** play on the **sites**: the trees of the olive pool (the 200 nearest the player) with olives inside
  the area, at most 16 (`areaSites`). The rings are ribbons of 96 segments laid on the terrain each time they move
  (97 height samples). All motion is pure: `ringRibbon`, `pulseRadius`, `spiralPosition`, `floatPosition`,
  `dronePosition`, `ghostPose`.
- **Jetpack** (`player/controller.ts`): a `flight` tuning (`jetpackFlight`) replaces gravity with a vertical speed
  eased towards climbing, descending or 0 (`flyVertical`); the ceiling is measured from the ground below. In the air
  the horizontal steering uses the jetpack's responsiveness. `game.ts` drops the ground colliders above 6 m and all
  colliders above 20 m.
- **Glowing olives**: `createOliveMaterial` adds an emissive term for olives brighter than `OLIVE_GLOW_LUMA`; only the
  Elder gold is that bright, so one material serves every zone.

## 13. Internationalisation (Phase 8)

The game is fully playable in **English** and **Spanish** (`Language = 'en' | 'es'` in `config/settings.ts`).

- **Catalogues**: `i18n/messages.en.ts` is the reference; its type is `Messages`, and `messages.es.ts` is typed as
  `Messages`, so a missing or extra key fails the type check. `i18n.test.ts` also checks that every item, zone and
  milestone of `config/` has a text in each language, that no text is empty, and that every translation has the same
  `{placeholders}` as the English one.
- **No texts in `config/`**: the data tables keep ids and numbers only. Item names and flavour lines (`items.T3`),
  zone names (`zones.Z3`) and milestone toasts (`milestones['harvested-1k']`) are looked up by id
  (`itemName(id)`, `zoneName(index)`, `milestoneText(id)`).
- **One language per name**: names are never mixed. English names are fully English (`Day labourer`, `Wooden
beating pole`, `The Farmhouse Estate`) and Spanish names fully Spanish (`Jornalero`, `Vara de madera`, `La Finca
del Cortijo`); no translation in brackets.
- **The title stays English**: _Beating Olive Trees_ is the brand, so `game.title` is the same in every language.
- **Lookup**: `t('menu.continue')`, `t('units.coins', { n })`. `MessageKey` is the union of the dotted paths of the
  catalogue's string leaves, so a typo in a key is a type error.
- **Active language**: one per page. `setLanguage()` also switches the **number style** of `core/format.ts`
  (`setNumberStyle`): English `6,207,705,060,500`, `1.25 M`, `12.0 B`, `1.00 T`, `2.00 Qa`; Spanish
  `6.207.705.060.500`, `1,25 M`, `12,0 mil M`, `1,00 B` (a Spanish _billón_ is 10¹²), `2,00 mil B`.
- **Choosing the language**: a `language` setting (Settings → Language), saved with the other settings. On a first
  launch without stored settings the browser's preferred languages pick it (`detectLanguage(navigator.languages)`,
  anything else falls back to English). `main.ts` sets it before the loading screen.
- **Live switching**: `onLanguageChange()` listeners redraw the UI. Static labels are created with
  `translated(element, { text, title, 'aria-label' })` (`ui/i18n-dom.ts`), which stores the keys in `data-i18n*`
  attributes, and `applyTranslations(root)` rewrites them. Views that build texts from the state (HUD, shop cards,
  menus' summary, fast-travel list) are simply recomputed. `game.ts` also updates `<html lang>`, the page title and
  the shop's chalkboard sign (`drawChalkboard`).
- **Out of scope**: the `?debug` panel and the balance simulator stay in English; technical details inside error
  messages (save validation) are not translated, only the sentence around them.

## 14. Progression feel and the ending (Phase 9)

- **Time of day** follows the harvest (`timeOfDay(harvested, total)` in `sim/progression.ts`, see GAME_DESIGN.md
  § 9). `game.ts` eases the sky towards it with a 2 s time constant and snaps it after a load; `?tod=` or the debug
  slider fix it instead. `just simulate` prints the sky at every zone purchase.
- **Milestones**: every power of ten from a thousand olives to a trillion, and half the grove
  (`config/milestones.ts`), each a toast. **Completed zones** get a banner (`ui/celebration.ts`: the zone, then the
  next zone to buy, the olives left, or the last load to deliver) and a burst of olives round the player; the last
  zone of all leaves the stage to the ending.
- **Statistics** (`Tab`, `ui/stats-overlay.ts`): the lifetime figures with the fun conversions of ECONOMY.md § 8
  (`statisticsSummary` in `sim/stats.ts`, worded by `ui/stats-view.ts`), the estimated income per minute, and each
  zone's progress. It refreshes at the HUD's 10 Hz while open.
- **The ending** (`gameCompleted`): the save is written, the crews freeze (`dtS` 0), and the `cinematic` screen flies
  the camera along `endingCameraAt` (`render/ending-camera.ts`): 10 s rising out of the player's head (straight up
  first, the height blended geometrically so the climb feels steady), 7 s over the grove from the side away from the
  sunset (drifting slowly round it), and 9 s down to the landing beside Grandpa's Tree. High up the fog thins to 5 %
  of the ground density (`fogDensityAt`, up to 6 km), the far plane and the terrain range grow to 40 km
  (`SKY_VIEW_RANGE_M`), the near plane grows with the height, and the fog leans to the sky's horizon colour
  (`sky.setHorizonFog`). The sky dome paints the fog's own colour below the horizon (three.js mixes fog in after tone
  mapping, so the dome does the same), and the terrain's quadtree root is 65 km across, so the land's edge is lost in
  the haze. Captions are timed on the flight's clock (`ui/ending-view.ts`).
- **The last olive** (`render/last-olive.ts`) hangs on Grandpa's Tree within hand height, on the side that faces the
  courtyard, and glows. It is not in the tree store. The player lands 2 m out from it, looking at it, with bare hands
  equipped; aiming at it within 3 m (`canPickLastOlive`) shows its prompt, and the tool button picks it
  (`pickLastOlive`). Three seconds later the `final` screen opens (`ui/ending.ts`): the final statistics, then the
  credits, then the title, where Continue shows "Completed in …". A completed save keeps the empty grove to walk in;
  if the last olive was not picked yet, it still waits there, and a toast says so.

## 15. Audio and juice (Phase 10)

- **No audio files.** Every sound is synthesised in WebAudio from oscillators, filtered noise and Karplus-Strong
  plucked strings (`audio/`). The graph is `SFX bus + music bus → master → compressor → speakers`; the buses follow
  the three volume sliders through a squared curve (`volumeGain`), and the pause screen ducks the master to 35 %.
  The music bus also carries the ambient beds ("Music & ambient" in the settings).
- **Unlocking.** Browsers only start audio after a user gesture: `game.ts` calls `audio.unlock()` on the first
  `pointerdown` or `keydown`, which creates the `AudioContext`. Before that, and on browsers without WebAudio, every
  audio call is a no-op. A hidden tab suspends the context.
- **What drives the sounds.** Simulation events (`deposited`, `sold`, `purchase`, `equipped`, `milestone`,
  `zoneCompleted`, `lastOlivePicked`) play one-shots; the tools play on their **beat**: the viewmodel exposes its
  use-loop count (`actionLoops`) and every loop crossed at half a swing (the furthest reach) plays the tool's beat
  sound, jolts the trees it hits (`treeShakes.kick`) and adds screen-shake trauma for the heavy tools. Sustained tool
  sounds (`comb`, `shaker`, `swarm`, `beam`, the fantasy hum, the jetpack) are always-running loops whose gain
  follows the frame (`loopLevels`). Behind the shop, the map, the fast-travel list and the statistics (the `overlay`
  audio scene) the ambience goes on but the tool loops and the jetpack fall silent. Each sound is rate-limited (`throttle.ts`) and at most 32 one-shots play at once.
- **Ambient** (`ambientMix`): wind always (stronger in the air), birds fading out with the harvest progress and gone
  at the end, distant tractors with real crews and a machine hum with the fantasy crews (louder near the nearest
  crew), and the music. The ending's flight is the world gone quiet: wind and music only.
- **Music** (`audio/music.ts`): the Andalusian cadence (Am–G–F–E, two bars each) at 72 BPM as eighth-note
  arpeggios picked per bar by a seeded generator, a bass note on every downbeat and a soft triangle pad on each
  chord. `audio.ts` schedules it 0.3 s ahead on the context clock, so frame hiccups never shift the beat.
- **Juice.** Screen shake rotates the camera only (`render/screen-shake.ts`: trauma², at most 2°), so the aim and the
  movement are untouched. Number pops sum the 20 Hz harvests and pop at most every 0.35 s per kind; what comes in behind an overlay (a
  sale in the shop) pops when the player is back in play. Better tools
  pour a thicker olive stream (`streamDensity`). A purchase bounces the bought card and makes the shop panel glow.
- **Reduce motion** (Settings) turns off the screen shake, the hands' walk bob and look sway (`motion: 0` in the
  viewmodel frame), the pops' jump and the card's bounce. The tool-use animations stay: they show what the tool does.
- **Tests** run the recipes and layers against `fake-audio-context.ts`, which checks the rules browsers enforce
  (no exponential ramp to 0, one start per source, no stop before start).
