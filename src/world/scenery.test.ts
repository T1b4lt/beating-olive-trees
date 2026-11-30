import { describe, expect, it } from 'vitest';
import { containsPoint } from '../core/collision.ts';
import { buildLayout, treeX, treeZ, type LayoutZone } from './layout.ts';
import { clearDistance } from './spatial.ts';
import {
  createTerraceIndex,
  fieldWalls,
  landmarkYaw,
  nearestTrunk,
  pointSegmentDistance,
  sceneryColliders,
  sceneryOccluders,
  terraceRadii,
  TERRACE_STEP_M,
  type TerracePiece,
} from './scenery.ts';

/** A grove with Z1–Z4 like the real one, but a smaller Z3 and Z4 so the test stays quick. */
const ZONES: readonly LayoutZone[] = [
  { trees: 1, spacingM: null },
  { trees: 20, spacingM: 7 },
  { trees: 400, spacingM: 7 },
  { trees: 2_000, spacingM: 7 },
  { trees: 6_000, spacingM: 7 },
];
const layout = buildLayout({ seed: 3, zones: ZONES });

describe('pointSegmentDistance', () => {
  it('measures to the nearest point of the segment', () => {
    const piece = { x1: 0, z1: 0, x2: 10, z2: 0 };
    expect(pointSegmentDistance(5, 3, piece)).toBeCloseTo(3);
    expect(pointSegmentDistance(-4, 3, piece)).toBeCloseTo(5);
    expect(pointSegmentDistance(13, -4, piece)).toBeCloseTo(5);
  });
});

describe('Z1 field walls', () => {
  const walls = fieldWalls(layout);

  it('stand in Z1 against the Z2 wall, clear of every trunk, away from the gates', () => {
    expect(walls.length).toBeGreaterThan(3);
    const outer = layout.rings[2]?.wall ?? 0;
    for (const wall of walls) {
      expect(Math.hypot(wall.x2, wall.z2)).toBeCloseTo(outer - 0.4, 1);
      expect(Math.hypot(wall.x1, wall.z1)).toBeGreaterThan(layout.rings[1]?.wall ?? 0);
      expect(nearestTrunk(layout, wall, 5)).toBeGreaterThanOrEqual(1.1);
      const a = Math.atan2(wall.z2, wall.x2);
      expect(Math.abs(Math.sin(2 * a))).toBeGreaterThan(0.3); // not on an axis (the gates)
    }
  });
});

describe('Z4 terraces', () => {
  const index = createTerraceIndex(layout);
  const ring = layout.rings[4];

  it('run in arcs inside Z4, every terrace step', () => {
    const radii = terraceRadii(layout);
    expect(radii.length).toBeGreaterThan(1);
    expect(radii[1]! - radii[0]!).toBeCloseTo(TERRACE_STEP_M);
    for (const r of radii) {
      expect(r).toBeGreaterThan(ring?.inner ?? Infinity);
      expect(r).toBeLessThan(ring?.outer ?? -Infinity);
    }
  });

  it('only gives pieces near the point, clear of trunks and outposts, and caches them', () => {
    const r = terraceRadii(layout)[0] ?? 0;
    const pieces: TerracePiece[] = [];
    index.forPiecesNear(r, 0, 60, (p) => pieces.push(p));
    expect(pieces.length).toBeGreaterThan(5);
    for (const p of pieces) {
      expect(Math.hypot(p.x - r, p.z)).toBeLessThanOrEqual(60);
      for (let id = 0; id < layout.treeCount; id += 1) {
        const d = Math.hypot(treeX(layout, id) - p.x, treeZ(layout, id) - p.z);
        expect(d).toBeGreaterThan(1.2);
      }
      for (const o of layout.outposts) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThan(8);
    }
    const cached = index.cached();
    index.forPiecesNear(r, 0, 60, () => undefined);
    expect(index.cached()).toBe(cached);
  });

  it('gives nothing far from the terraces, and nothing without a Z4', () => {
    const none: TerracePiece[] = [];
    index.forPiecesNear(0, 0, 50, (p) => none.push(p));
    expect(none).toEqual([]);
    const small = buildLayout({ seed: 3, zones: ZONES.slice(0, 3) });
    expect(terraceRadii(small)).toEqual([]);
    expect(fieldWalls(buildLayout({ seed: 3, zones: ZONES.slice(0, 2) }))).toEqual([]);
  });
});

describe('sceneryColliders', () => {
  it('blocks the well, the chapel and the field walls', () => {
    const walls = fieldWalls(layout);
    const colliders = sceneryColliders(layout, walls);
    expect(colliders).toHaveLength(layout.landmarks.length + walls.length);
    for (const landmark of layout.landmarks) {
      expect(colliders.some((c) => containsPoint(c, { x: landmark.x, z: landmark.z }))).toBe(true);
      // The chapel faces the base.
      const yaw = landmarkYaw(landmark);
      expect(Math.sin(yaw) * landmark.x + Math.cos(yaw) * landmark.z).toBeLessThan(0);
    }
    const wall = walls[0];
    if (wall) {
      const mid = { x: (wall.x1 + wall.x2) / 2, z: (wall.z1 + wall.z2) / 2 };
      expect(colliders.some((c) => containsPoint(c, mid))).toBe(true);
    }
  });
});

describe('sceneryOccluders', () => {
  it('stops the aim at the chapel and the well, and not at the low field walls', () => {
    const ground = 2;
    const blockers = sceneryOccluders(layout, () => ground);
    expect(blockers).toHaveLength(layout.landmarks.length);
    expect(layout.landmarks.map((l) => l.kind).sort()).toEqual(['chapel', 'well']);
    for (const landmark of layout.landmarks) {
      // A ray at eye height from 10 m outside the landmark, aimed through its centre, stops at its wall.
      const out = Math.hypot(landmark.x, landmark.z);
      const ux = landmark.x / out;
      const uz = landmark.z / out;
      const origin = { x: landmark.x + ux * 10, y: ground + 1.6, z: landmark.z + uz * 10 };
      const dir = { x: -ux, y: 0, z: -uz };
      expect(clearDistance(origin, dir, 30, { blockers })).toBeLessThan(10);
      // Over the top it is clear.
      expect(clearDistance({ ...origin, y: ground + 9 }, dir, 30, { blockers })).toBe(30);
    }
    // The field walls are colliders but not aim blockers.
    const wall = fieldWalls(layout)[0];
    if (wall) {
      const mid = { x: (wall.x1 + wall.x2) / 2, z: (wall.z1 + wall.z2) / 2 };
      expect(blockers.some((b) => containsPoint(b.collider, mid))).toBe(false);
    }
  });
});
