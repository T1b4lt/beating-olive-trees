import { describe, expect, it } from 'vitest';
import { SIM_HZ } from '../config/constants.ts';
import { createAggregateTreeStore } from '../world/aggregate-tree-store.ts';
import { createTestContext } from './test-utils.ts';
import { simTick } from './tick.ts';

describe('simTick', () => {
  it('runs harvest, workers, inventory and progression in one step', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.owned.workers[0] = 1;
    ctx.state.owned.carrying = 10; // pocket sack: auto-deposit
    const dt = 1 / SIM_HZ;
    for (let i = 0; i < SIM_HZ * 10; i++) simTick(ctx, { targets: [0], playerZone: 0 }, dt);
    expect(ctx.state.timePlayedS).toBeCloseTo(10);
    expect(ctx.state.stats.harvested).toBe(20 + 40);
    expect(ctx.state.carried).toBe(0);
    expect(ctx.state.storage).toBe(60);
  });

  it('drops the leftover active fraction on a step without targets', () => {
    const ctx = createTestContext();
    simTick(ctx, { targets: [0], playerZone: 0 }, 0.25); // 2 olives/s × 0.25 s = 0.5 olive, nothing taken yet
    expect(ctx.state.accumulators.active).toBeCloseTo(0.5);
    simTick(ctx, { targets: [], playerZone: 0 }, 1);
    expect(ctx.state.accumulators.active).toBe(0);
    simTick(ctx, { targets: [0], playerZone: 0 }, 0.25);
    expect(ctx.state.stats.harvested).toBe(0);
  });

  it('completes the game and then goes quiet', () => {
    const ctx = createTestContext(createAggregateTreeStore([{ trees: 1, olivesPerTree: 2 }]));
    simTick(ctx, { targets: [0], playerZone: null }, 1);
    expect(ctx.state.carried).toBe(2);
    expect(ctx.state.completedAt).toBeNull();
    ctx.state.carried = 0;
    simTick(ctx, { targets: [], playerZone: null }, 1);
    expect(ctx.state.completedAt).toBe(2);
    simTick(ctx, { targets: [0], playerZone: null }, 1);
    expect(ctx.state.timePlayedS).toBe(2);
  });
});
