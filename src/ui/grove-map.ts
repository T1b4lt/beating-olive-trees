/**
 * The grove map overlay (`M`, docs/GAME_DESIGN.md § 5.3): a top-down view of the canopy progress map with the zone
 * rings, the base, the owned outposts and the player. A canvas inside a DOM panel; the wheel zooms (centred on the
 * player), and from zoom ×16 single trees are drawn, coloured by their remaining olives. The view model lives in
 * `grove-map-view.ts`.
 */
import { ZONES } from '../config/zones.ts';
import type { CanopyMap } from '../render/canopy-map.ts';
import type { GroveLayout } from '../world/layout.ts';
import { onLanguageChange, t } from '../i18n/i18n.ts';
import { el } from './dom.ts';
import { applyTranslations, translated } from './i18n-dom.ts';
import {
  canopyColor,
  mapToWorld,
  mapWindow,
  MAP_ZOOMS,
  TREE_DOTS_FROM_ZOOM,
  worldToMap,
  type MapWindow,
} from './grove-map-view.ts';

/** Canvas size in pixels (the CSS scales it to the screen). */
const MAP_PIXELS = 768;

/** How often the open map redraws, in seconds. */
const REDRAW_S = 0.5;

/** What the map reads. */
export interface GroveMapOptions {
  readonly layout: GroveLayout;
  readonly canopy: CanopyMap;
  readonly getPlayer: () => { readonly x: number; readonly z: number; readonly yaw: number };
  readonly getOwnedZones: () => number;
  /** Ids of the trees within `radius` of a point (for the close zoom levels). */
  readonly treesInRadius: (x: number, z: number, radius: number) => Uint32Array;
  /** A tree's remaining fraction in [0, 1]. */
  readonly fraction: (id: number) => number;
}

/** Handle returned by {@link createGroveMap}. */
export interface GroveMap {
  readonly element: HTMLElement;
  readonly open: () => void;
  readonly close: () => void;
  readonly isOpen: () => boolean;
  /** Zooms in (+1) or out (−1). */
  readonly zoom: (step: number) => void;
  /** Redraws now and then while open. */
  readonly update: (dtS: number) => void;
  readonly dispose: () => void;
}

