/**
 * The world scene root with exponential fog (docs/ART_DIRECTION.md § 3). Fog hides the edge of the terrain and LOD
 * transitions; its colour follows the time-of-day horizon colour (see `sky.ts`).
 */
import { Color, FogExp2, Scene } from 'three';
import { PALETTE } from '../assets/palette.ts';

/**
 * Density of the `FogExp2` on the ground. Visibility is `exp(-(density · d)²)`: about 96 % at 150 m (the near trees),
 * 61 % at 540 m, 9 % at 1.2 km (the end of the mid trees) and under 0.5 % at 1.8 km. Phase 2–3 used 0.005 to hide
 * the edge of a 700 m terrain; the grove now goes on for 9 km, so the fog only hides the LOD transitions.
 */
export const FOG_DENSITY = 0.0013;

/** Fog thins out up to this height above the ground (the jetpack's ceiling is 300 m). */
export const FOG_THIN_HEIGHT_M = 300;

/** Share of the ground density left at {@link FOG_THIN_HEIGHT_M}, so the canopy map reads from the air. */
export const FOG_HIGH_FACTOR = 0.32;

/**
 * Above the jetpack's ceiling the fog keeps thinning, down to {@link FOG_SKY_FACTOR} of the ground density at
 * {@link FOG_SKY_HEIGHT_M}: the ending's camera flight looks over the whole 18 km disc of the grove from there.
 */
export const FOG_SKY_HEIGHT_M = 6_000;
export const FOG_SKY_FACTOR = 0.05;

/** Longest view range, in metres: the far plane on the ground and up to the jetpack's ceiling. */
export const VIEW_RANGE_M = 6_000;

/** Longest view range of the ending's camera flight, high above the grove. */
export const SKY_VIEW_RANGE_M = 40_000;

const smooth = (t: number): number => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

/** Fog density for a camera `height` metres above the ground, from the ground density `base`. Pure. */
export function fogDensityAt(base: number, height: number): number {
  const low = smooth((height - 10) / (FOG_THIN_HEIGHT_M - 10));
  const high = smooth((height - FOG_THIN_HEIGHT_M) / (FOG_SKY_HEIGHT_M - FOG_THIN_HEIGHT_M));
  const factor = 1 + (FOG_HIGH_FACTOR - 1) * low;
  return base * (factor + (FOG_SKY_FACTOR - factor) * high);
}

/**
 * How far anything is drawn for a fog density: where visibility drops below 0.3 %, at most `maxRange` metres
 * ({@link VIEW_RANGE_M} by default). Pure.
 */
export function viewRangeFor(density: number, maxRange: number = VIEW_RANGE_M): number {
  return density > 0 ? Math.min(maxRange, 2.4 / density) : maxRange;
}

/** The world scene and its fog. */
export interface WorldScene {
  readonly scene: Scene;
  readonly fog: FogExp2;
}

/** Creates the scene with fog tinted to the dawn horizon (the sky updates it every frame). */
export function createWorldScene(): WorldScene {
  const scene = new Scene();
  const fog = new FogExp2(new Color(PALETTE.horizonDawn), FOG_DENSITY);
  scene.fog = fog;
  // Fallback for anything the sky dome does not cover.
  scene.background = fog.color;
  return { scene, fog };
}
