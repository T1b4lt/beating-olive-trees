/**
 * Balance rules of docs/ECONOMY.md § 3, checked against the greedy bot running on the real config.
 * A failure here means a config change broke the pacing: re-tune and update docs/UPGRADES.md and docs/ECONOMY.md.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { BALANCE_TARGETS } from '../config/balance.ts';
import { WORKER_REFUND_RATE } from '../config/constants.ts';
import { LAND } from '../config/land.ts';
import type { BotResult } from './balance-bot.ts';
import { longestPurchaseGap, purchaseGaps, runBalanceBot } from './balance-bot.ts';
import { CATALOGUE } from './shop.ts';
import { softlockTable } from './softlock.ts';

let result: BotResult;

beforeAll(() => {
  result = runBalanceBot();
});

/** Time of the first purchase of an item, or `undefined` if the bot never bought it. */
const boughtAt = (id: string) => result.purchases.find((p) => p.itemId === id)?.timeS;

describe('balance bot', () => {
  it('completes the game within the target window', () => {
    expect(result.completed).toBe(true);
    expect(result.timeS).toBeGreaterThanOrEqual(BALANCE_TARGETS.minCompletionS);
    expect(result.timeS).toBeLessThanOrEqual(BALANCE_TARGETS.maxCompletionS);
  });

  it('never waits more than 5 minutes between purchases, including the tail to the end', () => {
    expect(longestPurchaseGap(result)).toBeLessThanOrEqual(BALANCE_TARGETS.maxPurchaseGapS);
  });

  it('buys every item in the catalogue (no dead content)', () => {
    const missing = CATALOGUE.filter((item) => item.config.price > 0 && boughtAt(item.id) === undefined);
    expect(missing.map((item) => item.id)).toEqual([]);
  });

  it('hires every worker type while its own zone is still the newest one', () => {
    for (const item of CATALOGUE.filter((i) => i.track === 'worker')) {
      const hired = boughtAt(item.id) ?? Infinity;
      const nextZone = boughtAt(`Z${item.config.unlockZone + 1}`) ?? Infinity;
      expect(hired, item.id).toBeLessThan(nextZone);
    }
  });

  it('buys the final tool early enough to enjoy it', () => {
    const lastTool = result.purchases.filter((p) => p.track === 'tool').at(-1);
    expect(lastTool?.itemId).toBe('T15');
    expect(result.timeS - (lastTool?.timeS ?? Infinity)).toBeGreaterThanOrEqual(BALANCE_TARGETS.minFinalToolLeadS);
  });

  it('never fills the carried load (the carrying tiers keep up with the tools)', () => {
    expect(result.capacityLimitedS).toBe(0);
  });

  it('never needs to sell workers back', () => {
    expect(result.sellBacks).toEqual([]);
  });

  it('is deterministic', () => {
    const again = runBalanceBot();
    expect(again.timeS).toBe(result.timeS);
    expect(again.purchases.length).toBe(result.purchases.length);
  });
});

describe('worker-spammer bot', () => {
  // Puts every coin into workers and only buys land once the owned zones are empty: the Zone 6 softlock report.
  const spammer = runBalanceBot({ strategy: 'workerSpammer', maxTimeS: 8 * 3600 });
  const lands = spammer.purchases.filter((p) => p.track === 'land');

  it('reaches and buys every zone and finishes the game, thanks to sell-back', () => {
    expect(lands.map((p) => p.itemId)).toEqual(LAND.map((l) => l.id));
    expect(spammer.completed).toBe(true);
    expect(spammer.sellBacks.length).toBeGreaterThan(0);
  });

  it('only sells workers back at the moment it buys the next zone', () => {
    const landTimes = new Set(lands.map((p) => p.timeS));
    for (const sale of spammer.sellBacks) expect(landTimes.has(sale.timeS), sale.itemId).toBe(true);
  });
});

describe('purchaseGaps', () => {
  const at = (timeS: number): BotResult['purchases'][number] => ({
    timeS,
    itemId: 'T2',
    name: 'Vara',
    track: 'tool',
    price: 1,
    first: true,
  });

  it('counts the wait from the last purchase to the end of the run', () => {
    const run = { purchases: [at(10), at(30)], timeS: 400 };
    expect(purchaseGaps(run)).toEqual([10, 20, 370]);
    expect(longestPurchaseGap(run)).toBe(370);
  });

  it('treats a run without purchases as one gap', () => {
    expect(purchaseGaps({ purchases: [], timeS: 90 })).toEqual([90]);
    expect(longestPurchaseGap({ purchases: [], timeS: 0 })).toBe(0);
  });
});

describe('softlock safety', () => {
  it('leaves a positive margin before every zone purchase', () => {
    for (const row of softlockTable()) expect(row.margin, `Z${row.zone}`).toBeGreaterThan(0);
  });

  it('lets a player who spent everything else on workers buy the next zone by selling them all back', () => {
    // Workers unlock with Z1, so the worst case starts at Z2: c + W ≥ revenue − items − land, and selling every
    // unit returns W × WORKER_REFUND_RATE.
    for (const row of softlockTable().filter((r) => r.zone >= 2)) {
      const worstCase = (row.revenue - row.itemsCost - row.landCost) * WORKER_REFUND_RATE;
      expect(worstCase, `Z${row.zone}`).toBeGreaterThanOrEqual(row.zonePrice);
    }
  });
});
