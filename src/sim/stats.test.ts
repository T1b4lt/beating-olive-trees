import { describe, expect, it } from 'vitest';
import { createInitialState } from './state.ts';
import { addDistance, olivesToKg, olivesToLitres, perMinute, statisticsSummary } from './stats.ts';

describe('statistics conversions', () => {
  it('converts olives to kilograms and litres of oil', () => {
    expect(olivesToKg(250)).toBe(1);
    expect(olivesToLitres(2_000)).toBe(1);
  });

  it('converts per-second rates to per-minute', () => {
    expect(perMinute(2)).toBe(120);
  });
});

describe('addDistance', () => {
  it('adds positive, finite distances only', () => {
    const state = createInitialState();
    addDistance(state, 2.5);
    addDistance(state, -1);
    addDistance(state, Number.NaN);
    addDistance(state, Infinity);
    expect(state.stats.distanceM).toBe(2.5);
  });
});

describe('statisticsSummary', () => {
  it('sums up the lifetime figures with the conversions', () => {
    const state = createInitialState();
    state.timePlayedS = 600;
    state.stats.harvested = 6_207_705_060_500;
    state.stats.earned = 1_234;
    state.stats.distanceM = 5_400;
    state.stats.purchases = 343;
    state.owned.tool = 14;
    state.owned.workers = [60, 51, 48, 49, 37, 36, 15];
    expect(statisticsSummary(state)).toEqual({
      timeS: 600,
      harvested: 6_207_705_060_500,
      kg: 6_207_705_060_500 / 250,
      litres: 6_207_705_060_500 / 2_000,
      earned: 1_234,
      distanceM: 5_400,
      purchases: 343,
      toolsBought: 14,
      workers: 296,
    });
  });

  it('uses the completion time once the game is complete', () => {
    const state = createInitialState();
    state.timePlayedS = 5_000;
    state.completedAt = 4_321;
    expect(statisticsSummary(state).timeS).toBe(4_321);
  });
});
