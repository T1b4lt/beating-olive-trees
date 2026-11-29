import { describe, expect, it } from 'vitest';
import type { LandConfig } from '../config/land.ts';
import { LAND } from '../config/land.ts';
import type { SoftlockConfig } from './softlock.ts';
import { landShortfall, softlockTable } from './softlock.ts';
import { createTestContext } from './test-utils.ts';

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

describe('landShortfall', () => {
  /** A context whose Zone 0 is empty, with `coins` and nothing unsold. */
  const emptyZone0 = (coins: number) => {
    const ctx = createTestContext();
    ctx.store.take(0, ctx.store.remaining(0));
    ctx.state.coins = coins;
    return ctx;
  };

  it('reports nothing while owned trees still have olives', () => {
    const ctx = createTestContext();
    expect(landShortfall(ctx.state, ctx.store)).toBeNull();
  });

  it('reports the missing coins and what selling every worker would return', () => {
    const ctx = emptyZone0(100);
    expect(landShortfall(ctx.state, ctx.store)).toMatchObject({ price: 300, missing: 200, refundable: 0 });
    ctx.state.owned.workers[0] = 2;
    expect(landShortfall(ctx.state, ctx.store)?.refundable).toBeCloseTo(75 + 86.25);
    expect(landShortfall(ctx.state, ctx.store)?.land.id).toBe('Z1');
  });

  it('counts carried and stored olives as coins to come', () => {
    const ctx = emptyZone0(100);
    ctx.state.carried = 150;
    expect(landShortfall(ctx.state, ctx.store)?.missing).toBe(50);
    ctx.state.storage = 50;
    expect(landShortfall(ctx.state, ctx.store)).toBeNull();
  });

  it('reports nothing when the land is affordable or every zone is owned', () => {
    expect(landShortfall(emptyZone0(300).state, emptyZone0(300).store)).toBeNull();
    const ctx = emptyZone0(0);
    ctx.state.owned.zones = 6;
    for (let zone = 1; zone <= 6; zone++) {
      const { start, end } = ctx.store.zoneRange(zone);
      for (let id = start; id < end; id++) ctx.store.take(id, ctx.store.remaining(id));
    }
    expect(landShortfall(ctx.state, ctx.store)).toBeNull();
  });
});
