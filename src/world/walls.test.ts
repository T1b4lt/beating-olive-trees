import { describe, expect, it } from 'vitest';
import { pushOutOfCollider, resolveCollisions } from '../core/collision.ts';
import { buildLayout } from './layout.ts';
import {
  closedGateNear,
  forSegmentsNear,
  gates,
  GATE_WIDTH_M,
  segmentCount,
  visibleHalfAngle,
  wallCollidersNear,
  wallRings,
  WALL_SEGMENT_M,
  type WallSegment,
} from './walls.ts';

const layout = buildLayout({
  seed: 2,
  zones: [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
    { trees: 400, spacingM: 7 },
    { trees: 900, spacingM: 10 },
  ],
});
const walls = wallRings(layout);

/** All segments of a ring. */
const all = (index: number): WallSegment[] => {
  const ring = walls[index];
  const out: WallSegment[] = [];
  if (ring) forSegmentsNear(ring, 0, Math.PI, (s) => out.push(s));
  return out;
};

describe('wallRings and gates', () => {
  it('puts a gated wall inside every zone from Z1 and a closed one at the edge', () => {
    expect(walls.map((w) => w.zone)).toEqual([1, 2, 3, null]);
    expect(walls.map((w) => w.gated)).toEqual([true, true, true, false]);
    expect(walls[0]?.radius).toBe(30);
    expect(walls[3]?.radius).toBe(layout.outerWall);
    expect(gates(layout)).toHaveLength(12);
  });

  it('splits each wall into segments of about the target length, leaving the gate openings', () => {
    walls.forEach((ring, i) => {
      const segments = all(i);
      expect(segments).toHaveLength(segmentCount(ring));
      for (const s of segments) {
        expect(s.length).toBeGreaterThan(WALL_SEGMENT_M * 0.6);
        expect(s.length).toBeLessThan(WALL_SEGMENT_M * 1.5);
      }
      const covered = segments.reduce((sum, s) => sum + s.length, 0);
      const opening = ring.gated ? 4 * GATE_WIDTH_M : 0;
      expect(covered).toBeGreaterThan(2 * Math.PI * ring.radius - opening - 1);
      expect(covered).toBeLessThan(2 * Math.PI * ring.radius - opening + 0.5);
      // No segment sits in a gate opening.
      if (ring.gated) {
        for (const s of segments) {
          for (const g of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
            const d = Math.abs(Math.atan2(Math.sin(s.angle - g), Math.cos(s.angle - g))) * ring.radius;
            expect(d).toBeGreaterThan(GATE_WIDTH_M / 2);
          }
        }
      }
    });
  });

  it('visits exactly the segments within an angular window, across the ±π seam', () => {
    const ring = walls[2];
    if (!ring) throw new Error('missing ring');
    for (const centre of [0, 1, Math.PI - 0.01, -Math.PI + 0.02, 4]) {
      const got: number[] = [];
      forSegmentsNear(ring, centre, 0.3, (s) => got.push(s.angle));
      const expected = all(2)
        .map((s) => s.angle)
        .filter((a) => Math.abs(Math.atan2(Math.sin(a - centre), Math.cos(a - centre))) <= 0.3 + 1e-9);
      expect(got.sort()).toEqual(expected.sort());
    }
  });

  it('computes the visible window of a ring from a point', () => {
    expect(visibleHalfAngle(0, 30, 50)).toBe(Math.PI);
    expect(visibleHalfAngle(0, 30, 10)).toBe(0);
    expect(visibleHalfAngle(100, 30, 500)).toBe(Math.PI);
    expect(visibleHalfAngle(1_000, 30, 500)).toBe(0);
    const half = visibleHalfAngle(100, 100, 50);
    expect(2 * 100 * Math.sin(half / 2)).toBeCloseTo(50);
  });
});

describe('wall colliders', () => {
  const ring = walls[1];
  if (!ring) throw new Error('missing ring');
  const open = () => true;
  const closed = () => false;

  it('stops the player at the wall but lets it through an open gate', () => {
    // Walking outward at 30° hits the wall.
    const a = Math.PI / 6;
    const point = { x: Math.cos(a) * ring.radius, z: Math.sin(a) * ring.radius };
    const colliders = wallCollidersNear(walls, point.x, point.z, 3, open);
    expect(colliders.length).toBeGreaterThan(0);
    expect(colliders.some((c) => pushOutOfCollider(point, 0.4, c) !== null)).toBe(true);
    // The south gate (+Z) is open: standing in it overlaps nothing.
    const gate = { x: 0, z: ring.radius };
    const atGate = wallCollidersNear(walls, gate.x, gate.z, 3, open);
    expect(resolveCollisions(gate, 0.4, atGate)).toEqual(gate);
    // Closed, the gate pushes back.
    const shut = wallCollidersNear(walls, gate.x, gate.z, 3, closed);
    expect(shut.some((c) => pushOutOfCollider(gate, 0.4, c) !== null)).toBe(true);
  });

  it('returns nothing away from the walls', () => {
    const mid = ((walls[1]?.radius ?? 0) + (walls[2]?.radius ?? 0)) / 2;
    expect(wallCollidersNear(walls, mid, 0, 3, open)).toEqual([]);
  });

  it('finds the closed gate next to the player', () => {
    expect(closedGateNear(layout, 0, ring.radius - 2, 4, closed)?.zone).toBe(2);
    expect(closedGateNear(layout, 0, ring.radius - 2, 4, open)).toBeNull();
    expect(closedGateNear(layout, 0, ring.radius - 20, 4, closed)).toBeNull();
  });
});
