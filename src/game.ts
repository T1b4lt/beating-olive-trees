/**
 * Composition root (docs/ARCHITECTURE.md § 2): creates the renderer, scene, sky, terrain, base, grove, player,
 * simulation and UI, and runs the frame loop (§ 3). This is the only module that knows about every other one.
 *
 * Phase 4: the whole grove. `main.ts` builds the layout (3.16 M trees) in a worker and hands it over; the trees,
 * terrain tiles and walls stream around the camera within a frame budget; harvesting anywhere updates the store,
 * whose dirty chunks refresh the tree tints and the canopy progress map. Outposts from Z3 are deposit points, the
 * player's zone drives the pipeline auto-deposit, and `M` opens the grove map.
 *
 * Phase 5: every real upgrade is drawn. The tool's targeting (`player/targeting.ts`) picks the trees, the viewmodel
 * shows the tool, its cab or the ride, the worked tree shakes and gets its nets, the load follows the player, the
 * worker crews stand at the frontier, value upgrades build at the base, the zones get their scenery, and the blink
 * beacons open the fast-travel list (`travel` mode). Each lives in its own `render/` module; this file wires them.
 *
 * Phase 6: the fantasy and sci-fi half. The area tools work on every tree in a circle round the player or the aim
 * point (`player/targeting.ts`, the radius query cached), with their world effects in `render/area-effects.ts`; the
 * jetpack flies (`player/controller.ts`), clearing the ground colliders once airborne; the pipeline's inlets stand
 * at the outposts; the robots, drone hives and nanites join the crews; the PDO stand and the olive exchange build at
 * the base; and Zones 5 and 6 get their overloaded and Elder looks.
 *
 * Phase 9: progression feel and the ending. The sky follows the harvest from dawn to the golden sunset, completed
 * zones get a banner and a burst of olives, `Tab` opens the statistics, and the last delivery starts the ending: the
 * world goes quiet, the camera flies up over the harvested grove and down to Grandpa's Tree, where the player picks
 * the last olive by hand before the final statistics and the credits.
 */
import { Color, MeshStandardMaterial, PerspectiveCamera, type Vector3 } from 'three';
import { SHOP_SIGN_SIZE } from './assets/buildings.ts';
import { createAudio } from './audio/audio.ts';
import type { AudioScene } from './audio/mix.ts';
import { beatsBetween, TOOL_SOUNDS } from './audio/tool-sounds.ts';
import { OLIVE_COLORS } from './assets/olive.ts';
import { CARRYING, PIPELINE_MIN_ZONE } from './config/carrying.ts';
import { SIM_HZ } from './config/constants.ts';
import { EYE_HEIGHT_M, MOUSE_SENSITIVITY_RAD_PER_PX } from './config/player.ts';
import { DEFAULT_SETTINGS, sanitizeSettings, type Language, type Settings } from './config/settings.ts';
import { MOVEMENT } from './config/movement.ts';
import { TOOLS } from './config/tools.ts';
import { TOTAL_OLIVES, ZONES } from './config/zones.ts';
import { circleCollider, resolveCollisions, type Collider } from './core/collision.ts';
import { FixedStepClock, FrameTimer } from './core/loop.ts';
import { hash2, mulberry32 } from './core/rng.ts';
import { hudShown, nextMode, overlayFor, simRuns, worldInput, type GameMode, type GameModeEvent } from './game-mode.ts';
import { findTarget, OUTPOST_SPOT_M, teleportTargets, type TeleportTarget } from './debug-targets.ts';
import type { LaunchOptions } from './launch-options.ts';
import { actionForKey, cycleTool, toolForSlot, wheelStep } from './player/bindings.ts';
import {
  applyLook,
  createPlayerState,
  DEFAULT_TUNING,
  horizontalSpeed,
  jetpackFlight,
  IDLE_INTENT,
  stepPlayer,
  type MoveIntent,
  type PlayerEnvironment,
  type PlayerState,
  type PlayerTuning,
} from './player/controller.ts';
import { createInput } from './player/input.ts';
import { createRadiusCache, resolveTargets, type TargetQueries } from './player/targeting.ts';
import {
  lookDirection,
  nearestInteractable,
  promptFor,
  withPipeline,
  type InteractionPoint,
  type PromptKind,
} from './player/interaction.ts';
import { areaSites, createAreaEffects, type AreaSite } from './render/area-effects.ts';
import { createBase, createChalkboardTexture, drawChalkboard } from './render/base.ts';
import { BASE_BEACON, HOPPER_MOUTH, INTERACTION_SPOTS, SPAWN } from './render/base-layout.ts';
import { createBeacons } from './render/beacons.ts';
import { countMismatchedTexels, createCanopyMap } from './render/canopy-map.ts';
import { createCanopyRefresher } from './render/canopy-refresh.ts';
import { createEffects, streamDensity } from './render/effects.ts';
import {
  aerialPose,
  endingCameraAt,
  endingPhase,
  lookAngles,
  smootherstep,
  type EndingFlight,
} from './render/ending-camera.ts';
import { canPickLastOlive, createLastOlive, landingEye } from './render/last-olive.ts';
import { createFollowers } from './render/followers.ts';
import { createWorkerCrews } from './render/workers.ts';
import { createNets, netsShown, type NetTree } from './render/nets.ts';
import { createOliveMaterial, createOliveVisuals, OLIVE_TREES, type OliveTree } from './render/olives.ts';
import { createPipelineInlets } from './render/pipeline.ts';
import { createRenderer, QUALITY_NAMES, QUALITY_PRESETS, type QualityName } from './render/renderer.ts';
import { createWorldScene, fogDensityAt, SKY_VIEW_RANGE_M, viewRangeFor } from './render/scene.ts';
import { createScenery } from './render/scenery.ts';
import { createSky } from './render/sky.ts';
import { createTerrain } from './render/terrain.ts';
import { sampleTimeOfDay, TIME_OF_DAY_KEYFRAMES } from './render/time-of-day.ts';
import { createTreeCatalog } from './render/tree-catalog.ts';
import { createTreeDepthMaterial, createTreeLayer, createTreeMaterial } from './render/trees.ts';
import { createScreenShake, SCREEN_SHAKE } from './render/screen-shake.ts';
import { createTreeShakes, KICK_FACTOR, TOOL_SHAKE } from './render/tree-shake.ts';
import { createViewmodel } from './render/viewmodel.ts';
import { createWalls } from './render/walls.ts';
import { createSimContext, type SimContext } from './sim/context.ts';
import { grantCoins, harvestGrove, unlockNextZone } from './sim/debug.ts';
import { carryCapacity, itemAt, movementSpeed } from './sim/economy.ts';
import { harvestBlock } from './sim/harvest.ts';
import { estimatedIncome } from './sim/income.ts';
import { deposit, sellAll } from './sim/inventory.ts';
import { isGameComplete, lastOliveWaiting, pickLastOlive, timeOfDay as progressTimeOfDay } from './sim/progression.ts';
import { buy, equip, sellWorker } from './sim/shop.ts';
import { landShortfall } from './sim/softlock.ts';
import { createInitialState, type GameState } from './sim/state.ts';
import { addDistance } from './sim/stats.ts';
import { simTick } from './sim/tick.ts';
import { celebrationView, createCelebration } from './ui/celebration.ts';
import type { DebugPanel } from './ui/debug-panel.ts';
import { createEnding } from './ui/ending.ts';
import { endingCaptionAt } from './ui/ending-view.ts';
import { createFastTravel } from './ui/fast-travel.ts';
import { onLanguageChange, setLanguage, t, zoneLabel } from './i18n/i18n.ts';
import { travelKey, travelWheel } from './ui/fast-travel-view.ts';
import { createGroveMap } from './ui/grove-map.ts';
import { GROVE_MAP_MIN_ZONE, mapAvailable } from './ui/grove-map-view.ts';
import { createHud } from './ui/hud.ts';
import { createNumberPops, createPopAccumulator } from './ui/number-pops.ts';
import { hudView } from './ui/hud-view.ts';
import { createMenus } from './ui/menus.ts';
import { exportFilename, formatSaveSummary } from './ui/menus-view.ts';
import { createMinimap } from './ui/minimap.ts';
import { createSaveIndicator } from './ui/save-indicator.ts';
import { createShop } from './ui/shop.ts';
import { createStatsOverlay } from './ui/stats-overlay.ts';
import { finalStatsLines, statsView } from './ui/stats-view.ts';
import { outOfOlivesHint } from './ui/shop-view.ts';
import { toastFor, type ToastEvent } from './ui/toast-messages.ts';
import { createToasts } from './ui/toasts.ts';
import { createSaveRecord, errorMessage, exportSave, importSave, type SaveRecord } from './persistence/save.ts';
import { createAutosaver, createSaveStorage, type LoadSaveResult, type SaveStorage } from './persistence/storage.ts';
import { chunkOfTree, zoneAtPoint, zoneOfTree, type GroveLayout } from './world/layout.ts';
import { createWorkSites } from './world/work-sites.ts';
import { BEACON_SPOT_M, beaconIndexAt, beaconSites, type BeaconSite } from './world/beacons.ts';
import { createMemoryTreeStore } from './world/memory-tree-store.ts';
import { createGroveIndex, type Blocker, type GroveIndex, type TreeBounds, type Vec3 } from './world/spatial.ts';
import type { ChunkedTreeStore } from './world/tree-store.ts';
import { fieldWalls, sceneryColliders, sceneryOccluders } from './world/scenery.ts';
import { closedGateNear, wallCollidersNear } from './world/walls.ts';
import { PIPELINE_INLET_COLLIDER_M, pipelineInlets } from './world/pipeline.ts';

/** How often the HUD (and the open shop) refresh, in seconds: about 10 Hz. */
const HUD_INTERVAL_S = 0.1;

/** How long a harvested tree keeps shaking after each harvest step, in seconds. */
const SHAKE_HOLD_S = 0.15;

/** Most representative-olive pops started per frame (workers or debug jumps can empty trees at once). */
const MAX_POPS_PER_FRAME = 12;

/** Largest debug time scale. */
const MAX_TIME_SCALE = 100;

/** Canopy-map texture uploads per second at most (docs/ARCHITECTURE.md § 5.4). */
const CANOPY_HZ = 4;

/** Frame budget, in milliseconds, for recomputing dirty canopy-map blocks (`render/canopy-refresh.ts`). */
const CANOPY_BUDGET_MS = 1.5;

/** How often the olive pool is re-picked, and how far the player moves before it is re-picked sooner. */
const OLIVE_REPICK_S = 0.25;
const OLIVE_REPICK_MOVE_M = 2;

