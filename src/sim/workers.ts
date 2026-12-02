/**
 * Worker harvesting (see docs/ECONOMY.md § 2).
 *
 * Workers ignore carrying and movement and deliver straight to storage, at `workerRate` olives per second in total.
 * Which trees they empty depends on the context:
 *
 * - **Crews** (with `ctx.sites`, the game): every hired worker type is one crew with a tree of its own
 *   (`state.workerSites`). It takes its share of the olives (units × rate) from that tree; when the tree is empty it
 *   moves to the next tree of the same parcel, then to the nearest parcel with olives that no other crew works, and
 *   only when there is none close by to the lowest tree id that still has olives. The crews never look at the player.
 * - **Frontier** (without sites, the zone-level balance simulator): olives are taken in tree-id order, which is radial
 *   order, starting at the worker frontier.
 *
 * Either way the total is the same, so the economy does not depend on which trees the crews pick. `workerFrontier`
 * stays the lowest id that may still have olives.
 */
import { WORKERS } from '../config/workers.ts';
import { floorWithTolerance } from '../core/math.ts';
import type { WorkSites } from '../world/tree-store.ts';
import type { SimContext } from './context.ts';
import { workerRate } from './economy.ts';

/** Runs `dtS` seconds of worker harvesting. Returns the whole olives delivered to storage. */
export function workersStep(ctx: SimContext, dtS: number): number {
  const { state, store } = ctx;
  const rate = workerRate(state);
  if (rate <= 0) {
    state.accumulators.workers = 0;
    state.workerSites.length = 0;
    return 0;
  }
  const desired = rate * dtS + state.accumulators.workers;
  const whole = floorWithTolerance(desired);
  const end = store.zoneRange(Math.min(state.owned.zones, store.zoneCount - 1)).end;
  let taken: number;
  if (ctx.sites) {
    taken = crewsTake(ctx, ctx.sites, end, whole);
    state.workerFrontier = advanceFrontier(ctx, end);
  } else {
    const result = store.takeFromFrontier(state.workerFrontier, end, whole);
    taken = result.taken;
    state.workerFrontier = result.frontier;
  }
  state.accumulators.workers = taken === whole ? Math.max(0, desired - whole) : 0;
  state.storage += taken;
  state.stats.harvested += taken;
  if (taken > 0) ctx.events.emit('workersHarvested', { amount: taken, frontier: state.workerFrontier });
  return taken;
}

/**
 * Splits `whole` olives by `shares` (any non-negative weights): each gets the floor of its part, and what the floors
 * leave goes to the largest share. Pure.
 */
export function splitWhole(whole: number, shares: readonly number[]): number[] {
  const total = shares.reduce((sum, s) => sum + s, 0);
  if (total <= 0) return shares.map(() => 0);
  const parts = shares.map((s) => Math.floor((whole * s) / total));
  const rest = whole - parts.reduce((sum, p) => sum + p, 0);
  let largest = 0;
  shares.forEach((s, i) => {
    if (s > (shares[largest] ?? 0)) largest = i;
  });
  parts[largest] = (parts[largest] ?? 0) + rest;
  return parts;
}

/** The crews take `whole` olives, each its share from its own site. Returns the olives taken. */
function crewsTake(ctx: SimContext, sites: WorkSites, end: number, whole: number): number {
  const { state, store } = ctx;
  const shares = WORKERS.map((worker, i) => (state.owned.workers[i] ?? 0) * worker.rate);
  const amounts = splitWhole(whole, shares);
  shares.forEach((share, i) => {
    if (share <= 0 || state.workerSites[i] === undefined) state.workerSites[i] = -1;
  });
  state.workerSites.length = shares.length;
  let taken = 0;
  let carry = 0;
  shares.forEach((share, i) => {
    if (share <= 0) return;
    let left = (amounts[i] ?? 0) + carry;
    // Every hired crew has a tree to stand at, even in a step too short for a whole olive of its own.
    if (left === 0) crewSite(ctx, sites, i, end);
    while (left > 0) {
      const tree = crewSite(ctx, sites, i, end);
      if (tree < 0) break;
      const got = store.take(tree, left);
      if (got === 0) break;
      left -= got;
      taken += got;
    }
    // A crew that found nothing hands its part on (in practice nothing is left anywhere then).
    carry = left;
  });
  return taken;
}

/**
 * The tree crew `i` works on: its current one while it has olives, otherwise the next one of its parcel, the nearest
 * free parcel, or the frontier. `-1` when no owned tree has olives. Updates `state.workerSites`.
 */
function crewSite(ctx: SimContext, sites: WorkSites, i: number, end: number): number {
  const { state, store } = ctx;
  const current = state.workerSites[i] ?? -1;
  if (current >= 0 && current < end && store.remaining(current) > 0) return current;
  // A new crew starts from the base (Grandpa's Tree, id 0); one that just finished a tree, from that tree's parcel.
  const from = sites.parcelOf(current >= 0 && current < store.treeCount ? current : 0);
  let tree = current >= 0 ? sites.nextInParcel(from, end) : -1;
  if (tree < 0) {
    const claimed: number[] = [];
    state.workerSites.forEach((site, j) => {
      if (j !== i && site >= 0 && site < store.treeCount) claimed.push(sites.parcelOf(site));
    });
    const parcel = sites.nearestParcel(from, end, claimed);
    if (parcel >= 0) tree = sites.nextInParcel(parcel, end);
  }
  if (tree < 0) {
    const frontier = advanceFrontier(ctx, end);
    state.workerFrontier = frontier;
    tree = frontier < end ? frontier : -1;
  }
  state.workerSites[i] = tree;
  return tree;
}

/** The lowest id at or after the frontier, below `end`, that still has olives (or `end`). Amortised O(1). */
function advanceFrontier(ctx: SimContext, end: number): number {
  const { state, store } = ctx;
  let frontier = state.workerFrontier;
  while (frontier < end && store.remaining(frontier) === 0) frontier++;
  return frontier;
}
