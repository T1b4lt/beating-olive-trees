import { describe, expect, it } from 'vitest';
import { TOOLS } from '../config/tools.ts';
import { WORKERS } from '../config/workers.ts';
import {
  CATALOGUE,
  SHOP_TABS,
  buy,
  checkPurchase,
  currentPrice,
  equip,
  findItem,
  isOwned,
  itemStatus,
  nextItem,
  sellBackValue,
  sellWorker,
  shopEntries,
} from './shop.ts';
import { createTestContext, recordEvents } from './test-utils.ts';

/** Looks up an item that must exist. */
function item(id: string) {
  const found = findItem(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe('catalogue', () => {
  it('holds every item once, in every tab', () => {
    const ids = CATALOGUE.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(15 + 3 + 11 + 8 + 7 + 6 + 1 + 6);
    for (const tab of SHOP_TABS) expect(CATALOGUE.some((i) => i.tab === tab)).toBe(true);
    expect(item('W1').tab).toBe('value');
    expect(findItem('nope')).toBeUndefined();
  });

  it('owns the starting gear from the start', () => {
    const { state } = createTestContext();
    expect(isOwned(item('T1'), state)).toBe(true);
    expect(isOwned(item('C1'), state)).toBe(true);
    expect(isOwned(item('M1'), state)).toBe(true);
    expect(isOwned(item('T2'), state)).toBe(false);
    expect(nextItem('tool', state)?.id).toBe('T2');
    expect(nextItem('land', state)?.id).toBe('Z1');
    expect(nextItem('worker', state)).toBeUndefined();
  });
});

describe('buy', () => {
  it('pays, applies, auto-equips tools and sends events', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'purchase', 'equipped');
    ctx.state.coins = 100;
    const result = buy(ctx, 'T2');
    expect(result).toMatchObject({ ok: true, price: 40 });
    expect(ctx.state.coins).toBe(60);
    expect(ctx.state.owned.tool).toBe(1);
    expect(ctx.state.owned.equippedTool).toBe(1);
    expect(ctx.state.stats.purchases).toBe(1);
    expect(events).toEqual([
      { type: 'purchase', payload: { itemId: 'T2', price: 40 } },
      { type: 'equipped', payload: { toolIndex: 1 } },
    ]);
  });

  it('refuses unknown, owned, out-of-order, locked and unaffordable items without side effects', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'purchase');
    ctx.state.coins = 1e6;
    expect(buy(ctx, 'X9')).toEqual({ ok: false, reason: 'unknown-item' });
    expect(buy(ctx, 'T1')).toEqual({ ok: false, reason: 'already-owned' });
    expect(buy(ctx, 'T3')).toEqual({ ok: false, reason: 'out-of-order' });
    expect(buy(ctx, 'Z2')).toEqual({ ok: false, reason: 'out-of-order' });
    expect(buy(ctx, 'A1')).toEqual({ ok: false, reason: 'locked' });
    expect(buy(ctx, 'T2').ok).toBe(true);
    expect(buy(ctx, 'T3')).toEqual({ ok: false, reason: 'locked' });
    expect(buy(ctx, 'T2')).toEqual({ ok: false, reason: 'already-owned' });
    ctx.state.coins = 10;
    expect(buy(ctx, 'Z1')).toEqual({ ok: false, reason: 'unaffordable' });
    expect(ctx.state.coins).toBe(10);
    expect(ctx.state.owned.zones).toBe(0);
    expect(events).toHaveLength(1);
  });

  it('accepts an exact-price purchase', () => {
    const ctx = createTestContext();
    ctx.state.coins = 300;
    expect(buy(ctx, 'Z1').ok).toBe(true);
    expect(ctx.state.coins).toBe(0);
  });

  it('unlocks the zone items after buying land', () => {
    const ctx = createTestContext();
    ctx.state.coins = 1e4;
    expect(checkPurchase(item('A1'), ctx.state)).toEqual({ ok: false, reason: 'locked' });
    buy(ctx, 'Z1');
    expect(ctx.state.owned.zones).toBe(1);
    expect(checkPurchase(item('A1'), ctx.state).ok).toBe(true);
  });

  it('stacks workers with growing prices', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    ctx.state.coins = 1e4;
    expect(buy(ctx, 'A1')).toMatchObject({ ok: true, price: 150 });
    expect(currentPrice(item('A1'), ctx.state)).toBeCloseTo(172.5);
    expect(buy(ctx, 'A1')).toMatchObject({ ok: true });
    expect(ctx.state.owned.workers[0]).toBe(2);
    expect(isOwned(item('A1'), ctx.state)).toBe(false);
  });

  it('applies nets, carrying, movement, value and auto-sell', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 2;
    ctx.state.coins = 1e7;
    for (const id of ['N1', 'C2', 'M2', 'V1', 'W1']) expect(buy(ctx, id).ok).toBe(true);
    expect(ctx.state.owned).toMatchObject({ net: 1, carrying: 1, movement: 1, value: 1, autoSell: true });
    expect(buy(ctx, 'W1')).toEqual({ ok: false, reason: 'already-owned' });
  });
});

