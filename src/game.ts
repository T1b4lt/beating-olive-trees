/**
 * Composition root (docs/ARCHITECTURE.md § 2): creates the renderer, scene, sky, terrain, base, player, simulation
 * and UI, and runs the frame loop (§ 3). This is the only module that knows about every other one.
 *
 * Phase 3: the first playable loop on Grandpa's Tree and the Backyard Orchard. The simulation runs at a fixed
 * 20 Hz; aiming picks the tree under the crosshair; `E` deposits at the hopper and opens the shop; the HUD, shop and
 * toasts read the state and call `sim/` commands.
 */
import { Color, MeshStandardMaterial, PerspectiveCamera, type Vector3 } from 'three';
import { SHOP_SIGN_SIZE } from './assets/buildings.ts';
import { OLIVE_COLORS } from './assets/olive.ts';
import { SIM_HZ } from './config/constants.ts';
import { EYE_HEIGHT_M, MOUSE_SENSITIVITY_RAD_PER_PX } from './config/player.ts';
import { TOOLS } from './config/tools.ts';
import { ZONES } from './config/zones.ts';
import { FixedStepClock, FrameTimer } from './core/loop.ts';
import { mulberry32 } from './core/rng.ts';
import { nextMode, overlayFor, simRuns, worldInput, type GameMode, type GameModeEvent } from './game-mode.ts';
import type { LaunchOptions } from './launch-options.ts';
import { actionForKey, cycleTool, toolForSlot, wheelStep } from './player/bindings.ts';
import {
  applyLook,
  createPlayerState,
  DEFAULT_TUNING,
  horizontalSpeed,
  IDLE_INTENT,
  stepPlayer,
  type PlayerEnvironment,
  type PlayerState,
  type PlayerTuning,
} from './player/controller.ts';
import { createInput } from './player/input.ts';
import { lookDirection, nearestInteractable, promptFor, type PromptKind } from './player/interaction.ts';
import { createBase, createChalkboardTexture } from './render/base.ts';
import { HOPPER_MOUTH, INTERACTION_SPOTS, SPAWN } from './render/base-layout.ts';
import { createEffects } from './render/effects.ts';
import { createOliveVisuals } from './render/olives.ts';
import { createRenderer, QUALITY_NAMES, QUALITY_PRESETS, type QualityName } from './render/renderer.ts';
import { createWorldScene } from './render/scene.ts';
import { createSky } from './render/sky.ts';
import { createTerrain } from './render/terrain.ts';
import { sampleTimeOfDay } from './render/time-of-day.ts';
import { createViewmodel } from './render/viewmodel.ts';
import { createSimContext, type SimContext } from './sim/context.ts';
import { grantCoins, unlockNextZone } from './sim/debug.ts';
import { carryCapacity, itemAt, movementSpeed } from './sim/economy.ts';
import { harvestBlock } from './sim/harvest.ts';
import { estimatedIncome } from './sim/income.ts';
import { deposit, sellAll } from './sim/inventory.ts';
import { buy, equip } from './sim/shop.ts';
import { createInitialState, type GameState } from './sim/state.ts';
import { addDistance } from './sim/stats.ts';
import { simTick } from './sim/tick.ts';
import type { DebugPanel } from './ui/debug-panel.ts';
import { createHud } from './ui/hud.ts';
import { hudView } from './ui/hud-view.ts';
import { createOverlay } from './ui/overlay.ts';
import { createShop } from './ui/shop.ts';
import { toastFor, type ToastEvent } from './ui/toast-messages.ts';
import { createToasts } from './ui/toasts.ts';
import { createMemoryTreeStore } from './world/memory-tree-store.ts';
import type { Vec3 } from './world/spatial.ts';
import { createTreeRegistry, type TreeRegistry } from './world/tree-registry.ts';
import type { TreeStore } from './world/tree-store.ts';

/** How often the HUD (and the open shop) refresh, in seconds: about 10 Hz. */
const HUD_INTERVAL_S = 0.1;

/** Aim distance for tools whose reach is "self" (area tools), until their own targeting arrives (Phase 4–5). */
const SELF_REACH_FALLBACK_M = 6;

/** Most olives flying from a tree to the player per frame, so fast tools do not flood the particle pool. */
const MAX_PICKS_PER_FRAME = 3;

/** Most representative-olive pops started per frame (workers or debug jumps can empty trees at once). */
const MAX_POPS_PER_FRAME = 12;

/** Largest debug time scale. */
const MAX_TIME_SCALE = 100;

