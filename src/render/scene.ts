/**
 * The world scene root with exponential fog (docs/ART_DIRECTION.md § 3). Fog hides the edge of the terrain and LOD
 * transitions; its colour follows the time-of-day horizon colour (see `sky.ts`).
 */
import { Color, FogExp2, Scene } from 'three';
import { PALETTE } from '../assets/palette.ts';

/**
 * Density of the `FogExp2`. Visibility is `exp(-(density · d)²)`: about 68 % at 125 m, 21 % at 250 m and under 5 %
 * at the terrain edge (350 m).
 */
export const FOG_DENSITY = 0.005;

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
