import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { estimatedIncome } from '../sim/income.ts';
import { buy } from '../sim/shop.ts';
import { createTestContext } from '../sim/test-utils.ts';
import { landShortfall } from '../sim/softlock.ts';
import {
  keyStat,
  outOfOlivesHint,
  outOfOlivesText,
  SHOP_TAB_IDS,
  sellView,
  shopCards,
  shopTabLabel,
} from './shop-view.ts';
import { findItem } from '../sim/shop.ts';

/** Looks up an item that must exist. */
function item(id: string) {
  const found = findItem(id);
  if (!found) throw new Error(`missing ${id}`);
  return found;
}

describe('shop tabs', () => {
  it('lists Sell first, then every catalogue tab', () => {
    expect(SHOP_TAB_IDS).toEqual(['sell', 'tools', 'nets', 'carrying', 'movement', 'workers', 'value', 'land']);
  });
});

describe('shopCards', () => {
  it('shows the next two items and hides the rest as ???', () => {
    const { state } = createTestContext();
    const cards = shopCards('tools', state, 1);
    expect(cards[0]).toMatchObject({ id: 'T1', status: 'owned', note: 'Equipped' });
    expect(cards[1]).toMatchObject({ id: 'T2', status: 'available', name: 'Hand rake', price: '40 coins' });
    expect(cards[2]).toMatchObject({ id: 'T3', status: 'upcoming', canBuy: false, note: 'After Hand rake' });
    expect(cards.slice(3).every((c) => c.status === 'hidden' && c.name === '???' && c.price === '')).toBe(true);
  });

  it('dims unaffordable items and says when they become affordable', () => {
    const { state } = createTestContext();
    state.coins = 10;
    const rake = shopCards('tools', state, 2)[1];
    expect(rake).toMatchObject({ canBuy: false, dimmed: true, note: 'Affordable in ~15s' });
    expect(shopCards('tools', state, 0)[1]?.note).toBe('Not affordable yet');
    state.coins = 40;
    expect(shopCards('tools', state, 2)[1]).toMatchObject({ canBuy: true, dimmed: false, note: '' });
  });

  it('counts unsold olives and stops promising a wait once the owned trees are empty', () => {
    const ctx = createTestContext();
    const { state, store } = ctx;
    state.coins = 10;
    state.storage = 30;
    expect(shopCards('tools', state, 2)[1]?.note).toBe('Affordable after selling');
    state.storage = 10;
    expect(shopCards('tools', state, estimatedIncome(state, store))[1]?.note).toMatch(/^Affordable in ~/);
    store.take(0, store.remaining(0)); // Grandpa's Tree, the only owned tree, is bare
    expect(shopCards('tools', state, estimatedIncome(state, store))[1]?.note).toBe('Not affordable yet');
  });

  it('explains zone locks and follows purchases', () => {
    const ctx = createTestContext();
    ctx.state.coins = 1_000;
    const nets = shopCards('nets', ctx.state, 1);
    expect(nets[0]).toMatchObject({ status: 'upcoming', note: 'Needs Z1 The Backyard Orchard (Land)' });
    expect(buy(ctx, 'T2').ok).toBe(true);
    const tools = shopCards('tools', ctx.state, 1);
    expect(tools[0]?.note).toBe('Owned · key 1');
    expect(tools[1]?.note).toBe('Equipped');
    expect(tools[2]).toMatchObject({ id: 'T3', status: 'upcoming', note: 'Needs Z1 The Backyard Orchard (Land)' });
  });

  it('shows the key that really equips each owned tool once more than nine are owned', () => {
    const { state } = createTestContext();
    state.owned.tool = 10;
    state.owned.equippedTool = 10;
    const tools = shopCards('tools', state, 1);
    // Keys 1-9 hold tools 2..10 (T3..T11): T1 and T2 have no key any more.
    expect(tools[0]?.note).toBe('Owned');
    expect(tools[1]?.note).toBe('Owned');
    expect(tools[2]?.note).toBe('Owned · key 1');
    expect(tools[9]?.note).toBe('Owned · key 8');
    expect(tools[10]?.note).toBe('Equipped');
  });

  it('lists land with its trees and olives', () => {
    const { state } = createTestContext();
    expect(shopCards('land', state, 1)[0]).toMatchObject({ id: 'Z1', stat: '20 trees · 60.0 K olives' });
  });
});

