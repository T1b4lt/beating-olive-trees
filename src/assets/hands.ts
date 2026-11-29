/**
 * First-person hands (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): a mitten-style low-poly right hand with a
 * sleeve. The left hand is the same geometry mirrored with a negative X scale on its mesh (three.js flips the face
 * culling for mirrored objects automatically).
 *
 * Local space: the wrist is at the origin, the fingers point towards -Z (away from the camera) and the palm faces
 * down (-Y). Units are metres.
 */
import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { jitterVertices, mergeParts, part, shade } from './geometry.ts';
import { SUPPORT_COLORS } from './palette.ts';

/** Builds the right hand with its sleeve as one merged geometry. */
export function buildHand(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const skin = shade(SUPPORT_COLORS.skin, randomRange(rng, 0.95, 1.05));
  const parts: BufferGeometry[] = [];

  // Palm and the mitten block of four fingers, slightly curled.
  parts.push(
    jitterVertices(part(new BoxGeometry(0.085, 0.032, 0.09, 1, 1, 1), skin, { position: [0, 0, -0.05] }), 0.004, seed),
  );
  parts.push(
    jitterVertices(
      part(new BoxGeometry(0.08, 0.026, 0.07), shade(skin, 0.96), {
        position: [0, -0.008, -0.12],
        rotation: [0.35, 0, 0],
      }),
      0.004,
      seed + 1,
    ),
  );
  // Thumb on the inner (-X) side.
  parts.push(
    part(new BoxGeometry(0.026, 0.024, 0.06), shade(skin, 0.92), {
      position: [-0.05, -0.004, -0.06],
      rotation: [0.1, 0.55, 0.2],
    }),
  );
  // Wrist, cuff and sleeve running back towards the camera.
  parts.push(
    part(new CylinderGeometry(0.032, 0.034, 0.05, 6), skin, { position: [0, 0, 0.01], rotation: [Math.PI / 2, 0, 0] }),
  );
  parts.push(
    part(new CylinderGeometry(0.048, 0.05, 0.05, 7), shade(SUPPORT_COLORS.sleeve, 0.85), {
      position: [0, 0, 0.05],
      rotation: [Math.PI / 2, 0, 0],
    }),
  );
  parts.push(
    part(new CylinderGeometry(0.044, 0.048, 0.08, 7), SUPPORT_COLORS.sleeve, {
      position: [0, 0, 0.11],
      rotation: [Math.PI / 2, 0, 0],
    }),
  );
  return mergeParts(parts);
}
