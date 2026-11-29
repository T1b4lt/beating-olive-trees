/**
 * The grove map (`M`, docs/GAME_DESIGN.md § 5.3) as data: when it is available, which part of the world it shows at
 * each zoom level, how world points map to canvas pixels, and the colours of the canopy. Pure, so the maths is
 * unit-tested; `grove-map.ts` draws it.
 *
 * North (−Z) is up and east (+X) is right, like the compass on the walls.
 */
import { PALETTE } from '../assets/palette.ts';

/** First owned zone that unlocks the map (docs/GAME_DESIGN.md § 4). */
export const GROVE_MAP_MIN_ZONE = 3;

/** Zoom factors, from the whole grove to about 600 m across. */
export const MAP_ZOOMS: readonly number[] = [1, 2, 4, 8, 16, 32];

/** Zoom levels from which single trees are drawn instead of the canopy texels. */
export const TREE_DOTS_FROM_ZOOM = 16;

/** Whether the map can be opened with `ownedZones` owned. */
export function mapAvailable(ownedZones: number): boolean {
  return ownedZones >= GROVE_MAP_MIN_ZONE;
}

/** The square of the world the map shows: its centre and half its side, in metres. */
export interface MapWindow {
  readonly centerX: number;
  readonly centerZ: number;
  readonly half: number;
}

/**
 * The window for a zoom level: the whole grove (`worldHalf` around the origin) at zoom 1, otherwise centred on the
 * player and kept inside the grove's square.
 */
export function mapWindow(zoom: number, playerX: number, playerZ: number, worldHalf: number): MapWindow {
  const half = worldHalf / Math.max(1, zoom);
  if (zoom <= 1) return { centerX: 0, centerZ: 0, half };
  const limit = worldHalf - half;
  const clamp = (v: number): number => Math.min(limit, Math.max(-limit, v));
  return { centerX: clamp(playerX), centerZ: clamp(playerZ), half };
}

/** A world point on a canvas of `size` pixels (may fall outside it). */
export function worldToMap(window: MapWindow, size: number, x: number, z: number): { u: number; v: number } {
  const scale = size / (2 * window.half);
  return { u: (x - window.centerX + window.half) * scale, v: (z - window.centerZ + window.half) * scale };
}

/** The world point at a canvas pixel. */
export function mapToWorld(window: MapWindow, size: number, u: number, v: number): { x: number; z: number } {
  const scale = (2 * window.half) / size;
  return { x: window.centerX - window.half + u * scale, z: window.centerZ - window.half + v * scale };
}

/** An sRGB colour as bytes. */
export type Rgb8 = readonly [number, number, number];

/** Parses `#RRGGBB`. */
function hex(color: string): Rgb8 {
  const n = Number.parseInt(color.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const SOIL = hex(PALETTE.soil);
const LOADED: Rgb8 = [52, 74, 38];
const HARVESTED = hex(PALETTE.leafSilver);

/** Map colour of a canopy texel: soil without trees, else from harvested silver (0) to loaded dark green (1). */
export function canopyColor(fraction: number | null): Rgb8 {
  if (fraction === null) return SOIL;
  const f = Math.min(1, Math.max(0, fraction));
  return [
    Math.round(HARVESTED[0] + (LOADED[0] - HARVESTED[0]) * f),
    Math.round(HARVESTED[1] + (LOADED[1] - HARVESTED[1]) * f),
    Math.round(HARVESTED[2] + (LOADED[2] - HARVESTED[2]) * f),
  ];
}
