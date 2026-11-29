/**
 * Worker harvesting (see docs/ECONOMY.md § 2).
 *
 * Workers take olives from owned trees in tree-id order, which is radial order, starting at the worker frontier
 * (the lowest id that may still have olives). They ignore carrying and movement and deliver straight to storage.
 */
import { floorWithTolerance } from '../core/math.ts';
import type { SimContext } from './context.ts';
import { workerRate } from './economy.ts';

/** Runs `dtS` seconds of worker harvesting. Returns the whole olives delivered to storage. */
export function workersStep(ctx: SimContext, dtS: number): number {
  const { state, store } = ctx;
  const rate = workerRate(state);
  if (rate <= 0) {
    state.accumulators.workers = 0;
    return 0;
  }
  const desired = rate * dtS + state.accumulators.workers;
  const whole = floorWithTolerance(desired);
  const end = store.zoneRange(Math.min(state.owned.zones, store.zoneCount - 1)).end;
  let frontier = state.workerFrontier;
  let left = whole;
  while (frontier < end && (left > 0 || store.remaining(frontier) === 0)) {
    left -= store.take(frontier, left);
    if (store.remaining(frontier) > 0) break;
    frontier++;
  }
  const taken = whole - left;
  state.workerFrontier = frontier;
  state.accumulators.workers = taken === whole ? Math.max(0, desired - whole) : 0;
  state.storage += taken;
  state.stats.harvested += taken;
  if (taken > 0) ctx.events.emit('workersHarvested', { amount: taken, frontier });
  return taken;
}
