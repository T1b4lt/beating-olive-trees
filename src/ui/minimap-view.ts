/**
 * The minimap (docs/GAME_DESIGN.md § 8) as data: the round window of the world it shows around the player, where an
 * off-map target sits on its rim, and how far away it is. Pure, so the maths is unit-tested; `minimap.ts` draws it.
 *
 * North (−Z) is up and east (+X) is right, like the grove map (`grove-map-view.ts`) and the compass on the walls.
 */
import { formatFixed } from '../core/format.ts';
import { worldToMap, type MapWindow } from './grove-map-view.ts';

/** Half the side of the world square the minimap shows, in metres (about ten trees each way). */
export const MINIMAP_HALF_M = 70;

/** The window around the player: always centred on them (the minimap does not stop at the edge of the grove). */
export function minimapWindow(playerX: number, playerZ: number, half: number = MINIMAP_HALF_M): MapWindow {
  return { centerX: playerX, centerZ: playerZ, half };
}

/** Where a target is drawn on a round minimap. */
export interface EdgeMarker {
  /** Canvas position: the target itself when inside, else on the rim towards it. */
  readonly u: number;
  readonly v: number;
  /** Canvas angle from the centre to the target (`atan2(dv, du)`, 0 = east, π/2 = south). */
  readonly angle: number;
  /** Whether the target is inside the rim. */
  readonly inside: boolean;
}

/**
 * Places the world point (`x`, `z`) on a round minimap of `size` pixels: where it is when it lies within `inset`
 * pixels of the rim, otherwise on that inner circle in its direction (an arrow to the base, for instance).
 */
export function edgeMarker(view: MapWindow, size: number, x: number, z: number, inset: number): EdgeMarker {
  const p = worldToMap(view, size, x, z);
  const centre = size / 2;
  const du = p.u - centre;
  const dv = p.v - centre;
  const distance = Math.hypot(du, dv);
  const radius = Math.max(0, centre - inset);
  const angle = distance > 0 ? Math.atan2(dv, du) : -Math.PI / 2;
  if (distance <= radius) return { u: p.u, v: p.v, angle, inside: true };
  return { u: centre + Math.cos(angle) * radius, v: centre + Math.sin(angle) * radius, angle, inside: false };
}

/** A distance for the minimap: whole metres below 1 km (`850 m`), else kilometres with one decimal (`1.2 km`). */
export function formatDistance(metres: number): string {
  const m = Math.max(0, metres);
  if (m < 999.5) return `${Math.round(m)} m`;
  return `${formatFixed(m / 1000, 1)} km`;
}
