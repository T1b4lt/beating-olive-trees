/**
 * Debug panel behind `?debug` (docs/ARCHITECTURE.md § 9): lil-gui plus three.js `Stats`. `game.ts` loads this module
 * with a dynamic `import()`, so lil-gui and Stats stay out of the main bundle.
 *
 * Controls: time of day (fixed by the slider, or following the harvest progress), quality preset, fog density, teleport (base, every zone, every outpost), hover height,
 * player position and renderer info (draw calls, triangles, streaming counters), plus the economy controls:
 * simulation time scale, add coins, unlock the next zone or every zone, harvest the whole grove (to reach the
 * ending), and live read-outs of coins, carried load
 * and storage. Economy changes go through the handles, which call `sim/`.
 */
import GUI from 'lil-gui';
import type { WebGLRenderer } from 'three';
import Stats from 'three/addons/libs/stats.module.js';
import type { QualityName } from '../render/renderer.ts';

/** What the panel can read and control. */
export interface DebugHandles {
  readonly renderer: WebGLRenderer;
  /** Fog density on the ground (it thins out with height). */
  readonly getFogDensity: () => number;
  readonly setFogDensity: (density: number) => void;
  readonly qualityNames: readonly QualityName[];
  readonly getTimeOfDay: () => number;
  /** Fixes the time of day, or (`null`) lets it follow the harvest progress again. */
  readonly setTimeOfDay: (factor: number | null) => void;
  readonly getQuality: () => QualityName;
  /** Returns true when the change needs a reload (antialiasing). */
  readonly setQuality: (name: QualityName) => boolean;
  /** Names of the debug teleport targets (the base, every zone, every outpost). */
  readonly teleportTargets: readonly string[];
  readonly teleportTo: (name: string) => void;
  /** Debug hover height above the ground (0 walks). */
  readonly getHover: () => number;
  readonly setHover: (height: number) => void;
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
  /** Buys every zone for free. */
  readonly unlockAllZones: () => void;
  /** Buys every zone and harvests the whole grove, leaving `leave` olives on Grandpa's Tree. */
  readonly harvestGrove: (leave: number) => void;
  /** One line of streaming counters (tree instances, terrain tiles, wall segments, zone). */
  readonly getWorldStats: () => string;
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
    fogDensity: handles.getFogDensity(),
    target: handles.teleportTargets[0] ?? '',
    teleport: () => handles.teleportTo(params.target),
    hover: handles.getHover(),
    followProgress: () => handles.setTimeOfDay(null),
  };
  const timeOfDay = world
    .add(params, 'timeOfDay', 0, 1, 0.001)
    .name('Time of day')
    .onChange((value: number) => handles.setTimeOfDay(value));
  world.add(params, 'followProgress').name('Time of day: follow progress');
  const quality = world
    .add(params, 'quality', [...handles.qualityNames])
    .name('Quality')
    .onChange((value: QualityName) => {
      const needsReload = handles.setQuality(value);
      quality.name(needsReload ? 'Quality (reload for AA)' : 'Quality');
    });
  const fogDensity = world
    .add(params, 'fogDensity', 0, 0.01, 0.0001)
    .name('Fog density')
    .onChange((value: number) => handles.setFogDensity(value));

  const player = gui.addFolder('Player');
  player.add(params, 'target', [...handles.teleportTargets]).name('Target');
  player.add(params, 'teleport').name('Teleport');
  const hover = player
    .add(params, 'hover', 0, 300, 1)
    .name('Hover height (m)')
    .onChange((value: number) => handles.setHover(value));
  const position = { position: '' };
  const positionController = player.add(position, 'position').name('Position').disable();

  const economy = gui.addFolder('Economy');
  const economyParams = {
    timeScale: handles.getTimeScale(),
    add100: () => handles.addCoins(100),
    add10k: () => handles.addCoins(1e4),
    add1m: () => handles.addCoins(1e6),
    unlockNextZone: () => handles.unlockNextZone(),
    unlockAllZones: () => handles.unlockAllZones(),
    harvestGrove: () => handles.harvestGrove(1),
    finishGrove: () => handles.harvestGrove(0),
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
  economy.add(economyParams, 'unlockAllZones').name('Unlock all zones');
  economy.add(economyParams, 'harvestGrove').name('Harvest grove (1 olive left)');
  economy.add(economyParams, 'finishGrove').name('Harvest grove (ending)');
  const economyReadout = economy.add(economyParams, 'readout').name('Coins / load / storage').disable();

  const info = { drawCalls: 0, triangles: 0, geometries: 0, textures: 0, programs: 0 };
  const render = gui.addFolder('Renderer');
  const infoControllers = (Object.keys(info) as (keyof typeof info)[]).map((key) => render.add(info, key).disable());
  const world2 = { streaming: '' };
  const streaming = render.add(world2, 'streaming').name('Streaming').disable();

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
    world2.streaming = handles.getWorldStats();
    streaming.updateDisplay();
    positionController.updateDisplay();
    const e = handles.getEconomy();
    economyParams.readout = `${Math.floor(e.coins)} / ${e.carried} / ${e.storage}`;
    economyReadout.updateDisplay();
    syncControl(economyParams, 'timeScale', handles.getTimeScale(), timeScale);
    // Values can also change from the console (`window.__bot`), so keep the controls in sync.
    syncControl(params, 'timeOfDay', handles.getTimeOfDay(), timeOfDay);
    syncControl(params, 'quality', handles.getQuality(), quality);
    syncControl(params, 'fogDensity', handles.getFogDensity(), fogDensity);
    syncControl(params, 'hover', handles.getHover(), hover);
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
