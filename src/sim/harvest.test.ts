import { describe, expect, it } from 'vitest';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import { DEDUPE_LIMIT, harvestBlock, harvestStep, takeSplit } from './harvest.ts';
import { createTestContext, recordEvents } from './test-utils.ts';

describe('takeSplit', () => {
  it('splits evenly, giving the remainder to the first trees', () => {
    const store = createMemoryTreeStore([{ trees: 3, olivesPerTree: 100 }]);
    expect(takeSplit(store, [0, 1, 2], 10)).toEqual([
      { treeId: 0, amount: 4 },
      { treeId: 1, amount: 3 },
      { treeId: 2, amount: 3 },
    ]);
  });

  it('moves the share of an emptied tree to the others', () => {
    const store = createMemoryTreeStore([
      { trees: 1, olivesPerTree: 2 },
      { trees: 2, olivesPerTree: 100 },
    ]);
    const taken = takeSplit(store, [0, 1, 2], 30);
    expect(taken.reduce((s, t) => s + t.amount, 0)).toBe(30);
    expect(store.remaining(0)).toBe(0);
    expect(store.remaining(1) + store.remaining(2)).toBe(200 - 28);
  });

  it('takes what is there when the trees hold less than asked', () => {
    const store = createMemoryTreeStore([{ trees: 2, olivesPerTree: 5 }]);
    expect(takeSplit(store, [0, 1], 100).reduce((s, t) => s + t.amount, 0)).toBe(10);
    expect(takeSplit(store, [0, 1], 100)).toEqual([]);
  });

  it('handles amounts smaller than the number of trees', () => {
    const store = createMemoryTreeStore([{ trees: 5, olivesPerTree: 5 }]);
    expect(takeSplit(store, [0, 1, 2, 3, 4], 2)).toEqual([
      { treeId: 0, amount: 1 },
      { treeId: 1, amount: 1 },
    ]);
  });
});

describe('harvestStep', () => {
  it('harvests at the tool rate into the carried load', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'harvested');
    const result = harvestStep(ctx, [0], 1);
    expect(result).toEqual({ taken: 2, trees: [{ treeId: 0, amount: 2 }], blocked: null });
    expect(ctx.state.carried).toBe(2);
    expect(ctx.state.stats.harvested).toBe(2);
    expect(ctx.store.remaining(0)).toBe(498);
    expect(events).toHaveLength(1);
  });

  it('accumulates fractional olives across steps', () => {
    const ctx = createTestContext();
    for (let i = 0; i < 9; i++) expect(harvestStep(ctx, [0], 0.05).taken).toBe(0);
    expect(ctx.state.accumulators.active).toBeCloseTo(0.9);
    expect(harvestStep(ctx, [0], 0.05).taken).toBe(1);
    let total = 1;
    for (let i = 0; i < 190; i++) total += harvestStep(ctx, [0], 0.05).taken;
    expect(total).toBe(20); // 2 olives/s for 10 s
  });

  it('applies nets from the vara onward', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.net = 1;
    ctx.state.owned.carrying = 10;
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 1;
    expect(harvestStep(ctx, [0], 1).taken).toBe(10);
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 2;
    expect(harvestStep(ctx, [1], 1).taken).toBe(90);
  });

  it('clamps to free capacity and drops the accumulator when full', () => {
    const ctx = createTestContext();
    ctx.state.carried = 99;
    ctx.state.accumulators.active = 0.5;
    const result = harvestStep(ctx, [0], 10);
    expect(result.taken).toBe(1);
    expect(result.blocked).toBe('full');
    expect(ctx.state.carried).toBe(100);
    expect(ctx.state.accumulators.active).toBe(0);
    expect(harvestStep(ctx, [0], 1)).toEqual({ taken: 0, trees: [], blocked: 'full' });
  });

  it('only harvests trees in owned zones', () => {
    const ctx = createTestContext();
    expect(harvestStep(ctx, [1, 2], 1)).toEqual({ taken: 0, trees: [], blocked: 'locked' });
    expect(harvestStep(ctx, [0, 1], 1).trees).toEqual([{ treeId: 0, amount: 2 }]);
    ctx.state.owned.zones = 1;
    expect(harvestStep(ctx, [1], 1).taken).toBe(2);
  });

  it('reports missing and empty targets', () => {
    const ctx = createTestContext();
    expect(harvestStep(ctx, [], 1).blocked).toBe('no-targets');
    ctx.store.take(0, 500);
    expect(harvestStep(ctx, [0], 1).blocked).toBe('empty');
    expect(ctx.state.accumulators.active).toBe(0);
  });

  it('splits the rate across targets and ignores duplicates', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 1;
    const result = harvestStep(ctx, [1, 2, 2, 3], 1);
    expect(result.trees.map((t) => t.amount)).toEqual([4, 3, 3]);
  });

  it('never takes more than the trees hold', () => {
    const ctx = createTestContext();
    ctx.state.owned.carrying = 10;
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 14;
    expect(harvestStep(ctx, [0], 1).taken).toBe(500);
    expect(ctx.store.zoneRemaining(0)).toBe(0);
  });
});

describe('harvestBlock', () => {
  it('explains why a harvest would take nothing, in priority order', () => {
    const ctx = createTestContext();
    expect(harvestBlock(ctx, [])).toBe('no-targets');
    expect(harvestBlock(ctx, [1])).toBe('locked');
    expect(harvestBlock(ctx, [0, 1])).toBeNull();
    ctx.state.carried = 100;
    expect(harvestBlock(ctx, [0])).toBe('full');
    ctx.store.take(0, 500);
    expect(harvestBlock(ctx, [0])).toBe('empty');
  });

  it('agrees with harvestStep', () => {
    const ctx = createTestContext();
    ctx.state.carried = 100;
    expect(harvestStep(ctx, [0], 1).blocked).toBe(harvestBlock(ctx, [0]));
  });
});

describe('large target lists (area tools)', () => {
  it('splits the rate over thousands of trees and skips the unowned ones', () => {
    const store = createMemoryTreeStore([
      { trees: 1, olivesPerTree: 10 },
      { trees: 3_000, olivesPerTree: 1_000 },
      { trees: 3_000, olivesPerTree: 1_000 },
    ]);
    const ctx = createTestContext(store);
    ctx.state.owned.zones = 1;
    ctx.state.owned.carrying = 10;
    ctx.state.owned.tool = ctx.state.owned.equippedTool = 13;
    const ids = Array.from({ length: 6_000 }, (_, i) => i + 1);
    expect(ids.length).toBeGreaterThan(DEDUPE_LIMIT);
    const result = harvestStep(ctx, ids, 1e-6);
    expect(result.trees.every((t) => t.treeId <= 3_000)).toBe(true);
    expect(result.taken).toBe(result.trees.reduce((sum, t) => sum + t.amount, 0));
    expect(store.zoneRemaining(2)).toBe(3_000_000);
    // A long step empties every owned tree and never touches the next zone.
    harvestStep(ctx, ids, 1);
    expect(store.zoneRemaining(1)).toBe(0);
    expect(store.zoneRemaining(2)).toBe(3_000_000);
    expect(harvestBlock(ctx, ids)).toBe('empty');
  });
});
