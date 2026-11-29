import { describe, expect, it } from 'vitest';
import { harvestStep } from './harvest.ts';
import { createTestContext, recordEvents } from './test-utils.ts';
import { workersStep } from './workers.ts';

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
