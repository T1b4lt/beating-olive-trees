/**
 * The minimap (docs/GAME_DESIGN.md § 8): a round, north-up view of the trees around the player in the top-right
 * corner, always on from the start of the game. Every tree is a dot coloured by its remaining olives (dark green
 * loaded, silver harvested; trees of zones not yet owned are dimmed), with the zone walls, the owned outposts, the
 * worker crews and the player's arrow in the middle. The base is a white square when it is in view, otherwise an
 * arrow on the rim pointing home with its distance, so the player never loses their way in the big zones.
 *
 * The maths lives in `minimap-view.ts`; this draws it on a canvas a few times a second.
 */
import { onLanguageChange, t } from '../i18n/i18n.ts';
import type { GroveLayout } from '../world/layout.ts';
import { el } from './dom.ts';
import { canopyColor, worldToMap, type MapWindow } from './grove-map-view.ts';
import { edgeMarker, formatDistance, minimapWindow } from './minimap-view.ts';

/** Canvas size in pixels (twice the largest CSS size, for sharp dots on high-density screens). */
const MINIMAP_PIXELS = 420;

/** How often the minimap redraws, in seconds. */
const REDRAW_S = 0.1;

/** Pixels between the rim and the base arrow. */
const RIM_INSET = 26;

/** A point on the ground. */
interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

/** What the minimap reads. */
export interface MinimapOptions {
  readonly layout: GroveLayout;
  readonly getPlayer: () => { readonly x: number; readonly z: number; readonly yaw: number };
  readonly getOwnedZones: () => number;
  /** Ids of the trees within `radius` of a point. */
  readonly treesInRadius: (x: number, z: number, radius: number) => Uint32Array;
  /** A tree's remaining fraction in [0, 1]. */
  readonly fraction: (id: number) => number;
  /** Where the worker crews are now. */
  readonly getCrews: () => readonly GroundPoint[];
}

/** Handle returned by {@link createMinimap}. */
export interface Minimap {
  readonly element: HTMLElement;
  /** Shows or hides the minimap (with the HUD; hidden while the big map is open). */
  readonly setVisible: (visible: boolean) => void;
  /** Redraws now and then while visible. */
  readonly update: (dtS: number) => void;
  readonly dispose: () => void;
}

