/**
 * Debug panel behind `?debug` (docs/ARCHITECTURE.md § 9): lil-gui plus three.js `Stats`. `game.ts` loads this module
 * with a dynamic `import()`, so lil-gui and Stats stay out of the main bundle.
 *
 * Controls: time of day, quality preset, fog density, teleport to the base, player position and renderer info
 * (draw calls, triangles), plus the Phase 3 economy controls: simulation time scale, add coins, unlock the next zone
 * and live read-outs of coins, carried load and storage. Economy changes go through the handles, which call `sim/`.
 */
import GUI from 'lil-gui';
import type { FogExp2, WebGLRenderer } from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import type { QualityName } from '../render/renderer.ts';

/** What the panel can read and control. */
export interface DebugHandles {
  readonly renderer: WebGLRenderer;
  readonly fog: FogExp2;
  readonly qualityNames: readonly QualityName[];
  readonly getTimeOfDay: () => number;
  readonly setTimeOfDay: (factor: number) => void;
  readonly getQuality: () => QualityName;
  /** Returns true when the change needs a reload (antialiasing). */
  readonly setQuality: (name: QualityName) => boolean;
  readonly teleportToBase: () => void;
  readonly getPlayerPosition: () => { readonly x: number; readonly y: number; readonly z: number };
  /** Registers a per-frame callback; returns an unsubscribe function. */
  readonly onFrame: (callback: () => void) => () => void;
  /** Simulation time scale (×1 … ×100). */
  readonly getTimeScale: () => number;
  readonly setTimeScale: (scale: number) => void;
  /** Adds coins through the simulation's debug command. */
  readonly addCoins: (amount: number) => void;
  /** Buys the next zone for free. */
  readonly unlockNextZone: () => void;
  /** Live economy numbers for the read-outs. */
  readonly getEconomy: () => { readonly coins: number; readonly carried: number; readonly storage: number };
}

/** Handle returned by {@link createDebugPanel}. */
export interface DebugPanel {
  readonly gui: GUI;
  readonly dispose: () => void;
}

/** How often the text read-outs refresh, in frames. */
const READOUT_EVERY_FRAMES = 15;

/** Writes `value` into `params[key]` and refreshes the controller, only when it changed. */
function syncControl<T extends object, K extends keyof T>(
  params: T,
  key: K,
  value: T[K],
  controller: { updateDisplay: () => unknown },
): void {
  if (params[key] === value) return;
  params[key] = value;
  controller.updateDisplay();
}

/** Builds the panel and the Stats meter. */
export function createDebugPanel(handles: DebugHandles): DebugPanel {
  const gui = new GUI({ title: 'Debug (?debug)' });

  const stats = new Stats();
  stats.dom.style.left = '0';
  stats.dom.style.top = '0';
  stats.dom.style.position = 'fixed';
  document.body.append(stats.dom);

  const world = gui.addFolder('World');
  const params = {
    timeOfDay: handles.getTimeOfDay(),
    quality: handles.getQuality(),
    fogDensity: handles.fog.density,
    teleportToBase: () => handles.teleportToBase(),
  };
  const timeOfDay = world
    .add(params, 'timeOfDay', 0, 1, 0.001)
    .name('Time of day')
    .onChange((value: number) => handles.setTimeOfDay(value));
  const quality = world
    .add(params, 'quality', [...handles.qualityNames])
    .name('Quality')
    .onChange((value: QualityName) => {
      const needsReload = handles.setQuality(value);
      quality.name(needsReload ? 'Quality (reload for AA)' : 'Quality');
    });
  const fogDensity = world
    .add(params, 'fogDensity', 0, 0.02, 0.0005)
    .name('Fog density')
    .onChange((value: number) => {
      handles.fog.density = value;
    });

  const player = gui.addFolder('Player');
  player.add(params, 'teleportToBase').name('Teleport to base');
  const position = { position: '' };
  const positionController = player.add(position, 'position').name('Position').disable();

  const economy = gui.addFolder('Economy');
  const economyParams = {
    timeScale: handles.getTimeScale(),
    add100: () => handles.addCoins(100),
    add10k: () => handles.addCoins(1e4),
    add1m: () => handles.addCoins(1e6),
    unlockNextZone: () => handles.unlockNextZone(),
    readout: '',
  };
  const timeScale = economy
    .add(economyParams, 'timeScale', 1, 100, 1)
    .name('Time scale ×')
    .onChange((value: number) => handles.setTimeScale(value));
  economy.add(economyParams, 'add100').name('+100 coins');
  economy.add(economyParams, 'add10k').name('+10 K coins');
  economy.add(economyParams, 'add1m').name('+1 M coins');
  economy.add(economyParams, 'unlockNextZone').name('Unlock next zone');
  const economyReadout = economy.add(economyParams, 'readout').name('Coins / load / storage').disable();

  const info = { drawCalls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0 };
  const render = gui.addFolder('Renderer');
  const infoControllers = (Object.keys(info) as (keyof typeof info)[]).map((key) => render.add(info, key).disable());

  let frame = 0;
  const unsubscribe = handles.onFrame(() => {
    stats.update();
    frame++;
    if (frame % READOUT_EVERY_FRAMES !== 0) return;
    const r = handles.renderer.info;
    info.drawCalls = r.render.calls;
    info.triangles = r.render.triangles;
    info.geometries = r.memory.geometries;
    info.textures = r.memory.textures;
    info.programs = r.programs?.length ?? 0;
    const p = handles.getPlayerPosition();
    position.position = `${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`;
    for (const controller of infoControllers) controller.updateDisplay();
    positionController.updateDisplay();
    const e = handles.getEconomy();
    economyParams.readout = `${Math.floor(e.coins)} / ${e.carried} / ${e.storage}`;
    economyReadout.updateDisplay();
    syncControl(economyParams, 'timeScale', handles.getTimeScale(), timeScale);
    // Values can also change from the console (`window.__bot`), so keep the controls in sync.
    syncControl(params, 'timeOfDay', handles.getTimeOfDay(), timeOfDay);
    syncControl(params, 'quality', handles.getQuality(), quality);
    syncControl(params, 'fogDensity', handles.fog.density, fogDensity);
  });

  return {
    gui,
    dispose: () => {
      unsubscribe();
      gui.destroy();
      stats.dom.remove();
    },
  };
}
