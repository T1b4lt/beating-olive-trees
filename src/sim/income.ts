/**
 * Income estimates for the shop (see docs/GAME_DESIGN.md § 6.1): "time until affordable at the current income".
 *
 * Coins arrive in bursts (a sale at the shop), so a measured income would jump around. Instead the estimate uses the
 * same model as the balance bot (docs/ECONOMY.md § 4.1): the equipped tool's rate for the share of time spent
 * harvesting (`BOT_ACTIVE_EFFICIENCY`; the rest is walking and depositing), plus every worker, at the current price
 * per olive.
 */
import { BOT_ACTIVE_EFFICIENCY } from '../config/balance.ts';
import { pricePerOlive, toolRate, workerRate } from './economy.ts';
import type { GameState } from './state.ts';

/** Estimated coins per second from active harvesting (at `activeShare` of the time) and workers. */
export function estimatedIncome(state: GameState, activeShare: number = BOT_ACTIVE_EFFICIENCY): number {
  return (toolRate(state) * activeShare + workerRate(state)) * pricePerOlive(state);
}

/**
 * Seconds until the player can afford `price`: 0 when they already can, `Infinity` when the income is not
 * positive. Coins only (unsold storage is not counted: it has to be sold first).
 */
export function timeUntilAffordable(state: GameState, price: number, income: number = estimatedIncome(state)): number {
  const missing = price - state.coins;
  if (missing <= 0) return 0;
  if (!(income > 0)) return Infinity;
  return missing / income;
}