describe('worker sell-back', () => {
  it('offers Sell 1 on hired worker types only, for half the price of the last unit', () => {
    const ctx = createTestContext();
    ctx.state.owned.zones = 1;
    expect(shopCards('workers', ctx.state, 0)[0]?.sellBack).toBeNull();
    ctx.state.coins = 1_000;
    buy(ctx, 'A1');
    expect(shopCards('workers', ctx.state, 0)[0]?.sellBack).toEqual({ workerIndex: 0, label: 'Sell 1 (+75 coins)' });
    buy(ctx, 'A1');
    expect(shopCards('workers', ctx.state, 0)[0]?.sellBack?.label).toBe('Sell 1 (+86 coins)');
    expect(shopCards('workers', ctx.state, 0)[1]?.sellBack).toBeNull();
    expect(shopCards('tools', ctx.state, 0).every((c) => c.sellBack === null)).toBe(true);
  });

  it('points the Land card at sell-back when the owned zones are empty and the land is out of reach', () => {
    const ctx = createTestContext();
    ctx.store.take(0, ctx.store.remaining(0));
    ctx.state.coins = 100;
    expect(outOfOlivesHint(landShortfall(ctx.state, ctx.store))).toBe(''); // no worker to sell
    ctx.state.owned.workers[0] = 1;
    const shortfall = landShortfall(ctx.state, ctx.store);
    expect(outOfOlivesHint(shortfall)).toBe(outOfOlivesText());
    expect(shopCards('land', ctx.state, 0, shortfall)[0]).toMatchObject({ id: 'Z1', note: outOfOlivesText() });
    expect(shopCards('land', ctx.state, 0)[0]?.note).toBe('Not affordable yet');
    expect(outOfOlivesHint(null)).toBe('');
  });
});

describe('keyStat', () => {
  it('describes every kind of item', () => {
    const { state } = createTestContext();
    expect(keyStat(item('T2'), state)).toBe('10 olives/s · reach 2.5 m');
    expect(keyStat(item('T3'), state)).toBe('60 olives/s · reach 4 m · uses nets');
    expect(keyStat(item('T11'), state)).toContain('around you');
    expect(keyStat(item('N1'), state)).toBe('×1.5 rate for tools that use nets');
    expect(keyStat(item('C2'), state)).toBe('Holds 600 olives');
    expect(keyStat(item('C11'), state)).toBe('Unlimited · auto-deposit');
    expect(keyStat(item('M2'), state)).toBe('5 m/s');
    expect(keyStat(item('M7'), state)).toBe('35 m/s · fast travel');
    expect(keyStat(item('M8'), state)).toBe('70 m/s · flight');
    expect(keyStat(item('A1'), state)).toBe('+4 olives/s each · 0 hired');
    expect(keyStat(item('V1'), state)).toBe('×1.5 price per olive');
    expect(keyStat(item('W1'), state)).toMatch(/^Sells storage every \d+ s$/);
  });
});

describe('sellView', () => {
  it('shows storage, price, sale value and earnings', () => {
    const { state } = createTestContext();
    expect(sellView(state)).toMatchObject({ storage: '0 olives', canSell: false, carriedNote: '' });
    state.storage = 412;
    state.carried = 3;
    state.owned.value = 1;
    state.stats.earned = 1_284;
    expect(sellView(state)).toEqual({
      storage: '412 olives',
      pricePerOlive: '1.50 coins',
      saleValue: '618 coins',
      canSell: true,
      earned: '1,284 coins',
      carriedNote: '3 olives still in your load: deposit them first',
    });
  });
});

describe('shop in Spanish', () => {
  afterEach(() => setLanguage('en'));

  it('translates tabs, cards, stats and the Sell tab', () => {
    setLanguage('es');
    expect(shopTabLabel('land')).toBe('Tierras');
    const { state } = createTestContext();
    const cards = shopCards('tools', state, 1);
    expect(cards[0]).toMatchObject({ name: 'Manos desnudas', note: 'Equipado' });
    expect(cards[1]).toMatchObject({ name: 'Rastrillo de mano', price: '40 monedas' });
    expect(cards[2]).toMatchObject({ note: 'Después de Rastrillo de mano' });
    expect(keyStat(item('N1'), state)).toBe('×1,5 ritmo con herramientas que usan mantos');
    state.storage = 12_345;
    expect(sellView(state).storage).toBe('12,3 mil aceitunas');
  });
});
