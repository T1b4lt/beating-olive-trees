/**
 * Income estimates for the shop (see docs/GAME_DESIGN.md § 6.1): "time until affordable at the current income".
 *
 * Coins arrive in bursts (a sale at the shop), so a measured income would jump around. Instead the estimate uses the
 * same model as the balance bot (docs/ECONOMY.md § 4.1): the equipped tool's rate for the share of time spent
 * harvesting (`BOT_ACTIVE_EFFICIENCY`; the rest is walking and depositing), plus every worker, at the current price
 * per olive. Once the owned zones are empty there is nothing left to harvest, so the income is 0. Olives already
 * harvested but not sold yet (carried or in storage) count as coins to come.
 */
import { BOT_ACTIVE_EFFICIENCY } from '../config/balance.ts';
import type { TreeStore } from '../world/tree-store.ts';
import { pricePerOlive, toolRate, workerRate } from './economy.ts';
import type { GameState } from './state.ts';

/** Olives left on the trees of every owned zone. */
export function ownedOlivesLeft(state: GameState, store: TreeStore): number {
  let left = 0;
  for (let zone = 0; zone <= Math.min(state.owned.zones, store.zoneCount - 1); zone++)
    left += store.zoneRemaining(zone);
  return left;
}

/**
 * Estimated coins per second from active harvesting (at `activeShare` of the time) and workers. 0 when no owned
 * tree has olives left.
 */
export function estimatedIncome(
  state: GameState,
  store: TreeStore,
  activeShare: number = BOT_ACTIVE_EFFICIENCY,
): number {
  if (!(ownedOlivesLeft(state, store) > 0)) return 0;
  return (toolRate(state) * activeShare + workerRate(state)) * pricePerOlive(state);
}

/** What the olives harvested but not sold yet (carried and in storage) would pay at the current price. */
export function unsoldValue(state: GameState): number {
  return (state.carried + state.storage) * pricePerOlive(state);
}

/**
 * Seconds until the player can afford `price` at `income` coins per second, counting the unsold olives as coins to
 * come: 0 when coins and unsold olives already cover it, `Infinity` when they do not and the income is not positive.
 */
export function timeUntilAffordable(state: GameState, price: number, income: number): number {
  const missing = price - state.coins - unsoldValue(state);
  if (missing <= 0) return 0;
  if (!(income > 0)) return Infinity;
  return missing / income;
}
