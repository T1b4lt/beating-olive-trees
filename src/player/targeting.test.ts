import { describe, expect, it } from 'vitest';
import type { Targeting } from '../config/tools.ts';
import { TOOLS } from '../config/tools.ts';
import type { Vec3 } from '../world/spatial.ts';
import {
  aimPoint,
  aimReach,
  AREA_RAY_MAX_M,
  CONE_HALF_ANGLE,
  createRadiusCache,
  groundDistance,
  nearestIds,
  resolveTargets,
  SELF_REACH_FALLBACK_M,
  type TargetQueries,
} from './targeting.ts';

/** A tiny grove: tree positions by id. */
const TREES: Record<number, { x: number; z: number }> = {
  1: { x: 0, z: -3 },
  2: { x: 1, z: -6 },
  3: { x: -2, z: -8 },
  4: { x: 0, z: -9.5 },
  5: { x: 0, z: 4 }, // behind
  6: { x: 0, z: -30 }, // too far
};

const EYE: Vec3 = { x: 0, y: 1.6, z: 0 };
const NORTH: Vec3 = { x: 0, y: 0, z: -1 };

/** Fake queries: a ray hits `rayHit` when it is within reach; the cone is computed by brute force. */
function queries(
  options: {
    rayHit?: number | null;
    owned?: (id: number) => boolean;
    heightAt?: (x: number, z: number) => number;
  } = {},
): TargetQueries & {
  calls: { ray: number[]; cone: number[]; radius: [number, number, number][] };
} {
  const calls = { ray: [] as number[], cone: [] as number[], radius: [] as [number, number, number][] };
  return {
    calls,
    raycast: (origin, _dir, maxDistance) => {
      calls.ray.push(maxDistance);
      const id = options.rayHit ?? null;
      if (id === null) return null;
      const p = TREES[id];
      const distance = p ? Math.hypot(p.x - origin.x, p.z - origin.z) : Infinity;
      return distance <= maxDistance ? { id, distance } : null;
    },
    treesInCone: (origin, dir, halfAngle, range) => {
      calls.cone.push(range);
      const flat = Math.hypot(dir.x, dir.z);
      return Object.entries(TREES)
        .filter(([, p]) => {
          const dx = p.x - origin.x;
          const dz = p.z - origin.z;
          const d = Math.hypot(dx, dz);
          if (d > range) return false;
          return (dx * dir.x + dz * dir.z) / (flat * d) >= Math.cos(halfAngle);
        })
        .map(([id]) => Number(id));
    },
    positionOf: (id) => TREES[id] ?? { x: NaN, z: NaN },
    harvestable: options.owned ?? (() => true),
    treesInRadius: (x, z, radius) => {
      calls.radius.push([x, z, radius]);
      return Object.entries(TREES)
        .filter(([, p]) => Math.hypot(p.x - x, p.z - z) <= radius)
        .map(([id]) => Number(id));
    },
    heightAt: options.heightAt ?? (() => 0),
  };
}

describe('nearestIds', () => {
  it('returns the nearest ids first, at most `count`', () => {
    const ids = [4, 2, 6, 1, 3];
    expect(nearestIds(ids, 3, 0, 0, (id) => TREES[id] ?? { x: 0, z: 0 })).toEqual([1, 2, 3]);
    expect(nearestIds(ids, 10, 0, 0, (id) => TREES[id] ?? { x: 0, z: 0 })).toEqual([1, 2, 3, 4, 6]);
    expect(nearestIds(ids, 0, 0, 0, (id) => TREES[id] ?? { x: 0, z: 0 })).toEqual([]);
  });

  it('skips rejected ids and breaks ties by id', () => {
    const at = (): { x: number; z: number } => ({ x: 1, z: 1 });
    expect(nearestIds([9, 3, 7, 5], 2, 0, 0, at)).toEqual([3, 5]);
    expect(nearestIds([9, 3, 7, 5], 2, 0, 0, at, (id) => id !== 3)).toEqual([5, 7]);
  });
});

