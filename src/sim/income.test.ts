import { describe, expect, it } from 'vitest';
import { estimatedIncome, timeUntilAffordable } from './income.ts';
import { createTestContext } from './test-utils.ts';

describe('estimatedIncome', () => {
  it('counts the active tool for a share of the time plus every worker, at the price per olive', () => {
    const { state } = createTestContext();
    expect(estimatedIncome(state, 1)).toBe(2); // bare hands, 2 olives/s, 1 coin each
    expect(estimatedIncome(state, 0.5)).toBe(1);
    state.owned.workers[0] = 2; // two day labourers at 4 olives/s
    state.owned.value = 1; // hand sorting, ×1.5
    expect(estimatedIncome(state, 0.5)).toBeCloseTo((1 + 8) * 1.5);
  });

  it('defaults to the balance bot share', () => {
    const { state } = createTestContext();
    expect(estimatedIncome(state)).toBeGreaterThan(0);
    expect(estimatedIncome(state)).toBeLessThan(2);
  });
});

describe('timeUntilAffordable', () => {
  it('is 0 when affordable, the missing coins over the income otherwise', () => {
    const { state } = createTestContext();
    state.coins = 10;
    expect(timeUntilAffordable(state, 10, 5)).toBe(0);
    expect(timeUntilAffordable(state, 40, 5)).toBe(6);
  });

  it('is infinite without income', () => {
    const { state } = createTestContext();
    expect(timeUntilAffordable(state, 40, 0)).toBe(Infinity);
    expect(timeUntilAffordable(state, 40, Number.NaN)).toBe(Infinity);
  });

  it('uses the estimated income by default', () => {
    const { state } = createTestContext();
    expect(timeUntilAffordable(state, 40)).toBeCloseTo(40 / estimatedIncome(state));
  });
});
