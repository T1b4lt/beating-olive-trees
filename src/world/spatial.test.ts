import { describe, expect, it } from 'vitest';
import { boxCollider, circleCollider } from '../core/collision.ts';
import {
  CANOPY_STRETCH,
  canopyVolume,
  clearDistance,
  createGroveIndex,
  insideCone,
  MIN_TRUNK_AIM_RADIUS_M,
  rayBlockerDistance,
  rayCanopyDistance,
  rayCylinderDistance,
  rayEllipsoidDistance,
  raycastTrees,
  rayTerrainDistance,
  rayTreeDistance,
  trunkVolume,
  type Blocker,
  type TreeBounds,
  type VerticalCylinder,
} from './spatial.ts';
import { buildLayout, treeX, treeZ } from './layout.ts';

const CYLINDER: VerticalCylinder = { x: 0, z: 0, baseY: 0, height: 4, radius: 2 };

/** A tree at the origin: canopy from 1.5 m to 4 m, 2 m wide, on a 0.3 m trunk. */
const TREE: TreeBounds = {
  id: 7,
  x: 0,
  z: 0,
  baseY: 0,
  height: 4,
  canopyRadius: 2,
  canopyBottom: 1.5,
  trunkRadius: 0.3,
};

/** The eye of a player standing on flat ground. */
const EYE_Y = 1.7;

/** A normalised direction. */
function dir(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

/** The normalised direction from `from` to `to`. */
function towards(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) {
  return dir(to.x - from.x, to.y - from.y, to.z - from.z);
}

describe('rayCylinderDistance', () => {
  it('hits the side of the cylinder', () => {
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, -1), CYLINDER, 10)).toBeCloseTo(3);
  });

  it('respects the maximum distance', () => {
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, -1), CYLINDER, 2.9)).toBeNull();
  });

  it('misses beside, above and behind', () => {
    expect(rayCylinderDistance({ x: 3, y: 1.7, z: 5 }, dir(0, 0, -1), CYLINDER, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 5, z: 5 }, dir(0, 0, -1), CYLINDER, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, 1), CYLINDER, 10)).toBeNull();
  });

  it('hits the top cap when looking down', () => {
    expect(rayCylinderDistance({ x: 0, y: 6, z: 0 }, dir(0, -1, 0), CYLINDER, 10)).toBeCloseTo(2);
    expect(rayCylinderDistance({ x: 3, y: 6, z: 0 }, dir(0, -1, 0), CYLINDER, 10)).toBeNull();
  });

  it('hits at 0 from inside', () => {
    expect(rayCylinderDistance({ x: 0.5, y: 1.7, z: 0 }, dir(1, 0.2, 0), CYLINDER, 10)).toBe(0);
  });

  it('handles horizontal rays at the slab edges', () => {
    expect(rayCylinderDistance({ x: 0, y: -1, z: 5 }, dir(0, 0, -1), CYLINDER, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 3.9, z: 5 }, dir(0, 0, -1), CYLINDER, 10)).toBeCloseTo(3);
  });

  it('enters through the top when looking down at an angle', () => {
    const d = rayCylinderDistance({ x: 0, y: 5, z: 3 }, dir(0, -1, -1), CYLINDER, 10);
    expect(d).not.toBeNull();
    expect(d ?? 0).toBeCloseTo(Math.SQRT2, 5);
  });
});

describe('rayEllipsoidDistance', () => {
  const ellipsoid = { x: 0, y: 3, z: 0, radius: 2, halfHeight: 1 };

  it('hits the side, the top and from inside', () => {
    expect(rayEllipsoidDistance({ x: 0, y: 3, z: 5 }, dir(0, 0, -1), ellipsoid, 10)).toBeCloseTo(3);
    expect(rayEllipsoidDistance({ x: 0, y: 6, z: 0 }, dir(0, -1, 0), ellipsoid, 10)).toBeCloseTo(2);
    expect(rayEllipsoidDistance({ x: 0.5, y: 3, z: 0 }, dir(1, 0, 0), ellipsoid, 10)).toBe(0);
  });

  it('misses above, below, behind and beyond the reach', () => {
    expect(rayEllipsoidDistance({ x: 0, y: 4.2, z: 5 }, dir(0, 0, -1), ellipsoid, 10)).toBeNull();
    expect(rayEllipsoidDistance({ x: 0, y: 1.8, z: 5 }, dir(0, 0, -1), ellipsoid, 10)).toBeNull();
    expect(rayEllipsoidDistance({ x: 0, y: 3, z: 5 }, dir(0, 0, 1), ellipsoid, 10)).toBeNull();
    expect(rayEllipsoidDistance({ x: 0, y: 3, z: 5 }, dir(0, 0, -1), ellipsoid, 2.5)).toBeNull();
  });

  it('ignores flat ellipsoids', () => {
    expect(rayEllipsoidDistance({ x: 0, y: 3, z: 5 }, dir(0, 0, -1), { ...ellipsoid, halfHeight: 0 }, 10)).toBeNull();
  });
});