describe('resolveTargets', () => {
  const single: Targeting = { mode: 'single' };
  const cone: Targeting = { mode: 'cone', trees: 3 };

  it('aims a single tool at the tree under the crosshair, within its reach', () => {
    const q = queries({ rayHit: 2 });
    expect(resolveTargets(single, 10, EYE, NORTH, q)).toEqual({ treeIds: [2], aimed: 2, area: null });
    expect(q.calls.ray).toEqual([10]);
    // Tree 2 is 6.1 m away: out of a 4 m reach.
    expect(resolveTargets(single, 4, EYE, NORTH, queries({ rayHit: 2 }))).toEqual({
      treeIds: [],
      aimed: null,
      area: null,
    });
  });

  it('takes the nearest trees with olives in owned zones inside the forward cone', () => {
    const q = queries({ rayHit: 1 });
    const result = resolveTargets(cone, 10, EYE, NORTH, q);
    expect(result.treeIds).toEqual([1, 2, 3]);
    expect(result.aimed).toBe(1);
    expect(q.calls.cone).toEqual([10]);
    // Unowned trees are skipped and the next nearest one fills in.
    const owned = resolveTargets(cone, 10, EYE, NORTH, queries({ owned: (id) => id !== 2 }));
    expect(owned.treeIds).toEqual([1, 3, 4]);
  });

  it('never takes trees behind the player or beyond the reach', () => {
    const result = resolveTargets(cone, 10, EYE, NORTH, queries());
    expect(result.treeIds).not.toContain(5);
    expect(result.treeIds).not.toContain(6);
    const south = resolveTargets(cone, 10, EYE, { x: 0, y: 0, z: 1 }, queries());
    expect(south.treeIds).toEqual([5]);
  });

  it('falls back to the aimed tree when the cone holds nothing harvestable (for the prompts)', () => {
    const result = resolveTargets(cone, 10, EYE, NORTH, queries({ rayHit: 1, owned: () => false }));
    expect(result).toEqual({ treeIds: [1], aimed: 1, area: null });
    expect(resolveTargets(cone, 10, EYE, NORTH, queries({ owned: () => false }))).toEqual({
      treeIds: [],
      aimed: null,
      area: null,
    });
  });

  it('centres a self area tool on the player and takes every tree within its radius', () => {
    const q = queries({ rayHit: 1 });
    const result = resolveTargets({ mode: 'area', radiusM: 7 }, null, EYE, NORTH, q);
    expect([...result.treeIds].sort()).toEqual([1, 2, 5]);
    expect(result.aimed).toBe(1);
    expect(result.area).toEqual({ x: 0, z: 0, y: 0, radius: 7, aimed: false });
    expect(q.calls.ray).toEqual([SELF_REACH_FALLBACK_M]);
    expect(q.calls.cone).toEqual([]);
  });

  it('centres an aimed area tool on the tree under the crosshair, or on the ground ahead', () => {
    // Tree 3 is under the crosshair: the area snaps to its trunk.
    const onTree = resolveTargets({ mode: 'area', radiusM: 2 }, 150, EYE, NORTH, queries({ rayHit: 3 }));
    expect(onTree.area).toMatchObject({ x: -2, z: -8, aimed: true });
    expect(onTree.treeIds).toEqual([3]);
    // Looking down at 45°: the ray meets the flat ground 1.6 m ahead.
    const down = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };
    const onGround = resolveTargets({ mode: 'zone', radiusM: 1 }, 2_000, EYE, down, queries());
    expect(onGround.area?.x).toBeCloseTo(0, 6);
    expect(onGround.area?.z).toBeCloseTo(-1.6, 2);
    expect(onGround.treeIds).toEqual([]);
  });

  it('limits the crosshair ray of aimed area tools and falls back to the aimed tree for the prompts', () => {
    const q = queries({ rayHit: 6 });
    const result = resolveTargets({ mode: 'zone', radiusM: 0.5 }, 2_000, EYE, NORTH, q);
    expect(q.calls.ray).toEqual([AREA_RAY_MAX_M]);
    // The area lands on tree 6's trunk, which is the only tree in it.
    expect(result.treeIds).toEqual([6]);
    const empty = resolveTargets({ mode: 'area', radiusM: 0.5 }, null, EYE, NORTH, queries());
    expect(empty).toEqual({ treeIds: [], aimed: null, area: { x: 0, z: 0, y: 0, radius: 0.5, aimed: false } });
  });

  it('uses each real tool’s reach and only the straddle harvester uses a cone', () => {
    for (const tool of TOOLS.slice(0, 10)) {
      expect(aimReach(tool.reachM)).toBe(tool.reachM);
      expect(tool.targeting.mode).toBe(tool.id === 'T10' ? 'cone' : 'single');
    }
    expect(CONE_HALF_ANGLE).toBeGreaterThan(0);
    expect(CONE_HALF_ANGLE).toBeLessThan(Math.PI / 2);
  });
});

describe('groundDistance and aimPoint', () => {
  it('finds where a ray meets hilly ground, within a few centimetres', () => {
    const hill = (x: number): number => Math.max(0, x - 100) * 0.5;
    const dir = { x: 1, y: 0, z: 0 };
    const eye = { x: 0, y: 10, z: 0 };
    // The ground reaches 10 m at x = 120.
    expect(groundDistance(eye, dir, hill, 2_000)).toBeCloseTo(120, 1);
    expect(groundDistance(eye, dir, hill, 100)).toBeNull();
    expect(groundDistance({ x: 0, y: -1, z: 0 }, dir, () => 0, 10)).toBe(0);
  });

  it('drops the end of a ray to the ground when it meets nothing', () => {
    const up = { x: 0, y: Math.SQRT1_2, z: -Math.SQRT1_2 };
    const p = aimPoint(EYE, up, 100, null, { positionOf: () => ({ x: 0, z: 0 }), heightAt: () => 0 });
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.z).toBeCloseTo(-100 * Math.SQRT1_2, 6);
  });

  it('prefers the ground when it is closer than the tree hit', () => {
    const down = { x: 0, y: -Math.SQRT1_2, z: -Math.SQRT1_2 };
    const p = aimPoint(
      EYE,
      down,
      100,
      { id: 4, distance: 13 },
      {
        positionOf: (id) => TREES[id] ?? { x: 0, z: 0 },
        heightAt: () => 0,
      },
    );
    expect(p.z).toBeCloseTo(-1.6, 2);
  });
});

describe('createRadiusCache', () => {
  it('reuses the list while the centre barely moves and refreshes it after a while', () => {
    let nowS = 0;
    let calls = 0;
    const cached = createRadiusCache(
      () => {
        calls++;
        return new Uint32Array([1, 2, 3]);
      },
      () => nowS,
    );
    const first = cached(0, 0, 100);
    expect(first).toEqual([1, 2, 3]);
    expect(cached(1.5, 0, 100)).toBe(first);
    expect(calls).toBe(1);
    cached(3, 0, 100); // moved more than 2 % of the radius
    expect(calls).toBe(2);
    cached(3, 0, 50); // another radius
    expect(calls).toBe(3);
    nowS = 1;
    cached(3, 0, 50); // too old
    expect(calls).toBe(4);
  });
});
