/**
 * The greedy balance bot (see docs/ECONOMY.md § 4.1), running on the real config and sim functions.
 *
 * Each step of `BOT_STEP_S` seconds it harvests for `BOT_ACTIVE_EFFICIENCY` of the step with the equipped tool (the
 * rest models walking and depositing), lets the workers run for the whole step, deposits and sells at once, and then
 * buys greedily:
 *
 * 1. the next zone, as soon as the owned olives would run out within `BOT_ZONE_LOOKAHEAD_S`;
 * 2. otherwise the rate upgrade (tool, net, value, one worker unit) with the shortest payback = price / Δincome,
 *    waiting for it if it is not affordable yet;
 * 3. efficiency items (carrying, movement, auto-sell), which do not change its rate, as soon as they cost at most
 *    `BOT_EFFICIENCY_BUDGET_S` of income and nothing more urgent is pending.
 *
 * The `workerSpammer` strategy models the player of the Zone 6 softlock report: it puts every coin into workers
 * (the best payback first, then the other rate upgrades), never saves for land, and only buys the next zone once
 * the owned zones are empty, selling workers back (the least olives per refunded coin first) when it is short.
 *
 * The grove is an aggregate `TreeStore` with one virtual tree per zone; per-tree detail does not change the economy.
 */
import {
  BOT_ACTIVE_EFFICIENCY,
  BOT_EFFICIENCY_BUDGET_S,
  BOT_MAX_TIME_S,
  BOT_STEP_S,
  BOT_ZONE_LOOKAHEAD_S,
} from '../config/balance.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import { VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import { TOTAL_OLIVES, ZONES } from '../config/zones.ts';
import { createAggregateTreeStore } from '../world/aggregate-tree-store.ts';
import type { SimContext } from './context.ts';
import { createSimContext } from './context.ts';
import { itemAt, pricePerOlive, toolRate, workerRate, workerRefund } from './economy.ts';
import { harvestStep } from './harvest.ts';
import { deposit, sellAll } from './inventory.ts';
import { progressionStep } from './progression.ts';
import type { ItemTrack, ShopItem } from './shop.ts';
import { buy, currentPrice, findItem, isUnlocked, nextItem, sellWorker } from './shop.ts';
import type { GameState } from './state.ts';
import { workersStep } from './workers.ts';

/** One purchase made by the bot. */
export interface BotPurchase {
  /** Simulated time of the purchase, in seconds. */
  readonly timeS: number;
  /** Item id. */
  readonly itemId: string;
  /** Track of the item. */
  readonly track: ItemTrack;
  /** Price paid. */
  readonly price: number;
  /** Whether this was the first purchase of the item (always true except for further worker units). */
  readonly first: boolean;
}

/** One worker unit sold back by the bot. */
export interface BotSellBack {
  /** Simulated time of the sale, in seconds. */
  readonly timeS: number;
  /** Worker id. */
  readonly itemId: string;
  /** Coins returned. */
  readonly refund: number;
}

/** How the bot spends its coins. */
export type BotStrategy = 'greedy' | 'workerSpammer';

/** Outcome of a bot run. */
export interface BotResult {
  /** Whether every olive was harvested before `maxTimeS`. */
  readonly completed: boolean;
  /** Simulated seconds when the run stopped. */
  readonly timeS: number;
  /** Fraction of all olives harvested. */
  readonly harvestedFraction: number;
  /** Every purchase, in order. */
  readonly purchases: readonly BotPurchase[];
  /** Every worker unit sold back, in order (the greedy strategy never sells). */
  readonly sellBacks: readonly BotSellBack[];
  /** Units owned per worker type at the end. */
  readonly workersOwned: readonly { readonly id: string; readonly owned: number }[];
  /** Seconds in which the carried load filled up during the harvest (the carrying gear was too small). */
  readonly capacityLimitedS: number;
  /** Final game state. */
  readonly state: GameState;
}

/** Tunable knobs of a bot run (defaults come from `config/balance.ts`). */
export interface BotOptions {
  /** Fraction of each step spent harvesting. */
  readonly activeEfficiency?: number;
  /** Zone purchase lookahead in seconds. */
  readonly zoneLookaheadS?: number;
  /** Income budget in seconds for efficiency items. */
  readonly efficiencyBudgetS?: number;
  /** Step length in seconds. */
  readonly stepS?: number;
  /** Safety stop in seconds. */
  readonly maxTimeS?: number;
  /** Spending strategy (default `greedy`). */
  readonly strategy?: BotStrategy;
  /** Called after every step with the live state (for timelines such as the time of day in `just simulate`). */
  readonly onStep?: (state: Readonly<GameState>) => void;
}