describe('tree volumes', () => {
  it('spans the canopy from its lowest leaves to the top', () => {
    const canopy = canopyVolume(TREE);
    expect(canopy).toMatchObject({ bottom: 1.5, top: 4 });
    expect(canopy.ellipsoid).toEqual({ x: 0, y: 2.75, z: 0, radius: 2, halfHeight: 1.25 * CANOPY_STRETCH });
    expect(canopyVolume({ ...TREE, baseY: 10 })).toMatchObject({ bottom: 11.5, top: 14 });
  });

  it('is cut flat at the lowest leaves, still most of the canopy wide there', () => {
    const canopy = canopyVolume(TREE);
    // Just above the bottom, about three quarters of the canopy radius.
    expect(rayCanopyDistance({ x: 0, y: 1.55, z: 5 }, dir(0, 0, -1), canopy, 10)).toBeCloseTo(5 - 1.49, 1);
    // Just below it, nothing.
    expect(rayCanopyDistance({ x: 0, y: 1.45, z: 5 }, dir(0, 0, -1), canopy, 10)).toBeNull();
    // From below, a ray going up enters through the flat bottom.
    expect(rayCanopyDistance({ x: 0.5, y: 0.5, z: 0 }, dir(0, 1, 0), canopy, 10)).toBeCloseTo(1);
  });

  it('gives thin trunks a minimum aim radius', () => {
    expect(trunkVolume(TREE).radius).toBe(MIN_TRUNK_AIM_RADIUS_M);
    expect(trunkVolume({ ...TREE, trunkRadius: 0.5 }).radius).toBe(0.5);
  });
});

describe('rayTreeDistance', () => {
  it('hits the canopy and the trunk', () => {
    expect(rayTreeDistance({ x: 0, y: 2.75, z: 6 }, dir(0, 0, -1), TREE, 10)).toBeCloseTo(4);
    expect(rayTreeDistance({ x: 0, y: 0.5, z: 6 }, dir(0, 0, -1), TREE, 10)).toBeCloseTo(6 - MIN_TRUNK_AIM_RADIUS_M);
  });

  it('misses when looking at the ground near the trunk', () => {
    const eye = { x: 0, y: EYE_Y, z: 5 };
    expect(rayTreeDistance(eye, towards(eye, { x: 1.2, y: 0, z: 0 }), TREE, 10)).toBeNull();
    // Even standing under the edge of a canopy that starts above the head, and looking down beside the trunk.
    const high: TreeBounds = { ...TREE, canopyBottom: 2 };
    const under = { x: 0, y: EYE_Y, z: 1.5 };
    expect(rayTreeDistance(under, towards(under, { x: 0, y: 0, z: 0.8 }), high, 10)).toBeNull();
    // Looking up from there hits the canopy.
    expect(rayTreeDistance(under, dir(0, 1, -0.2), high, 10)).not.toBeNull();
    // The old full-height bounding cylinder would have counted both as hits.
    expect(rayCylinderDistance(eye, towards(eye, { x: 1.2, y: 0, z: 0 }), { ...TREE, radius: 2 }, 10)).not.toBeNull();
  });
});