/** Search radius for the nearest olive trees, in metres. */
const OLIVE_SEARCH_M = 250;

/** Radius around the player where trunks, walls and outposts collide. */
const COLLIDER_REACH_M = 6;

/** Distance from a closed gate at which the "Gate locked" prompt shows. */
const GATE_PROMPT_M = 4;

/** Radius of an outpost's collision circle. */
const OUTPOST_COLLIDER_M = 1.3;

/**
 * Above this height over the ground the trunks, walls and scenery no longer collide (a jetpack flight clears them),
 * and above {@link CLEAR_BASE_M} the base buildings and outposts do not either.
 */
const CLEAR_GROUND_M = 6;
const CLEAR_BASE_M = 20;

/** Most auto-deposit effects (the pipeline and the pocket sack) per second. */
const AUTO_DEPOSIT_FX_S = 0.4;

/** How quickly the sky catches up with the harvest progress: the time constant of its easing, in seconds. */
const TIME_OF_DAY_EASE_S = 2;

/** Olives thrown into the air round the player when a zone is completed. */
const CELEBRATION_OLIVES = 28;

/** Seconds between picking the last olive and the final statistics screen. */
const FINAL_SCREEN_DELAY_S = 3;

/** Seconds the hand keeps its picking motion after the last olive. */
const LAST_PICK_ANIM_S = 0.6;

/** The sun's azimuth at the golden hour: the ending's aerial view looks towards it. */
const SUNSET_AZIMUTH_DEG = TIME_OF_DAY_KEYFRAMES[TIME_OF_DAY_KEYFRAMES.length - 1]?.sunAzimuthDeg ?? 250;

/** Most trees a hit jolts at once (the cone tool works on three). */
const MAX_KICKED_TREES = 3;

/** Workers A1–A4 are real crews (tractors); A5–A7 are the fantasy and sci-fi ones (machines). */
const REAL_WORKER_TYPES = 4;

/** The screen the audio plays under, for each game mode. */
const AUDIO_SCENES: Readonly<Record<GameMode, AudioScene>> = {
  start: 'title',
  playing: 'play',
  shop: 'overlay',
  resuming: 'overlay',
  paused: 'paused',
  map: 'overlay',
  travel: 'overlay',
  stats: 'overlay',
  cinematic: 'cinematic',
  final: 'final',
};

/** The camera's near plane at the player's eyes, in metres. */
const EYE_NEAR_M = 0.15;

/** Frame budgets, in milliseconds, for tree chunks and terrain tiles. */
const TREE_BUDGET_MS = 2;
const TERRAIN_BUDGET_MS = 1.5;

/** What `__bot.perf()` reports. */
export interface PerfSample {
  readonly calls: number;
  readonly triangles: number;
  /** Average CPU time of the last frames (the JavaScript part of a frame), in milliseconds. */
  readonly cpuMs: number;
  /** Average time between frames, in milliseconds. */
  readonly frameMs: number;
  readonly trees: { readonly close: number; readonly near: number; readonly mid: number; readonly queued: number };
  readonly terrainTiles: number;
  readonly wallSegments: number;
  readonly olives: number;
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  readonly zone: number | null;
}

/** Handles exposed as `window.__bot` in debug mode, for the browser console and scripted runs. */
export interface BotDebugHandle {
  readonly game: Game;
  readonly renderer: ReturnType<typeof createRenderer>;
  readonly scene: ReturnType<typeof createWorldScene>['scene'];
  readonly camera: PerspectiveCamera;
  /** The current player state (a fresh snapshot on every read). */
  readonly player: PlayerState;
  /** Fixes the time of day, or (`null`) lets it follow the harvest progress again. */
  readonly setTimeOfDay: (factor: number | null) => void;
  readonly setQuality: (name: QualityName) => boolean;
  readonly teleport: (x: number, z: number, yaw?: number) => void;
  /** The live game state (read it; change it through `ctx` and the `sim/` commands). */
  readonly state: GameState;
  readonly treeStore: ChunkedTreeStore;
  readonly ctx: SimContext;
  /** Spatial queries on the whole grove (`byId`, `raycast`, `treesInRadius`, …). */
  readonly trees: GroveIndex;
  readonly layout: GroveLayout;
  /** The current screen (`start`, `playing`, `shop`, `resuming`, `paused`, `map`, `travel`, `stats`, `cinematic`,
   * `final`). */
  readonly mode: GameMode;
  /** Starts playing without pointer lock (headless runs). */
  readonly play: () => void;
  /** Holds or releases the tool, like the left mouse button. */
  readonly useTool: (on: boolean) => void;
  /** Presses a key (`KeyboardEvent.code`) for the discrete actions: `KeyE`, `KeyM`, `Digit1`… */
  readonly press: (code: string) => void;
  /** Turns the camera towards a world point. */
  readonly lookAt: (x: number, y: number, z: number) => void;
  /**
   * Walks like W/S (`forward`) and D/A (`right`), each in [−1, 1], until called with zeros. `vertical` holds Space
   * (+1: jump, or climb with the jetpack) or C (−1: descend).
   */
  readonly walk: (forward: number, right: number, vertical?: number) => void;
  /** Scrolls the mouse wheel by `steps` notches (+ down, − up), like the real wheel. */
  readonly wheel: (steps: number) => void;
  readonly setTimeScale: (scale: number) => void;
  /** The debug teleport targets: the base, the middle of every zone and every outpost. */
  readonly teleportTargets: readonly TeleportTarget[];
  /** Teleports to a target by name (see `teleportTargets`); returns false for an unknown name. */
  readonly teleportTo: (name: string) => boolean;
  /** Keeps the player `height` metres above the ground (0 walks again). Debug only, to look from the air. */
  readonly hover: (height: number) => void;
  /** Buys every zone for free. */
  readonly unlockAllZones: () => void;
  /**
   * Buys every zone and harvests the whole grove into storage, leaving `leave` olives (default 0) on Grandpa's Tree
   * to pick by hand. With nothing left, the ending starts on the next step.
   */
  readonly harvestGrove: (leave?: number) => void;
  /** The ending: seconds into the camera flight (or `null` outside it), and whether the last olive waits. */
  readonly ending: () => { readonly flightS: number | null; readonly lastOliveWaiting: boolean };
  /** Draw calls, triangles, frame times and streaming counters. */
  readonly perf: () => PerfSample;
  /** The first-person rig on screen (`tool:<model>` or `ride:<model>`) and the camera lift of the straddle cab. */
  readonly rig: () => { readonly shown: string; readonly eyeLift: number };
  /** The area tool's circle and targets this frame, and what the area effects draw (Phase 6). */
  readonly area: () => {
    readonly area: { readonly x: number; readonly z: number; readonly radius: number } | null;
    readonly targets: number;
    readonly effects: ReturnType<ReturnType<typeof createAreaEffects>['shown']>;
  };
  /** Canopy texels that disagree with the store (rebuilds a reference map, about 150 ms), and the queued work. */
  readonly canopyCheck: () => { readonly staleTexels: number; readonly pending: number };
}

declare global {
  interface Window {
    /** Debug handles, only with `?debug`. */
    __bot?: BotDebugHandle;
  }
}

/** Where the game mounts. */
export interface GameOptions {
  readonly canvas: HTMLCanvasElement;
  /** The `#ui` overlay layer. */
  readonly uiRoot: HTMLElement;
  readonly launch: LaunchOptions;
  /** The grove layout (built by `layout-client.ts`). */
  readonly layout: GroveLayout;
  /** How long the layout took, for the startup log. */
  readonly layoutMs?: number;
  /** Save storage adapter (defaults to `createSaveStorage()`). */
  readonly storage?: SaveStorage;
  /** Save loaded at startup in parallel with the layout worker. */
  readonly loadedSave?: LoadSaveResult;
  /** Standalone settings loaded from `localStorage` at startup. */
  readonly initialSettings?: Settings | null;
  /** Language for a first launch without stored settings (usually from the browser's preferred languages). */
  readonly defaultLanguage?: Language;
}

/** The running game. */
export interface Game {
  /** Starts the frame loop. */
  readonly start: () => void;
  /** Stops the loop and releases every GPU resource and listener. */
  readonly dispose: () => void;
}

