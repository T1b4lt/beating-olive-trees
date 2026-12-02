import { describe, expect, it } from 'vitest';
import { harvestStep } from './harvest.ts';
import { createTestContext, recordEvents } from './test-utils.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import { WORKERS } from '../config/workers.ts';
import type { IdSet, TreeStore, WorkSites } from '../world/tree-store.ts';
import { createSimContext, type SimContext } from './context.ts';
import { createInitialState } from './state.ts';
import { SMALL_ZONES } from './test-utils.ts';
import { crewCount, MAX_CREWS_PER_PARCEL, splitWhole, workersStep } from './workers.ts';

describe('workersStep', () => {
  it('does nothing without workers', () => {
    const ctx = createTestContext();
    expect(workersStep(ctx, 10)).toBe(0);
    expect(ctx.state.storage).toBe(0);
  });

  it('harvests from the frontier outward into storage', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'workersHarvested');
    ctx.state.owned.zones = 1;
    ctx.state.owned.workers[1] = 5; // 600 olives/s
    expect(workersStep(ctx, 1)).toBe(600);
    expect(ctx.store.remaining(0)).toBe(0);
    expect(ctx.store.remaining(1)).toBe(0);
    expect(ctx.store.remaining(2)).toBe(100);
    expect(ctx.state.workerFrontier).toBe(2);
    expect(ctx.state.storage).toBe(600);
    expect(ctx.state.stats.harvested).toBe(600);
    expect(events).toEqual([{ type: 'workersHarvested', payload: { amount: 600, frontier: 2 } }]);
  });

  it('stops at the edge of the owned zones', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.workers[1] = 100;
    expect(workersStep(ctx, 1)).toBe(800);
    expect(ctx.state.workerFrontier).toBe(4);
    expect(ctx.store.zoneRemaining(2)).toBe(3_000);
    expect(ctx.state.accumulators.workers).toBe(0);
    ctx.state.owned.zones = 2;
    expect(workersStep(ctx, 1)).toBe(3_000);
  });

  it('skips trees the player already emptied', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.carrying = 10;
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 14;
    harvestStep(ctx, [0, 1], 1);
    ctx.state.owned.workers[0] = 10; // 40 olives/s
    expect(workersStep(ctx, 1)).toBe(40);
    expect(ctx.state.workerFrontier).toBe(2);
    expect(ctx.store.remaining(2)).toBe(60);
  });

  it('accumulates fractional olives', () => {
    const ctx = createTestContext();
    ctx.state.owned.workers[0] = 1; // 4 olives/s → 0.2 per 50 ms step
    let total = 0;
    for (let i = 0; i < 20; i++) total += workersStep(ctx, 0.05);
    expect(total).toBe(4);
  });
});

/**
 * Fake work sites over the small test grove: the parcels are id groups along a line, and the nearest parcel is the
 * one with the closest index.
 */
function lineSites(store: TreeStore, parcels: readonly (readonly number[])[], reach = Infinity): WorkSites {
  const parcelOf = (tree: number): number => parcels.findIndex((p) => p.includes(tree));
  const nextInParcel = (parcel: number, end: number, busy?: IdSet): number =>
    parcels[parcel]?.find((id) => id < end && store.remaining(id) > 0 && !busy?.has(id)) ?? -1;
  return {
    parcelOf,
    nextInParcel,
    nearestParcel: (from, end, full, busy) => {
      let best = -1;
      parcels.forEach((_, p) => {
        if (full.has(p) || nextInParcel(p, end, busy) < 0 || Math.abs(p - from) > reach) return;
        if (best < 0 || Math.abs(p - from) < Math.abs(best - from)) best = p;
      });
      return best;
    },
  };
}

/** Parcels of the small grove: the base tree, Z1, and pairs of trees beyond. */
const PARCELS = [[0], [1, 2, 3], [4, 5], [6, 7], [8, 9], [10, 11, 12], [13, 14, 15], [16, 17, 18], [19, 20, 21]];

function crewContext(reach = Infinity, parcels: readonly (readonly number[])[] = PARCELS): SimContext {
  const store = createMemoryTreeStore(SMALL_ZONES);
  return createSimContext(store, createInitialState(), undefined, lineSites(store, parcels, reach));
}

describe('splitWhole', () => {
  it('splits by share, the rest to the largest share', () => {
    expect(splitWhole(10, [1, 1, 2])).toEqual([2, 2, 6]);
    expect(splitWhole(7, [0, 3])).toEqual([0, 7]);
    expect(splitWhole(5, [0, 0])).toEqual([0, 0]);
  });
});

describe('crewCount', () => {
  it("makes a crew of every unit, up to the type's cap", () => {
    expect(crewCount(0, 0)).toBe(0);
    expect(crewCount(0, 2)).toBe(2);
    expect(crewCount(0, 60)).toBe(WORKERS[0]?.maxCrews);
    expect(crewCount(6, 15)).toBe(WORKERS[6]?.maxCrews);
  });
});

