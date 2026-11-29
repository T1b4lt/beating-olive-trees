import { describe, expect, it } from 'vitest';
import { olivesToKg, olivesToLitres, perMinute } from './stats.ts';

describe('statistics conversions', () => {
  it('converts olives to kilograms and litres of oil', () => {
    expect(olivesToKg(250)).toBe(1);
    expect(olivesToLitres(2_000)).toBe(1);
  });

  it('converts per-second rates to per-minute', () => {
    expect(perMinute(2)).toBe(120);
  });
});