/** Creates the (hidden) map inside `root`. */
export function createGroveMap(root: HTMLElement, options: GroveMapOptions): GroveMap {
  const doc = root.ownerDocument;
  const { layout, canopy } = options;
  const element = el(doc, 'div', 'grove-map');
  element.hidden = true;
  const panel = el(doc, 'div', 'grove-map__panel');
  const title = translated(el(doc, 'div', 'grove-map__title'), { text: 'map.title' });
  const canvas = el(doc, 'canvas', 'grove-map__canvas');
  canvas.width = MAP_PIXELS;
  canvas.height = MAP_PIXELS;
  const legend = el(doc, 'div', 'grove-map__legend');
  const loaded = translated(el(doc, 'span', 'grove-map__key grove-map__key--loaded'), { text: 'map.loaded' });
  const harvested = translated(el(doc, 'span', 'grove-map__key grove-map__key--harvested'), {
    text: 'map.harvested',
  });
  const outpost = translated(el(doc, 'span', 'grove-map__key grove-map__key--outpost'), { text: 'map.outpost' });
  const hint = el(doc, 'span', 'grove-map__hint', '');
  legend.append(loaded, harvested, outpost, hint);
  panel.append(title, canvas, legend);
  element.append(panel);
  root.append(element);
  const stopRelabel = onLanguageChange(() => applyTranslations(element));
  const context = canvas.getContext('2d');
  const image = context?.createImageData(MAP_PIXELS, MAP_PIXELS) ?? null;
  const worldHalf = Math.ceil(layout.outerWall * 1.04);

  let zoomIndex = 0;
  let timerS = 0;

  const draw = (): void => {
    if (!context || !image) return;
    const player = options.getPlayer();
    const zoom = MAP_ZOOMS[zoomIndex] ?? 1;
    const view = mapWindow(zoom, player.x, player.z, worldHalf);
    drawCanopy(image, view);
    context.putImageData(image, 0, 0);
    if (zoom >= TREE_DOTS_FROM_ZOOM) drawTrees(context, view);
    drawRings(context, view);
    drawOutposts(context, view);
    drawPlayer(context, view, player);
    hint.textContent = t('map.hint', { zoom });
  };

  /** Fills the image from the canopy map (one sample per pixel). */
  const drawCanopy = (target: ImageData, view: MapWindow): void => {
    const data = target.data;
    for (let v = 0; v < MAP_PIXELS; v++) {
      for (let u = 0; u < MAP_PIXELS; u++) {
        const world = mapToWorld(view, MAP_PIXELS, u + 0.5, v + 0.5);
        const [r, g, b] = canopyColor(canopy.sample(world.x, world.z));
        const at = (v * MAP_PIXELS + u) * 4;
        data[at] = r;
        data[at + 1] = g;
        data[at + 2] = b;
        data[at + 3] = 255;
      }
    }
  };

  const drawTrees = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const ids = options.treesInRadius(view.centerX, view.centerZ, view.half * Math.SQRT2);
    const size = Math.max(2, (MAP_PIXELS / (2 * view.half)) * 3);
    for (const id of ids) {
      const p = worldToMap(view, MAP_PIXELS, layout.positions[id * 2] ?? 0, layout.positions[id * 2 + 1] ?? 0);
      if (p.u < -size || p.v < -size || p.u > MAP_PIXELS + size || p.v > MAP_PIXELS + size) continue;
      const [r, g, b] = canopyColor(options.fraction(id));
      ctx.fillStyle = `rgb(${r} ${g} ${b})`;
      ctx.fillRect(p.u - size / 2, p.v - size / 2, size, size);
    }
  };

  const drawRings = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const owned = options.getOwnedZones();
    const scale = MAP_PIXELS / (2 * view.half);
    const centre = worldToMap(view, MAP_PIXELS, 0, 0);
    ctx.lineWidth = 1.5;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    layout.rings.forEach((ring, zone) => {
      if (ring.wall === null) return;
      ctx.strokeStyle = zone <= owned ? 'rgb(242 238 228 / 85%)' : 'rgb(242 238 228 / 35%)';
      ctx.beginPath();
      ctx.arc(centre.u, centre.v, ring.wall * scale, 0, Math.PI * 2);
      ctx.stroke();
      // Zone label on the north side, in the middle of the ring.
      const labelR = ((ring.inner + ring.outer) / 2) * scale;
      if (labelR > 14 && labelR < MAP_PIXELS * 2) {
        ctx.fillStyle = zone <= owned ? '#F2EEE4' : 'rgb(242 238 228 / 55%)';
        ctx.fillText(ZONES[zone]?.id ?? `Z${zone}`, centre.u, centre.v - labelR + 5);
      }
    });
    ctx.strokeStyle = 'rgb(242 238 228 / 60%)';
    ctx.beginPath();
    ctx.arc(centre.u, centre.v, layout.outerWall * scale, 0, Math.PI * 2);
    ctx.stroke();
    // The base: a whitewashed square.
    ctx.fillStyle = '#F2EEE4';
    ctx.fillRect(centre.u - 3, centre.v - 3, 6, 6);
  };

  const drawOutposts = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const owned = options.getOwnedZones();
    for (const o of layout.outposts) {
      if (o.zone > owned) continue;
      const p = worldToMap(view, MAP_PIXELS, o.x, o.z);
      ctx.fillStyle = '#3E8E5A';
      ctx.strokeStyle = '#F2EEE4';
      ctx.lineWidth = 1.5;
      ctx.fillRect(p.u - 4, p.v - 4, 8, 8);
      ctx.strokeRect(p.u - 4, p.v - 4, 8, 8);
    }
  };

  const drawPlayer = (
    ctx: CanvasRenderingContext2D,
    view: MapWindow,
    player: { readonly x: number; readonly z: number; readonly yaw: number },
  ): void => {
    const p = worldToMap(view, MAP_PIXELS, player.x, player.z);
    // Forward is (−sin yaw, −cos yaw) on the XZ plane, which is (−sin yaw, −cos yaw) on the canvas too.
    const fx = -Math.sin(player.yaw);
    const fz = -Math.cos(player.yaw);
    ctx.fillStyle = '#C8323C';
    ctx.strokeStyle = '#F2EEE4';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.u + fx * 12, p.v + fz * 12);
    ctx.lineTo(p.u - fx * 6 + fz * 7, p.v - fz * 6 - fx * 7);
    ctx.lineTo(p.u - fx * 6 - fz * 7, p.v - fz * 6 + fx * 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  return {
    element,
    open: () => {
      element.hidden = false;
      timerS = 0;
      draw();
    },
    close: () => {
      element.hidden = true;
    },
    isOpen: () => !element.hidden,
    zoom: (step) => {
      zoomIndex = Math.min(MAP_ZOOMS.length - 1, Math.max(0, zoomIndex + step));
      if (!element.hidden) draw();
    },
    update: (dtS) => {
      if (element.hidden) return;
      timerS += dtS;
      if (timerS >= REDRAW_S) {
        timerS = 0;
        draw();
      }
    },
    dispose: () => {
      stopRelabel();
      element.remove();
    },
  };
}
