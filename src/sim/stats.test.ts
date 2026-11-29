import { describe, expect, it } from 'vitest';
import { createInitialState } from './state.ts';
import { addDistance, olivesToKg, olivesToLitres, perMinute } from './stats.ts';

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