describe('rayBlockerDistance', () => {
  const wall: Blocker = { collider: boxCollider(0, 5, 4, 0.4), bottom: 0, top: 3 };

  it('hits a wall in front and misses over or beside it', () => {
    expect(rayBlockerDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, -1), wall, 10)).toBeCloseTo(2.8);
    expect(rayBlockerDistance({ x: 0, y: 3.5, z: 8 }, dir(0, 0, -1), wall, 10)).toBeNull();
    expect(rayBlockerDistance({ x: 3, y: EYE_Y, z: 8 }, dir(0, 0, -1), wall, 10)).toBeNull();
    expect(rayBlockerDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, 1), wall, 10)).toBeNull();
  });

  it('handles rotated boxes and circles', () => {
    const rotated: Blocker = { ...wall, collider: boxCollider(0, 5, 4, 0.4, Math.PI / 2) };
    expect(rayBlockerDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, -1), rotated, 10)).toBeCloseTo(1);
    const silo: Blocker = { collider: circleCollider(0, 5, 1), bottom: 0, top: 6 };
    expect(rayBlockerDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, -1), silo, 10)).toBeCloseTo(2);
  });
});

describe('rayTerrainDistance', () => {
  it('stops at a hill and passes over flat ground', () => {
    const hill = (_x: number, z: number) => (Math.abs(z - 4) < 1 ? 3 : 0);
    const d = rayTerrainDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, -1), hill, 10);
    expect(d ?? 0).toBeCloseTo(3, 1);
    expect(rayTerrainDistance({ x: 0, y: EYE_Y, z: 8 }, dir(0, 0, -1), () => 0, 10)).toBeNull();
  });

  it('finds the ground when looking down', () => {
    const d = rayTerrainDistance({ x: 0, y: 2, z: 0 }, dir(0, -1, 1), () => 0, 10);
    expect(d ?? 0).toBeCloseTo(2 * Math.SQRT2, 1);
    expect(rayTerrainDistance({ x: 0, y: -1, z: 0 }, dir(0, 0, 1), () => 0, 10)).toBe(0);
  });
});

describe('clearDistance', () => {
  it('is the reach when nothing is in the way, else the nearest obstacle', () => {
    const eye = { x: 0, y: EYE_Y, z: 8 };
    expect(clearDistance(eye, dir(0, 0, -1), 10)).toBe(10);
    const blockers: Blocker[] = [
      { collider: boxCollider(0, 2, 4, 0.4), bottom: 0, top: 3 },
      { collider: boxCollider(0, 5, 4, 0.4), bottom: 0, top: 3 },
    ];
    expect(clearDistance(eye, dir(0, 0, -1), 10, { blockers })).toBeCloseTo(2.8);
  });
});

describe('raycastTrees', () => {
  const eye = { x: 0, y: EYE_Y, z: 8 };
  const ahead = dir(0, 0, -1);

  it('returns the nearest tree on the ray', () => {
    const near: TreeBounds = { ...TREE, id: 1, z: -4 };
    const far: TreeBounds = { ...TREE, id: 2, z: -12 };
    const origin = { x: 0, y: 2.75, z: 0 };
    expect(raycastTrees([far, near], origin, dir(0, 0, -1), 20)).toEqual({ id: 1, distance: 2 });
    expect(raycastTrees([far, near], origin, dir(0, 0, 1), 20)).toBeNull();
  });

  it('hits a tree in a clear line of sight', () => {
    const hit = raycastTrees([TREE], eye, ahead, 10, { blockers: [], heightAt: () => 0 });
    expect(hit?.id).toBe(7);
    expect(hit?.distance ?? 0).toBeGreaterThan(6);
    expect(hit?.distance ?? 0).toBeLessThan(7);
  });

  it('does not see through a wall between the player and the tree', () => {
    const wall: Blocker = { collider: boxCollider(0, 4, 4, 0.4), bottom: 0, top: 3 };
    expect(raycastTrees([TREE], eye, ahead, 10, { blockers: [wall] })).toBeNull();
    // A low wall does not block the view over it.
    expect(raycastTrees([TREE], eye, ahead, 10, { blockers: [{ ...wall, top: 1 }] })?.id).toBe(7);
    // A wall behind the tree does not matter.
    const behind: Blocker = { ...wall, collider: boxCollider(0, -4, 4, 0.4) };
    expect(raycastTrees([TREE], eye, ahead, 10, { blockers: [behind] })?.id).toBe(7);
  });

  it('does not see through a hill', () => {
    const hill = (_x: number, z: number) => (Math.abs(z - 4) < 0.5 ? 3 : 0);
    expect(raycastTrees([TREE], eye, ahead, 10, { heightAt: hill })).toBeNull();
  });

  it('misses when looking at the ground near the trunk', () => {
    expect(raycastTrees([TREE], eye, towards(eye, { x: 1, y: 0, z: 1 }), 10, { heightAt: () => 0 })).toBeNull();
  });
});