/** Handles exposed as `window.__bot` in debug mode, for the browser console and scripted runs. */
export interface BotDebugHandle {
  readonly game: Game;
  readonly renderer: ReturnType<typeof createRenderer>;
  readonly scene: ReturnType<typeof createWorldScene>['scene'];
  readonly camera: PerspectiveCamera;
  /** The current player state (a fresh snapshot on every read). */
  readonly player: PlayerState;
  readonly setTimeOfDay: (factor: number) => void;
  readonly setQuality: (name: QualityName) => boolean;
  readonly teleport: (x: number, z: number, yaw?: number) => void;
  /** The live game state (read it; change it through `ctx` and the `sim/` commands). */
  readonly state: GameState;
  readonly treeStore: TreeStore;
  readonly ctx: SimContext;
  readonly trees: TreeRegistry;
  /** The current screen (`start`, `playing`, `shop`, `resuming`, `paused`). */
  readonly mode: GameMode;
  /** Starts playing without pointer lock (headless runs). */
  readonly play: () => void;
  /** Holds or releases the tool, like the left mouse button. */
  readonly useTool: (on: boolean) => void;
  /** Presses a key (`KeyboardEvent.code`) for the discrete actions: `KeyE`, `Digit1`… */
  readonly press: (code: string) => void;
  /** Turns the camera towards a world point. */
  readonly lookAt: (x: number, y: number, z: number) => void;
  readonly setTimeScale: (scale: number) => void;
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
  const { canvas, uiRoot, launch } = options;
  const { seed } = launch;

  // Rendering.
  const gameRenderer = createRenderer(canvas, launch.quality);
  const { renderer } = gameRenderer;
  const { scene, fog } = createWorldScene();
  const camera = new PerspectiveCamera(70, 1, 0.1, 1000);
  camera.rotation.order = 'YXZ';
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  const initialQuality = gameRenderer.quality();
  const sky = createSky(scene, fog, initialQuality.shadowMapSize, initialQuality.shadowRadius);
  const terrain = createTerrain(seed, material);
  scene.add(terrain.mesh);
  const signTexture = createChalkboardTexture(SHOP_SIGN_SIZE.width / SHOP_SIGN_SIZE.height);
  signTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const base = createBase({ seed, material, heightAt: terrain.heightAt, signTexture });
  scene.add(base.group);
  const viewmodel = createViewmodel(seed, material);

  // Simulation: the per-tree store covers the whole grove, so the remaining counter is right from the start; only
  // the trees of Zone 0 and Zone 1 exist in the 3D world for now (Phase 4 adds the rest).
  const store = createMemoryTreeStore(ZONES);
  const ctx = createSimContext(store, createInitialState({ seed }));
  const { state } = ctx;
  const clock = new FixedStepClock({ hz: SIM_HZ });
  const baseTrees = [0, 1].flatMap((zone) => base.trees.filter((t) => t.zone === zone));
  const registry = createTreeRegistry(
    store,
    [0, 1].map((zone) =>
      baseTrees
        .filter((t) => t.zone === zone)
        .map((t) => ({
          x: t.x,
          z: t.z,
          baseY: t.y,
          height: t.height,
          canopyRadius: t.canopyRadius,
          canopyBottom: t.canopyBottom,
          trunkRadius: t.trunkRadius,
        })),
    ),
    { blockers: base.blockers, heightAt: terrain.heightAt },
  );
  const olives = createOliveVisuals({
    trees: baseTrees.map((tree, i) => ({ ...tree, id: registry.trees[i]?.id ?? -1 })),
    material,
    initialOlives: (id) => itemAt(ZONES, store.zoneOf(id)).olivesPerTree,
    remaining: store.remaining,
  });
  const effects = createEffects(material, seed);
  scene.add(olives.mesh, effects.mesh);
  const fxRng = mulberry32(seed ^ 0x9e37);

  // Player.
  const env: PlayerEnvironment = {
    heightAt: terrain.heightAt,
    colliders: base.colliders,
    boundsRadius: terrain.boundsRadius,
  };
  let player = createPlayerState(SPAWN.x, SPAWN.z, SPAWN.yaw, terrain.heightAt);
  const input = createInput(canvas);
  const tuningFor = (s: GameState): PlayerTuning => ({ ...DEFAULT_TUNING, walkSpeed: movementSpeed(s) });
  let tuning = tuningFor(state);
  let tuningMovement = state.owned.movement;

