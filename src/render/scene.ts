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

/** Fog density for a camera `height` metres above the ground, from the ground density `base`. Pure. */
export function fogDensityAt(base: number, height: number): number {
  const t = Math.min(1, Math.max(0, (height - 10) / (FOG_THIN_HEIGHT_M - 10)));
  const eased = t * t * (3 - 2 * t);
  return base * (1 + (FOG_HIGH_FACTOR - 1) * eased);
}

/** How far anything is drawn for a fog density: where visibility drops below 0.3 %, at most 6 km. Pure. */
export function viewRangeFor(density: number): number {
  return density > 0 ? Math.min(6_000, 2.4 / density) : 6_000;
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