describe('insideCone', () => {
  /** Reference: the angle between the axis (+x) and the point (`x`, `z`), compared with `half`. */
  const reference = (x: number, z: number, half: number): boolean => Math.atan2(Math.abs(z), x) <= half + 1e-12;

  it('matches the angle test for narrow and wide cones, in front and behind', () => {
    for (const half of [0, Math.PI / 8, Math.PI / 2 - 0.01, Math.PI / 2 + 0.01, 0.75 * Math.PI, Math.PI - 0.01]) {
      for (let a = -Math.PI; a < Math.PI; a += Math.PI / 37) {
        for (const r of [1e-4, 1, 900]) {
          const x = Math.cos(a) * r;
          const z = Math.sin(a) * r;
          expect(insideCone(x, x * x + z * z, Math.cos(half))).toBe(reference(x, z, half));
        }
      }
    }
  });

  it('rejects everything behind the apex up to a quarter turn, and nothing in front beyond it', () => {
    expect(insideCone(-1, 1, Math.cos(Math.PI / 2))).toBe(false);
    expect(insideCone(0.001, 1, Math.cos(0.75 * Math.PI))).toBe(true);
    expect(insideCone(-0.5, 1, Math.cos(0.75 * Math.PI))).toBe(true);
    expect(insideCone(-0.9, 1, Math.cos(0.75 * Math.PI))).toBe(false);
  });
});