describe('workersStep with crews', () => {
  it('delivers the same olives as the frontier sweep', () => {
    const crews = crewContext();
    const sweep = createTestContext();
    for (const ctx of [crews, sweep]) {
      ctx.state.owned.zones = 3;
      ctx.state.owned.workers[0] = 7;
      ctx.state.owned.workers[1] = 2;
      ctx.state.owned.workers[2] = 1;
    }
    for (let i = 0; i < 40; i++) {
      expect(workersStep(crews, 0.05)).toBe(workersStep(sweep, 0.05));
    }
    expect(crews.state.storage).toBe(sweep.state.storage);
    expect(crews.store.totalRemaining()).toBe(sweep.store.totalRemaining());
  });

  it('keeps a crew at its tree until it is empty, then works the rest of its parcel', () => {
    const ctx = crewContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.workers[1] = 1; // one crew, 120 olives/s
    workersStep(ctx, 1);
    expect(ctx.state.workerSites[1]).toEqual([0]); // starts at the base
    for (let i = 0; i < 4; i++) workersStep(ctx, 1);
    expect(ctx.state.workerSites[1]).toEqual([1]); // 500 olives later, on to the nearest parcel (Z1)
    workersStep(ctx, 1);
    expect(ctx.state.workerSites[1]).toEqual([3]); // same parcel: tree 2 emptied on the way, now on tree 3
  });

  it('gives every unit a crew and a tree of its own, up to the cap', () => {
    const ctx = crewContext();
    ctx.state.owned.zones = 3;
    ctx.state.owned.workers[0] = 3;
    workersStep(ctx, 0.05);
    const sites = ctx.state.workerSites[0] ?? [];
    expect(sites).toHaveLength(3);
    expect(sites.every((s) => s >= 0)).toBe(true);
    expect(new Set(sites).size).toBe(3);
    ctx.state.owned.workers[0] = 25;
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites[0]).toHaveLength(WORKERS[0]?.maxCrews ?? 0);
    expect(ctx.state.workerSites[0]?.slice(0, 3)).toEqual(sites); // the first crews keep their trees
  });

  it('puts at most a few crews in one parcel', () => {
    const ctx = crewContext(Infinity, [
      [0],
      [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    ]);
    ctx.state.owned.zones = 6;
    ctx.state.owned.workers[0] = 6;
    workersStep(ctx, 0.05);
    const parcels = (ctx.state.workerSites[0] ?? []).map((s) => (s === 0 ? 0 : s <= 10 ? 1 : 2));
    expect(parcels.filter((p) => p === 1)).toHaveLength(MAX_CREWS_PER_PARCEL);
    expect(parcels.filter((p) => p === 2)).toHaveLength(1);
  });

  it('never puts two crews on one tree: the extra crews wait and the others take their share', () => {
    const crews = crewContext();
    const sweep = createTestContext();
    for (const ctx of [crews, sweep]) {
      ctx.state.owned.zones = 1; // four trees: Grandpa's Tree and Z1
      ctx.state.owned.workers[0] = 6;
    }
    expect(workersStep(crews, 1)).toBe(workersStep(sweep, 1));
    const sites = crews.state.workerSites[0] ?? [];
    const working = sites.filter((s) => s >= 0);
    expect(working).toHaveLength(4);
    expect(new Set(working).size).toBe(4);
    expect(sites.filter((s) => s === -1)).toHaveLength(2);
    for (let i = 0; i < 30; i++) expect(workersStep(crews, 1)).toBe(workersStep(sweep, 1));
    expect(crews.store.totalRemaining()).toBe(sweep.store.totalRemaining());
  });

  it('moves on when the player empties its tree, and stays inside the owned zones', () => {
    const ctx = crewContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.workers[1] = 1; // 120 olives/s
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites[1]).toEqual([0]);
    ctx.store.take(0, 500);
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites[1]).toEqual([1]);
    ctx.state.owned.workers[1] = 100;
    expect(workersStep(ctx, 1)).toBe(300 - 6);
    expect(ctx.state.workerSites[1]?.every((s) => s === -1)).toBe(true);
    expect(ctx.store.zoneRemaining(2)).toBe(3_000);
    expect(ctx.state.workerFrontier).toBe(4);
    expect(ctx.state.accumulators.workers).toBe(0);
  });

  it('falls back to the frontier when no parcel is close enough', () => {
    const ctx = crewContext(0);
    ctx.state.owned.zones = 2;
    ctx.state.owned.workers[0] = 1;
    ctx.store.take(0, 500);
    workersStep(ctx, 1);
    expect(ctx.state.workerSites[0]).toEqual([1]);
    expect(ctx.state.workerFrontier).toBe(1);
  });

  it('drops the crews of a worker type sold out', () => {
    const ctx = crewContext();
    ctx.state.owned.workers[0] = 2;
    ctx.state.owned.workers[1] = 1;
    workersStep(ctx, 0.05);
    ctx.state.owned.workers[0] = 1;
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites[0]).toHaveLength(1);
    ctx.state.owned.workers[0] = 0;
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites[0]).toEqual([]);
    ctx.state.owned.workers[1] = 0;
    workersStep(ctx, 0.05);
    expect(ctx.state.workerSites).toEqual([]);
  });
});
