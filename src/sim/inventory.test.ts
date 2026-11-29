import { describe, expect, it } from 'vitest';
import { canAutoDeposit, deposit, inventoryStep, sellAll } from './inventory.ts';
import { createTestContext, recordEvents } from './test-utils.ts';

describe('deposit and sellAll', () => {
  it('moves the carried load to storage', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'deposited');
    ctx.state.carried = 42;
    expect(deposit(ctx)).toBe(42);
    expect(ctx.state).toMatchObject({ carried: 0, storage: 42 });
    expect(deposit(ctx)).toBe(0);
    expect(events).toEqual([{ type: 'deposited', payload: { amount: 42, auto: false } }]);
  });

  it('sells storage at the current price', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'sold');
    ctx.state.storage = 100;
    ctx.state.owned.value = 1;
    expect(sellAll(ctx)).toBe(150);
    expect(ctx.state).toMatchObject({ storage: 0, coins: 150 });
    expect(ctx.state.stats.earned).toBe(150);
    expect(sellAll(ctx)).toBe(0);
    expect(events).toHaveLength(1);
  });
});

describe('inventoryStep', () => {
  it('does nothing automatic with basic gear', () => {
    const ctx = createTestContext();
    ctx.state.carried = 10;
    ctx.state.storage = 10;
    inventoryStep(ctx, 60, 0);
    expect(ctx.state).toMatchObject({ carried: 10, storage: 10, coins: 0 });
  });

  it('auto-deposits with the pipeline every 2 s, only inside owned zones from Z3', () => {
    const ctx = createTestContext();
    ctx.state.owned.carrying = 9; // pneumatic pipeline
    ctx.state.owned.zones = 5;
    ctx.state.carried = 50;
    expect(canAutoDeposit(ctx, null)).toBe(false);
    expect(canAutoDeposit(ctx, 2)).toBe(false);
    expect(canAutoDeposit(ctx, 6)).toBe(false);
    expect(canAutoDeposit(ctx, 3)).toBe(true);
    inventoryStep(ctx, 1.5, 3);
    expect(ctx.state.carried).toBe(50);
    inventoryStep(ctx, 1, 2); // leaving resets the timer
    inventoryStep(ctx, 1.5, 4);
    expect(ctx.state.carried).toBe(50);
    inventoryStep(ctx, 0.5, 4);
    expect(ctx.state).toMatchObject({ carried: 0, storage: 50 });
  });

  it('auto-deposits every step anywhere with the pocket-dimension sack', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'deposited');
    ctx.state.owned.carrying = 10;
    ctx.state.carried = 7;
    inventoryStep(ctx, 0.05, null);
    expect(ctx.state.storage).toBe(7);
    expect(events[0]?.payload.auto).toBe(true);
  });

  it('auto-sells every 5 s with the weighbridge contract', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'sold');
    ctx.state.owned.autoSell = true;
    ctx.state.storage = 20;
    inventoryStep(ctx, 4.9, null);
    expect(ctx.state.coins).toBe(0);
    inventoryStep(ctx, 0.2, null);
    expect(ctx.state.coins).toBe(20);
    expect(ctx.state.timers.autoSellS).toBeCloseTo(0.1);
    expect(events[0]?.payload.auto).toBe(true);
  });
});