/** Wires every system together. Call `start()` to begin rendering. */
export function createGame(options: GameOptions): Game {
  const { canvas, uiRoot, launch, layout } = options;
  const { seed } = launch;
  const storage = options.storage ?? createSaveStorage();
  const initialOlives = (zone: number): number => itemAt(ZONES, zone).olivesPerTree;

  // Simulation: the per-tree store covers the whole grove and tracks the layout's chunks for rendering.
  const store = createMemoryTreeStore(ZONES, {
    chunkCount: layout.chunkGrid * layout.chunkGrid,
    chunkOf: (id) => chunkOfTree(layout, id),
  });
  const startingSettings = sanitizeSettings({
    ...DEFAULT_SETTINGS,
    language: options.defaultLanguage ?? DEFAULT_SETTINGS.language,
    ...options.initialSettings,
    ...(launch.explicitQuality ? { quality: launch.quality } : {}),
  });
  setLanguage(startingSettings.language);
  // The worker crews work the layout's chunks as parcels (sim/workers.ts).
  const ctx = createSimContext(
    store,
    createInitialState({ seed, settings: startingSettings }),
    undefined,
    createWorkSites(layout, store),
  );
  const { state } = ctx;
  const clock = new FixedStepClock({ hz: SIM_HZ });
  const fraction = (id: number): number => store.remaining(id) / initialOlives(zoneOfTree(layout, id));

  // Rendering.
  const gameRenderer = createRenderer(canvas, launch.quality);
  const { renderer } = gameRenderer;
  const { scene, fog } = createWorldScene();
  let fogBase = fog.density;
  const camera = new PerspectiveCamera(state.settings.fov, 1, EYE_NEAR_M, 3_000);
  camera.rotation.order = 'YXZ';
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  const initialQuality = gameRenderer.quality();
  const sky = createSky(scene, fog, initialQuality.shadowMapSize, initialQuality.shadowRadius);
  const canopyStart = performance.now();
  const canopy = createCanopyMap({ layout, fraction });
  canopy.rebuild();
  const canopyMs = performance.now() - canopyStart;
  const canopyRefresher = createCanopyRefresher({ canopy, layout, texel: canopy.texel, origin: canopy.origin });
  /** Set when the whole map must catch up at once (a zone or the game completed, or the grove map opened). */
  let canopyFlush = false;
  const terrain = createTerrain({
    seed,
    canopy,
    elderRadius: layout.rings[6]?.wall ?? Infinity,
    boundsRadius: layout.outerWall + 25,
  });
  scene.add(terrain.group);
  const { heightAt } = terrain;
  const signTexture = createChalkboardTexture(SHOP_SIGN_SIZE.width / SHOP_SIGN_SIZE.height, t('shop.title'));
  signTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const base = createBase({ seed, material, heightAt, signTexture });
  scene.add(base.group);
  const viewmodel = createViewmodel(seed, material);

  // The grove: shared variants, streamed instances, walls, and the spatial index for aiming.
  const catalog = createTreeCatalog(layout, heightAt);
  const treeShakes = createTreeShakes();
  // Zone 5, the Sea of Olives, from its inner wall to the Elder Grove's.
  const seaRing = layout.rings[5];
  const elderRing = layout.rings[6];
  const treeMaterial = createTreeMaterial(treeShakes.uniforms, {
    ...(seaRing ? { overloadRing: [seaRing.wall ?? seaRing.inner, elderRing?.wall ?? Infinity] as const } : {}),
  });
  const treeDepthMaterial = createTreeDepthMaterial(treeShakes.uniforms);
  const trees = createTreeLayer({
    layout,
    catalog,
    material: treeMaterial,
    depthMaterial: treeDepthMaterial,
    fraction,
  });
  /** Passes the chunks the store changed to the tree tints (at once) and the canopy refresher (queued). */
  const syncChangedTrees = (): void => {
    const dirty = store.drainDirtyChunks();
    if (dirty.length === 0) return;
    trees.refreshChunks(dirty);
    canopyRefresher.markChunks(dirty);
  };
  scene.add(trees.group);
  const walls = createWalls({ layout, seed, material, heightAt });
  scene.add(walls.group);
  // Zone scenery: the Z1 well and field walls, the Z2 chapel, the Z4 terraces.
  const orchardWalls = fieldWalls(layout);
  const scenery = createScenery({ layout, seed, material, heightAt, fieldWalls: orchardWalls });
  const sceneryBlockers = sceneryColliders(layout, orchardWalls);
  // The aim stops at the base buildings and at the chapel and the well (not at the low walls). The base's list
  // changes when an upgrade building appears, so the combined list is rebuilt then (`syncAimBlockers`).
  const landmarkBlockers = sceneryOccluders(layout, heightAt);
  const aimBlockers: Blocker[] = [];
  let aimBlockersFor: unknown = null;
  const syncAimBlockers = (): void => {
    const shown = base.upgrades();
    if (shown === aimBlockersFor) return;
    aimBlockersFor = shown;
    aimBlockers.length = 0;
    aimBlockers.push(...base.blockers, ...landmarkBlockers);
  };
  syncAimBlockers();
  scene.add(scenery.group);
  const grandpa = base.grandpa;
  const grandpaBounds: TreeBounds = {
    id: 0,
    x: grandpa.x,
    z: grandpa.z,
    baseY: grandpa.y,
    height: grandpa.height,
    canopyRadius: grandpa.canopyRadius,
    canopyBottom: grandpa.canopyBottom,
    trunkRadius: grandpa.trunkRadius,
  };
  const index = createGroveIndex({
    layout,
    boundsOf: (id) => (id === 0 ? grandpaBounds : catalog.boundsOf(id)),
    maxCanopyRadius: catalog.maxCanopyRadius,
    occlusion: { blockers: aimBlockers, heightAt },
    olives: { chunkLiveTrees: store.chunkLiveTrees, hasOlives: (id) => store.remaining(id) > 0 },
  });
  const targetQueries: TargetQueries = {
    raycast: index.raycast,
    treesInCone: (origin, dir, halfAngle, range) =>
      index.treesInCone(origin, dir, halfAngle, range, { withOlives: true }),
    positionOf: (id) => ({ x: layout.positions[id * 2] ?? 0, z: layout.positions[id * 2 + 1] ?? 0 }),
    harvestable: (id) => store.zoneOf(id) <= state.owned.zones,
    // The area tools' circles hold up to 70,000 trees: the list is cached for a quarter second (see targeting.ts).
    treesInRadius: createRadiusCache(
      (x, z, r) => index.treesInRadius(x, z, r, { withOlives: true }),
      () => performance.now() / 1000,
    ),
    heightAt,
  };
  const oliveTreeOf = (id: number): OliveTree | null => {
    if (id === 0) return { id, ...grandpa };
    if (id < 0 || id >= layout.treeCount) return null;
    const p = catalog.placementOf(id);
    const geometry = catalog.variants[p.variant]?.near;
    return geometry ? { ...p, geometry, seed: hash2(id, 5, seed) } : null;
  };
  const oliveMaterial = createOliveMaterial();
  const olives = createOliveVisuals({
    material: oliveMaterial,
    treeOf: oliveTreeOf,
    initialOlives: (id) => initialOlives(store.zoneOf(id)),
    remaining: store.remaining,
  });
  const effects = createEffects(material, seed);
  const nets = createNets(seed, heightAt);
  const followers = createFollowers(seed, material, heightAt);
  const crews = createWorkerCrews({
    seed,
    material,
    positions: layout.positions,
    heightAt,
    hasOlives: (id) => store.remaining(id) > 0,
    shake: treeShakes.shake,
    home: SPAWN,
  });
  /** The trees the area effects play on: a tree's crown in world terms. */
  const areaSiteOf = (id: number): AreaSite => {
    const b = catalog.boundsOf(id);
    return {
      id,
      x: b.x,
      y: b.baseY,
      z: b.z,
      crownY: (b.canopyBottom + b.height) / 2,
      crownRadius: b.canopyRadius,
    };
  };
  const areaEffects = createAreaEffects({
    seed,
    material,
    heightAt,
    shake: (id, x, z, amplitude, durationS) => treeShakes.shake(id, x, z, amplitude, durationS),
    drop: (id) => {
      const from = olives.visibleOlive(id, fxRng());
      if (from) effects.fall(from, heightAt(from.x, from.z) + 0.05, effectColor());
    },
  });
  scene.add(olives.group, effects.mesh, nets.group, followers.group, crews.group, areaEffects.group);
  // The ending's last olive on Grandpa's Tree, on the side that faces the courtyard, and where the flight lands.
  const lastOlive = createLastOlive(grandpa, { x: SPAWN.x - grandpa.x, z: SPAWN.z - grandpa.z });
  scene.add(lastOlive.group);
  const landing = landingEye(lastOlive.spot, heightAt);
  /** The tree the nets go under: the first target while harvesting. */
  const netTreeOf = (id: number): NetTree | null => {
    if (id <= 0) return null;
    return {
      id,
      x: layout.positions[id * 2] ?? 0,
      z: layout.positions[id * 2 + 1] ?? 0,
      canopyRadius: catalog.boundsOf(id).canopyRadius,
    };
  };
  const fxRng = mulberry32(seed ^ 0x9e37);

  // Player.
  let player = createPlayerState(SPAWN.x, SPAWN.z, SPAWN.yaw, heightAt);
  followers.reset(player.x, player.z, player.yaw);
  let hoverHeight = 0;
  const input = createInput(canvas);
  const tuningFor = (s: GameState): PlayerTuning => {
    const ceiling = itemAt(MOVEMENT, s.owned.movement).maxAltitudeM;
    return { ...DEFAULT_TUNING, walkSpeed: movementSpeed(s), flight: ceiling === null ? null : jetpackFlight(ceiling) };
  };
  let tuning = tuningFor(state);
  let tuningMovement = state.owned.movement;
  viewmodel.setRide(tuningMovement);
  viewmodel.setTool(state.owned.equippedTool);
  const gateOpen = (zone: number): boolean => zone <= state.owned.zones;

  // Deposit spots, outposts and blink beacons follow the owned zones (and the beacons, the movement gear).
  const beaconLayer = createBeacons(seed, material, heightAt, layout.outposts.length + 1);
  const inletLayer = createPipelineInlets(seed, material, heightAt, layout.outposts.length);
  scene.add(beaconLayer.group, inletLayer.group);
  let worldKey = '';
  let spots: readonly InteractionPoint[] = INTERACTION_SPOTS;
  let outpostColliders: Collider[] = [];
  let beacons: readonly BeaconSite[] = [];
  /** The lowest zone of a zone-bound auto-deposit (the pipeline), or `null`. */
  const pipelineZone = (): number | null => itemAt(CARRYING, state.owned.carrying).autoDeposit?.minZone ?? null;
  const syncOwnedZones = (): void => {
    const fastTravel = itemAt(MOVEMENT, state.owned.movement).fastTravel;
    // The inlets stay once the pipeline is bought, also with the pocket sack after it.
    const pipeline = itemAt(CARRYING, state.owned.carrying).autoDeposit !== null;
    const key = `${state.owned.zones}:${fastTravel}:${pipeline}`;
    if (key === worldKey) return;
    worldKey = key;
    const ownedZones = state.owned.zones;
    walls.setOwnedZones(ownedZones);
    const owned = layout.outposts.filter((o) => o.zone <= ownedZones);
    beacons = fastTravel ? beaconSites(layout.outposts, ownedZones, BASE_BEACON) : [];
    beaconLayer.setSites(beacons);
    spots = [
      ...INTERACTION_SPOTS,
      ...owned.map((o): InteractionPoint => ({ kind: 'hopper', x: o.x, z: o.z, radius: OUTPOST_SPOT_M })),
      ...beacons.map((b): InteractionPoint => ({ kind: 'beacon', x: b.x, z: b.z, radius: BEACON_SPOT_M })),
    ];
    outpostColliders = owned.map((o) => circleCollider(o.x, o.z, OUTPOST_COLLIDER_M));
    const inlets = pipeline ? pipelineInlets(layout.outposts, ownedZones, PIPELINE_MIN_ZONE) : [];
    inletLayer.setInlets(inlets);
    outpostColliders.push(...inlets.map((p) => circleCollider(p.x, p.z, PIPELINE_INLET_COLLIDER_M)));
  };
  syncOwnedZones();

  /**
   * Everything the player can bump into near (`x`, `z`) at `altitude` metres above the ground: the base, trunks,
   * walls, closed gates, the scenery and the outposts. Hovering (the debug rig) and flying clear the ground pieces
   * (trunks, walls and scenery); flying higher clears the base and the outposts too.
   */
  const collidersNear = (x: number, z: number, altitude = 0): Collider[] => {
    if (altitude > CLEAR_BASE_M) return [];
    const list: Collider[] = [...base.colliders];
    if (hoverHeight <= 0 && altitude <= CLEAR_GROUND_M) {
      for (const id of index.treesInRadius(x, z, COLLIDER_REACH_M)) {
        if (id === 0) continue; // Grandpa's trunk is one of the base colliders
        const r = catalog.trunkRadiusOf(id) * 1.2;
        list.push(circleCollider(layout.positions[id * 2] ?? 0, layout.positions[id * 2 + 1] ?? 0, r));
      }
      list.push(...wallCollidersNear(walls.rings, x, z, COLLIDER_REACH_M, gateOpen));
      for (const c of sceneryBlockers) if (Math.hypot(c.x - x, c.z - z) < COLLIDER_REACH_M + 6) list.push(c);
    }
    for (const c of outpostColliders) if (Math.hypot(c.x - x, c.z - z) < COLLIDER_REACH_M + 2) list.push(c);
    return list;
  };

  // Screens: start, playing, shop, resuming, paused, map, travel.
  let mode: GameMode = 'start';
  /** The mode, read through a function so type narrowing does not assume `setMode` left it unchanged. */
  const currentMode = (): GameMode => mode;
  let botDriven = false;
  let botUseTool = false;
  let botIntent: MoveIntent | null = null;
  let botWheel = 0;
  const botPresses: string[] = [];
  const hud = createHud(uiRoot);
  hud.setVisible(false);
  const toasts = createToasts(uiRoot);
  const saveIndicator = createSaveIndicator(uiRoot);
  const statsOverlay = createStatsOverlay(uiRoot);
  const celebration = createCelebration(uiRoot);
  const numberPops = createNumberPops(uiRoot, fxRng);
  const popSums = createPopAccumulator();
  const screenShake = createScreenShake();

  // Audio (Phase 10): browsers start sound only after a user gesture, so the first click or key press unlocks it.
  const audio = createAudio({ seed });
  const unlockAudio = (): void => audio.unlock();
  window.addEventListener('pointerdown', unlockAudio, true);
  window.addEventListener('keydown', unlockAudio, true);
  /** Menu and shop buttons, toggles and sliders tick (the SFX slider then also lets the player hear its level). */
  const onUiInput = (event: Event): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (event.type === 'click' && target.closest('button')) audio.play('ui-click');
    else if (event.type === 'change' && target.closest('input')) audio.play('ui-click');
  };
  uiRoot.addEventListener('click', onUiInput);
  uiRoot.addEventListener('change', onUiInput);
  /** "Reduce motion": calm number pops and no bouncing flourish (the shake and the bob are read every frame). */
  const applyReduceMotion = (): void => {
    numberPops.setCalm(state.settings.reduceMotion);
    document.documentElement.classList.toggle('reduce-motion', state.settings.reduceMotion);
  };
  applyReduceMotion();
  /** Follows the game language outside the overlays: the page language and title, the shop sign and the HUD. */
  const syncLanguage = (): void => {
    document.documentElement.lang = state.settings.language;
    document.title = t('game.title');
    drawChalkboard(signTexture, t('shop.title'));
    hud.update(hudView({ state, store, prompt: null }));
  };
  syncLanguage();
  const stopLanguageSync = onLanguageChange(syncLanguage);

  /** Triggers a browser file download of `text` as `filename`. */
  const downloadText = (filename: string, text: string): void => {
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };

  const setQuality = (name: QualityName): boolean => {
    const needsReload = gameRenderer.setQuality(name);
    const preset = QUALITY_PRESETS[name];
    sky.setShadowQuality(preset.shadowMapSize, preset.shadowRadius);
    state.settings.quality = name;
    storage.saveSettings(state.settings);
    // Keep `?quality=` in sync only when it was explicitly passed in the URL.
    const url = new URL(window.location.href);
    if (url.searchParams.has('quality')) {
      url.searchParams.set('quality', name);
      window.history.replaceState(null, '', url);
    }
    return needsReload;
  };

  /** Applies a partial settings change live and persists it. */
  const updateSettings = (patch: Partial<Settings>): boolean => {
    const next = sanitizeSettings({ ...state.settings, ...patch });
    state.settings = next;
    storage.saveSettings(next);
    setLanguage(next.language);
    applyReduceMotion();
    if (camera.fov !== next.fov) {
      camera.fov = next.fov;
      camera.updateProjectionMatrix();
    }
    return patch.quality !== undefined ? setQuality(next.quality) : false;
  };

  /** Syncs all world visuals (base upgrades, walls, viewmodel, canopy, tree tints) after a load or reset. */
  const syncAfterStateSwap = (): void => {
    tuning = tuningFor(state);
    tuningMovement = state.owned.movement;
    viewmodel.setRide(tuningMovement);
    viewmodel.setTool(state.owned.equippedTool);
    syncOwnedZones();
    base.setUpgrades({
      washer: state.owned.value >= 2,
      weighbridge: state.owned.autoSell,
      mill: state.owned.value >= 4,
      bottling: state.owned.value >= 5,
      exchange: state.owned.value >= 6,
    });
    syncAimBlockers();
    canopy.rebuild();
    terrain.uploadCanopy();
    trees.refreshAll();
    followers.reset(player.x, player.z, player.yaw);
    outOfOlivesShown = false;
    resetEnding();
    applyTimeOfDay(targetTimeOfDay());
    setLanguage(state.settings.language);
    applyReduceMotion();
    if (camera.fov !== state.settings.fov) {
      camera.fov = state.settings.fov;
      camera.updateProjectionMatrix();
    }
    if (gameRenderer.quality().name !== state.settings.quality) {
      setQuality(state.settings.quality);
    }
    if (running) primeWorld();
  };

  /** The stored save shown under Continue (its summary is formatted on demand, in the current language). */
  let savedRecord: SaveRecord | null = null;
  /**
   * Seed of a stored save that belongs to a different grove than the one on screen (for example when `?seed=` in the
   * URL differs from the save). Continue then reloads into that grove instead of playing the fresh one.
   */
  let pendingSaveSeed: number | null = null;

  /**
   * Replaces the live state, tree store and player pose from a validated save record and tree array.
   * `newerSettings` (the standalone `bot.settings.v1` copy) wins over the record's settings: it is written on every
   * settings change, including on the title screen where no autosave runs.
   */
  const applyLoadedSave = (record: SaveRecord, treeData: Uint32Array, newerSettings?: Settings | null): void => {
    const mergedSettings = sanitizeSettings({
      ...record.state.settings,
      ...newerSettings,
      ...(launch.explicitQuality ? { quality: launch.quality } : {}),
    });
    Object.assign(state, structuredClone(record.state), { settings: mergedSettings });
    store.restore(treeData);
    if (record.player) {
      const ground = heightAt(record.player.x, record.player.z);
      const y = Math.max(record.player.y, ground);
      player = {
        x: record.player.x,
        y,
        z: record.player.z,
        vx: 0,
        vz: 0,
        vy: 0,
        yaw: record.player.yaw,
        pitch: record.player.pitch,
        grounded: y <= ground + 0.05,
      };
    } else {
      player = createPlayerState(SPAWN.x, SPAWN.z, SPAWN.yaw, heightAt);
    }
    savedRecord = record;
    syncAfterStateSwap();
  };

  /** Builds a `SaveRecord` from the live game state and writes it to storage. */
  const writeCurrentSave = async (): Promise<void> => {
    const record = createSaveRecord(state, store, {
      x: player.x,
      y: player.y,
      z: player.z,
      yaw: player.yaw,
      pitch: player.pitch,
    });
    await storage.writeSave(record, store.exportRemaining());
    savedRecord = record;
    menus.refresh();
  };

  const autosaver = createAutosaver({
    save: writeCurrentSave,
    onStatus: (status) => saveIndicator.setStatus(status),
  });

  const requestPlayLock = (): void => {
    void input.requestLock().then((ok) => {
      if (!ok) menus.hint(t('menu.lockRetry'));
    });
  };

  /**
   * Reloads the page without `?seed=` so startup picks the stored save's seed and builds its grove. Callers suspend
   * the autosaver first, so the unload (`visibilitychange`) cannot write the current grove over the stored save.
   */
  const reloadIntoSavedGrove = (): void => {
    const url = new URL(window.location.href);
    url.searchParams.delete('seed');
    window.location.replace(url.toString());
  };

  const menus = createMenus(uiRoot, {
    getSettings: () => state.settings,
    updateSettings,
    getSaveSummary: () => (savedRecord ? formatSaveSummary(savedRecord) : null),
    onContinue: () => {
      if (pendingSaveSeed === null) {
        requestPlayLock();
        return;
      }
      menus.hint(t('menu.loadingSave'));
      void autosaver.suspend().then(reloadIntoSavedGrove);
    },
    onNewGame: async () => {
      const preserved = { ...state.settings };
      Object.assign(state, createInitialState({ seed, settings: preserved }));
      store.reset();
      player = createPlayerState(SPAWN.x, SPAWN.z, SPAWN.yaw, heightAt);
      savedRecord = null;
      pendingSaveSeed = null;
      autosaver.resetTimer();
      await storage.deleteSave();
      syncAfterStateSwap();
      menus.refresh();
      requestPlayLock();
    },
    onResume: () => requestPlayLock(),
    onSave: () => autosaver.flush(),
    onExport: async () => {
      try {
        const record = createSaveRecord(state, store, {
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          pitch: player.pitch,
        });
        const text = await exportSave(record, store.exportRemaining());
        downloadText(exportFilename(), text);
        return true;
      } catch {
        return false;
      }
    },
    onImport: async (file) => {
      let parsed: Awaited<ReturnType<typeof importSave>>;
      try {
        parsed = await importSave(await file.text());
      } catch (error) {
        return { ok: false, message: t('menu.readFailed', { error: errorMessage(error) }) };
      }
      if (!parsed.ok) return { ok: false, message: parsed.error };
      const { record, trees: importedTrees } = parsed.value;
      // Stop autosaves (and wait for one in flight) so nothing writes the current game over the imported save.
      await autosaver.suspend();
      try {
        await storage.writeSave(record, importedTrees);
      } catch (error) {
        autosaver.resume();
        return { ok: false, message: t('menu.storeFailed', { error: errorMessage(error) }) };
      }
      storage.saveSettings(record.state.settings);
      if (record.state.seed !== layout.seed) {
        // The autosaver stays suspended: the page is about to reload into the imported grove.
        reloadIntoSavedGrove();
        return { ok: true, message: t('menu.reloadingImported') };
      }
      applyLoadedSave(record, importedTrees);
      pendingSaveSeed = null;
      autosaver.resume();
      autosaver.resetTimer();
      return { ok: true, message: t('menu.imported') };
    },
    onQuitToTitle: async () => {
      await autosaver.flush();
      setMode('quit-to-title');
      menus.refresh();
    },
  });

  const ending = createEnding(uiRoot, {
    // The final screen and the credits return to the title, where Continue shows the completed save.
    // Like Quit to title, it waits for the save so the title's Continue summary includes the last seconds of play.
    onReturnToTitle: async () => {
      await autosaver.flush();
      ending.hide();
      setMode('quit-to-title');
      menus.refresh();
    },
  });

  const onVisibilityChange = (): void => {
    audio.setHidden(document.visibilityState === 'hidden');
    if (document.visibilityState === 'hidden' && mode !== 'start') {
      void autosaver.flush();
    }
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  const groveMap = createGroveMap(uiRoot, {
    layout,
    canopy,
    getPlayer: () => player,
    getOwnedZones: () => state.owned.zones,
    treesInRadius: (x, z, r) => index.treesInRadius(x, z, r),
    fraction,
  });
  const minimap = createMinimap(uiRoot, {
    layout,
    getPlayer: () => player,
    getOwnedZones: () => state.owned.zones,
    treesInRadius: (x, z, r) => index.treesInRadius(x, z, r),
    fraction,
    getCrews: () => crews.positions(),
  });
  const setMode = (event: GameModeEvent): void => {
    const previous = mode;
    mode = nextMode(mode, event);
    if (mode === previous) return;
    menus.show(overlayFor(mode));
    hud.setVisible(hudShown(mode));
    minimap.setVisible(hudShown(mode) && mode !== 'map');
    if (mode !== 'shop' && shop.isOpen()) shop.close();
    if (mode !== 'stats' && statsOverlay.isOpen()) statsOverlay.close();
    if (mode === 'cinematic' || mode === 'final') celebration.hide();
    if (mode !== 'map' && groveMap.isOpen()) groveMap.close();
    if (mode !== 'travel' && fastTravel.isOpen()) fastTravel.close();
    if (mode === 'paused') menus.hint(previous === 'resuming' ? t('menu.clickResume') : '');
  };
  const shop = createShop(uiRoot, {
    getState: () => state,
    getIncome: () => estimatedIncome(state, store),
    buy: (itemId) => buy(ctx, itemId),
    sellAll: () => sellAll(ctx),
    sellWorker: (workerIndex) => sellWorker(ctx, workerIndex),
    getShortfall: () => landShortfall(state, store),
    requestClose: () => closeShop(),
  });
  const openShop = (): void => {
    setMode('open-shop');
    if (mode !== 'shop') return;
    shop.open();
    input.exitLock();
  };
  const closeShop = (): void => {
    setMode('close-shop');
    if (mode !== 'resuming') return;
    if (botDriven) {
      setMode('force-play');
      return;
    }
    // `E` is a user gesture, so the lock usually comes back at once; `Esc` is not, and then the pause screen asks
    // for a click. Lock changes also arrive through `onLockChange`, but the answer is applied here too: when the
    // pointer was still locked (the release from `openShop` had not landed yet) no `lock-gained` event follows, and
    // the late unlock then pauses the game instead of leaving it in `resuming`.
    void input.requestLock().then((ok) => {
      if (mode !== 'resuming') return;
      setMode(ok && input.isLocked() ? 'lock-gained' : 'lock-failed');
    });
  };
  const toggleMap = (): void => {
    if (mode === 'map') {
      setMode('close-map');
      return;
    }
    if (!mapAvailable(state.owned.zones)) {
      toasts.show({ text: t('toasts.mapLocked', { zone: zoneLabel(GROVE_MAP_MIN_ZONE) }), tone: 'info' });
      return;
    }
    setMode('open-map');
    if (currentMode() === 'map') {
      syncChangedTrees();
      canopyRefresher.flush();
      groveMap.open();
    }
  };
  /** Opens or closes the statistics overlay (`Tab`). */
  const toggleStats = (): void => {
    if (mode === 'stats') {
      setMode('close-stats');
      return;
    }
    setMode('open-stats');
    if (currentMode() === 'stats') statsOverlay.open(statsView(state, store, estimatedIncome(state, store)));
  };
  const fastTravel = createFastTravel(uiRoot);
  /** Opens the fast-travel list on the beacon pad the player stands on. */
  const openTravel = (): void => {
    setMode('open-travel');
    if (currentMode() === 'travel') {
      fastTravel.open(beacons, beaconIndexAt(beacons, player.x, player.z));
    }
  };
  /** Runs a key (or wheel step) in the fast-travel list. */
  const travelInput = (code: string | null, wheel: number): void => {
    const here = beaconIndexAt(beacons, player.x, player.z);
    if (wheel !== 0) fastTravel.select(travelWheel(fastTravel.selected(), wheel, beacons.length));
    if (code === null) return;
    const action = travelKey(code, beacons.length, here, fastTravel.selected());
    if (!action) return;
    if (action.type === 'select') {
      fastTravel.select(action.index);
      return;
    }
    if (action.type === 'go') {
      const site = beacons[action.index];
      if (site) {
        teleport(site.x, site.z, site.yaw);
        audio.play('teleport');
      }
    }
    setMode('close-travel');
  };
  const unsubscribeLock = input.onLockChange((locked) => {
    if (locked) botDriven = false;
    setMode(locked ? 'lock-gained' : 'lock-lost');
  });

  // Simulation events → effects and toasts.
  const handPosition = (): Vec3 => {
    const dir = lookDirection(player.yaw, player.pitch);
    return { x: camera.position.x + dir.x * 0.5, y: camera.position.y - 0.35, z: camera.position.z + dir.z * 0.5 };
  };
  const pickColors = Object.values(OLIVE_COLORS).map((c) => new Color(c));
  const effectColor = (): Color => pickColors[Math.floor(fxRng() * pickColors.length)] ?? new Color();
  const showToast = (event: ToastEvent): void => {
    const message = toastFor(event);
    if (message) toasts.show(message);
  };
  let picksThisFrame = 0;
  let autoFxS = AUTO_DEPOSIT_FX_S;
  let pourTarget: Vec3 = HOPPER_MOUTH;
  const unsubscribers = [
    ctx.events.on('harvested', ({ amount, trees: harvested }) => {
      popSums.add('olives', amount);
      const equipped = itemAt(TOOLS, state.owned.equippedTool);
      // Area and zone tools get their shakes and falling olives from the area effects, never from per-tree events.
      if (equipped.targeting.mode === 'area' || equipped.targeting.mode === 'zone') return;
      // Hands and the rake pick olives into the load; beating and shaking tools make them rain onto the ground.
      const beating = equipped.usesNets;
      const sway = TOOL_SHAKE[viewmodel.tool()];
      // Better tools pour a thicker stream of olives off the tree.
      const stream = streamDensity(state.owned.equippedTool);
      for (const tree of harvested) {
        const x = layout.positions[tree.treeId * 2] ?? 0;
        const z = layout.positions[tree.treeId * 2 + 1] ?? 0;
        if (tree.treeId !== 0) treeShakes.shake(tree.treeId, x, z, sway, SHAKE_HOLD_S);
        for (let i = 0; i < Math.min(tree.amount, stream.perTree) && picksThisFrame < stream.perFrame; i++) {
          const from = olives.visibleOlive(tree.treeId, fxRng());
          if (!from) continue;
          if (beating) effects.fall(from, heightAt(from.x, from.z) + 0.05, effectColor());
          else effects.pick(from, handPosition(), effectColor());
          picksThisFrame++;
        }
      }
    }),
    ctx.events.on('deposited', ({ amount, auto }) => {
      popSums.add('stored', amount);
      if (!auto) {
        effects.pour(handPosition(), pourTarget, Math.min(48, Math.max(6, Math.round(amount / 4))));
        audio.play('hopper-pour', { amount: Math.log10(Math.max(amount, 1)) / 8 });
        return;
      }
      // The pipeline and the pocket sack whisk the load away at the hip, a few olives at a time.
      if (autoFxS < AUTO_DEPOSIT_FX_S) return;
      autoFxS = 0;
      audio.play('hopper-pour', { amount: 0, gain: 0.35, pitch: 1.3 });
      const hand = handPosition();
      const hip = { x: player.x, y: player.y + 0.9, z: player.z };
      for (let i = 0; i < 3; i++) effects.pick({ ...hand, y: hand.y + 0.1 * i }, hip, effectColor());
    }),
    ctx.events.on('sold', ({ coins, auto }) => {
      popSums.add('coins', coins);
      // A bigger sale clinks more coins; the weighbridge's steady sales clink softly.
      audio.play('coins', { amount: Math.log10(Math.max(coins, 1)) / 10, gain: auto ? 0.4 : 1 });
    }),
    ctx.events.on('equipped', ({ toolIndex }) => {
      viewmodel.setTool(toolIndex);
      audio.play('equip');
    }),
    ctx.events.on('purchase', (payload) => {
      showToast({ type: 'purchase', payload });
      audio.play('purchase');
      autosaver.schedule();
    }),
    ctx.events.on('workerSold', ({ refund }) => {
      audio.play('coins', { amount: Math.log10(Math.max(refund, 1)) / 10 });
      autosaver.schedule();
    }),
    ctx.events.on('zoneCompleted', ({ zone }) => {
      canopyFlush = true;
      // The last zone of all: the ending takes over.
      if (isGameComplete(ctx)) return;
      const view = celebrationView(zone, state.owned.zones, store.totalRemaining());
      if (!view) return;
      celebration.show(view);
      celebrate();
      audio.play('zone-fanfare');
    }),
    ctx.events.on('milestone', (payload) => {
      showToast({ type: 'milestone', payload });
      audio.play('milestone');
    }),
    ctx.events.on('gameCompleted', () => {
      canopyFlush = true;
      void autosaver.flush();
      startEnding();
    }),
    ctx.events.on('lastOlivePicked', () => {
      lastOlive.setVisible(false);
      effects.pick(lastOlive.spot.position, handPosition(), new Color(OLIVE_COLORS.ripe));
      audio.play('last-pop');
      pickAnimS = LAST_PICK_ANIM_S;
      finalDelayS = FINAL_SCREEN_DELAY_S;
      void autosaver.flush();
    }),
  ];

  /** A burst of olives thrown into the air round the player: a completed zone. */
  const celebrate = (): void => {
    const y = camera.position.y - 0.4;
    for (let i = 0; i < CELEBRATION_OLIVES; i++) {
      const angle = (i / CELEBRATION_OLIVES) * Math.PI * 2 + fxRng() * 0.3;
      const r = 0.7 + fxRng() * 1.3;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      effects.pop(
        { x: player.x + dx * r, y: y + fxRng() * 0.5, z: player.z + dz * r },
        { x: dx * 1.2, y: 2.5 + fxRng() * 2.5, z: dz * 1.2 },
        effectColor(),
      );
    }
  };

  // Time of day: it follows the harvest (`sim/progression.ts`), eased so a burst of olives never jolts the sky.
  // `?tod=` or the debug slider fix it instead.
  let todOverride: number | null = launch.timeOfDay;
  let timeOfDay = 0;
  const applyTimeOfDay = (factor: number): void => {
    timeOfDay = factor;
    const sample = sampleTimeOfDay(factor);
    sky.apply(sample);
    viewmodel.applyLighting(sample);
  };
  const targetTimeOfDay = (): number => todOverride ?? progressTimeOfDay(state.stats.harvested, TOTAL_OLIVES);
  const setTimeOfDay = (factor: number | null): void => {
    todOverride = factor === null || !Number.isFinite(factor) ? null : Math.min(Math.max(factor, 0), 1);
    applyTimeOfDay(targetTimeOfDay());
  };
  /** Eases the sky towards the progress (exponentially, with a {@link TIME_OF_DAY_EASE_S} time constant). */
  const stepTimeOfDay = (dtS: number): void => {
    const target = targetTimeOfDay();
    if (Math.abs(target - timeOfDay) < 1e-4) return;
    applyTimeOfDay(timeOfDay + (target - timeOfDay) * (1 - Math.exp(-dtS / TIME_OF_DAY_EASE_S)));
  };
  applyTimeOfDay(targetTimeOfDay());

  // The ending (docs/GAME_DESIGN.md § 10): the camera flight, the last olive and the final screen.
  let flight: EndingFlight | null = null;
  /** Seconds into the camera flight. */
  let flightS = 0;
  /** Counts down from picking the last olive to the final screen; −1 when not waiting. */
  let finalDelayS = -1;
  /** Seconds left of the hand's picking motion for the last olive. */
  let pickAnimS = 0;
  /** Whether the "pick the last olive" hint was shown since the last state swap. */
  let lastOliveHinted = false;
  /** Drops any ending in progress (a load or a new game). */
  const resetEnding = (): void => {
    flight = null;
    finalDelayS = -1;
    pickAnimS = 0;
    lastOliveHinted = false;
    ending.hide();
    celebration.hide();
    if (camera.near !== EYE_NEAR_M) {
      camera.near = EYE_NEAR_M;
      camera.updateProjectionMatrix();
    }
    sky.setHorizonFog(0);
  };
  /** The last load is in: the world goes quiet and the camera rises out of the player's head. */
  const startEnding = (): void => {
    setMode('start-ending');
    if (currentMode() !== 'cinematic') return;
    const eye = camera.position;
    const dir = lookDirection(player.yaw, player.pitch);
    flight = {
      start: {
        position: { x: eye.x, y: eye.y, z: eye.z },
        target: { x: eye.x + dir.x * 30, y: eye.y + dir.y * 30, z: eye.z + dir.z * 30 },
      },
      aerial: aerialPose(layout.outerWall, SUNSET_AZIMUTH_DEG),
      landing,
      heightAt,
    };
    flightS = 0;
  };
  /** The flight is over: the player stands beside Grandpa's Tree, looking at the last olive, with bare hands. */
  const landEnding = (): void => {
    flight = null;
    ending.caption(null);
    camera.near = EYE_NEAR_M;
    camera.updateProjectionMatrix();
    sky.setHorizonFog(0);
    teleport(landing.position.x, landing.position.z);
    // The teleport may step the player out of a collider: aim from where the eyes really are.
    const eye = { x: player.x, y: player.y + EYE_HEIGHT_M, z: player.z };
    const { yaw, pitch } = lookAngles(eye, landing.target);
    player = { ...player, yaw, pitch };
    followers.reset(player.x, player.z, player.yaw);
    // Forget anything held or moved during the flight: the olive waits for a fresh, deliberate click.
    input.clear();
    equip(ctx, 0);
    setMode('end-cinematic');
    if (!botDriven && !input.isLocked()) {
      setMode('lock-failed');
      menus.hint(t('menu.clickResume'));
    }
  };
  /** Moves the camera along the flight; returns its position. */
  const flyEndingCamera = (dtS: number): Vector3 => {
    if (!flight) return camera.position;
    flightS += dtS;
    const pose = endingCameraAt(flight, flightS);
    camera.position.set(pose.position.x, pose.position.y, pose.position.z);
    camera.lookAt(pose.target.x, pose.target.y, pose.target.z);
    const height = pose.position.y - heightAt(pose.position.x, pose.position.z);
    fog.density = fogDensityAt(fogBase, height);
    // Above the jetpack's ceiling the haze turns into the sky's horizon, so the land's far edge melts into the dome.
    sky.setHorizonFog(smootherstep((height - 300) / 2_700));
    // High above the grove the depth range grows with the view: keep the near plane in step.
    camera.near = Math.min(Math.max(height / 2_000, EYE_NEAR_M), 4);
    camera.far = viewRangeFor(fog.density, SKY_VIEW_RANGE_M) + 200;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    ending.caption(endingCaptionAt(flightS, state));
    if (endingPhase(flightS) === 'done') landEnding();
    return camera.position;
  };
  /** The last olive is picked and the hand has closed on it: the final statistics screen. */
  const showFinal = (): void => {
    setMode('show-final');
    if (currentMode() !== 'final') return;
    finalDelayS = -1;
    input.exitLock();
    ending.showFinal(finalStatsLines(state));
  };

  const setTimeScale = (scale: number): void => {
    clock.timeScale = Math.min(Math.max(Number.isFinite(scale) ? scale : 1, 1), MAX_TIME_SCALE);
  };

  const resize = (): void => {
    const width = Math.max(canvas.clientWidth, 1);
    const height = Math.max(canvas.clientHeight, 1);
    gameRenderer.resize(width, height);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    viewmodel.setAspect(width / height);
  };
  resize();
  window.addEventListener('resize', resize);

  // Per-frame hooks (the debug panel's Stats meter).
  const frameCallbacks = new Set<() => void>();
  const timer = new FrameTimer(0.1);
  let rafId = 0;
  let running = false;
  let hudTimerS = HUD_INTERVAL_S;
  let canopyTimerS = 0;
  let outOfOlivesShown = false;
  let oliveTimerS = OLIVE_REPICK_S;
  let olivePickedAt = { x: Infinity, z: Infinity };
  let cpuAverageMs = 0;
  let frameAverageMs = 16;
  /** The olive pool's trees, nearest to the player first (also the area effects' candidate sites). */
  let oliveTreeIds: number[] = [];
  let lastAim: ReturnType<typeof resolveTargets> = { treeIds: [], aimed: null, area: null };
  /** The viewmodel's use-loop count last frame: each whole loop crossed is a beat (a hit, its sound). */
  let lastActionLoops = 0;

  /** Puts the camera at the player's eyes and fits the fog and the far plane to the height above the ground. */
  const syncCamera = (): Vector3 => {
    camera.position.set(player.x, player.y + EYE_HEIGHT_M + viewmodel.eyeLift(), player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    fog.density = fogDensityAt(fogBase, camera.position.y - heightAt(player.x, player.z));
    const range = viewRangeFor(fog.density);
    if (Math.abs(camera.far - (range + 200)) > 50) {
      camera.far = range + 200;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    return camera.position;
  };

  /** Re-picks the trees that carry olives: the nearest ones to the player. */
  const pickOliveTrees = (): void => {
    olivePickedAt = { x: player.x, z: player.z };
    oliveTimerS = 0;
    oliveTreeIds = Array.from(index.nearestTrees(player.x, player.z, OLIVE_TREES, OLIVE_SEARCH_M));
    olives.setTrees(oliveTreeIds);
  };

  /** Builds everything around the camera at once (after a teleport, and at startup). */
  const primeWorld = (): void => {
    syncCamera();
    terrain.prime(camera, viewRangeFor(fog.density));
    trees.prime(camera);
    walls.update(player.x, player.z);
    scenery.update(player.x, player.z);
    sky.follow(camera.position);
    pickOliveTrees();
  };

  // Restore any valid save loaded at startup, or surface a corrupt-save toast with a download action.
  const loadedSave = options.loadedSave;
  if (loadedSave?.status === 'ok') {
    if (loadedSave.record.state.seed === layout.seed) {
      applyLoadedSave(loadedSave.record, loadedSave.trees, options.initialSettings);
    } else {
      // The URL asked for another grove: keep the save untouched and let Continue reload into its grove.
      pendingSaveSeed = loadedSave.record.state.seed;
      savedRecord = loadedSave.record;
    }
    menus.refresh();
  } else if (loadedSave?.status === 'corrupt') {
    const brokenRaw = loadedSave.raw;
    toasts.show({
      text: t('toasts.corruptSave', { error: loadedSave.error }),
      tone: 'info',
      action: {
        label: t('toasts.downloadBrokenSave'),
        onClick: () => downloadText('beating-olive-trees-broken-save.json', brokenRaw),
      },
    });
  }

  const teleport = (x: number, z: number, yaw = player.yaw): void => {
    // Step out of any trunk, wall or building at the target.
    const free = resolveCollisions({ x, z }, tuning.radius, collidersNear(x, z), 6);
    player = createPlayerState(free.x, free.z, yaw, heightAt);
    if (hoverHeight > 0) player = { ...player, y: player.y + hoverHeight, grounded: false };
    followers.reset(player.x, player.z, player.yaw);
    if (running) primeWorld();
  };

  /** Runs one discrete key action. */
  const handleKey = (code: string): void => {
    const action = actionForKey(code);
    if (!action) return;
    if (action.type === 'tool-slot') {
      const tool = toolForSlot(action.slot, state.owned.tool);
      if (tool !== null) equip(ctx, tool);
      return;
    }
    if (action.type === 'map') {
      toggleMap();
      return;
    }
    if (action.type === 'stats') {
      toggleStats();
      return;
    }
    const spot = nearestInteractable(spots, player.x, player.z, player.y - heightAt(player.x, player.z));
    if (spot === 'hopper') {
      const outpost = layout.outposts.find((o) => Math.hypot(o.x - player.x, o.z - player.z) <= OUTPOST_SPOT_M + 0.5);
      pourTarget = outpost ? { x: outpost.x, y: heightAt(outpost.x, outpost.z) + 1.6, z: outpost.z } : HOPPER_MOUTH;
      deposit(ctx);
    } else if (spot === 'shop') openShop();
    else if (spot === 'beacon') openTravel();
  };

  /** Tilts the camera by the screen shake (rotation only: the aim and the movement do not move). */
  const applyScreenShake = (): void => {
    // Only in play: an overlay or the pause opened mid-shake shows a level camera on its very first frame.
    if (mode !== 'playing' || state.settings.reduceMotion || screenShake.trauma() <= 0) return;
    const offset = screenShake.offset();
    camera.rotation.set(player.pitch + offset.pitch, player.yaw + offset.yaw, offset.roll);
    camera.updateMatrixWorld();
  };

  /**
   * The tool's beats: each loop of the use animation, at the height of the swing, plays the tool's sound, jolts the
   * trees it hits and shakes the screen for the heavy tools.
   */
  const playToolBeats = (targets: readonly number[], harvesting: boolean): void => {
    const loops = viewmodel.actionLoops();
    // Half a loop in: the swing's furthest reach, where the pole meets the branches.
    const beats = beatsBetween(lastActionLoops + 0.5, loops + 0.5);
    lastActionLoops = loops;
    if (beats === 0 || mode !== 'playing') return;
    const model = viewmodel.tool();
    const sound = TOOL_SOUNDS[model].beat;
    const equipped = itemAt(TOOLS, state.owned.equippedTool);
    const area = equipped.targeting.mode === 'area' || equipped.targeting.mode === 'zone';
    for (let b = 0; b < beats; b++) {
      if (sound) audio.play(sound, { pitch: 0.94 + fxRng() * 0.12 });
      screenShake.kick(state.settings.reduceMotion ? 0 : SCREEN_SHAKE[model].perBeat);
      if (!harvesting || area) continue;
      for (const id of targets.slice(0, MAX_KICKED_TREES)) {
        if (id === 0) continue;
        const x = layout.positions[id * 2] ?? 0;
        const z = layout.positions[id * 2 + 1] ?? 0;
        treeShakes.kick(id, x, z, TOOL_SHAKE[model] * KICK_FACTOR);
      }
    }
  };

  /** Feeds the audio the screen, the volumes, the tool and the ambient situation. */
  const updateAudio = (dtS: number, harvesting: boolean): void => {
    const workers = state.owned.workers;
    // The machines are heard from the nearest crew (or the frontier before any crew has a tree).
    const frontier = Math.min(state.workerFrontier, layout.treeCount - 1);
    let crewDistanceM = Math.hypot(
      player.x - (layout.positions[frontier * 2] ?? 0),
      player.z - (layout.positions[frontier * 2 + 1] ?? 0),
    );
    const crewPoints = crews.positions();
    if (crewPoints.length > 0) {
      crewDistanceM = Math.min(...crewPoints.map((p) => Math.hypot(player.x - p.x, player.z - p.z)));
    }
    const airborne = tuning.flight !== null && !player.grounded && hoverHeight <= 0;
    audio.update({
      dtS,
      scene: AUDIO_SCENES[mode],
      settings: state.settings,
      ambient: {
        progress: timeOfDay,
        completed: state.completedAt !== null,
        realWorkers: workers.slice(0, REAL_WORKER_TYPES).some((n) => n > 0),
        fantasyWorkers: workers.slice(REAL_WORKER_TYPES).some((n) => n > 0),
        crewDistanceM,
        altitudeM: camera.position.y - heightAt(camera.position.x, camera.position.z),
      },
      tool: viewmodel.tool(),
      using: harvesting,
      jet: airborne ? (player.vy > 0 ? 1 : 0.35) : 0,
    });
  };

  const frame = (nowMs: number): void => {
    if (!running) return;
    const frameStart = performance.now();
    const dtS = timer.tick(nowMs);
    picksThisFrame = 0;
    autoFxS += dtS;
    syncOwnedZones();
    // Value upgrades build at the base: the washer (V2), the weighbridge (W1), the own oil mill (V4), the PDO
    // bottling stand (V5) and the interplanetary olive exchange (V6).
    base.setUpgrades({
      washer: state.owned.value >= 2,
      weighbridge: state.owned.autoSell,
      mill: state.owned.value >= 4,
      bottling: state.owned.value >= 5,
      exchange: state.owned.value >= 6,
    });
    syncAimBlockers();
    const takesInput = (): boolean => worldInput(mode) && (input.isLocked() || botDriven);
    const lookActive = takesInput();

    // Input: look, discrete actions, movement. The open map takes `M` and the wheel (zoom).
    // Mouse movement is always drained, so motion made while the world ignores it (the ending's flight, the map,
    // the statistics) is never applied later in one jump.
    const mouse = input.consumeMouseDelta();
    const look = lookActive ? mouse : { dx: 0, dy: 0 };
    const presses = [...input.consumePresses(), ...botPresses.splice(0)];
    const wheel = wheelStep(input.consumeWheel() + botWheel);
    botWheel = 0;
    if (mode === 'map') {
      if (presses.includes('KeyM')) toggleMap();
      if (wheel !== 0) groveMap.zoom(-wheel);
    } else if (mode === 'stats') {
      if (presses.includes('Tab')) toggleStats();
    } else if (mode === 'travel') {
      travelInput(null, wheel);
      for (const code of presses) if (currentMode() === 'travel') travelInput(code, 0);
    } else if (lookActive) {
      player = applyLook(
        player,
        look.dx,
        look.dy,
        MOUSE_SENSITIVITY_RAD_PER_PX * state.settings.sensitivity,
        state.settings.invertY,
      );
      for (const code of presses) if (mode === 'playing') handleKey(code);
      if (wheel !== 0 && mode === 'playing') equip(ctx, cycleTool(state.owned.equippedTool, state.owned.tool, wheel));
    }
    // A key may have opened the shop or the map: movement and the tool stop on this very frame, not the next one.
    const active = takesInput();
    if (state.owned.movement !== tuningMovement) {
      tuningMovement = state.owned.movement;
      tuning = tuningFor(state);
      viewmodel.setRide(tuningMovement);
    }
    const before = player;
    const env: PlayerEnvironment = {
      heightAt,
      colliders: collidersNear(player.x, player.z, player.y - heightAt(player.x, player.z)),
      boundsRadius: terrain.boundsRadius,
    };
    const intent = active ? (botIntent ?? input.moveIntent()) : IDLE_INTENT;
    player = stepPlayer(player, intent, dtS, env, tuning);
    if (hoverHeight > 0) player = { ...player, y: heightAt(player.x, player.z) + hoverHeight, vy: 0, grounded: false };
    if (active) addDistance(state, Math.hypot(player.x - before.x, player.z - before.z));
    let eye = syncCamera();
    if (mode === 'cinematic') eye = flyEndingCamera(dtS);
    else applyScreenShake();
    sky.follow(eye);
    stepTimeOfDay(dtS);

    // Aim: the trees the equipped tool works on (its targeting mode, within its reach).
    const tool = itemAt(TOOLS, state.owned.equippedTool);
    const aim = resolveTargets(
      tool.targeting,
      tool.reachM,
      eye,
      lookDirection(player.yaw, player.pitch),
      targetQueries,
    );
    const targets = aim.treeIds;
    lastAim = aim;
    const aimingAtTree = targets.length > 0;
    const aimBlock = aimingAtTree ? harvestBlock(ctx, targets) : null;
    const usingTool = active && (input.isButtonDown(0) || botUseTool);
    const harvesting = usingTool && aimingAtTree && aimBlock === null;
    // The ending: the last olive on Grandpa's Tree waits to be picked by hand.
    const oliveWaiting = lastOliveWaiting(state);
    lastOlive.setVisible(oliveWaiting);
    lastOlive.update(dtS);
    const aimingAtLastOlive =
      mode === 'playing' &&
      oliveWaiting &&
      canPickLastOlive(eye, lookDirection(player.yaw, player.pitch), lastOlive.spot.position);
    if (aimingAtLastOlive && usingTool) pickLastOlive(ctx);
    // Something refuses the harvest (the load is full, the land is not owned): a dull thunk while the button is held.
    if (mode === 'playing' && usingTool && aimingAtTree && aimBlock !== null && !aimingAtLastOlive) {
      audio.play('blocked');
    }
    if (mode === 'playing' && oliveWaiting && !lastOliveHinted) {
      lastOliveHinted = true;
      toasts.show({ text: t('toasts.lastOlive'), tone: 'milestone' });
    }
    pickAnimS = Math.max(0, pickAnimS - dtS);
    if (finalDelayS >= 0) {
      finalDelayS = Math.max(0, finalDelayS - dtS);
      if (finalDelayS === 0 && mode === 'playing') showFinal();
    }

    // Simulation: fixed 20 Hz steps; it runs in the shop and the map but not on the start and pause screens.
    if (simRuns(mode)) {
      const playerZone = zoneAtPoint(layout, player.x, player.z);
      clock.advance(dtS, (stepS) => simTick(ctx, { targets: usingTool ? targets : [], playerZone }, stepS));
      autosaver.tick(dtS, true);
    }

    // Streaming: terrain tiles, tree chunks and walls around the camera, within the frame budget.
    terrain.update(
      camera,
      viewRangeFor(fog.density, mode === 'cinematic' ? SKY_VIEW_RANGE_M : undefined),
      TERRAIN_BUDGET_MS,
    );
    trees.update(camera, TREE_BUDGET_MS);
    walls.update(player.x, player.z);
    scenery.update(player.x, player.z);

    // Changed trees: tints at once; the canopy map within its frame budget (all at once after a completion), uploaded
    // at most 4 times a second.
    syncChangedTrees();
    canopyTimerS += dtS;
    if (canopyFlush) {
      canopyFlush = false;
      canopyRefresher.flush();
      canopyTimerS = 1 / CANOPY_HZ; // upload it this frame
    } else if (canopyRefresher.pendingBlocks() > 0) {
      canopyRefresher.step(CANOPY_BUDGET_MS);
    }
    if (canopyTimerS >= 1 / CANOPY_HZ) {
      canopyTimerS = 0;
      terrain.uploadCanopy();
    }

    // World feedback.
    oliveTimerS += dtS;
    if (
      oliveTimerS >= OLIVE_REPICK_S ||
      Math.hypot(player.x - olivePickedAt.x, player.z - olivePickedAt.z) > OLIVE_REPICK_MOVE_M
    ) {
      pickOliveTrees();
    }
    const popped = olives.update();
    areaEffects.update({
      dtS,
      tool: viewmodel.tool(),
      area: hudShown(mode) ? aim.area : null,
      using: harvesting,
      feet: { x: player.x, y: player.y, z: player.z },
      eye,
      sites: aim.area
        ? areaSites(
            oliveTreeIds,
            aim.area,
            (id) => store.zoneOf(id) <= state.owned.zones && store.remaining(id) > 0,
            areaSiteOf,
          )
        : [],
    });
    for (const olive of popped.slice(0, MAX_POPS_PER_FRAME)) effects.pop(olive.position, olive.normal, olive.color);
    // The olives coming off the nearest trees pop softly (rate-limited in the audio).
    if (popped.length > 0 && mode === 'playing') audio.play('olive-pop', { gain: 0.3 });
    effects.update(dtS);
    beaconLayer.update(dtS);
    treeShakes.update(dtS);
    const showNets = netsShown(state.owned.net, viewmodel.tool(), tool.usesNets, tool.targeting.mode);
    nets.update({
      dtS,
      tier: state.owned.net,
      shown: showNets,
      worked: showNets && harvesting && targets[0] !== undefined ? netTreeOf(targets[0]) : null,
    });
    crews.update({
      // The world goes quiet once the grove is harvested: the crews stop where they stand.
      dtS: state.completedAt === null ? dtS : 0,
      workers: state.owned.workers,
      sites: state.workerSites,
      playerX: player.x,
      playerZ: player.z,
    });
    const capacity = carryCapacity(state);
    followers.update({
      x: player.x,
      z: player.z,
      yaw: player.yaw,
      carrying: state.owned.carrying,
      fill: Number.isFinite(capacity) && capacity > 0 ? state.carried / capacity : 0,
      // The followers wait on the ground while the player flies.
      visible: hoverHeight <= 0 && player.y - heightAt(player.x, player.z) <= CLEAR_GROUND_M,
    });
    viewmodel.update({
      dtS,
      speed: horizontalSpeed(player),
      maxSpeed: tuning.walkSpeed * tuning.sprintMultiplier,
      grounded: player.grounded,
      lookDx: look.dx,
      lookDy: look.dy,
      using: harvesting || pickAnimS > 0,
      motion: state.settings.reduceMotion ? 0 : 1,
    });
    playToolBeats(targets, harvesting);
    screenShake.update(
      dtS,
      harvesting ? SCREEN_SHAKE[viewmodel.tool()].sustained : 0,
      !state.settings.reduceMotion && mode === 'playing',
    );
    // Outside play (the shop, the map, the statistics) the sums keep growing and pop when the player is back.
    if (mode === 'playing') for (const pop of popSums.tick(dtS)) numberPops.show(pop.kind, pop.amount);
    updateAudio(dtS, harvesting);
    groveMap.update(dtS);
    minimap.update(dtS);

    // HUD and the open shop, about 10 times a second.
    hudTimerS += dtS;
    if (hudTimerS >= HUD_INTERVAL_S) {
      hudTimerS = 0;
      const spot = nearestInteractable(spots, player.x, player.z, player.y - heightAt(player.x, player.z));
      let prompt: PromptKind | null = null;
      if (mode === 'playing') {
        prompt = withPipeline(
          promptFor({
            interactable: spot,
            aimingAtTree,
            aimBlock,
            carried: state.carried,
            capacity: carryCapacity(state),
            closedGate: closedGateNear(layout, player.x, player.z, GATE_PROMPT_M, gateOpen) !== null,
            aimingAtLastOlive,
          }),
          pipelineZone(),
        );
      }
      hud.update(hudView({ state, store, prompt }));
      // Out of olives and short of the next land: point at worker sell-back once, when it starts.
      const outOfOlives = outOfOlivesHint(landShortfall(state, store)) !== '';
      if (outOfOlives && !outOfOlivesShown) showToast({ type: 'outOfOlives' });
      outOfOlivesShown = outOfOlives;
      hud.setCrosshairActive(
        mode === 'playing' && ((aimingAtTree && aimBlock === null) || spot !== null || aimingAtLastOlive),
      );
      shop.update();
      if (statsOverlay.isOpen()) statsOverlay.update(statsView(state, store, estimatedIncome(state, store)));
    }

    renderer.info.reset();
    renderer.clear();
    renderer.render(scene, camera);
    // No hands in the ending's camera flight or behind the final screen.
    if (mode !== 'cinematic' && mode !== 'final') {
      renderer.clearDepth();
      renderer.render(viewmodel.scene, viewmodel.camera);
    }
    for (const callback of frameCallbacks) callback();
    cpuAverageMs += (performance.now() - frameStart - cpuAverageMs) * 0.05;
    frameAverageMs += (dtS * 1000 - frameAverageMs) * 0.05;
    rafId = requestAnimationFrame(frame);
  };

  let debugPanel: DebugPanel | null = null;
  let disposed = false;

  const game: Game = {
    start: () => {
      if (running || disposed) return;
      running = true;
      timer.reset();
      primeWorld();
      rafId = requestAnimationFrame(frame);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointerdown', unlockAudio, true);
      window.removeEventListener('keydown', unlockAudio, true);
      uiRoot.removeEventListener('click', onUiInput);
      uiRoot.removeEventListener('change', onUiInput);
      audio.dispose();
      numberPops.dispose();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      autosaver.dispose();
      unsubscribeLock();
      for (const unsubscribe of unsubscribers) unsubscribe();
      ctx.events.clear();
      input.exitLock();
      input.dispose();
      menus.dispose();
      saveIndicator.dispose();
      minimap.dispose();
      shop.dispose();
      groveMap.dispose();
      fastTravel.dispose();
      beaconLayer.dispose();
      inletLayer.dispose();
      areaEffects.dispose();
      oliveMaterial.dispose();
      hud.dispose();
      toasts.dispose();
      statsOverlay.dispose();
      celebration.dispose();
      ending.dispose();
      lastOlive.dispose();
      debugPanel?.dispose();
      frameCallbacks.clear();
      if (window.__bot?.game === game) delete window.__bot;
      olives.dispose();
      effects.dispose();
      nets.dispose();
      followers.dispose();
      crews.dispose();
      viewmodel.dispose();
      trees.dispose();
      catalog.dispose();
      treeMaterial.dispose();
      treeDepthMaterial.dispose();
      walls.dispose();
      scenery.dispose();
      base.dispose();
      terrain.dispose();
      sky.dispose();
      stopLanguageSync();
      signTexture.dispose();
      material.dispose();
      gameRenderer.dispose();
    },
  };

  if (launch.debug) {
    const targets = teleportTargets(layout);
    const teleportTo = (name: string): boolean => {
      const target = findTarget(targets, name);
      if (!target) return false;
      teleport(target.x, target.z, target.yaw);
      return true;
    };
    const hover = (height: number): void => {
      hoverHeight = Math.max(0, Number.isFinite(height) ? height : 0);
      player = { ...player, y: heightAt(player.x, player.z) + hoverHeight, vy: 0, grounded: hoverHeight === 0 };
      if (running) primeWorld();
    };
    const unlockAllZones = (): void => {
      for (let result = unlockNextZone(ctx); result?.ok === true; result = unlockNextZone(ctx)) {
        // keep buying the next zone until every zone is owned
      }
    };
    const harvestWholeGrove = (leave = 0): void => {
      unlockAllZones();
      harvestGrove(ctx, leave);
    };
    const perf = (): PerfSample => {
      const s = trees.stats();
      return {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        cpuMs: cpuAverageMs,
        frameMs: frameAverageMs,
        trees: { close: s.close, near: s.near, mid: s.mid, queued: s.queuedChunks },
        terrainTiles: terrain.tileCount(),
        wallSegments: walls.segmentCount(),
        olives: olives.visibleInstances(),
        position: { x: player.x, y: player.y, z: player.z },
        zone: zoneAtPoint(layout, player.x, player.z),
      };
    };
    console.info(`Canopy map built in ${canopyMs.toFixed(0)} ms; layout ${options.layoutMs?.toFixed(0) ?? '?'} ms`);
    window.__bot = {
      game,
      renderer: gameRenderer,
      scene,
      camera,
      get player() {
        return player;
      },
      setTimeOfDay,
      setQuality,
      teleport,
      state,
      treeStore: store,
      ctx,
      trees: index,
      layout,
      get mode() {
        return mode;
      },
      play: () => {
        botDriven = true;
        if (shop.isOpen()) shop.close();
        setMode('force-play');
      },
      useTool: (on) => {
        botUseTool = on;
      },
      press: (code) => {
        botPresses.push(code);
      },
      lookAt: (x, y, z) => {
        const dx = x - player.x;
        const dz = z - player.z;
        const dy = y - (player.y + EYE_HEIGHT_M);
        player = { ...player, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
      },
      walk: (forward, right, vertical = 0) => {
        botIntent =
          forward === 0 && right === 0 && vertical === 0
            ? null
            : { forward, right, sprint: false, jump: vertical > 0, descend: vertical < 0 };
      },
      wheel: (steps) => {
        botWheel += steps * 100;
      },
      setTimeScale,
      teleportTargets: targets,
      teleportTo,
      hover,
      unlockAllZones,
      harvestGrove: harvestWholeGrove,
      ending: () => ({ flightS: flight ? flightS : null, lastOliveWaiting: lastOliveWaiting(state) }),
      perf,
      rig: () => ({ shown: viewmodel.shown(), eyeLift: viewmodel.eyeLift() }),
      area: () => ({
        area: lastAim.area ? { x: lastAim.area.x, z: lastAim.area.z, radius: lastAim.area.radius } : null,
        targets: lastAim.treeIds.length,
        effects: areaEffects.shown(),
      }),
      canopyCheck: () => {
        const reference = createCanopyMap({ layout, fraction });
        reference.rebuild();
        return {
          staleTexels: countMismatchedTexels(canopy.data, reference.data),
          pending: canopyRefresher.pendingBlocks(),
        };
      },
    };
    // Loaded on demand so lil-gui and Stats are not in the main bundle.
    void import('./ui/debug-panel.ts').then(({ createDebugPanel }) => {
      if (disposed) return;
      debugPanel = createDebugPanel({
        renderer,
        getFogDensity: () => fogBase,
        setFogDensity: (value) => {
          fogBase = value;
        },
        qualityNames: QUALITY_NAMES,
        getTimeOfDay: () => timeOfDay,
        setTimeOfDay,
        getQuality: () => gameRenderer.quality().name,
        setQuality,
        teleportTargets: targets.map((t) => t.name),
        teleportTo: (name) => void teleportTo(name),
        getHover: () => hoverHeight,
        setHover: hover,
        getPlayerPosition: () => player,
        onFrame: (callback) => {
          frameCallbacks.add(callback);
          return () => frameCallbacks.delete(callback);
        },
        getTimeScale: () => clock.timeScale,
        setTimeScale,
        addCoins: (amount) => grantCoins(ctx, amount),
        unlockNextZone: () => void unlockNextZone(ctx),
        unlockAllZones,
        harvestGrove: harvestWholeGrove,
        getEconomy: () => state,
        getWorldStats: () => {
          const p = perf();
          return `trees ${p.trees.close}/${p.trees.near}/${p.trees.mid} (q ${p.trees.queued}) · tiles ${p.terrainTiles} · walls ${p.wallSegments} · zone ${p.zone ?? 'base'}`;
        },
      });
    });
  }

  return game;
}
