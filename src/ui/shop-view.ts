/**
 * The shop as data (docs/GAME_DESIGN.md § 6.1): tabs, item cards and the Sell tab, computed from the game state with
 * the simulation's shop and economy functions. Pure, so it is unit-tested; `shop.ts` renders it.
 */
import { CARRYING } from '../config/carrying.ts';
import { LAND } from '../config/land.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import { AUTO_SELL, VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import { ZONES } from '../config/zones.ts';
import { formatDuration, formatNumber } from '../core/format.ts';
import { slotForTool } from '../player/bindings.ts';
import { itemAt, pricePerOlive, toolRate } from '../sim/economy.ts';
import { timeUntilAffordable } from '../sim/income.ts';
import {
  SHOP_TABS,
  sellBackValue,
  shopEntries,
  trackItems,
  type ItemStatus,
  type ShopItem,
  type ShopTab,
} from '../sim/shop.ts';
import type { LandShortfall } from '../sim/softlock.ts';
import type { GameState } from '../sim/state.ts';

/** Every tab of the shop overlay, in display order: Sell first, then the catalogue tabs. */
export type ShopTabId = 'sell' | ShopTab;

/** Tabs in display order. */
export const SHOP_TAB_IDS: readonly ShopTabId[] = ['sell', ...SHOP_TABS];

/** Tab titles. */
export const SHOP_TAB_LABELS: Readonly<Record<ShopTabId, string>> = {
  sell: 'Sell',
  tools: 'Tools',
  nets: 'Nets',
  carrying: 'Carrying',
  movement: 'Movement',
  workers: 'Workers',
  value: 'Value',
  land: 'Land',
};

/** The hint on the Land card (and the toast) when the player is out of olives but can sell workers back. */
export const OUT_OF_OLIVES_HINT = 'Out of olives? Sell workers back in the Workers tab';

/** The sell-back button of a worker card. */
export interface SellBackView {
  /** Worker type to sell one unit of. */
  readonly workerIndex: number;
  /** For example `Sell 1 (+75 coins)`. */
  readonly label: string;
}

/** One item card. Hidden items carry no details (they show as "???"). */
export interface ShopCardView {
  readonly id: string;
  readonly status: ItemStatus;
  readonly name: string;
  readonly flavour: string;
  /** The key stat, for example `10 olives/s · reach 2.5 m`. */
  readonly stat: string;
  /** For example `40 coins`; empty for owned and hidden items. */
  readonly price: string;
  /** Whether the Buy button works now. */
  readonly canBuy: boolean;
  /** Dimmed: available but not affordable yet. */
  readonly dimmed: boolean;
  /** A short line under the price: time until affordable, why it is not available, "Equipped"… */
  readonly note: string;
  /** Sell-back button of a worker type with at least one unit hired, else `null`. */
  readonly sellBack: SellBackView | null;
}

/** The Sell tab. */
export interface SellView {
  /** For example `412 olives`. */
  readonly storage: string;
  /** For example `1.5 coins`. */
  readonly pricePerOlive: string;
  /** What Sell all would pay, for example `618 coins`. */
  readonly saleValue: string;
  readonly canSell: boolean;
  /** Lifetime earnings, for example `1,284 coins`. */
  readonly earned: string;
  /** Unsold olives still in the carried load, as a reminder to deposit them first (empty when none). */
  readonly carriedNote: string;
}

/** Coins with the short number format. */
function coins(value: number): string {
  return `${formatNumber(value)} coins`;
}

/** A multiplier such as `×1.5`. */
function times(multiplier: number): string {
  return `×${multiplier}`;
}

/** The key stat of an item (from its config table). */
export function keyStat(item: ShopItem, state: GameState): string {
  switch (item.track) {
    case 'tool': {
      const tool = itemAt(TOOLS, item.index);
      const reach = tool.reachM === null ? 'around you' : `reach ${tool.reachM} m`;
      const nets = tool.usesNets ? ' · uses nets' : '';
      return `${formatNumber(toolRate(state, item.index))} olives/s · ${reach}${nets}`;
    }
    case 'net':
      return `${times(itemAt(NETS, item.index).multiplier)} rate for tools that use nets`;
    case 'carrying': {
      const carrying = itemAt(CARRYING, item.index);
      const holds = Number.isFinite(carrying.capacity)
        ? `Holds ${formatNumber(carrying.capacity)} olives`
        : 'Unlimited';
      return carrying.autoDeposit ? `${holds} · auto-deposit` : holds;
    }
    case 'movement': {
      const movement = itemAt(MOVEMENT, item.index);
      const extra = movement.maxAltitudeM !== null ? ' · flight' : movement.fastTravel ? ' · fast travel' : '';
      return `${movement.speedMps} m/s${extra}`;
    }
    case 'worker': {
      const owned = state.owned.workers[item.index] ?? 0;
      return `+${formatNumber(itemAt(WORKERS, item.index).rate)} olives/s each · ${owned} hired`;
    }
    case 'value':
      return `${times(itemAt(VALUES, item.index).multiplier)} price per olive`;
    case 'autoSell':
      return `Sells storage every ${AUTO_SELL.intervalS} s`;
    case 'land': {
      const zone = itemAt(ZONES, itemAt(LAND, item.index).zone);
      return `${formatNumber(zone.trees)} trees · ${formatNumber(zone.trees * zone.olivesPerTree)} olives`;
    }
  }
}

