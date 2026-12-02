# Roadmap

Implementation plan from an empty Vite template to a finished game. Phases are done **in order**, each on its own
branch (`feat/phase-X-<short-name>`) and pull request, following the workflow in `AGENTS.md`.

**Status legend**: ⬜ Not started · 🟨 In progress · ✅ Done

| Phase | Name                                  | Branch                          | Status |
| ----- | ------------------------------------- | ------------------------------- | ------ |
| 0     | Foundations                           | `feat/phase-0-foundations`      | ✅     |
| 1     | Headless simulation and balance       | `feat/phase-1-simulation`       | ✅     |
| 2     | 3D world base and first-person player | `feat/phase-2-world-base`       | ✅     |
| 3     | First playable loop (Zone 0)          | `feat/phase-3-first-loop`       | ✅     |
| 4     | The grove at scale                    | `feat/phase-4-grove-scale`      | ✅     |
| 5     | Real-world upgrades (Z1–Z4)           | `feat/phase-5-real-upgrades`    | ✅     |
| 6     | Fantasy and sci-fi upgrades (Z5–Z6)   | `feat/phase-6-fantasy-upgrades` | ✅     |
| 7     | Persistence, menus and settings       | `feat/phase-7-persistence`      | ✅     |
| 8     | Internationalisation (EN/ES)          | `feat/phase-8-i18n`             | ✅     |
| 9     | Progression feel and the ending       | `feat/phase-9-ending`           | ✅     |
| 10    | Audio and juice                       | `feat/phase-10-audio-juice`     | ✅     |
| 11    | Balance, performance and release 1.0  | `feat/phase-11-release`         | 🟨     |

Each phase's **definition of done** always includes: `just check` passes, the hooks pass, docs are updated, the
items here are ticked, and the PR is approved by the supervisor.

---

## Phase 0 — Foundations

Goal: a clean TypeScript + three.js project with every quality gate in place and a blank 3D canvas.

- [x] Remove the React template: `react`, `react-dom`, `@types/react*`, `@vitejs/plugin-react`, the
      `eslint-plugin-react-*` plugins, `src/App.*`, `src/assets/*`, and the template CSS
- [x] `index.html` with `<canvas id="game">` + `<div id="ui">`, title "Beating Olive Trees", and an olive favicon
- [x] `src/main.ts` that creates a three.js renderer, scene and camera with a resize handler, plus a rotating
      low-poly placeholder