/** A purchase the bot is considering. */
interface Candidate {
  readonly item: ShopItem;
  readonly price: number;
  /** Seconds to earn the price back from the income it adds; 0 for must-buy items. */
  readonly payback: number;
}

/** Olives left in the zones the bot owns. */
function ownedOlivesLeft(ctx: SimContext): number {
  let sum = 0;
  for (let zone = 0; zone <= ctx.state.owned.zones; zone++) sum += ctx.store.zoneRemaining(zone);
  return sum;
}

/** Ids (= zone indices in the aggregate store) of owned zones with olives left. */
function harvestTargets(ctx: SimContext): number[] {
  const targets: number[] = [];
  for (let zone = 0; zone <= ctx.state.owned.zones; zone++) if (ctx.store.zoneRemaining(zone) > 0) targets.push(zone);
  return targets;
}

/** Wraps an item and its payback into a candidate. */
function candidate(item: ShopItem | undefined, state: GameState, gainPerS: number): Candidate | undefined {
  if (!item || !isUnlocked(item, state)) return undefined;
  const price = currentPrice(item, state);
  return { item, price, payback: gainPerS > 0 ? price / gainPerS : Infinity };
}

/** The rate upgrades on offer, scored by payback. */
function rateCandidates(ctx: SimContext, efficiency: number): Candidate[] {
  const { state } = ctx;
  const price = pricePerOlive(state);
  const income = (toolRate(state) * efficiency + workerRate(state)) * price;
  const list: (Candidate | undefined)[] = [];

  const tool = nextItem('tool', state);
  if (tool) {
    const gain = (toolRate(state, tool.index) - toolRate(state)) * efficiency * price;
    list.push(candidate(tool, state, gain));
  }
  const net = nextItem('net', state);
  if (net && itemAt(TOOLS, state.owned.equippedTool).usesNets) {
    const gain = toolRate(state) * (itemAt(NETS, net.index).multiplier - 1) * efficiency * price;
    list.push(candidate(net, state, gain));
  }
  const value = nextItem('value', state);
  if (value) list.push(candidate(value, state, income * (itemAt(VALUES, value.index).multiplier - 1)));
  WORKERS.forEach((worker) => {
    const item = findItem(worker.id);
    list.push(candidate(item, state, worker.rate * price));
  });
  return list.filter((c): c is Candidate => c !== undefined);
}

/** The next zone, if the bot should buy it now. */
function zoneCandidate(ctx: SimContext, ratePerS: number, lookaheadS: number): Candidate | undefined {
  const land = nextItem('land', ctx.state);
  if (!land || ownedOlivesLeft(ctx) >= ratePerS * lookaheadS) return undefined;
  return { item: land, price: currentPrice(land, ctx.state), payback: 0 };
}

/** The cheapest affordable efficiency item within budget, if any. */
function efficiencyCandidate(ctx: SimContext, budgetCoins: number): Candidate | undefined {
  const tracks: ItemTrack[] = ['carrying', 'movement', 'autoSell'];
  return tracks
    .map((track) => candidate(nextItem(track, ctx.state), ctx.state, 0))
    .filter((c): c is Candidate => c !== undefined && c.price <= budgetCoins && c.price <= ctx.state.coins)
    .sort((a, b) => a.price - b.price)[0];
}

/**
 * Sells back worker units, the least olives per refunded coin first, until the coins cover `price` or no worker is
 * left. Returns the sales.
 */
function sellBackFor(ctx: SimContext, price: number): BotSellBack[] {
  const sales: BotSellBack[] = [];
  const { state } = ctx;
  while (state.coins < price) {
    let pick = -1;
    let pickScore = Infinity;
    WORKERS.forEach((worker, i) => {
      const owned = state.owned.workers[i] ?? 0;
      if (owned < 1) return;
      const score = worker.rate / workerRefund(i, owned);
      if (score < pickScore) {
        pick = i;
        pickScore = score;
      }
    });
    if (pick < 0) break;
    const result = sellWorker(ctx, pick);
    if (!result.ok) break;
    sales.push({ timeS: state.timePlayedS, itemId: result.item.id, refund: result.refund });
  }
  return sales;
}

