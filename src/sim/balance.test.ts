/**
 * Balance rules of docs/ECONOMY.md § 3, checked against the greedy bot running on the real config.
 * A failure here means a config change broke the pacing: re-tune and update docs/UPGRADES.md and docs/ECONOMY.md.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { BALANCE_TARGETS } from '../config/balance.ts';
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

  it('is deterministic', () => {
    const again = runBalanceBot();
    expect(again.timeS).toBe(result.timeS);
    expect(again.purchases.length).toBe(result.purchases.length);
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
});
