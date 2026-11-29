/** Fun conversions for the statistics screen (see docs/ECONOMY.md § 8). */
import { KG_PER_LITRE, OLIVES_PER_KG } from '../config/constants.ts';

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