describe('sellWorker', () => {
  it('returns half the price of the last unit, lowers the next price and sends an event', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'workerSold');
    ctx.state.owned.zones = 1;
    ctx.state.coins = 1_000;
    buy(ctx, 'A1'); // 150
    buy(ctx, 'A1'); // 172.5
    expect(ctx.state.coins).toBeCloseTo(677.5);
    expect(sellBackValue(0, ctx.state)).toBeCloseTo(86.25);
    const result = sellWorker(ctx, 0);
    expect(result).toMatchObject({ ok: true, refund: 86.25 });
    expect(ctx.state.coins).toBeCloseTo(763.75);
    expect(ctx.state.owned.workers[0]).toBe(1);
    expect(currentPrice(item('A1'), ctx.state)).toBeCloseTo(172.5); // the next unit costs what the sold one did
    expect(ctx.state.stats).toMatchObject({ workersSold: 1, refunded: 86.25, purchases: 2, earned: 0 });
    expect(events).toEqual([
      { type: 'workerSold', payload: { itemId: 'A1', workerIndex: 0, refund: 86.25, owned: 1 } },
    ]);
    expect(sellWorker(ctx, 0)).toMatchObject({ ok: true, refund: 75 });
    expect(ctx.state.owned.workers[0]).toBe(0);
  });

  it('refuses unknown types and types with no unit owned, changing nothing', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'workerSold');
    ctx.state.coins = 10;
    expect(sellWorker(ctx, 0)).toEqual({ ok: false, reason: 'none-owned' });
    expect(sellWorker(ctx, WORKERS.length)).toEqual({ ok: false, reason: 'unknown-worker' });
    expect(sellWorker(ctx, -1)).toEqual({ ok: false, reason: 'unknown-worker' });
    expect(sellWorker(ctx, 0.5)).toEqual({ ok: false, reason: 'unknown-worker' });
    expect(sellBackValue(0, ctx.state)).toBe(0);
    expect(ctx.state.coins).toBe(10);
    expect(ctx.state.stats.workersSold).toBe(0);
    expect(events).toEqual([]);
  });
});

describe('equip', () => {
  it('switches between owned tools only', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'equipped');
    ctx.state.owned.tool = 2;
    expect(equip(ctx, 1)).toBe(true);
    expect(ctx.state.owned.equippedTool).toBe(1);
    expect(equip(ctx, 1)).toBe(true);
    expect(equip(ctx, 3)).toBe(false);
    expect(equip(ctx, -1)).toBe(false);
    expect(equip(ctx, 0.5)).toBe(false);
    expect(events).toHaveLength(1);
  });

  it('clears the active accumulator when the tool changes', () => {
    const ctx = createTestContext();
    ctx.state.owned.tool = 2;
    ctx.state.accumulators.active = 0.75;
    equip(ctx, 2);
    expect(ctx.state.accumulators.active).toBe(0);
  });

  it('clears the active accumulator when a bought tool is auto-equipped', () => {
    const ctx = createTestContext();
    ctx.state.coins = 100;
    ctx.state.accumulators.active = 0.75;
    buy(ctx, 'T2');
    expect(ctx.state.accumulators.active).toBe(0);
  });
});

describe('shop entries', () => {
  it('show owned items, the next two, and hide the rest', () => {
    const { state } = createTestContext();
    const statuses = shopEntries('tools', state).map((e) => e.status);
    expect(statuses.slice(0, 4)).toEqual(['owned', 'available', 'upcoming', 'hidden']);
    expect(statuses).toHaveLength(TOOLS.length);
  });

  it('mark the next item upcoming while its zone is locked', () => {
    const { state } = createTestContext();
    state.owned.tool = 1;
    expect(itemStatus(item('T3'), state)).toBe('upcoming');
    state.owned.zones = 1;
    expect(itemStatus(item('T3'), state)).toBe('available');
  });

  it('show unlocked workers and the next two locked types', () => {
    const { state } = createTestContext();
    state.owned.zones = 1;
    const statuses = shopEntries('workers', state).map((e) => e.status);
    expect(statuses).toEqual(['available', 'upcoming', 'upcoming', 'hidden', 'hidden', 'hidden', 'hidden']);
    expect(statuses).toHaveLength(WORKERS.length);
  });

  it('report prices and affordability', () => {
    const { state } = createTestContext();
    state.coins = 30;
    const [hands, rake] = shopEntries('tools', state);
    expect(hands?.price).toBe(0);
    expect(rake).toMatchObject({ price: 40, affordable: false });
  });
});