- [x] Add `three` and `@types/three`
- [x] TypeScript: `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, no JSX. Clean up the
      tsconfig project references
- [x] Prettier (`.prettierrc`, `.prettierignore`) + `eslint-config-prettier`
- [x] ESLint flat config for TS (typescript-eslint recommended type-checked), browser globals, and a scripts override
- [x] Vitest config (`environment: node`) + a first sample test, plus a coverage script
- [x] npm scripts: `dev`, `build`, `preview`, `format`, `format:check`, `lint`, `lint:fix`, `typecheck`, `test`,
      `test:watch`, `coverage`, `simulate`
- [x] `justfile` with the recipes listed in `DEVELOPMENT.md`, including `just check`
- [x] Husky: `pre-commit` (lint-staged), `commit-msg` (commitlint conventional), `pre-push` (`just check`)
- [x] `.nvmrc`, `.editorconfig`
- [x] Create the folder scaffolding from `ARCHITECTURE.md` (`core/`, `config/`, `sim/`, `world/`, `render/`, `assets/`,
      `player/`, `ui/`, `audio/`, `persistence/`, `scripts/`), each with an `index.ts` or a README line
- [x] GitHub Actions CI (`ci.yml`): `npm ci` → `just check` → `just build`
- [x] Rewrite the root `README.md` (pitch, quick start, link to `docs/`). Fill in "Project Structure" in `AGENTS.md`

**Done when** `just check` and `just build` pass locally and in CI, a commit with a bad message is rejected, and the
dev server shows the placeholder scene.

## Phase 1 — Headless simulation and balance

Goal: the whole economy works and is proven without any graphics.

- [x] `core/`: `rng.ts`, `format.ts` (full and short modes), `events.ts` (typed bus), `loop.ts` (fixed-step clock),
      `math.ts`
- [x] `config/`: zones, tools, nets, carrying, movement, workers, value, land, and constants, typed from
      `UPGRADES.md`
- [x] `sim/state.ts`: `GameState` + `createInitialState()`
- [x] `sim/economy.ts` + `sim/shop.ts`: prices, unlock rules, visible and next items, `buy()` with validation
- [x] `sim/harvest.ts`: rate split, net rule, capacity clamp, accumulators, owned-zone check (on a `TreeStore`
      interface)
- [x] `sim/inventory.ts`: deposit, sell, auto-deposit (pipeline and pocket sack), auto-sell
- [x] `sim/workers.ts`: frontier harvesting against an in-memory `TreeStore` mock
- [x] `sim/progression.ts`: zone completion, milestones, end condition, time-of-day factor
- [x] Unit tests for every module above (see the test table in `ARCHITECTURE.md`)
- [x] `scripts/simulate.ts`: port of `docs/prototypes/balance-sim.mjs` onto the real config and sim functions
- [x] `balance.test.ts`: bot completes in 45–70 min, no purchase gap > 5 min, every item bought, softlock margins > 0
- [x] Fix the known tuning issues listed in `ECONOMY.md § 5` and update `UPGRADES.md` and `ECONOMY.md` with
      the new timeline

**Done when** `just simulate` prints a complete timeline within the targets and all sim tests pass.

## Phase 2 — 3D world base and first-person player

Goal: walk around the base courtyard in first person, in the right look.

- [x] `render/renderer.ts` (quality presets, pixel ratio), `scene.ts`, fog
- [x] `render/sky.ts`: gradient sky dome, sun with shadows, hemisphere light, time-of-day keyframes (driven by a
      debug slider for now)
- [x] `assets/tree.ts`: seeded olive tree builder (near and mid LOD) + smoke tests
- [x] `assets/olive.ts`: olive geometry and colour variants
- [x] `assets/buildings.ts`: cortijo, hopper, shop, silo, props
- [x] `render/terrain.ts`: base clearing ground plus surrounding hills (first version, single chunk)
- [x] `render/base.ts`: place the base, Grandpa's Tree, and a few decorative Z1 trees
- [x] `player/input.ts`: keyboard, mouse, pointer lock, focus handling
- [x] `player/controller.ts`: walk, sprint, jump, gravity, collision with tree trunks and buildings
- [x] `render/viewmodel.ts`: overlay pass + hands viewmodel with idle bob
- [x] Debug mode: lil-gui + Stats behind `?debug`
- [x] Click-to-play start screen (pointer lock needs a user gesture)

**Done when** you can walk around the courtyard at 60 fps, collide with things, and the base matches
`ART_DIRECTION.md`.

## Phase 3 — First playable loop (Zone 0)

Goal: the full core loop works end to end on Grandpa's Tree.

- [x] Wire `sim` into the game loop (`game.ts` composition root): fixed 20 Hz steps, debug time scale, paused on
      the pause screen, running in the shop (`game-mode.ts`)
- [x] Minimal `world/tree-store.ts` for Z0 + Z1, and a raycast tree target (`world/tree-registry.ts`,
      `world/spatial.ts`, `player/interaction.ts`)
- [x] Hand picking: hold LMB → harvest → representative olives pop off the tree (`render/olives.ts`,
      `render/effects.ts`, picking animation in `render/viewmodel.ts`)
- [x] Carried load and capacity; "basket full" prompt
- [x] Hopper interaction (`E`) → deposit with a pour effect
- [x] Shop overlay: tabs, item cards, Sell all, Buy; locked and next items shown as "???" (`ui/shop.ts`,
      `ui/shop-view.ts`)
- [x] HUD: remaining counter (full digits), zone progress, carried/capacity, coins, tool and rate, prompts, toasts
      (`ui/hud.ts`, `ui/hud-view.ts`, `ui/toasts.ts`)
- [x] First items working: hand rake, wicker basket, espadrilles, Z1 land
- [x] Tool switching (`1`–`9`, mouse wheel) and auto-equip on purchase (`player/bindings.ts`)

**Done when** a new player can empty Grandpa's Tree, buy the rake and the basket, and buy Zone 1 without help.

## Phase 4 — The grove at scale

Goal: all 3,158,421 trees exist, stream in smoothly and can be harvested.

- [x] `world/layout.ts` + `layout.worker.ts`: exact counts per zone, radial ids, chunk CSR index, loading screen
      (`ui/loading.ts`, `layout-client.ts`)
- [x] Full `TreeStore` with per-zone aggregates and dirty-chunk tracking (`ChunkedTreeStore`, `takeFromFrontier`)
- [x] `world/spatial.ts`: ray, radius and cone queries with benchmarks (≤ 2 ms for the worst Z6 query, `just bench`)
- [x] `render/trees.ts`: near and mid LOD instancing, chunk streaming with a frame budget, instance tint by remaining
      fraction (`render/tree-catalog.ts`, Elder trees at 2.5–3×)
- [x] `render/olives.ts`: representative olives on the nearest 200 trees
- [x] `render/terrain.ts`: chunked terrain + canopy progress map shader (DataTexture, throttled updates,
      `render/canopy-map.ts`)
- [x] `render/walls.ts`: ring walls, gates (open when the zone is owned), locked-zone prompt (`world/walls.ts`)
- [x] Outposts for Z3+ (deposit points), and the player's zone fed to the simulation (pipeline auto-deposit)
- [x] Grove map (`M`): top-down view of the canopy map with the player position, zones and outposts
      (`ui/grove-map.ts`)
- [x] Performance check against the `ART_DIRECTION.md` budget on the Medium preset (headless measurements in
      `ART_DIRECTION.md` § 5; frame rate on a real GPU still to be confirmed by hand)
- [x] Debug teleport to every zone and outpost, hover height (`debug-targets.ts`, debug panel)
- [x] Review fixes: worker sell-back with an out-of-olives hint, so stacking workers cannot soft-lock the economy
      (`sellWorker`, `landShortfall`, worker-spammer balance bot); the canopy map keeps up with fast worker sweeps
      (`render/canopy-refresh.ts`)

**Done when** you can teleport (debug) anywhere in the 9 km grove, frame rate holds, and harvesting anywhere updates
the counter, the tree visuals and the canopy map.

## Phase 5 — Real-world upgrades (Z1–Z4)

Goal: all real tools and gear are in the game, each with visuals.

- [x] Tools T3–T10: viewmodels, use animations, `single` and `cone` targeting, reach (`assets/tools.ts`,
      `render/viewmodel.ts`, `player/targeting.ts`; cab tools in camera space, the worked tree shakes on the GPU
      with `render/tree-shake.ts`, beaten olives fall to the ground)
- [x] Nets N1–N3: visuals under the worked tree, multiplier (`render/nets.ts`, roller machines with N3)
- [x] Carrying C3–C9: visual followers (wheelbarrow, mule, trailer, truck, road train) (`render/followers.ts`)
- [x] Movement M3–M7: speeds, viewmodel handlebars or cab, blink beacons at outposts and base (`world/beacons.ts`,
      `render/beacons.ts`, `ui/fast-travel.ts`, a `travel` game mode)
- [x] Workers A1–A4: representatives at the worker frontier (people, crews, tractors, convoys) (`render/workers.ts`)
- [x] Value V1–V4 and the weighbridge auto-sell; the own-mill building appears at the base (plus the washer with V2
      and the weighbridge with W1)
- [x] Land Z1–Z4 purchasable, with zone-specific scenery (stone walls, chapel, terraces) (`world/scenery.ts`,
      `render/scenery.ts`, landmark clearings in the layout)
- [x] Shop flavour text for every item (`config.test.ts` checks none is empty)

**Done when** a playthrough from start to the end of Z4 is possible without debug tools.

## Phase 6 — Fantasy and sci-fi upgrades (Z5–Z6)

Goal: the absurd second half of the game.

- [x] Tools T11–T15 with `area` and `zone` targeting, aim-point placement, and their effects (rings, spirals,
      drones, orbital beam, ghost copies) (`player/targeting.ts`, `render/area-effects.ts`, fantasy viewmodels with
      glowing parts in `assets/tools.ts`; the harvest step made fast enough for 70,000 trees)
- [x] Jetpack flight (M8) with altitude limit and fuel-free hover (`flyVertical`, `C` descends instead of `Ctrl`)
- [x] Pneumatic pipeline (C10) and pocket-dimension sack (C11) auto-deposit (pipeline inlets at the outposts,
      `world/pipeline.ts`, `render/pipeline.ts`; a "the pipeline takes it" prompt when full)
- [x] Workers A5–A7: robots, drone hives, nanite mist
- [x] Value V5–V6 and land Z5–Z6 (the PDO bottling stand and the olive exchange at the base)
- [x] Zone 5 "Sea of Olives" look (overloaded trees) and Zone 6 "Elder Grove" (giant trees, glowing olives, silver
      canopy)

**Done when** the game can be completed from start to finish without debug tools.

## Phase 7 — Persistence, menus and settings

- [x] `persistence/save.ts`: versioned schema, migrations, validation
- [x] `persistence/storage.ts`: localStorage + IndexedDB gzip tree blob
- [x] Autosave (15 s, on hide, after purchases) and a save indicator
- [x] Title screen: Continue, New Game (with confirmation), Settings, Credits
- [x] Pause menu (`Esc`): resume, settings, save, export, import, quit to title
- [x] Settings: sensitivity, invert Y, FOV, volumes, graphics preset, short-number mode, applied live and persisted
      (volumes are stored and shown in the menu; they take effect with the audio of Phase 10)
- [x] Round-trip and corrupt-save tests

**Done when** reloading the page in any zone restores the exact state, and import/export works across browsers.

## Phase 8 — Internationalisation (EN/ES)

Goal: the whole game in English and Spanish, chosen in the settings and switched live. Added before the remaining
phases so every new text from Phase 9 on is written once per language from the start.

- [x] `src/i18n/`: typed catalogues (`messages.en.ts` is the reference shape, `messages.es.ts` must match it),
      `t(key, params)` with `{placeholder}` filling, typed `MessageKey`s, active language and change listeners
- [x] Display texts moved out of `config/`: item names and flavour lines, zone names and milestone toasts are looked
      up by id (`itemName`, `zoneName`, `milestoneText`); `config/` keeps ids and numbers only
- [x] One language per name: no Spanish terms in brackets in English names, and the reverse (`Day labourer` /
      `Jornalero`, `Wooden beating pole` / `Vara de madera`, `The Farmhouse Estate` / `La Finca del Cortijo`,
      `The Cooperative Shop` / `La Tienda de la Cooperativa`)
- [x] Every UI text translated: HUD, prompts, shop, toasts, title and pause menus, settings, credits, grove map,
      fast-travel list, save indicator, loading screen, import/export messages, the shop's chalkboard sign, the page
      title and `<html lang>`
- [x] Locale number formats: separators and short suffixes per language (`1.25 M` / `1,25 M`, `12.0 B` /
      `12,0 mil M`, `1.00 T` / `1,00 B`)
- [x] `language` setting (Settings → Language), persisted; the first launch follows the browser's language
- [x] Live switching: static labels marked with `translated()` are rewritten, views recomputed
- [x] Tests: catalogue completeness against `config/`, matching placeholders, no mixed-language names, Spanish views,
      number styles, language detection

**Done when** every text the player sees switches between English and Spanish from the settings, without reload.

## Phase 9 — Progression feel and the ending

- [x] Time of day driven by progress (dawn → golden sunset): the log curve starts once Grandpa's Tree is harvested,
      so the day moves almost evenly in play time (`timeOfDay` in `sim/progression.ts`, eased in `game.ts`; `?tod=`
      and the debug slider fix it; `just simulate` prints the sky at each zone purchase)
- [x] Milestone toasts and zone-completion celebrations (every power of ten and half the grove in
      `config/milestones.ts`; a banner and a burst of olives per zone, `ui/celebration.ts`)
- [x] Statistics overlay (`Tab`) with fun conversions (kg, litres) (`ui/stats-overlay.ts`, `ui/stats-view.ts`,
      `statisticsSummary` in `sim/stats.ts`, a `stats` game mode)
- [x] Ending sequence: the world goes quiet, the camera rises, the last olive on Grandpa's Tree, the final hand pick
      (`render/ending-camera.ts`, `render/last-olive.ts`, `pickLastOlive`, captions in `ui/ending-view.ts`, the
      `cinematic` mode; the sky haze hides the land's edge from 7 km up)
- [x] Final statistics screen and credits; the save is marked completed (`ui/ending.ts`, the `final` mode,
      `lastOlivePicked` in the save; debug `harvestGrove` to reach the ending quickly)

**Done when** finishing the game triggers the full ending and shows correct statistics.

## Phase 10 — Audio and juice

- [x] `audio/audio.ts`: WebAudio graph, master/SFX/music buses tied to settings (squared slider curve, pause duck,
      a compressor on the master; unlocked by the first click or key press, suspended while the tab is hidden)
- [x] Procedural SFX: olive pop, rake scrape, pole thwack, comb buzz, shaker rumble, hopper pour, coins, purchase,
      UI clicks, fantasy hums, the orbital beam (`audio/sfx.ts` one-shots, `audio/layers.ts` loops; each tool's beat
      and loop in `audio/tool-sounds.ts`, played on its use animation's beat; also milestone, zone fanfare, equip,
      teleport, "blocked" and the last olive's pop)
- [x] Ambient: wind in the leaves, birds (fade with progress), distant tractors (with workers), a simple generative
      guitar or pad loop (`audio/mix.ts` levels; `audio/music.ts`: the Andalusian cadence on a Karplus-Strong guitar
      with a pad; robots, hives and nanites hum too)
- [x] Juice: tree shake on hit, screen shake for heavy tools, number pops, particle streams, purchase flourish
      (`kick` in `render/tree-shake.ts`, `render/screen-shake.ts`, `ui/number-pops.ts`, `streamDensity` in
      `render/effects.ts`, the card bounce and panel glow in `ui/shop.ts`)
- [x] "Reduce motion" setting (disables screen shake and camera bob; pops fade in place and the flourish does not
      bounce)

**Done when** every interaction has audio-visual feedback and all volumes respect the settings.

## Phase 11 — Balance, performance and release 1.0

- [ ] At least 3 full blind playtests; record times per zone; target 80–110 min
- [ ] Tune `config/` from the playtest data and the simulator; update `UPGRADES.md` and `ECONOMY.md`
- [ ] Performance pass on Low, Medium and High presets; fix any frame drop above 25 ms
- [ ] Browser compatibility check (Chrome, Firefox, Safari, Edge)
- [ ] Accessibility pass: readable fonts, colour contrast, key rebinding for movement (optional)
- [ ] Bug bash and polish of UI copy
- [x] Playtest feedback: workers no longer follow the player. Each unit hired (up to `maxCrews` per type) is a crew
      with its own tree in the simulation (`state.workerSites`); it empties its parcel (a 64 m chunk) and moves to the
      nearest parcel with room (`world/work-sites.ts`, `sim/workers.ts`). New crews set out from the farmhouse, every
      crew walks or drives to its next tree, and those within 300 m are drawn, instanced (`render/workers.ts`)
- [x] Playtest feedback: always-on minimap in the top-right corner (loaded and harvested trees, zone walls, outposts,
      crews, and an arrow to the base with its distance; `ui/minimap.ts`); the save badge moves to the top-left
- [x] GitHub Pages deploy workflow; set Vite `base` (`.github/workflows/deploy.yml`, `base: '/beating-olive-trees/'`
      on build; live at https://t1b4lt.github.io/beating-olive-trees/)
- [ ] Root README with screenshots; tag `v1.0.0`

**Done when** the game is deployed, a blind tester finishes it in 1–2 hours, and no blocker bugs remain open.
