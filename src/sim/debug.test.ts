import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAND } from '../config/land.ts';
import { grantCoins, harvestGrove, unlockNextZone } from './debug.ts';
import { progressionStep } from './progression.ts';
import type * as Shop from './shop.ts';
import type { BuyResult } from './shop.ts';

/** Lets one test make `buy` refuse, to check that the debug grant is taken back. */
const refuse = vi.hoisted(() => ({ next: false }));
vi.mock('./shop.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof Shop>();
  return {
    ...actual,
    buy: (...args: Parameters<typeof actual.buy>): BuyResult =>
      refuse.next ? { ok: false, reason: 'locked' } : actual.buy(...args),
  };
});
import { createTestContext, recordEvents } from './test-utils.ts';

describe('debug commands', () => {
  afterEach(() => {
    refuse.next = false;
  });

  it('grants coins without counting them as earnings', () => {
    const ctx = createTestContext();
    grantCoins(ctx, 250);
    grantCoins(ctx, -5);
    grantCoins(ctx, Infinity);
    grantCoins(ctx, Number.NaN);
    expect(ctx.state.coins).toBe(250);
    expect(ctx.state.stats.earned).toBe(0);
  });

  it('unlocks the next zone through a normal purchase', () => {
    const ctx = createTestContext();
    ctx.state.coins = 7;
    const log = recordEvents(ctx, 'purchase');
    expect(unlockNextZone(ctx)).toMatchObject({ ok: true });
    expect(ctx.state.owned.zones).toBe(1);
    expect(ctx.state.coins).toBe(7);
    expect(log).toEqual([{ type: 'purchase', payload: { itemId: 'Z1', price: 300 } }]);
  });

  it('takes the grant back when the purchase is refused', () => {
    const ctx = createTestContext();
    ctx.state.coins = 7;
    refuse.next = true;
    expect(unlockNextZone(ctx)).toEqual({ ok: false, reason: 'locked' });
    expect(ctx.state.coins).toBe(7);
    expect(ctx.state.owned.zones).toBe(0);
  });

  it('returns null once every zone is owned', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = LAND.length;
    expect(unlockNextZone(ctx)).toBeNull();
  });

  it("harvests the whole grove into storage, leaving olives on Grandpa's Tree to pick by hand", () => {
    const ctx = createTestContext();
    const total = ctx.store.totalRemaining();
    expect(harvestGrove(ctx, 3)).toBe(total - 3);
    expect(ctx.store.remaining(0)).toBe(3);
    expect(ctx.store.totalRemaining()).toBe(3);
    expect(ctx.state.storage).toBe(total - 3);
    expect(ctx.state.stats.harvested).toBe(total - 3);
    expect(ctx.state.workerFrontier).toBe(0);
    progressionStep(ctx);
    expect(ctx.state.completedAt).toBeNull();
  });

  it('ends the game on the next step when nothing is left', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'gameCompleted');
    ctx.state.owned.zones = 6;
    harvestGrove(ctx);
    expect(ctx.store.totalRemaining()).toBe(0);
    expect(ctx.state.workerFrontier).toBe(ctx.store.treeCount);
    progressionStep(ctx);
    expect(events).toHaveLength(1);
    expect(harvestGrove(ctx, Number.NaN)).toBe(0);
  });
});
