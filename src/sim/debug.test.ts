import { describe, expect, it } from 'vitest';
import { LAND } from '../config/land.ts';
import { grantCoins, unlockNextZone } from './debug.ts';
import { createTestContext, recordEvents } from './test-utils.ts';

describe('debug commands', () => {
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

  it('returns null once every zone is owned', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = LAND.length;
    expect(unlockNextZone(ctx)).toBeNull();
  });
});
