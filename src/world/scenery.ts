/**
 * Zone scenery as data (docs/GAME_DESIGN.md § 5.2): where the zone-specific pieces stand. Pure geometry on the
 * layout, no three.js, so it is unit-tested; `render/scenery.ts` draws it.
 *
 * - **Z1 The Backyard Orchard**: a well in its own clearing (a layout landmark) and short dry-stone field walls
 *   running in from the Z2 wall between the trees, dividing the orchard into plots without closing the way round.
 * - **Z2 The Village Groves**: a white chapel in its own clearing (a layout landmark).
 * - **Z4 The Valley Terraces**: low dry-stone terrace walls in broken arcs round the base every
 *   {@link TERRACE_STEP_M}, in the gaps between the trees. They are decorative (no collision): the player and the
 *   vehicles roll over them, which keeps driving at 35 m/s free of snags.
 *
 * Z3 keeps its long regular rows and its outposts; nothing is added.
 */
import { boxCollider, circleCollider, type Collider } from '../core/collision.ts';
import type { GroveLayout, Landmark } from './layout.ts';
import type { Blocker } from './spatial.ts';

/** A straight piece of wall on the ground, from (x1, z1) to (x2, z2). */
export interface WallPiece {
  readonly x1: number;
  readonly z1: number;
  readonly x2: number;
  readonly z2: number;
}

/** Field walls of Z1: how long, how far from trunks, how many. */
export const FIELD_WALL_LENGTH_M = 4;
const FIELD_WALL_CLEARANCE_M = 1.1;
const FIELD_WALLS = 8;

/** Terrace walls of Z4: radial spacing, piece length and gap, clearance from trunks and outposts. */
export const TERRACE_STEP_M = 28;
export const TERRACE_PIECE_M = 4.2;
const TERRACE_GAP_M = 0.8;
const TERRACE_CLEARANCE_M = 1.3;
const TERRACE_OUTPOST_CLEARANCE_M = 9;

/** The zones that get scenery. */
const FIELD_WALL_ZONE = 1;
const TERRACE_ZONE = 4;

/** Distance from a point to a segment on the ground plane. */
export function pointSegmentDistance(px: number, pz: number, piece: WallPiece): number {
  const dx = piece.x2 - piece.x1;
  const dz = piece.z2 - piece.z1;
  const length2 = dx * dx + dz * dz;
  const t = length2 > 0 ? Math.min(1, Math.max(0, ((px - piece.x1) * dx + (pz - piece.z1) * dz) / length2)) : 0;
  return Math.hypot(px - (piece.x1 + dx * t), pz - (piece.z1 + dz * t));
}

/** The nearest trunk to a piece, searching the chunks around it (Infinity when none is within `reach`). */
export function nearestTrunk(layout: GroveLayout, piece: WallPiece, reach: number): number {
  const { chunkOrigin, chunkSize, chunkGrid, chunkOffsets, chunkTreeIds, positions } = layout;
  const cell = (v: number): number => Math.min(chunkGrid - 1, Math.max(0, Math.floor((v - chunkOrigin) / chunkSize)));
  const x0 = cell(Math.min(piece.x1, piece.x2) - reach);
  const x1 = cell(Math.max(piece.x1, piece.x2) + reach);
  const z0 = cell(Math.min(piece.z1, piece.z2) - reach);
  const z1 = cell(Math.max(piece.z1, piece.z2) + reach);
  let best = Infinity;
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      const chunk = cz * chunkGrid + cx;
      for (let k = chunkOffsets[chunk] ?? 0, end = chunkOffsets[chunk + 1] ?? 0; k < end; k++) {
        const id = chunkTreeIds[k] ?? 0;
        const d = pointSegmentDistance(positions[id * 2] ?? 0, positions[id * 2 + 1] ?? 0, piece);
        if (d < best) best = d;
      }
    }
  }
  return best;
}

/** Whether an angle is within `margin` radians of a compass axis (the gates and the outposts' spokes). */
function nearAxis(angle: number, margin: number): boolean {
  const quarter = Math.PI / 2;
  const off = Math.abs(((angle % quarter) + quarter) % quarter);
  return off < margin || quarter - off < margin;
}

