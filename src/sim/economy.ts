/** Derived economy values: price per olive, rates, capacity and worker prices (see docs/ECONOMY.md § 2). */
import { CARRYING } from '../config/carrying.ts';
import { BASE_PRICE, WORKER_PRICE_GROWTH, WORKER_REFUND_RATE } from '../config/constants.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import { VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import type { GameState } from './state.ts';

/** Returns `table[index]`, or throws if the index is out of range (a corrupt state is a bug, not a fallback). */
export function itemAt<T>(table: readonly T[], index: number): T {
  const item = table[index];
  if (item === undefined) throw new RangeError(`No item at index ${index}`);
  return item;
}

/** Product of the first `count` multipliers of a table. */
function productOf(table: readonly { readonly multiplier: number }[], count: number): number {
  return table.slice(0, count).reduce((m, item) => m * item.multiplier, 1);
}

/** Coins per olive: `BASE_PRICE × Π valueMultipliers`. */
export function pricePerOlive(state: GameState): number {
  return BASE_PRICE * productOf(VALUES, state.owned.value);
}

/** Combined multiplier of the owned nets. */
export function netMultiplier(state: GameState): number {
  return productOf(NETS, state.owned.net);
}

/** Olives per second of a tool, including nets if it uses them. Defaults to the equipped tool. */
export function toolRate(state: GameState, toolIndex: number = state.owned.equippedTool): number {
  const tool = itemAt(TOOLS, toolIndex);
  return tool.rate * (tool.usesNets ? netMultiplier(state) : 1);
}

/** Olives per second of all workers together: `Σ owned × rate`. */
export function workerRate(state: GameState): number {
  return WORKERS.reduce((sum, worker, i) => sum + (state.owned.workers[i] ?? 0) * worker.rate, 0);
}

/** Price of the next unit of a worker type when `owned` units are owned: `basePrice × 1.15ⁿ`. */
export function workerPrice(workerIndex: number, owned: number): number {
  return itemAt(WORKERS, workerIndex).price * WORKER_PRICE_GROWTH ** owned;
}

/**
 * Coins returned for selling back one unit of a worker type when `owned` units are owned: `WORKER_REFUND_RATE` of
 * the price paid for the last unit, `basePrice × 1.15ⁿ⁻¹ × 0.5`. 0 when none is owned.
 */
export function workerRefund(workerIndex: number, owned: number): number {
  if (!(owned >= 1)) return 0;
  return workerPrice(workerIndex, owned - 1) * WORKER_REFUND_RATE;
}

/** Coins returned for selling back every worker unit owned (the sum of each unit's refund). */
export function totalWorkerRefund(state: GameState): number {
  let sum = 0;
  WORKERS.forEach((_, i) => {
    for (let n = state.owned.workers[i] ?? 0; n >= 1; n--) sum += workerRefund(i, n);
  });
  return sum;
}

/** Maximum carried load of the current carrying item. */
export function carryCapacity(state: GameState): number {
  return itemAt(CARRYING, state.owned.carrying).capacity;
}

/** Base walking speed of the current movement item, in m/s. */
export function movementSpeed(state: GameState): number {
  return itemAt(MOVEMENT, state.owned.movement).speedMps;
}

/** Whether the player has at least `price` coins. */
export function canAfford(state: GameState, price: number): boolean {
  return state.coins >= price;
}
