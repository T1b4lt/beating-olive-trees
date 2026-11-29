/**
 * Where everything in the base courtyard goes (docs/GAME_DESIGN.md § 6). Pure data and math, no three.js, so the
 * layout is unit-tested (no overlaps, the spawn point is free, Grandpa's Tree is next to the hopper).
 *
 * Axes: +X east, -Z north. The cortijo closes the north side of the courtyard with its door facing south. Grandpa's
 * Tree stands near the centre, the hopper just east of it with its ramp towards the player's spawn, the shop east of
 * the hopper facing west, and the silo behind the shop. The well sits on the west side.
 */
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { deriveSeed, mulberry32, randomRange } from '../core/rng.ts';

/** A position on the ground and a rotation around Y (radians, three.js convention: local +Z → (sin a, cos a)). */
export interface Placement {
  readonly x: number;
  readonly z: number;
  readonly angle: number;
}

/** A placed prop with its builder kind. */
export interface PropPlacement extends Placement {
  readonly kind: 'bench' | 'well' | 'dog' | 'pot' | 'vara';
}

/** Rotation that makes local +Z face the point (`tx`, `tz`) from (`x`, `z`). */
export function facing(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(tx - x, tz - z);
}

/** The base buildings. */
export const BASE_BUILDINGS = {
  cortijo: { x: 0, z: -14, angle: 0 },
  hopper: { x: 5, z: 0.5, angle: 0 },
  shop: { x: 12.5, z: -1, angle: -Math.PI / 2 },
  silo: { x: 13, z: -8.5, angle: facing(13, -8.5, 0, 0) },
} as const satisfies Record<string, Placement>;

/** Grandpa's Tree (Zone 0): a young, gnarled tree right next to the hopper. */
export const GRANDPAS_TREE = { x: -0.5, z: 0.5, angle: 0.6, scale: 0.85 } as const;

/** Props around the courtyard. The cortijo's front wall is at z = -10.5. */
export const BASE_PROPS: readonly PropPlacement[] = [
  { kind: 'bench', x: -3.6, z: -9.9, angle: 0 },
  { kind: 'dog', x: -1.7, z: -9.2, angle: 0.35 },
  { kind: 'vara', x: 1.5, z: -9.87, angle: 0 },
  { kind: 'pot', x: -6.3, z: -10.1, angle: 0 },
  { kind: 'pot', x: 3.9, z: -10.1, angle: 0 },
  { kind: 'pot', x: 6.6, z: -10.1, angle: 0 },
  { kind: 'pot', x: 9.6, z: -4.3, angle: 0 },
  { kind: 'well', x: -9, z: 6, angle: 0.4 },
  { kind: 'pot', x: -10.4, z: 7.3, angle: 0 },
];

/** Where the player starts: south of the courtyard, looking north at Grandpa's Tree and the cortijo. */
export const SPAWN = { x: 0, z: 14, yaw: 0 } as const;

/** Number of seeded near-LOD tree variants shared by the decorative trees. */
export const TREE_VARIANTS = 8;

/** A decorative tree in the Zone 1 ring. */
export interface TreePlacement extends Placement {
  /** Index of the shared variant geometry, in [0, TREE_VARIANTS). */
  readonly variant: number;
  readonly scale: number;
}

/**
 * A ring of decorative Zone 1 trees between 30 and 35 m from the centre (Phase 2 only; Phase 3 replaces them with
 * the real world layout). Spacing is about 7 m along the ring with a seeded jitter.
 */
export function decorativeZ1Trees(seed: number, count = 20): TreePlacement[] {
  const rng = mulberry32(deriveSeed(seed, 'z1-decor'));
  const trees: TreePlacement[] = [];
  const offset = randomRange(rng, 0, Math.PI * 2);
  for (let i = 0; i < count; i++) {
    const angle = offset + (i / count) * Math.PI * 2 + randomRange(rng, -0.05, 0.05);
    const radius = randomRange(rng, BASE_CLEARING_RADIUS_M + 1, BASE_CLEARING_RADIUS_M + 4.5);
    trees.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      angle: randomRange(rng, 0, Math.PI * 2),
      variant: i % TREE_VARIANTS,
      scale: randomRange(rng, 0.9, 1.15),
    });
  }
  return trees;
}