/** Creates the (hidden) minimap inside `root`. */
export function createMinimap(root: HTMLElement, options: MinimapOptions): Minimap {
  const doc = root.ownerDocument;
  const { layout } = options;
  const element = el(doc, 'div', 'minimap');
  element.hidden = true;
  element.setAttribute('role', 'img');
  const canvas = el(doc, 'canvas', 'minimap__canvas');
  canvas.width = MINIMAP_PIXELS;
  canvas.height = MINIMAP_PIXELS;
  element.append(canvas);
  root.append(element);
  const relabel = (): void => element.setAttribute('aria-label', t('minimap.label'));
  relabel();
  const stopRelabel = onLanguageChange(relabel);
  const context = canvas.getContext('2d');
  const size = MINIMAP_PIXELS;
  const centre = size / 2;
  let timerS = REDRAW_S;

  const draw = (): void => {
    if (!context) return;
    const ctx = context;
    const player = options.getPlayer();
    const view = minimapWindow(player.x, player.z);
    ctx.save();
    ctx.clearRect(0, 0, size, size);
    ctx.beginPath();
    ctx.arc(centre, centre, centre - 2, 0, Math.PI * 2);
    ctx.clip();
    const [sr, sg, sb] = canopyColor(null);
    ctx.fillStyle = `rgb(${sr} ${sg} ${sb})`;
    ctx.fillRect(0, 0, size, size);
    drawTrees(ctx, view);
    drawRings(ctx, view);
    drawOutposts(ctx, view);
    drawCrews(ctx, view);
    drawPlayer(ctx, player.yaw);
    drawBase(ctx, view, player);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgb(242 238 228 / 75%)';
    ctx.beginPath();
    ctx.arc(centre, centre, centre - 2, 0, Math.PI * 2);
    ctx.stroke();
    drawNorth(ctx);
  };

  const drawTrees = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const owned = options.getOwnedZones();
    const ownedEnd = layout.zoneStarts[Math.min(owned + 1, layout.zoneCount)] ?? layout.treeCount;
    const scale = size / (2 * view.half);
    const dot = Math.max(5, scale * 4.2);
    const ids = options.treesInRadius(view.centerX, view.centerZ, view.half * Math.SQRT2);
    for (const id of ids) {
      const p = worldToMap(view, size, layout.positions[id * 2] ?? 0, layout.positions[id * 2 + 1] ?? 0);
      if (p.u < -dot || p.v < -dot || p.u > size + dot || p.v > size + dot) continue;
      const [r, g, b] = canopyColor(options.fraction(id));
      ctx.globalAlpha = id < ownedEnd ? 1 : 0.4;
      ctx.fillStyle = `rgb(${r} ${g} ${b})`;
      ctx.beginPath();
      ctx.arc(p.u, p.v, dot / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  const drawRings = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const owned = options.getOwnedZones();
    const scale = size / (2 * view.half);
    const origin = worldToMap(view, size, 0, 0);
    ctx.lineWidth = 3;
    const walls = [
      ...layout.rings.map((ring, zone) => ({ radius: ring.wall, zone })),
      {
        radius: layout.outerWall,
        zone: layout.zoneCount,
      },
    ];
    for (const { radius, zone } of walls) {
      if (radius === null) continue;
      ctx.strokeStyle = zone <= owned ? 'rgb(242 238 228 / 85%)' : 'rgb(242 238 228 / 35%)';
      ctx.beginPath();
      ctx.arc(origin.u, origin.v, radius * scale, 0, Math.PI * 2);
      ctx.stroke();
    }
  };

  const drawOutposts = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    const owned = options.getOwnedZones();
    ctx.lineWidth = 2;
    for (const o of layout.outposts) {
      if (o.zone > owned) continue;
      const p = worldToMap(view, size, o.x, o.z);
      ctx.fillStyle = '#3E8E5A';
      ctx.strokeStyle = '#F2EEE4';
      ctx.fillRect(p.u - 8, p.v - 8, 16, 16);
      ctx.strokeRect(p.u - 8, p.v - 8, 16, 16);
    }
  };

  const drawCrews = (ctx: CanvasRenderingContext2D, view: MapWindow): void => {
    ctx.lineWidth = 2.5;
    ctx.fillStyle = '#E8B23A';
    ctx.strokeStyle = '#1C1A17';
    for (const crew of options.getCrews()) {
      const p = worldToMap(view, size, crew.x, crew.z);
      ctx.beginPath();
      ctx.arc(p.u, p.v, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  };

  const drawPlayer = (ctx: CanvasRenderingContext2D, yaw: number): void => {
    // Forward is (−sin yaw, −cos yaw) on the XZ plane, which is the same on the canvas (north up).
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    ctx.fillStyle = '#C8323C';
    ctx.strokeStyle = '#F2EEE4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(centre + fx * 20, centre + fz * 20);
    ctx.lineTo(centre - fx * 10 + fz * 12, centre - fz * 10 - fx * 12);
    ctx.lineTo(centre - fx * 10 - fz * 12, centre - fz * 10 + fx * 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };

  const drawBase = (ctx: CanvasRenderingContext2D, view: MapWindow, player: GroundPoint): void => {
    const marker = edgeMarker(view, size, 0, 0, RIM_INSET);
    ctx.fillStyle = '#F2EEE4';
    ctx.strokeStyle = '#1C1A17';
    ctx.lineWidth = 3;
    if (marker.inside) {
      ctx.fillRect(marker.u - 10, marker.v - 10, 20, 20);
      ctx.strokeRect(marker.u - 10, marker.v - 10, 20, 20);
      return;
    }
    // An arrow on the rim pointing home, and how far it is.
    ctx.save();
    ctx.translate(marker.u, marker.v);
    ctx.rotate(marker.angle);
    ctx.beginPath();
    ctx.moveTo(18, 0);
    ctx.lineTo(-10, -13);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-10, 13);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    const label = t('minimap.base', { distance: formatDistance(Math.hypot(player.x, player.z)) });
    // The label sits on the inner side of the arrow, kept on the canvas.
    const lx = Math.min(size - 70, Math.max(70, marker.u - Math.cos(marker.angle) * 64));
    const ly = Math.min(size - 24, Math.max(24, marker.v - Math.sin(marker.angle) * 46));
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgb(28 26 23 / 85%)';
    ctx.strokeText(label, lx, ly);
    ctx.fillStyle = '#F2EEE4';
    ctx.fillText(label, lx, ly);
  };

  const drawNorth = (ctx: CanvasRenderingContext2D): void => {
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1C1A17';
    ctx.beginPath();
    ctx.arc(centre, 18, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F2EEE4';
    ctx.fillText(t('minimap.north'), centre, 19);
  };

  return {
    element,
    setVisible: (visible) => {
      if (element.hidden === !visible) return;
      element.hidden = !visible;
      if (visible) {
        timerS = 0;
        draw();
      }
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
