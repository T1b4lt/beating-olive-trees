/**
 * The low stone walls on the ring boundaries (docs/GAME_DESIGN.md § 5.3), as pure geometry: where every wall
 * segment and gate is, which gates are open, and the colliders near a point. `render/walls.ts` draws them and the
 * controller collides with them. No three.js.
 *
 * Every zone from Z1 has a wall on its inner boundary with gates at N, E, S and W, which open when the zone is
 * owned. A last wall without gates closes the outer edge of the grove. Each wall is split into four quarters between
 * its gates, and each quarter into equal straight segments of about {@link WALL_SEGMENT_M}.
 */
import { boxCollider, type BoxCollider } from '../core/collision.ts';
import { COMPASS_POINTS, type Compass, type GroveLayout } from './layout.ts';

/** Target length of one straight wall segment, in metres. */
export const WALL_SEGMENT_M = 2.4;

/** Thickness of a wall, in metres. */
export const WALL_THICKNESS_M = 0.7;

/** Height of a wall, in metres (low enough to see and aim over). */
export const WALL_HEIGHT_M = 0.9;

/** Width of a gate opening, in metres. */
export const GATE_WIDTH_M = 4.5;

/** One ring wall. */
export interface WallRing {
  /** The zone this wall opens into (its gates open when that zone is owned); `null` for the outer edge. */
  readonly zone: number | null;
  readonly radius: number;
  /** Whether the wall has gates. */
  readonly gated: boolean;
}

/** One straight wall segment. */
export interface WallSegment {
  /** Angle of the segment's middle on the XZ plane (`x = r·cos a`, `z = r·sin a`). */
  readonly angle: number;
  /** Chord length. */
  readonly length: number;
}

/** A gate in a wall. */
export interface Gate {
  /** The zone the gate leads into. */
  readonly zone: number;
  readonly dir: Compass;
  readonly angle: number;
  readonly radius: number;
  readonly x: number;
  readonly z: number;
}

/** The walls of a layout: the inner wall of every zone from Z1, then the outer edge. */
export function wallRings(layout: GroveLayout): WallRing[] {
  const rings: WallRing[] = [];
  layout.rings.forEach((ring, zone) => {
    if (ring.wall !== null) rings.push({ zone, radius: ring.wall, gated: true });
  });
  rings.push({ zone: null, radius: layout.outerWall, gated: false });
  return rings;
}

/** Every gate of the layout. */
export function gates(layout: GroveLayout): Gate[] {
  return wallRings(layout).flatMap((ring) =>
    ring.gated && ring.zone !== null
      ? COMPASS_POINTS.map(({ dir, angle }) => ({
          zone: ring.zone as number,
          dir,
          angle,
          radius: ring.radius,
          x: Math.cos(angle) * ring.radius,
          z: Math.sin(angle) * ring.radius,
        }))
      : [],
  );
}

/** Half the angle a gate opening takes on a wall of `radius` (0 for walls without gates). */
function gateHalfAngle(ring: WallRing): number {
  return ring.gated ? Math.asin(Math.min(1, GATE_WIDTH_M / 2 / ring.radius)) : 0;
}

/** How one quarter of a wall is split: its first angle, the angle per segment and the segment count. */
interface QuarterSplit {
  readonly start: number;
  readonly step: number;
  readonly count: number;
  readonly length: number;
}

/** The four quarters of a wall between its gates (from N clockwise in angle: N→E, E→S, S→W, W→N). */
function quarters(ring: WallRing): QuarterSplit[] {
  const half = gateHalfAngle(ring);
  return COMPASS_POINTS.map(({ angle }) => {
    const start = angle + half;
    const span = Math.PI / 2 - 2 * half;
    const count = Math.max(1, Math.round((span * ring.radius) / WALL_SEGMENT_M));
    const step = span / count;
    return { start, step, count, length: 2 * ring.radius * Math.sin(step / 2) };
  });
}

/** Number of segments in a wall. */
export function segmentCount(ring: WallRing): number {
  return quarters(ring).reduce((sum, q) => sum + q.count, 0);
}

/** Wraps an angle into [0, 2π). */
function wrap(angle: number): number {
  const twoPi = Math.PI * 2;
  return ((angle % twoPi) + twoPi) % twoPi;
}

/**
 * Calls `visit` for each segment of `ring` whose middle is within `halfWindow` radians of `angle` (the whole wall
 * when `halfWindow ≥ π`).
 */