/** The Z1 field walls: short radial walls in from the Z2 wall, between the trees, away from the gates and the well. */
export function fieldWalls(layout: GroveLayout): WallPiece[] {
  const outer = layout.rings[FIELD_WALL_ZONE + 1]?.wall ?? null;
  if (outer === null || layout.zoneCount <= FIELD_WALL_ZONE + 1) return [];
  const well = layout.landmarks.find((l) => l.kind === 'well');
  const candidates: WallPiece[] = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    if (nearAxis(a, 0.2)) continue;
    const r2 = outer - 0.4;
    const r1 = r2 - FIELD_WALL_LENGTH_M;
    const piece = { x1: Math.cos(a) * r1, z1: Math.sin(a) * r1, x2: Math.cos(a) * r2, z2: Math.sin(a) * r2 };
    if (well && pointSegmentDistance(well.x, well.z, piece) < well.clearanceM + 1) continue;
    if (nearestTrunk(layout, piece, FIELD_WALL_CLEARANCE_M) < FIELD_WALL_CLEARANCE_M) continue;
    candidates.push(piece);
  }
  // Spread the walls out evenly over the candidates.
  if (candidates.length <= FIELD_WALLS) return candidates;
  return Array.from(
    { length: FIELD_WALLS },
    (_, k) => candidates[Math.floor((k * candidates.length) / FIELD_WALLS)],
  ).filter((p): p is WallPiece => p !== undefined);
}

/** The radii of the Z4 terrace arcs (empty when the layout has no Z4). */
export function terraceRadii(layout: GroveLayout): number[] {
  const ring = layout.rings[TERRACE_ZONE];
  if (!ring || layout.zoneCount <= TERRACE_ZONE || ring.outer <= ring.inner) return [];
  const radii: number[] = [];
  for (let r = ring.inner + TERRACE_STEP_M / 2; r < ring.outer - 8; r += TERRACE_STEP_M) radii.push(r);
  return radii;
}

/** One terrace piece: its middle, its rotation (along the arc) and length. */
export interface TerracePiece {
  readonly x: number;
  readonly z: number;
  /** Angle round the base of the piece's middle (the piece runs along the tangent). */
  readonly angle: number;
  readonly length: number;
}

/** The terrace index: the pieces near a point, computed once per arc slot and cached. */
export interface TerraceIndex {
  /** Visits every terrace piece within `radius` of (`x`, `z`). */
  readonly forPiecesNear: (x: number, z: number, radius: number, visit: (piece: TerracePiece) => void) => void;
  /** Pieces worked out so far (cached). */
  readonly cached: () => number;
}

