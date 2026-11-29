import { describe, expect, it } from 'vitest';
import type { LandConfig } from '../config/land.ts';
import { LAND } from '../config/land.ts';
import type { SoftlockConfig } from './softlock.ts';
import { softlockTable } from './softlock.ts';

/** A land purchase for the custom configs below. */
const land = (zone: number, price: number): LandConfig => ({
  id: `Z${zone}`,
  zone,
  name: `Zone ${zone}`,
  description: '',
  price,
  unlockZone: zone - 1,
});

describe('softlockTable', () => {
  it('has one row per zone purchase', () => {
    expect(softlockTable().map((r) => r.zone)).toEqual(LAND.map((l) => l.zone));
  });

  it('matches the hand-computed Z1 and Z2 rows of docs/ECONOMY.md § 6', () => {
    const [z1, z2] = softlockTable();
    expect(z1).toEqual({
      zone: 1,
      priceMultiplier: 1,
      revenue: 500,
      itemsCost: 125,
      landCost: 0,
      zonePrice: 300,
      margin: 75,
    });
    expect(z2?.revenue).toBe(60_500 * 1.5);
    expect(z2?.itemsCost).toBe(16_545);
    expect(z2?.landCost).toBe(300);
    expect(z2?.margin).toBe(60_500 * 1.5 - 16_545 - 300 - 25_000);
  });

  it('counts the land already bought towards the cost', () => {
    const config: SoftlockConfig = {
      zones: [
        { index: 0, trees: 1, olivesPerTree: 100 },
        { index: 1, trees: 1, olivesPerTree: 100 },
        { index: 2, trees: 1, olivesPerTree: 100 },
      ],
      land: [land(1, 50), land(2, 180)],
      values: [],
      items: [],
      basePrice: 1,
    };
    const [, z2] = softlockTable(config);
    // 200 olives of revenue cover Z2 (180) alone, but not Z1 (50) + Z2: a real softlock.
    expect(z2).toMatchObject({ revenue: 200, itemsCost: 0, landCost: 50, zonePrice: 180, margin: -30 });
  });

  it('keeps every margin positive (no softlock)', () => {
    for (const row of softlockTable()) expect(row.margin).toBeGreaterThan(0);
  });
});
