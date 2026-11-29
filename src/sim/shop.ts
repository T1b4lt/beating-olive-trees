/**
 * The shop catalogue and purchases (see docs/GAME_DESIGN.md § 6.1 and docs/UPGRADES.md).
 *
 * Every item belongs to a *track*. Within a track items are bought in order and each replaces the one before;
 * workers are the exception: every worker type is its own stacking item. The weighbridge contract has its own track
 * so it can be bought independently of the value multipliers, although it is shown in the Value tab.
 */
import { CARRYING } from '../config/carrying.ts';
import { SHOP_VISIBLE_AHEAD } from '../config/constants.ts';
import type { ItemConfig } from '../config/item.ts';
import { LAND } from '../config/land.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import { AUTO_SELL, VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import type { SimContext } from './context.ts';
import { workerPrice, workerRefund } from './economy.ts';
import type { GameState } from './state.ts';

/** Shop tabs, in display order (the Sell tab is not a catalogue tab). */
export type ShopTab = 'tools' | 'nets' | 'carrying' | 'movement' | 'workers' | 'value' | 'land';

/** Purchase sequences. */
export type ItemTrack = 'tool' | 'net' | 'carrying' | 'movement' | 'value' | 'autoSell' | 'worker' | 'land';

/** Catalogue tabs in display order. */
export const SHOP_TABS: readonly ShopTab[] = ['tools', 'nets', 'carrying', 'movement', 'workers', 'value', 'land'];

/** One entry of the catalogue. */
export interface ShopItem {
  /** Same as `config.id`. */
  readonly id: string;
  /** Tab that shows it. */
  readonly tab: ShopTab;
  /** Purchase sequence it belongs to. */
  readonly track: ItemTrack;
  /** Position in its config table (tool index, worker index, land index…). */
  readonly index: number;
  /** The config row. */
  readonly config: ItemConfig;
}

/** Builds catalogue entries for one config table. */
function entries(tab: ShopTab, track: ItemTrack, table: readonly ItemConfig[]): ShopItem[] {
  return table.map((config, index) => ({ id: config.id, tab, track, index, config }));
}

/** Every item, grouped by tab in display order. Starting gear (price 0) is included and owned from the start. */
export const CATALOGUE: readonly ShopItem[] = [
  ...entries('tools', 'tool', TOOLS),
  ...entries('nets', 'net', NETS),
  ...entries('carrying', 'carrying', CARRYING),
  ...entries('movement', 'movement', MOVEMENT),
  ...entries('workers', 'worker', WORKERS),
  ...entries('value', 'value', VALUES),
  ...entries('value', 'autoSell', [AUTO_SELL]),
  ...entries('land', 'land', LAND),
];

const BY_ID = new Map(CATALOGUE.map((item) => [item.id, item]));

/** Finds a catalogue item by id. */
export function findItem(id: string): ShopItem | undefined {
  return BY_ID.get(id);
}

/** Items of a sequenced track, in order. */
export function trackItems(track: ItemTrack): readonly ShopItem[] {
  return CATALOGUE.filter((item) => item.track === track);
}

/** How many items of a sequenced track are owned (starting gear counts). Workers return 0: they stack. */
export function ownedCount(track: ItemTrack, state: GameState): number {
  const owned = state.owned;
  switch (track) {
    case 'tool':
      return owned.tool + 1;
    case 'carrying':
      return owned.carrying + 1;
    case 'movement':
      return owned.movement + 1;
    case 'net':
      return owned.net;
    case 'value':
      return owned.value;
    case 'autoSell':
      return owned.autoSell ? 1 : 0;
    case 'land':
      return owned.zones;
    case 'worker':
      return 0;
  }
}

/** Whether a (non-worker) item is owned. Workers are never "owned": another unit can always be bought. */
export function isOwned(item: ShopItem, state: GameState): boolean {
  return item.track !== 'worker' && item.index < ownedCount(item.track, state);
}

/** Whether the zone that unlocks the item is owned. */
export function isUnlocked(item: ShopItem, state: GameState): boolean {
  return item.config.unlockZone <= state.owned.zones;
}

/** Current price: the config price, or the grown price of the next unit for workers. */
export function currentPrice(item: ShopItem, state: GameState): number {
  if (item.track === 'worker') return workerPrice(item.index, state.owned.workers[item.index] ?? 0);
  return item.config.price;
}

/** The next item to buy in a sequenced track, or `undefined` when the track is complete (or for workers). */
export function nextItem(track: ItemTrack, state: GameState): ShopItem | undefined {
  if (track === 'worker') return undefined;
  return trackItems(track)[ownedCount(track, state)];
}

/** Why a purchase was refused. */
export type BuyFailure = 'unknown-item' | 'already-owned' | 'out-of-order' | 'locked' | 'unaffordable';

/** Result of {@link buy}. */
export type BuyResult =
  | { readonly ok: true; readonly item: ShopItem; readonly price: number }
  | { readonly ok: false; readonly reason: BuyFailure };

/** Checks whether `item` can be bought now, without changing anything. Returns the price on success. */
export function checkPurchase(item: ShopItem, state: GameState): BuyResult {
  if (isOwned(item, state)) return { ok: false, reason: 'already-owned' };
  if (item.track !== 'worker' && item.index !== ownedCount(item.track, state)) {
    return { ok: false, reason: 'out-of-order' };
  }
  if (!isUnlocked(item, state)) return { ok: false, reason: 'locked' };
  const price = currentPrice(item, state);
  if (state.coins < price) return { ok: false, reason: 'unaffordable' };
  return { ok: true, item, price };
}