/** Runs the bot until the grove is empty or `maxTimeS` is reached. */
export function runBalanceBot(options: BotOptions = {}): BotResult {
  const efficiency = options.activeEfficiency ?? BOT_ACTIVE_EFFICIENCY;
  const lookaheadS = options.zoneLookaheadS ?? BOT_ZONE_LOOKAHEAD_S;
  const budgetS = options.efficiencyBudgetS ?? BOT_EFFICIENCY_BUDGET_S;
  const stepS = options.stepS ?? BOT_STEP_S;
  const maxTimeS = options.maxTimeS ?? BOT_MAX_TIME_S;
  const strategy = options.strategy ?? 'greedy';

  const ctx = createSimContext(createAggregateTreeStore(ZONES));
  const { state } = ctx;
  const purchases: BotPurchase[] = [];
  const sellBacks: BotSellBack[] = [];
  let capacityLimitedS = 0;

  const purchase = (c: Candidate): void => {
    const first = c.item.track !== 'worker' || (state.owned.workers[c.item.index] ?? 0) === 0;
    const result = buy(ctx, c.item.id);
    if (!result.ok) throw new Error(`Bot could not buy ${c.item.id}: ${result.reason}`);
    purchases.push({ timeS: state.timePlayedS, itemId: c.item.id, track: c.item.track, price: result.price, first });
  };

  /** One shopping round of the worker spammer. */
  const spam = (): void => {
    const land = nextItem('land', state);
    if (land && ownedOlivesLeft(ctx) === 0) {
      const price = currentPrice(land, state);
      sellBacks.push(...sellBackFor(ctx, price));
      if (state.coins >= price) purchase({ item: land, price, payback: 0 });
    }
    for (;;) {
      const candidates = rateCandidates(ctx, efficiency).sort((a, b) => a.payback - b.payback);
      const best =
        candidates.find((c) => c.item.track === 'worker' && c.price <= state.coins) ??
        candidates.find((c) => c.price <= state.coins);
      const income = (toolRate(state) * efficiency + workerRate(state)) * pricePerOlive(state);
      const next = best ?? efficiencyCandidate(ctx, income * budgetS);
      if (!next) break;
      purchase(next);
    }
  };

  while (ctx.store.totalRemaining() > 0 && state.timePlayedS < maxTimeS) {
    const harvest = harvestStep(ctx, harvestTargets(ctx), stepS * efficiency);
    if (harvest.blocked === 'full') capacityLimitedS += stepS;
    deposit(ctx);
    workersStep(ctx, stepS);
    sellAll(ctx);
    state.timePlayedS += stepS;
    progressionStep(ctx);
    options.onStep?.(state);

    if (strategy === 'workerSpammer') {
      spam();
      continue;
    }

    for (;;) {
      // Recomputed on every pass: a purchase earlier in this loop may have raised the rate.
      const ratePerS = toolRate(state) * efficiency + workerRate(state);
      const zone = zoneCandidate(ctx, ratePerS, lookaheadS);
      const best = zone ?? rateCandidates(ctx, efficiency).sort((a, b) => a.payback - b.payback)[0];
      if (best && best.price <= state.coins) {
        purchase(best);
        continue;
      }
      if (zone) break; // save up for the zone
      const income = ratePerS * pricePerOlive(state);
      const extra = efficiencyCandidate(ctx, income * budgetS);
      if (!extra) break;
      purchase(extra);
    }
  }

  return {
    completed: ctx.store.totalRemaining() === 0,
    timeS: state.timePlayedS,
    harvestedFraction: 1 - ctx.store.totalRemaining() / TOTAL_OLIVES,
    purchases,
    sellBacks,
    workersOwned: WORKERS.map((w, i) => ({ id: w.id, owned: state.owned.workers[i] ?? 0 })),
    capacityLimitedS,
    state,
  };
}

/**
 * Gaps in seconds between consecutive purchases of a run, counting from the start (0) and up to the end of the run
 * (`timeS`), so the wait after the last purchase is included. A run without purchases has one gap: its whole length.
 */
export function purchaseGaps(result: Pick<BotResult, 'purchases' | 'timeS'>): number[] {
  const times = [0, ...result.purchases.map((p) => p.timeS), result.timeS];
  return times.slice(1).map((t, i) => t - (times[i] ?? 0));
}

/** The longest gap of {@link purchaseGaps} (0 for an empty run). */
export function longestPurchaseGap(result: Pick<BotResult, 'purchases' | 'timeS'>): number {
  return Math.max(0, ...purchaseGaps(result));
}