/** Creates the terrace index on the layout (lazy: arcs are worked out the first time they come near). */
export function createTerraceIndex(layout: GroveLayout): TerraceIndex {
  const radii = terraceRadii(layout);
  const pitch = TERRACE_PIECE_M + TERRACE_GAP_M;
  const outposts = layout.outposts.filter((o) => o.zone === TERRACE_ZONE);
  /** Per arc, per slot: the piece or `null` (blocked). */
  const cache = radii.map(() => new Map<number, TerracePiece | null>());
  let count = 0;

  const pieceAt = (arc: number, slot: number): TerracePiece | null => {
    const slots = cache[arc];
    const r = radii[arc];
    if (!slots || r === undefined) return null;
    const known = slots.get(slot);
    if (known !== undefined) return known;
    const steps = Math.floor((2 * Math.PI * r) / pitch);
    const angle = ((slot + 0.5) / steps) * Math.PI * 2;
    const half = TERRACE_PIECE_M / (2 * r);
    const piece: WallPiece = {
      x1: Math.cos(angle - half) * r,
      z1: Math.sin(angle - half) * r,
      x2: Math.cos(angle + half) * r,
      z2: Math.sin(angle + half) * r,
    };
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const blocked =
      outposts.some((o) => Math.hypot(o.x - x, o.z - z) < TERRACE_OUTPOST_CLEARANCE_M) ||
      nearestTrunk(layout, piece, TERRACE_CLEARANCE_M) < TERRACE_CLEARANCE_M;
    const result = blocked ? null : { x, z, angle, length: TERRACE_PIECE_M };
    slots.set(slot, result);
    if (result) count++;
    return result;
  };

  return {
    forPiecesNear: (x, z, radius, visit) => {
      const d = Math.hypot(x, z);
      const toward = Math.atan2(z, x);
      radii.forEach((r, arc) => {
        if (Math.abs(r - d) > radius) return;
        // The angular half-width of the circle of `radius` round the point, seen from the base.
        let half = Math.PI;
        if (d > 1e-6) {
          const cos = (r * r + d * d - radius * radius) / (2 * r * d);
          half = cos <= -1 ? Math.PI : cos >= 1 ? 0 : Math.acos(cos);
        }
        const steps = Math.floor((2 * Math.PI * r) / pitch);
        const first = Math.floor(((toward - half) / (Math.PI * 2)) * steps);
        const last = Math.ceil(((toward + half) / (Math.PI * 2)) * steps);
        for (let s = first; s <= Math.min(last, first + steps - 1); s++) {
          const slot = ((s % steps) + steps) % steps;
          const piece = pieceAt(arc, slot);
          if (piece && Math.hypot(piece.x - x, piece.z - z) <= radius) visit(piece);
        }
      });
    },
    cached: () => count,
  };
}

/** Footprint of the Z2 chapel (width across its door, length), metres. */
export const CHAPEL_FOOTPRINT = { width: 5.2, length: 8.6 } as const;

/** The well's stone ring (radius, metres): its movement collider and its aim blocker. */
const WELL_RADIUS_M = 0.95;

/**
 * How tall the landmarks stand above the ground for the aim (metres): the chapel to its roof ridge (the narrow bell
 * gable above is left out), the well to the top of its little roof.
 */
const CHAPEL_AIM_TOP_M = 5.6;
const WELL_AIM_TOP_M = 2.6;

/** How far below the ground at a landmark's centre its aim blocker starts, for landmarks on a slope (metres). */
const AIM_SINK_M = 0.5;

/** The collider of a landmark's footprint. */
function landmarkCollider(landmark: Landmark): Collider {
  return landmark.kind === 'well'
    ? circleCollider(landmark.x, landmark.z, WELL_RADIUS_M)
    : boxCollider(landmark.x, landmark.z, CHAPEL_FOOTPRINT.width, CHAPEL_FOOTPRINT.length, landmarkYaw(landmark));
}

/**
 * The aim blockers of the scenery (`world/spatial.ts`): the chapel and the well stop the aim ray, so no tree is
 * harvested through them. The low field and terrace walls do not block the aim.
 */
export function sceneryOccluders(layout: GroveLayout, heightAt: (x: number, z: number) => number): Blocker[] {
  return layout.landmarks.map((landmark) => {
    const ground = heightAt(landmark.x, landmark.z);
    const top = landmark.kind === 'well' ? WELL_AIM_TOP_M : CHAPEL_AIM_TOP_M;
    return { collider: landmarkCollider(landmark), bottom: ground - AIM_SINK_M, top: ground + top };
  });
}

/** Rotation that turns a landmark's front (local +Z) towards the base. */
export function landmarkYaw(landmark: Landmark): number {
  return Math.atan2(-landmark.x, -landmark.z);
}

/** The colliders of the scenery: the well, the chapel and the Z1 field walls. */
export function sceneryColliders(layout: GroveLayout, walls: readonly WallPiece[]): Collider[] {
  const colliders: Collider[] = [];
  for (const landmark of layout.landmarks) colliders.push(landmarkCollider(landmark));
  for (const wall of walls) {
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
    const angle = Math.atan2(wall.x2 - wall.x1, wall.z2 - wall.z1);
    colliders.push(boxCollider((wall.x1 + wall.x2) / 2, (wall.z1 + wall.z2) / 2, 0.6, length, angle));
  }
  return colliders;
}
