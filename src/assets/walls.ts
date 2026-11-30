/**
 * Seeded builders for the ring walls (docs/ART_DIRECTION.md § 4 "Stone walls"), their gates and the outposts
 * (docs/GAME_DESIGN.md § 5.3). Non-indexed, vertex-coloured parts like every other asset, built in local space:
 *
 * - a wall segment lies along local X, centred, {@link WALL_SEGMENT_M} long, standing on y = 0 and sunk a little
 *   into the ground so it sits on gentle slopes;
 * - a gate pillar is centred on the origin; a gate leaf hangs from its hinge at the origin and extends along +X;
 * - an outpost is a mini hopper with a flag, its ramp side towards local +Z.
 */
import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { GATE_WIDTH_M, WALL_HEIGHT_M, WALL_SEGMENT_M, WALL_THICKNESS_M } from '../world/walls.ts';
import { buildHopper } from './buildings.ts';
import { jitterVertices, mergeParts, part, shade } from './geometry.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';

/** How far walls and pillars reach below y = 0, so slopes do not show a gap under them. */
export const WALL_SINK_M = 0.35;

/** One dry-stone wall segment: two lower stones, one long upper course and a capstone. 48 triangles. */
export function buildWallSegment(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const stone = (length: number, height: number, depth: number, x: number, y: number, factor: number): void => {
    const geometry = part(new BoxGeometry(length, height, depth), shade(SUPPORT_COLORS.stone, factor), {
      position: [x, y, randomRange(rng, -0.04, 0.04)],
      rotation: [0, randomRange(rng, -0.05, 0.05), 0],
    });
    parts.push(jitterVertices(geometry, 0.05, seed + parts.length * 31));
  };
  const lower = (WALL_HEIGHT_M + WALL_SINK_M) * 0.55;
  const upper = (WALL_HEIGHT_M + WALL_SINK_M) * 0.45 - 0.12;
  stone(WALL_SEGMENT_M * 0.52, lower, WALL_THICKNESS_M, -WALL_SEGMENT_M * 0.25, lower / 2 - WALL_SINK_M, 0.92);
  stone(WALL_SEGMENT_M * 0.5, lower, WALL_THICKNESS_M * 0.95, WALL_SEGMENT_M * 0.26, lower / 2 - WALL_SINK_M, 1);
  const y2 = lower - WALL_SINK_M + upper / 2;
  stone(WALL_SEGMENT_M * 0.98, upper, WALL_THICKNESS_M * 0.9, 0, y2, 1.02);
  const cap = WALL_HEIGHT_M - 0.06;
  parts.push(
    part(new BoxGeometry(WALL_SEGMENT_M * 1.01, 0.12, WALL_THICKNESS_M * 1.05), shade(SUPPORT_COLORS.stoneDark, 1.1), {
      position: [0, cap, 0],
    }),
  );
  return mergeParts(parts);
}

/** A whitewashed gate pillar with a terracotta cap. */
export function buildGatePillar(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const height = WALL_HEIGHT_M + 0.55;
  return mergeParts([
    part(new BoxGeometry(0.6, height + WALL_SINK_M, 0.6), shade(PALETTE.whitewash, randomRange(rng, 0.95, 1)), {
      position: [0, (height - WALL_SINK_M) / 2, 0],
    }),
    part(new BoxGeometry(0.72, 0.14, 0.72), PALETTE.terracotta, { position: [0, height + 0.07, 0] }),
  ]);
}

/** Half of a wooden farm gate: a frame with three rails and a diagonal brace, hinged at the origin. */
export function buildGateLeaf(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const width = GATE_WIDTH_M / 2 - 0.35;
  const wood = shade(SUPPORT_COLORS.wood, randomRange(rng, 0.9, 1.05));
  const parts: BufferGeometry[] = [];
  for (const y of [0.25, 0.62, 1.0]) {
    parts.push(part(new BoxGeometry(width, 0.1, 0.07), wood, { position: [width / 2, y, 0] }));
  }
  for (const x of [0.05, width - 0.05]) {
    parts.push(part(new BoxGeometry(0.1, 1.05, 0.08), shade(wood, 0.9), { position: [x, 0.6, 0] }));
  }
  const brace = Math.hypot(width, 0.75);
  parts.push(
    part(new BoxGeometry(brace, 0.08, 0.06), shade(wood, 0.95), {
      position: [width / 2, 0.62, 0.02],
      rotation: [0, 0, Math.atan2(0.75, width)],
    }),
  );
  return mergeParts(parts);
}

/** An outpost: the base hopper at 60 % scale and a flag on a pole beside it. */
export function buildOutpost(seed: number): BufferGeometry {
  const hopper = buildHopper(seed).geometry;
  hopper.scale(0.6, 0.6, 0.6);
  const pole = part(new CylinderGeometry(0.05, 0.06, 4.2, 6), SUPPORT_COLORS.steelDark, { position: [1.6, 2.1, -0.8] });
  const flag = part(new BoxGeometry(1.1, 0.7, 0.03), PALETTE.net, { position: [2.15, 3.75, -0.8] });
  return mergeParts([hopper, pole, flag]);
}

/**
 * A blink beacon pad (M7): a round stone plinth with four short posts and a glowing lamp on top (the glow column is
 * drawn by `render/beacons.ts`). Centred on the origin, ground at y = 0.
 */
export function buildBeaconPad(seed: number): BufferGeometry {
  const stone = shade(SUPPORT_COLORS.stone, 0.9 + (seed % 7) * 0.02);
  const parts: BufferGeometry[] = [
    part(new CylinderGeometry(1.3, 1.4, 0.18, 10), stone, { position: [0, 0.09, 0] }),
    part(new CylinderGeometry(0.9, 0.9, 0.04, 10), SUPPORT_COLORS.slate, { position: [0, 0.2, 0] }),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x = Math.cos(a) * 1.15;
    const z = Math.sin(a) * 1.15;
    parts.push(part(new CylinderGeometry(0.07, 0.09, 0.9, 5), SUPPORT_COLORS.steelDark, { position: [x, 0.45, z] }));
    parts.push(part(new BoxGeometry(0.14, 0.14, 0.14), SUPPORT_COLORS.beaconGlow, { position: [x, 0.95, z] }));
  }
  return mergeParts(parts);
}