describe('createGroveIndex', () => {
  const zones = [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
    { trees: 400, spacingM: 7 },
    { trees: 3_000, spacingM: 7 },
    { trees: 2_000, spacingM: 10 },
  ];
  const layout = buildLayout({ seed: 3, zones });
  const boundsOf = (id: number): TreeBounds => ({ ...TREE, id, x: treeX(layout, id), z: treeZ(layout, id) });
  const live = new Set<number>(Array.from({ length: layout.treeCount }, (_, id) => id));
  const index = createGroveIndex({
    layout,
    boundsOf,
    maxCanopyRadius: TREE.canopyRadius,
    olives: { hasOlives: (id) => live.has(id) },
  });

  /** Brute-force reference for the area queries. */
  const brute = (accept: (x: number, z: number, id: number) => boolean): number[] => {
    const ids: number[] = [];
    for (let id = 0; id < layout.treeCount; id++) if (accept(treeX(layout, id), treeZ(layout, id), id)) ids.push(id);
    return ids;
  };
  const sorted = (ids: Uint32Array): number[] => Array.from(ids).sort((a, b) => a - b);

  it('finds exactly the trees in a radius', () => {
    for (const [x, z, r] of [
      [0, 0, 50],
      [120, -40, 75],
      [-300, 200, 260],
      [0, 0, 5_000],
      [9_999, 9_999, 10],
    ] as const) {
      expect(sorted(index.treesInRadius(x, z, r))).toEqual(brute((tx, tz) => Math.hypot(tx - x, tz - z) <= r));
    }
  });

  it('filters trees without olives', () => {
    for (let id = 0; id < layout.treeCount; id += 3) live.delete(id);
    expect(sorted(index.treesInRadius(50, 50, 120, { withOlives: true }))).toEqual(
      brute((tx, tz, id) => Math.hypot(tx - 50, tz - 50) <= 120 && live.has(id)),
    );
    for (let id = 0; id < layout.treeCount; id++) live.add(id);
  });

  it('skips chunks the store reports as empty', () => {
    const empty = createGroveIndex({
      layout,
      boundsOf,
      maxCanopyRadius: 2,
      olives: { hasOlives: () => true, chunkLiveTrees: () => 0 },
    });
    expect(empty.treesInRadius(0, 0, 500, { withOlives: true })).toHaveLength(0);
    expect(empty.treesInRadius(0, 0, 500).length).toBeGreaterThan(0);
  });

  it('refuses a withOlives query on an index without an olive lookup', () => {
    const blind = createGroveIndex({ layout, boundsOf, maxCanopyRadius: 2 });
    expect(blind.treesInRadius(0, 0, 50).length).toBeGreaterThan(0);
    expect(() => blind.treesInRadius(0, 0, 50, { withOlives: true })).toThrow(/olives/);
    expect(() => blind.treesInCone({ x: 0, y: 1.7, z: 0 }, dir(0, 0, -1), 0.5, 50, { withOlives: true })).toThrow(
      /olives/,
    );
  });

  it('filters trees without olives in a cone, using whole-chunk counts', () => {
    for (let id = 0; id < layout.treeCount; id += 2) live.delete(id);
    const counted = createGroveIndex({
      layout,
      boundsOf,
      maxCanopyRadius: 2,
      olives: { hasOlives: (id) => live.has(id), chunkLiveTrees: () => 1 },
    });
    const origin = { x: 0, y: 1.7, z: 30 };
    const got = Array.from(counted.treesInCone(origin, dir(0, 0, -1), Math.PI / 4, 120, { withOlives: true }));
    expect(got.length).toBeGreaterThan(0);
    expect(got.every((id) => live.has(id))).toBe(true);
    for (let id = 0; id < layout.treeCount; id++) live.add(id);
  });

  it('finds exactly the trees in a cone on the ground plane', () => {
    const origin = { x: 10, y: 1.7, z: 40 };
    const half = Math.PI / 8;
    const got = sorted(index.treesInCone(origin, dir(0, -0.2, -1), half, 90));
    expect(got.length).toBeGreaterThan(10);
    expect(got).toEqual(
      brute((tx, tz) => {
        const dx = tx - origin.x;
        const dz = tz - origin.z;
        const d = Math.hypot(dx, dz);
        return d <= 90 && (d === 0 || Math.acos(Math.min(1, -dz / d)) <= half + 1e-9);
      }),
    );
    // A cone wider than a half-turn also takes the trees behind the origin within the half-angle.
    const wide = Math.PI * 0.75;
    const back = sorted(index.treesInCone(origin, dir(0, -0.2, -1), wide, 90));
    expect(back).toEqual(
      brute((tx, tz) => {
        const dx = tx - origin.x;
        const dz = tz - origin.z;
        const d = Math.hypot(dx, dz);
        return d <= 90 && (d === 0 || Math.acos(Math.max(-1, Math.min(1, -dz / d))) <= wide + 1e-9);
      }),
    );
    expect(back.some((id) => treeZ(layout, id) > origin.z + 10)).toBe(true);
    // Looking straight down covers every direction.
    expect(index.treesInCone(origin, dir(0, -1, 0), half, 30).length).toBe(index.treesInRadius(10, 40, 30).length);
  });

  it('returns the nearest trees, nearest first', () => {
    const near = Array.from(index.nearestTrees(0, 60, 25, 400));
    expect(near).toHaveLength(25);
    const d = near.map((id) => Math.hypot(treeX(layout, id), treeZ(layout, id) - 60));
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThanOrEqual(d[i - 1] ?? 0);
    const all = brute(() => true)
      .map((id) => Math.hypot(treeX(layout, id), treeZ(layout, id) - 60))
      .sort((a, b) => a - b);
    expect(d[24]).toBeCloseTo(all[24] ?? 0, 6);
  });

  it('raycasts like the brute-force list, and stops at blockers', () => {
    const trees = brute(() => true).map(boundsOf);
    for (let i = 0; i < 60; i++) {
      const id = 1 + i * 37;
      const t = boundsOf(id);
      const origin = { x: t.x + 4, y: EYE_Y, z: t.z + 3 };
      const d = towards(origin, { x: t.x, y: 2.5, z: t.z });
      expect(index.raycast(origin, d, 10)).toEqual(raycastTrees(trees, origin, d, 10));
    }
    const target = boundsOf(30);
    const origin = { x: target.x + 5, y: EYE_Y, z: target.z };
    const wall: Blocker = { collider: boxCollider(target.x + 3, target.z, 0.5, 4), bottom: 0, top: 3 };
    const blocked = createGroveIndex({ layout, boundsOf, maxCanopyRadius: 2, occlusion: { blockers: [wall] } });
    const aim = towards(origin, { x: target.x, y: 2.5, z: target.z });
    expect(index.raycast(origin, aim, 10)?.id).toBe(30);
    expect(blocked.raycast(origin, aim, 10)).toBeNull();
  });
});