export function forSegmentsNear(
  ring: WallRing,
  angle: number,
  halfWindow: number,
  visit: (segment: WallSegment) => void,
): void {
  for (const q of quarters(ring)) {
    if (halfWindow >= Math.PI) {
      for (let i = 0; i < q.count; i++) visit({ angle: q.start + (i + 0.5) * q.step, length: q.length });
      continue;
    }
    // The window's centre measured from the quarter's start; it may wrap past 0 / 2π, so try it one turn either
    // way too (with a window narrower than a full turn, the three ranges never overlap).
    const offset = wrap(angle - q.start);
    for (const centre of [offset - Math.PI * 2, offset, offset + Math.PI * 2]) {
      const from = Math.max(0, Math.ceil((centre - halfWindow) / q.step - 0.5));
      const to = Math.min(q.count - 1, Math.floor((centre + halfWindow) / q.step - 0.5));
      for (let i = from; i <= to; i++) visit({ angle: q.start + (i + 0.5) * q.step, length: q.length });
    }
  }
}

/**
 * Half of the angular window of a wall of `radius` that lies within `range` of a point at distance `r` from the
 * origin: 0 when none of it does, π when all of it does.
 */
export function visibleHalfAngle(r: number, radius: number, range: number): number {
  if (r < 1e-6) return radius <= range ? Math.PI : 0;
  const cos = (r * r + radius * radius - range * range) / (2 * r * radius);
  if (cos <= -1) return Math.PI;
  if (cos >= 1) return 0;
  return Math.acos(cos);
}

/** The box collider of a wall segment (local X along the wall). */
export function segmentCollider(ring: WallRing, segment: WallSegment): BoxCollider {
  const x = Math.cos(segment.angle) * ring.radius;
  const z = Math.sin(segment.angle) * ring.radius;
  // Overlap the neighbours a little so the player cannot slip between two boxes.
  return boxCollider(x, z, segment.length + 0.1, WALL_THICKNESS_M, wallRotation(segment.angle));
}

/** The box collider of a closed gate. */
export function gateCollider(gate: Gate): BoxCollider {
  return boxCollider(gate.x, gate.z, GATE_WIDTH_M + 0.2, WALL_THICKNESS_M * 0.6, wallRotation(gate.angle));
}

/**
 * The rotation around Y (three.js convention: local +X maps to (cos a, −sin a)) that lays local X along the tangent
 * of a ring at `angle`.
 */
export function wallRotation(angle: number): number {
  return -angle - Math.PI / 2;
}

/**
 * The wall and closed-gate colliders within about `reach` metres of (`x`, `z`). `gateOpen(zone)` says whether the
 * gates into a zone are open.
 */
export function wallCollidersNear(
  walls: readonly WallRing[],
  x: number,
  z: number,
  reach: number,
  gateOpen: (zone: number) => boolean,
): BoxCollider[] {
  const r = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const colliders: BoxCollider[] = [];
  for (const ring of walls) {
    if (Math.abs(r - ring.radius) > reach + WALL_THICKNESS_M) continue;
    const window = Math.min(Math.PI, (reach + WALL_SEGMENT_M) / ring.radius);
    forSegmentsNear(ring, angle, window, (segment) => colliders.push(segmentCollider(ring, segment)));
    if (!ring.gated || ring.zone === null || gateOpen(ring.zone)) continue;
    for (const point of COMPASS_POINTS) {
      const gx = Math.cos(point.angle) * ring.radius;
      const gz = Math.sin(point.angle) * ring.radius;
      if (Math.hypot(gx - x, gz - z) > reach + GATE_WIDTH_M) continue;
      colliders.push(
        gateCollider({ zone: ring.zone, dir: point.dir, angle: point.angle, radius: ring.radius, x: gx, z: gz }),
      );
    }
  }
  return colliders;
}

/** The closed gate within `distance` metres of (`x`, `z`), if any (for the "Gate locked" prompt). */
export function closedGateNear(
  layout: GroveLayout,
  x: number,
  z: number,
  distance: number,
  gateOpen: (zone: number) => boolean,
): Gate | null {
  let best: Gate | null = null;
  let bestDistance = distance;
  for (const gate of gates(layout)) {
    if (gateOpen(gate.zone)) continue;
    const d = Math.hypot(gate.x - x, gate.z - z);
    if (d <= bestDistance) {
      best = gate;
      bestDistance = d;
    }
  }
  return best;
}
