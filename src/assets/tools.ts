/**
 * First-person tool models (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)", docs/UPGRADES.md § 1).
 *
 * Phase 3 ships the hand rake (T2) and a generic wooden pole that stands in for every later tool until their own
 * models arrive in Phase 5. Local space matches the hands: the grip is at the origin, the tool points towards -Z
 * (away from the camera) and up is +Y. Units are metres.
 */
import { BoxGeometry, CylinderGeometry, type BufferGeometry, type ColorRepresentation } from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { mergeParts, part, shade } from './geometry.ts';
import { SUPPORT_COLORS } from './palette.ts';

/** Which model a tool shows in first person. */
export type ToolModel = 'hands' | 'rake' | 'pole';

/** The model for a tool index: bare hands (0), the hand rake (1), and the generic pole for everything else. */
export function toolModelFor(toolIndex: number): ToolModel {
  if (toolIndex <= 0) return 'hands';
  if (toolIndex === 1) return 'rake';
  return 'pole';
}

/** A cylinder lying along -Z from `z0` to `z1` (`z1 < z0`). */
function rod(radius: number, z0: number, z1: number, sides: number, color: ColorRepresentation, y = 0): BufferGeometry {
  return part(new CylinderGeometry(radius, radius, Math.abs(z0 - z1), sides), color, {
    position: [0, y, (z0 + z1) / 2],
    rotation: [Math.PI / 2, 0, 0],
  });
}

/** The hand rake: a short wooden handle and a red plastic comb with seven tines pointing down and forward. */
export function buildHandRake(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const wood = shade(SUPPORT_COLORS.wood, randomRange(rng, 0.9, 1.1));
  const plastic = SUPPORT_COLORS.rakePlastic;
  const parts: BufferGeometry[] = [rod(0.014, 0.06, -0.34, 6, wood)];
  // The comb's back bar, across the end of the handle.
  parts.push(part(new BoxGeometry(0.2, 0.03, 0.035), plastic, { position: [0, -0.005, -0.35] }));
  const tines = 7;
  for (let i = 0; i < tines; i++) {
    const x = -0.09 + (0.18 * i) / (tines - 1);
    parts.push(
      part(new BoxGeometry(0.012, 0.012, 0.11), shade(plastic, 0.92), {
        position: [x, -0.03, -0.39],
        rotation: [0.6, 0, 0],
      }),
    );
  }
  return mergeParts(parts);
}

/** The generic stand-in tool: a long, slightly tapered wooden pole with a dark band at the grip. */
export function buildToolPole(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const wood = shade(SUPPORT_COLORS.woodLight, randomRange(rng, 0.9, 1.05));
  const pole = part(new CylinderGeometry(0.014, 0.02, 1.4, 6), wood, {
    position: [0, 0, -0.55],
    rotation: [Math.PI / 2, 0, 0],
  });
  const band = rod(0.023, 0.04, -0.04, 6, shade(SUPPORT_COLORS.wood, 0.5));
  return mergeParts([pole, band]);
}
