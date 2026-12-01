/** Fun conversions for the statistics screen (see docs/ECONOMY.md § 8). */
import { KG_PER_LITRE, OLIVES_PER_KG } from '../config/constants.ts';
import type { GameState } from './state.ts';

/** Kilograms of olives. */
export function olivesToKg(olives: number): number {
  return olives / OLIVES_PER_KG;
}

/** Litres of oil pressed from the olives. */
export function olivesToLitres(olives: number): number {
  return olivesToKg(olives) / KG_PER_LITRE;
}

/** Coins per minute for a given income per second. */
export function perMinute(perSecond: number): number {
  return perSecond * 60;
}

/** Adds walked (or driven) distance to the lifetime statistics. Ignores amounts that are not positive and finite. */
export function addDistance(state: GameState, metres: number): void {
  if (metres > 0 && Number.isFinite(metres)) state.stats.distanceM += metres;
}

/** The lifetime figures of the statistics overlay and the final statistics screen (docs/GAME_DESIGN.md § 8, § 10). */
export interface StatisticsSummary {
  /** Play time: the completion time once the game is complete, else the time played so far. */
  readonly timeS: number;
  readonly harvested: number;
  /** Kilograms of olives harvested. */
  readonly kg: number;
  /** Litres of oil those olives make. */
  readonly litres: number;
  /** Coins earned from sales. */
  readonly earned: number;
  /** Distance travelled, in metres. */
  readonly distanceM: number;
  /** Every purchase, worker units included. */
  readonly purchases: number;
  /** Tools bought (bare hands are not bought). */
  readonly toolsBought: number;
  /** Worker units owned now, of every type. */
  readonly workers: number;
}

/** Sums up the lifetime statistics of a game. */
export function statisticsSummary(state: GameState): StatisticsSummary {
  const { stats } = state;
  return {
    timeS: state.completedAt ?? state.timePlayedS,
    harvested: stats.harvested,
    kg: olivesToKg(stats.harvested),
    litres: olivesToLitres(stats.harvested),
    earned: stats.earned,
    distanceM: stats.distanceM,
    purchases: stats.purchases,
    toolsBought: state.owned.tool,
    workers: state.owned.workers.reduce((sum, n) => sum + n, 0),
  };
}
