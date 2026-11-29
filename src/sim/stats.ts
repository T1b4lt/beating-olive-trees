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