/** Why an upcoming item cannot be bought yet. */
function upcomingNote(item: ShopItem, state: GameState): string {
  if (item.track !== 'worker' && item.track !== 'autoSell') {
    const previous = trackItems(item.track)[item.index - 1];
    if (previous && previous.index >= ownedIndexFloor(item, state)) return `After ${previous.config.name}`;
  }
  const zone = ZONES[item.config.unlockZone];
  return zone ? `Needs ${zone.id} ${zone.name} (Land)` : 'Locked';
}

/** First index of the track that is not owned yet (workers and the contract: always 0). */
function ownedIndexFloor(item: ShopItem, state: GameState): number {
  const owned = state.owned;
  switch (item.track) {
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
    case 'land':
      return owned.zones;
    default:
      return 0;
  }
}

/** Note of an owned item. */
function ownedNote(item: ShopItem, state: GameState): string {
  if (item.track !== 'tool') return 'Owned';
  if (item.index === state.owned.equippedTool) return 'Equipped';
  const slot = slotForTool(item.index, state.owned.tool);
  return slot === null ? 'Owned' : `Owned · key ${slot + 1}`;
}

/** The note under the price of an available item, from the time until affordable (see `timeUntilAffordable`). */
function priceNote(affordable: boolean, wait: number): string {
  if (affordable) return '';
  if (wait <= 0) return 'Affordable after selling'; // the unsold olives cover the rest
  return Number.isFinite(wait) ? `Affordable in ~${formatDuration(wait)}` : 'Not affordable yet';
}

/** The sell-back button of a worker card, when at least one unit is hired. */
function sellBackView(item: ShopItem, state: GameState): SellBackView | null {
  if (item.track !== 'worker' || (state.owned.workers[item.index] ?? 0) < 1) return null;
  return { workerIndex: item.index, label: `Sell 1 (+${coins(sellBackValue(item.index, state))})` };
}

/**
 * The out-of-olives hint for a land shortfall (`landShortfall` from `sim/softlock.ts`): shown when the player is
 * stuck before the next zone and has workers to sell back; empty otherwise.
 */
export function outOfOlivesHint(shortfall: LandShortfall | null): string {
  return shortfall && shortfall.refundable > 0 ? OUT_OF_OLIVES_HINT : '';
}

/**
 * The cards of a catalogue tab, in display order, at the given income (coins per second, usually
 * `estimatedIncome` from `sim/income.ts`). With a land `shortfall` the next land's card shows the out-of-olives
 * hint as its note.
 */
export function shopCards(
  tab: ShopTab,
  state: GameState,
  income: number,
  shortfall: LandShortfall | null = null,
): ShopCardView[] {
  return shopEntries(tab, state).map((entry): ShopCardView => {
    const { item, status, price, affordable } = entry;
    if (status === 'hidden') {
      return {
        id: item.id,
        status,
        name: '???',
        flavour: '',
        stat: '',
        price: '',
        canBuy: false,
        dimmed: false,
        note: '',
        sellBack: null,
      };
    }
    const details = {
      id: item.id,
      status,
      name: item.config.name,
      flavour: item.config.description,
      sellBack: sellBackView(item, state),
    };
    const stat = keyStat(item, state);
    if (status === 'owned')
      return { ...details, stat, price: '', canBuy: false, dimmed: false, note: ownedNote(item, state) };
    if (status === 'upcoming') {
      return { ...details, stat, price: coins(price), canBuy: false, dimmed: true, note: upcomingNote(item, state) };
    }
    const wait = timeUntilAffordable(state, price, income);
    const hint = shortfall?.land.id === item.id ? outOfOlivesHint(shortfall) : '';
    return {
      ...details,
      stat,
      price: coins(price),
      canBuy: affordable,
      dimmed: !affordable,
      note: hint || priceNote(affordable, wait),
    };
  });
}

/** The Sell tab. */
export function sellView(state: GameState): SellView {
  const price = pricePerOlive(state);
  const decimals = Number.isInteger(price) ? 0 : 2;
  return {
    storage: `${formatNumber(state.storage)} olives`,
    pricePerOlive: `${price < 10_000 ? price.toFixed(decimals) : formatNumber(price)} coins`,
    saleValue: coins(state.storage * price),
    canSell: state.storage > 0,
    earned: coins(state.stats.earned),
    carriedNote:
      state.carried > 0 ? `${formatNumber(state.carried)} olives still in your load: deposit them first` : '',
  };
}
