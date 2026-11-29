import { describe, expect, it } from 'vitest';
import { LAND } from '../config/land.ts';
import { softlockTable } from './softlock.ts';

describe('softlockTable', () => {
  it('has one row per zone purchase', () => {
    expect(softlockTable().map((r) => r.zone)).toEqual(LAND.map((l) => l.zone));
  });

  it('matches the hand-computed Z1 and Z2 rows of docs/ECONOMY.md § 6', () => {
    const [z1, z2] = softlockTable();
    expect(z1).toEqual({ zone: 1, priceMultiplier: 1, revenue: 500, itemsCost: 125, zonePrice: 300, margin: 75 });
    expect(z2?.revenue).toBe(60_500 * 1.5);
    expect(z2?.itemsCost).toBe(16_545);
  });

  it('keeps every margin positive (no softlock)', () => {
    for (const row of softlockTable()) expect(row.margin).toBeGreaterThan(0);
  });
});
