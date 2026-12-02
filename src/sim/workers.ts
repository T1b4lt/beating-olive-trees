/**
 * Worker harvesting (see docs/ECONOMY.md § 2).
 *
 * Workers ignore carrying and movement and deliver straight to storage, at `workerRate` olives per second in total.
 * Which trees they empty depends on the context:
 *
 * - **Crews** (with `ctx.sites`, the game): each unit of a worker type, up to the type's `maxCrews`, is a crew with a
 *   tree of its own (`state.workerSites[type][crew]`); further units join those crews and make them faster. A crew
 *   takes its share of the olives from its tree; when the tree is empty it moves to the next free tree of the same
 *   parcel, then to the nearest parcel with a free tree and fewer than {@link MAX_CREWS_PER_PARCEL} crews, and only
 *   when there is none close by to the first free tree from the frontier on. No two crews work the same tree: a crew
 *   with no free tree waits, and its share goes to the others. The crews never look at the player.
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

/** Most crews working one parcel at once, so the crews spread out (Z1 has 20 trees in a handful of parcels). */
export const MAX_CREWS_PER_PARCEL = 4;

/** How many crews `units` of worker type `workerIndex` make: one per unit, up to the type's `maxCrews`. Pure. */
export function crewCount(workerIndex: number, units: number): number {
  const max = WORKERS[workerIndex]?.maxCrews ?? 1;
  return Math.min(Math.max(0, Math.floor(units)), max);
}

/** Which trees and parcels the crews hold, with counts (two crews may share a tree after a frontier fallback). */
interface Occupancy {
  readonly trees: { readonly has: (id: number) => boolean };
  readonly full: { readonly has: (parcel: number) => boolean };
  readonly claim: (tree: number) => void;
  readonly release: (tree: number) => void;
}

function createOccupancy(sites: WorkSites, treeCount: number, lists: readonly (readonly number[])[]): Occupancy {
  const trees = new Map<number, number>();
  const parcels = new Map<number, number>();
  const bump = (map: Map<number, number>, key: number, by: number): void => {
    const n = (map.get(key) ?? 0) + by;
    if (n > 0) map.set(key, n);
    else map.delete(key);
  };
  const claim = (tree: number): void => {
    if (tree < 0 || tree >= treeCount) return;
    bump(trees, tree, 1);
    bump(parcels, sites.parcelOf(tree), 1);
  };
  for (const list of lists) for (const tree of list) claim(tree);
  return {
    trees: { has: (id) => trees.has(id) },
    full: { has: (parcel) => (parcels.get(parcel) ?? 0) >= MAX_CREWS_PER_PARCEL },
    claim,
    release: (tree) => {
      if (tree < 0 || tree >= treeCount) return;
      bump(trees, tree, -1);
      bump(parcels, sites.parcelOf(tree), -1);
    },
  };
}

/** Gives every hired worker type its list of crews (`-1` for a new crew) and drops the others. */
function layOutCrews(ctx: SimContext): void {
  const { state } = ctx;
  WORKERS.forEach((_, i) => {
    const n = crewCount(i, state.owned.workers[i] ?? 0);
    const list = (state.workerSites[i] ?? []).slice(0, n);
    while (list.length < n) list.push(-1);
    state.workerSites[i] = list;
  });
  state.workerSites.length = WORKERS.length;
}

/** The crews take `whole` olives, each its share from its own site. Returns the olives taken. */
function crewsTake(ctx: SimContext, sites: WorkSites, end: number, whole: number): number {
  const { state, store } = ctx;
  layOutCrews(ctx);
  const crews: { type: number; crew: number }[] = [];
  const weights: number[] = [];
  WORKERS.forEach((worker, type) => {
    const list = state.workerSites[type] ?? [];
    const each = ((state.owned.workers[type] ?? 0) * worker.rate) / Math.max(1, list.length);
    list.forEach((_, crew) => {
      crews.push({ type, crew });
      weights.push(each);
    });
  });
  const amounts = splitWhole(whole, weights);
  const occupancy = createOccupancy(sites, store.treeCount, state.workerSites);
  /** Crew `slot` takes up to `amount` olives, moving on as its trees empty. Returns what it could not take. */
  const work = (slot: { type: number; crew: number }, amount: number): number => {
    let left = amount;
    while (left > 0) {
      const tree = crewSite(ctx, sites, occupancy, slot.type, slot.crew, end);
      if (tree < 0) break;
      const got = store.take(tree, left);
      if (got === 0) break;
      left -= got;
    }
    return left;
  };
  let carry = 0;
  crews.forEach((slot, n) => {
    const amount = (amounts[n] ?? 0) + carry;
    // Every crew looks for a tree, even in a step too short for a whole olive of its own.
    if (amount === 0) crewSite(ctx, sites, occupancy, slot.type, slot.crew, end);
    // A crew with no free tree waits, and hands its part on to the next crews.
    carry = work(slot, amount);
  });
  // What the last crews could not take goes to the crews that still have a tree, so waiting crews lose nothing.
  for (const slot of crews) {
    if (carry === 0) break;
    if ((state.workerSites[slot.type]?.[slot.crew] ?? -1) >= 0) carry = work(slot, carry);
  }
  return whole - carry;
}

/** How far past the frontier a crew looks for a tree no other crew works on, before it waits for one. */
const FRONTIER_SCAN = 4096;

/**
 * The tree crew `crew` of worker type `type` works on: its current one while it has olives, otherwise the next free
 * one of its parcel, the nearest parcel with room, or the first free tree from the frontier on. `-1` when it finds no
 * free tree with olives: the crew waits (it is not drawn) and tries again on the next step. No two crews ever work the
 * same tree. Updates `state.workerSites` and the occupancy.
 */
function crewSite(
  ctx: SimContext,
  sites: WorkSites,
  occupancy: Occupancy,
  type: number,
  crew: number,
  end: number,
): number {
  const { state, store } = ctx;
  const list = state.workerSites[type] ?? [];
  const current = list[crew] ?? -1;
  if (current >= 0 && current < end && store.remaining(current) > 0) return current;
  occupancy.release(current);
  // A new crew starts from the base (Grandpa's Tree, id 0); one that just finished a tree, from that tree's parcel.
  const from = sites.parcelOf(current >= 0 && current < store.treeCount ? current : 0);
  let tree = current >= 0 ? sites.nextInParcel(from, end, occupancy.trees) : -1;
  if (tree < 0) {
    const parcel = sites.nearestParcel(from, end, occupancy.full, occupancy.trees);
    if (parcel >= 0) tree = sites.nextInParcel(parcel, end, occupancy.trees);
  }
  if (tree < 0) {
    const frontier = advanceFrontier(ctx, end);
    state.workerFrontier = frontier;
    let id = frontier;
    const limit = Math.min(end, frontier + FRONTIER_SCAN);
    while (id < limit && (store.remaining(id) === 0 || occupancy.trees.has(id))) id++;
    tree = id < limit ? id : -1;
  }
  occupancy.claim(tree);
  list[crew] = tree;
  return tree;
}
/** The lowest id at or after the frontier, below `end`, that still has olives (or `end`). Amortised O(1). */
function advanceFrontier(ctx: SimContext, end: number): number {
  const { state, store } = ctx;
  let frontier = state.workerFrontier;
  while (frontier < end && store.remaining(frontier) === 0) frontier++;
  return frontier;
}
