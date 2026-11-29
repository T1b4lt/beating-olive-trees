import { describe, expect, it } from 'vitest';
import { estimatedIncome, ownedOlivesLeft, timeUntilAffordable, unsoldValue } from './income.ts';
import { createTestContext } from './test-utils.ts';

/** Empties every tree of a zone. */
function emptyZone(ctx: ReturnType<typeof createTestContext>, zone: number): void {
  const range = ctx.store.zoneRange(zone);
  for (let id = range.start; id < range.end; id++) ctx.store.take(id, ctx.store.remaining(id));
}

describe('ownedOlivesLeft', () => {
  it('sums the olives left in the owned zones only', () => {
    const ctx = createTestContext();
    expect(ownedOlivesLeft(ctx.state, ctx.store)).toBe(500);
    ctx.state.owned.zones = 1;
    expect(ownedOlivesLeft(ctx.state, ctx.store)).toBe(800);
    emptyZone(ctx, 0);
    expect(ownedOlivesLeft(ctx.state, ctx.store)).toBe(300);
  });
});

describe('estimatedIncome', () => {
  it('counts the active tool for a share of the time plus every worker, at the price per olive', () => {
    const { state, store } = createTestContext();
    expect(estimatedIncome(state, store, 1)).toBe(2); // bare hands, 2 olives/s, 1 coin each
    expect(estimatedIncome(state, store, 0.5)).toBe(1);
    state.owned.workers[0] = 2; // two day labourers at 4 olives/s
    state.owned.value = 1; // hand sorting, ×1.5
    expect(estimatedIncome(state, store, 0.5)).toBeCloseTo((1 + 8) * 1.5);
  });

  it('defaults to the balance bot share', () => {
    const { state, store } = createTestContext();
    expect(estimatedIncome(state, store)).toBeGreaterThan(0);
    expect(estimatedIncome(state, store)).toBeLessThan(2);
  });

  it('is 0 once the owned zones have no olives left', () => {
    const ctx = createTestContext();
    ctx.state.owned.workers[0] = 1;
    emptyZone(ctx, 0);
    expect(estimatedIncome(ctx.state, ctx.store, 1)).toBe(0);
    // Olives left in a zone that is not owned yet do not count.
    expect(ctx.store.zoneRemaining(1)).toBeGreaterThan(0);
  });
});

describe('unsoldValue', () => {
  it('values carried and stored olives at the current price', () => {
    const { state } = createTestContext();
    state.carried = 4;
    state.storage = 6;
    expect(unsoldValue(state)).toBe(10);
    state.owned.value = 1; // ×1.5
    expect(unsoldValue(state)).toBeCloseTo(15);
  });
});

describe('timeUntilAffordable', () => {
  it('is 0 when affordable, the missing coins over the income otherwise', () => {
    const { state } = createTestContext();
    state.coins = 10;
    expect(timeUntilAffordable(state, 10, 5)).toBe(0);
    expect(timeUntilAffordable(state, 40, 5)).toBe(6);
  });

  it('counts unsold olives as coins to come', () => {
    const { state } = createTestContext();
    state.coins = 10;
    state.storage = 10;
    state.carried = 5;
    expect(timeUntilAffordable(state, 40, 5)).toBe(3);
    expect(timeUntilAffordable(state, 25, 0)).toBe(0);
  });

  it('is infinite without income when the unsold olives do not cover the price', () => {
    const { state } = createTestContext();
    state.storage = 10;
    expect(timeUntilAffordable(state, 40, 0)).toBe(Infinity);
    expect(timeUntilAffordable(state, 40, Number.NaN)).toBe(Infinity);
  });
});