  // Screens: start, playing, shop, resuming, paused.
  let mode: GameMode = 'start';
  let botDriven = false;
  let botUseTool = false;
  const botPresses: string[] = [];
  const hud = createHud(uiRoot);
  hud.setVisible(false);
  const toasts = createToasts(uiRoot);
  const overlay = createOverlay(uiRoot, () => {
    void input.requestLock().then((ok) => {
      if (!ok) overlay.hint('The browser needs a moment after Esc. Click again.');
    });
  });
  const setMode = (event: GameModeEvent): void => {
    const previous = mode;
    mode = nextMode(mode, event);
    if (mode === previous) return;
    overlay.show(overlayFor(mode));
    hud.setVisible(mode !== 'start');
    if (mode !== 'shop' && shop.isOpen()) shop.close();
    if (mode === 'paused') overlay.hint(previous === 'resuming' ? 'Click to take the controls back.' : '');
  };
  const shop = createShop(uiRoot, {
    getState: () => state,
    getIncome: () => estimatedIncome(state, store),
    buy: (itemId) => buy(ctx, itemId),
    sellAll: () => sellAll(ctx),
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
  const unsubscribers = [
    ctx.events.on('harvested', ({ trees }) => {
      for (const tree of trees) {
        for (let i = 0; i < Math.min(tree.amount, 2) && picksThisFrame < MAX_PICKS_PER_FRAME; i++) {
          const from = olives.visibleOlive(tree.treeId, fxRng());
          if (!from) continue;
          effects.pick(from, handPosition(), effectColor());
          picksThisFrame++;
        }
      }
    }),
    ctx.events.on('deposited', ({ amount, auto }) => {
      if (!auto) effects.pour(handPosition(), HOPPER_MOUTH, Math.min(48, Math.max(6, Math.round(amount / 4))));
    }),
    ctx.events.on('equipped', ({ toolIndex }) => viewmodel.setTool(toolIndex)),
    ctx.events.on('purchase', (payload) => showToast({ type: 'purchase', payload })),
    ctx.events.on('zoneCompleted', (payload) => showToast({ type: 'zoneCompleted', payload })),
    ctx.events.on('milestone', (payload) => showToast({ type: 'milestone', payload })),
    ctx.events.on('gameCompleted', (payload) => showToast({ type: 'gameCompleted', payload })),
  ];

  // Time of day.
  let timeOfDay = launch.timeOfDay;
  const setTimeOfDay = (factor: number): void => {
    timeOfDay = Math.min(Math.max(factor, 0), 1);
    const sample = sampleTimeOfDay(timeOfDay);
    sky.apply(sample);
    viewmodel.applyLighting(sample);
  };
  setTimeOfDay(timeOfDay);

  const setQuality = (name: QualityName): boolean => {
    const needsReload = gameRenderer.setQuality(name);
    const preset = QUALITY_PRESETS[name];
    sky.setShadowQuality(preset.shadowMapSize, preset.shadowRadius);
    // Remember the choice in the URL, so a reload (needed for antialiasing) keeps it.
    const url = new URL(window.location.href);
    url.searchParams.set('quality', name);
    window.history.replaceState(null, '', url);
    return needsReload;
  };

  const teleport = (x: number, z: number, yaw = player.yaw): void => {
    player = createPlayerState(x, z, yaw, terrain.heightAt);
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

  const syncCamera = (): Vector3 => {
    camera.position.set(player.x, player.y + EYE_HEIGHT_M, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    return camera.position;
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
    const spot = nearestInteractable(INTERACTION_SPOTS, player.x, player.z);
    if (spot === 'hopper') deposit(ctx);
    else if (spot === 'shop') openShop();
  };

  const frame = (nowMs: number): void => {
    if (!running) return;
    const dtS = timer.tick(nowMs);
    picksThisFrame = 0;
    const takesInput = (): boolean => worldInput(mode) && (input.isLocked() || botDriven);
    const lookActive = takesInput();

    // Input: look, discrete actions, movement.
    const look = lookActive ? input.consumeMouseDelta() : { dx: 0, dy: 0 };
    const presses = [...input.consumePresses(), ...botPresses.splice(0)];
    const wheel = wheelStep(input.consumeWheel());
    if (lookActive) {
      player = applyLook(player, look.dx, look.dy, MOUSE_SENSITIVITY_RAD_PER_PX);
      for (const code of presses) if (mode === 'playing') handleKey(code);
      if (wheel !== 0 && mode === 'playing') equip(ctx, cycleTool(state.owned.equippedTool, state.owned.tool, wheel));
    }
    // A key may have opened the shop: movement and the tool stop on this very frame, not the next one.
    const active = takesInput();
    if (state.owned.movement !== tuningMovement) {
      tuningMovement = state.owned.movement;
      tuning = tuningFor(state);
    }
    const before = player;
    player = stepPlayer(player, active ? input.moveIntent() : IDLE_INTENT, dtS, env, tuning);
    if (active) addDistance(state, Math.hypot(player.x - before.x, player.z - before.z));
    const eye = syncCamera();
    sky.follow(eye);

    // Aim: the tree under the crosshair within the tool's reach.
    const tool = itemAt(TOOLS, state.owned.equippedTool);
    const hit = registry.raycast(eye, lookDirection(player.yaw, player.pitch), tool.reachM ?? SELF_REACH_FALLBACK_M);
    const targets = hit ? [hit.id] : [];
    const aimBlock = hit ? harvestBlock(ctx, targets) : null;
    const usingTool = active && (input.isButtonDown(0) || botUseTool);
    const harvesting = usingTool && hit !== null && aimBlock === null;

    // Simulation: fixed 20 Hz steps; it runs in the shop but not on the start and pause screens.
    if (simRuns(mode)) {
      clock.advance(dtS, (stepS) => simTick(ctx, { targets: usingTool ? targets : [], playerZone: null }, stepS));
    }

    // World feedback.
    const popped = olives.update();
    for (const olive of popped.slice(0, MAX_POPS_PER_FRAME)) effects.pop(olive.position, olive.normal, olive.color);
    effects.update(dtS);
    viewmodel.update({
      dtS,
      speed: horizontalSpeed(player),
      maxSpeed: tuning.walkSpeed * tuning.sprintMultiplier,
      grounded: player.grounded,
      lookDx: look.dx,
      lookDy: look.dy,
      using: harvesting,
    });

    // HUD and the open shop, about 10 times a second.
    hudTimerS += dtS;
    if (hudTimerS >= HUD_INTERVAL_S) {
      hudTimerS = 0;
      const spot = nearestInteractable(INTERACTION_SPOTS, player.x, player.z);
      let prompt: PromptKind | null = null;
      if (mode === 'playing') {
        prompt = promptFor({
          interactable: spot,
          aimingAtTree: hit !== null,
          aimBlock,
          carried: state.carried,
          capacity: carryCapacity(state),
        });
      }
      hud.update(hudView({ state, store, prompt }));
      hud.setCrosshairActive(mode === 'playing' && ((hit !== null && aimBlock === null) || spot !== null));
      shop.update();
    }

    renderer.info.reset();
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(viewmodel.scene, viewmodel.camera);
    for (const callback of frameCallbacks) callback();
    rafId = requestAnimationFrame(frame);
  };

  let debugPanel: DebugPanel | null = null;
  let disposed = false;

  const game: Game = {
    start: () => {
      if (running || disposed) return;
      running = true;
      timer.reset();
      syncCamera();
      rafId = requestAnimationFrame(frame);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      running = false;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      unsubscribeLock();
      for (const unsubscribe of unsubscribers) unsubscribe();
      ctx.events.clear();
      input.exitLock();
      input.dispose();
      overlay.dispose();
      shop.dispose();
      hud.dispose();
      toasts.dispose();
      debugPanel?.dispose();
      frameCallbacks.clear();
      if (window.__bot?.game === game) delete window.__bot;
      olives.dispose();
      effects.dispose();
      viewmodel.dispose();
      base.dispose();
      terrain.dispose();
      sky.dispose();
      signTexture.dispose();
      material.dispose();
      gameRenderer.dispose();
    },
  };

  if (launch.debug) {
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
      trees: registry,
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
      setTimeScale,
    };
    // Loaded on demand so lil-gui and Stats are not in the main bundle.
    void import('./ui/debug-panel.ts').then(({ createDebugPanel }) => {
      if (disposed) return;
      debugPanel = createDebugPanel({
        renderer,
        fog,
        qualityNames: QUALITY_NAMES,
        getTimeOfDay: () => timeOfDay,
        setTimeOfDay,
        getQuality: () => gameRenderer.quality().name,
        setQuality,
        teleportToBase: () => teleport(SPAWN.x, SPAWN.z, SPAWN.yaw),
        getPlayerPosition: () => player,
        onFrame: (callback) => {
          frameCallbacks.add(callback);
          return () => frameCallbacks.delete(callback);
        },
        getTimeScale: () => clock.timeScale,
        setTimeScale,
        addCoins: (amount) => grantCoins(ctx, amount),
        unlockNextZone: () => void unlockNextZone(ctx),
        getEconomy: () => state,
      });
    });
  }

  return game;
}
