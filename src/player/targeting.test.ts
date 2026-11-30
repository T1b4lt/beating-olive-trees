import { describe, expect, it } from 'vitest';
import type { Targeting } from '../config/tools.ts';
import { TOOLS } from '../config/tools.ts';
import type { Vec3 } from '../world/spatial.ts';
import {
  aimReach,
  CONE_HALF_ANGLE,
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
function queries(options: { rayHit?: number | null; owned?: (id: number) => boolean } = {}): TargetQueries & {
  calls: { ray: number[]; cone: number[] };
} {
  const calls = { ray: [] as number[], cone: [] as number[] };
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
    expect(resolveTargets(single, 10, EYE, NORTH, q)).toEqual({ treeIds: [2], aimed: 2 });
    expect(q.calls.ray).toEqual([10]);
    // Tree 2 is 6.1 m away: out of a 4 m reach.
    expect(resolveTargets(single, 4, EYE, NORTH, queries({ rayHit: 2 }))).toEqual({ treeIds: [], aimed: null });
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
    expect(result).toEqual({ treeIds: [1], aimed: 1 });
    expect(resolveTargets(cone, 10, EYE, NORTH, queries({ owned: () => false }))).toEqual({
      treeIds: [],
      aimed: null,
    });
  });

  it('aims area and zone tools like single ones until Phase 6, with the self-reach fallback', () => {
    const q = queries({ rayHit: 1 });
    expect(resolveTargets({ mode: 'area', radiusM: 25 }, null, EYE, NORTH, q).treeIds).toEqual([1]);
    expect(q.calls.ray).toEqual([SELF_REACH_FALLBACK_M]);
    expect(q.calls.cone).toEqual([]);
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
