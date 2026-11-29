/**
 * Composition root (docs/ARCHITECTURE.md § 2): creates the renderer, scene, sky, terrain, base, player and UI, and
 * runs the frame loop. This is the only module that knows about every other one.
 *
 * Phase 2 scope: walk around the base in first person. The simulation (`sim/`) is wired in Phase 3.
 */
import { MeshStandardMaterial, PerspectiveCamera, type Vector3 } from 'three';
import { SHOP_SIGN_SIZE } from './assets/buildings.ts';
import { EYE_HEIGHT_M, MOUSE_SENSITIVITY_RAD_PER_PX } from './config/player.ts';
import { FrameTimer } from './core/loop.ts';
import type { LaunchOptions } from './launch-options.ts';
import {
  applyLook,
  createPlayerState,
  DEFAULT_TUNING,
  horizontalSpeed,
  IDLE_INTENT,
  stepPlayer,
  type PlayerEnvironment,
  type PlayerState,
} from './player/controller.ts';
import { createInput } from './player/input.ts';
import { createBase, createChalkboardTexture } from './render/base.ts';
import { SPAWN } from './render/base-layout.ts';
import { createRenderer, QUALITY_NAMES, QUALITY_PRESETS, type QualityName } from './render/renderer.ts';
import { createWorldScene } from './render/scene.ts';
import { createSky } from './render/sky.ts';
import { createTerrain } from './render/terrain.ts';
import { sampleTimeOfDay } from './render/time-of-day.ts';
import { createViewmodel } from './render/viewmodel.ts';
import type { DebugPanel } from './ui/debug-panel.ts';
import { createOverlay } from './ui/overlay.ts';

/** Handles exposed as `window.__bot` in debug mode, for the browser console. */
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

  // Player.
  const env: PlayerEnvironment = {
    heightAt: terrain.heightAt,
    colliders: base.colliders,
    boundsRadius: terrain.boundsRadius,
  };
  let player = createPlayerState(SPAWN.x, SPAWN.z, SPAWN.yaw, terrain.heightAt);
  const input = createInput(canvas);
  const maxSpeed = DEFAULT_TUNING.walkSpeed * DEFAULT_TUNING.sprintMultiplier;

  // Start screen / pause.
  const overlay = createOverlay(uiRoot, () => {
    void input.requestLock().then((ok) => {
      if (!ok) overlay.hint('The browser needs a moment after Esc. Click again.');
    });
  });
  const unsubscribeLock = input.onLockChange((locked) => overlay.show(locked ? 'hidden' : 'paused'));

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

  const syncCamera = (): Vector3 => {
    camera.position.set(player.x, player.y + EYE_HEIGHT_M, player.z);
    camera.rotation.set(player.pitch, player.yaw, 0);
    return camera.position;
  };

  const frame = (nowMs: number): void => {
    if (!running) return;
    const dtS = timer.tick(nowMs);
    const locked = input.isLocked();
    const look = locked ? input.consumeMouseDelta() : { dx: 0, dy: 0 };
    if (locked) player = applyLook(player, look.dx, look.dy, MOUSE_SENSITIVITY_RAD_PER_PX);
    player = stepPlayer(player, locked ? input.moveIntent() : IDLE_INTENT, dtS, env);

    sky.follow(syncCamera());
    viewmodel.update({
      dtS,
      speed: horizontalSpeed(player),
      maxSpeed,
      grounded: player.grounded,
      lookDx: look.dx,
      lookDy: look.dy,
    });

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
      input.exitLock();
      input.dispose();
      overlay.dispose();
      debugPanel?.dispose();
      frameCallbacks.clear();
      if (window.__bot?.game === game) delete window.__bot;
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
      });
    });
  }

  return game;
}