/** Applies the effect of an item to the owned items. */
function grant(item: ShopItem, state: GameState): void {
  const owned = state.owned;
  switch (item.track) {
    case 'tool':
      owned.tool = item.index;
      owned.equippedTool = item.index; // the best tool is auto-equipped on purchase
      state.accumulators.active = 0; // a fraction built up with the old tool is not carried over
      return;
    case 'carrying':
      owned.carrying = item.index;
      return;
    case 'movement':
      owned.movement = item.index;
      return;
    case 'net':
      owned.net = item.index + 1;
      return;
    case 'value':
      owned.value = item.index + 1;
      return;
    case 'autoSell':
      owned.autoSell = true;
      return;
    case 'land':
      owned.zones = item.index + 1;
      return;
    case 'worker':
      owned.workers[item.index] = (owned.workers[item.index] ?? 0) + 1;
      return;
  }
}

/**
 * Buys one item (or one worker unit) by id. The request is validated first: unknown, owned, out-of-order, locked
 * and unaffordable items are refused and nothing changes. On success the price is paid, the item takes effect and a
 * `purchase` event is sent (plus `equipped` for tools).
 */
export function buy(ctx: SimContext, itemId: string): BuyResult {
  const item = findItem(itemId);
  if (!item) return { ok: false, reason: 'unknown-item' };
  const result = checkPurchase(item, ctx.state);
  if (!result.ok) return result;
  ctx.state.coins -= result.price;
  ctx.state.stats.purchases += 1;
  grant(item, ctx.state);
  ctx.events.emit('purchase', { itemId: item.id, price: result.price });
  if (item.track === 'tool') ctx.events.emit('equipped', { toolIndex: item.index });
  return result;
}

/** Why a worker sell-back was refused. */
export type SellWorkerFailure = 'unknown-worker' | 'none-owned';

/** Result of {@link sellWorker}. */
export type SellWorkerResult =
  | { readonly ok: true; readonly item: ShopItem; readonly refund: number }
  | { readonly ok: false; readonly reason: SellWorkerFailure };

/** Coins that selling back one unit of the worker type would return now (0 when none is owned). */
export function sellBackValue(workerIndex: number, state: GameState): number {
  return workerRefund(workerIndex, state.owned.workers[workerIndex] ?? 0);
}

/**
 * Sells back one unit of a worker type (docs/UPGRADES.md § 5): returns `WORKER_REFUND_RATE` of the price paid for
 * the last unit, so the next unit costs what that one did. Unknown types and types with no unit owned are refused
 * and nothing changes. On success a `workerSold` event is sent.
 */
export function sellWorker(ctx: SimContext, workerIndex: number): SellWorkerResult {
  const item = trackItems('worker').find((w) => w.index === workerIndex);
  if (!item) return { ok: false, reason: 'unknown-worker' };
  const { state } = ctx;
  const owned = state.owned.workers[workerIndex] ?? 0;
  if (owned < 1) return { ok: false, reason: 'none-owned' };
  const refund = workerRefund(workerIndex, owned);
  state.owned.workers[workerIndex] = owned - 1;
  state.coins += refund;
  state.stats.workersSold += 1;
  state.stats.refunded += refund;
  ctx.events.emit('workerSold', { itemId: item.id, workerIndex, refund, owned: owned - 1 });
  return { ok: true, item, refund };
}

/**
 * Equips an owned tool. Returns `false` (and changes nothing) for a tool that is not owned. Switching tools clears
 * the active harvest accumulator, so a fraction built up with the old tool is not carried over.
 */
export function equip(ctx: SimContext, toolIndex: number): boolean {
  if (!Number.isInteger(toolIndex) || toolIndex < 0 || toolIndex > ctx.state.owned.tool) return false;
  if (ctx.state.owned.equippedTool !== toolIndex) {
    ctx.state.owned.equippedTool = toolIndex;
    ctx.state.accumulators.active = 0;
    ctx.events.emit('equipped', { toolIndex });
  }
  return true;
}

/**
 * How an item shows in the shop:
 * - `owned`: bought already;
 * - `available`: can be bought now (if affordable);
 * - `upcoming`: one of the next items of its track, shown but not buyable yet (an earlier item first, or its zone is
 *   not owned);
 * - `hidden`: further ahead, shown as "???".
 */
export type ItemStatus = 'owned' | 'available' | 'upcoming' | 'hidden';

/** One row of a shop tab. */
export interface ShopEntry {
  /** The item. */
  readonly item: ShopItem;
  /** How it shows. */
  readonly status: ItemStatus;
  /** Current price. */
  readonly price: number;
  /** Whether the player has the coins for it right now. */
  readonly affordable: boolean;
}

/** Status of an item in the shop. */
export function itemStatus(item: ShopItem, state: GameState): ItemStatus {
  if (isOwned(item, state)) return 'owned';
  if (item.track === 'worker') {
    if (isUnlocked(item, state)) return 'available';
    const lockedBefore = trackItems('worker').filter((w) => w.index < item.index && !isUnlocked(w, state)).length;
    return lockedBefore < SHOP_VISIBLE_AHEAD ? 'upcoming' : 'hidden';
  }
  const ahead = item.index - ownedCount(item.track, state);
  if (ahead === 0 && isUnlocked(item, state)) return 'available';
  return ahead < SHOP_VISIBLE_AHEAD ? 'upcoming' : 'hidden';
}

/** The rows of a shop tab, in display order. */
export function shopEntries(tab: ShopTab, state: GameState): ShopEntry[] {
  return CATALOGUE.filter((item) => item.tab === tab).map((item) => {
    const price = currentPrice(item, state);
    return { item, status: itemStatus(item, state), price, affordable: state.coins >= price };
  });
}
