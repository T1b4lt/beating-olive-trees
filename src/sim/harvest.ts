/**
 * Active harvesting with the equipped tool (see docs/GAME_DESIGN.md § 7 and docs/ECONOMY.md § 2).
 *
 * `activeRate = toolRate × netMult (tools that use nets)`, split evenly across the targeted trees that still have
 * olives, clamped by free capacity, and only on trees in owned zones. Fractions build up in an accumulator so that
 * only whole olives move.
 */
import type { TreeStore } from '../world/tree-store.ts';
import { floorWithTolerance } from '../core/math.ts';
import type { SimContext } from './context.ts';
import { carryCapacity, toolRate } from './economy.ts';
import type { TreeHarvest } from './events.ts';

/** Why a harvest step took nothing (or stopped early). */
export type HarvestBlock = 'no-targets' | 'locked' | 'empty' | 'full';

/** Result of {@link harvestStep}. */
export interface HarvestResult {
  /** Whole olives moved from trees into the carried load. */
  readonly taken: number;
  /** Olives taken per tree. */
  readonly trees: readonly TreeHarvest[];
  /** Set when nothing could be harvested, or when the load is now full. */
  readonly blocked: HarvestBlock | null;
}

/**
 * Takes up to `amount` whole olives from `treeIds`, split evenly. When a tree runs out, its share moves to the others,
 * so the full amount is taken whenever the trees hold enough. Returns what was taken from each tree, in target order.
 *
 * Area tools hand over tens of thousands of trees per step (the chrono-vara's 1.5 km disc holds about 70,000), so
 * this works on parallel arrays and only builds the result objects at the end.
 */
export function takeSplit(store: TreeStore, treeIds: readonly number[], amount: number): TreeHarvest[] {
  const ids: number[] = [];
  const left: number[] = [];
  for (const id of treeIds) {
    const remaining = store.remaining(id);
    if (remaining > 0) {
      ids.push(id);
      left.push(remaining);
    }
  }
  const taken = new Array<number>(ids.length).fill(0);
  // Positions (into `ids`) of the trees that still have olives.
  let pending: number[] = ids.map((_, i) => i);
  let wanted = amount;
  while (wanted > 0 && pending.length > 0) {
    const share = Math.floor(wanted / pending.length);
    let extra = wanted - share * pending.length;
    const stillFull: number[] = [];
    for (const at of pending) {
      const want = share + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      const got = want > 0 ? store.take(ids[at] ?? 0, want) : 0;
      taken[at] = (taken[at] ?? 0) + got;
      left[at] = (left[at] ?? 0) - got;
      wanted -= got;
      if ((left[at] ?? 0) > 0) stillFull.push(at);
    }
    // Every round either takes everything that is left or empties at least one tree, so this always ends.
    pending = stillFull;
  }
  const result: TreeHarvest[] = [];
  ids.forEach((treeId, at) => {
    const got = taken[at] ?? 0;
    if (got > 0) result.push({ treeId, amount: got });
  });
  return result;
}

/**
 * Target lists longer than this are not checked for duplicates. Short lists come from the aim ray and the cone and
 * may repeat a tree; the long ones come from the radius queries of the area tools, which never do, and a set of
 * 70,000 ids would cost more than the harvest itself.
 */
export const DEDUPE_LIMIT = 1024;

/**
 * The targeted trees that are in owned zones, duplicates removed (see {@link DEDUPE_LIMIT}). Zones are contiguous id
 * ranges in ring order, so a tree is owned when its id is below the end of the newest owned zone.
 */
function ownedTargets(ctx: SimContext, targetIds: readonly number[]): number[] {
  const { state, store } = ctx;
  const ownedEnd = store.zoneRange(Math.min(state.owned.zones, store.zoneCount - 1)).end;
  const seen = targetIds.length <= DEDUPE_LIMIT ? new Set<number>() : null;
  const owned: number[] = [];
  for (const id of targetIds) {
    if (id < 0 || id >= ownedEnd) continue;
    if (seen) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    owned.push(id);
  }
  return owned;
}

/** {@link harvestBlock} on targets already reduced to the owned ones. */
function blockFor(ctx: SimContext, targetIds: readonly number[], owned: readonly number[]): HarvestBlock | null {
  const { state, store } = ctx;
  if (targetIds.length === 0) return 'no-targets';
  if (owned.length === 0) return 'locked';
  if (!owned.some((id) => store.remaining(id) > 0)) return 'empty';
  if (state.carried >= carryCapacity(state)) return 'full';
  return null;
}

/**
 * Why harvesting `targetIds` would take nothing right now, or `null` when it would work. Checked in this order:
 * no targets, only trees in unowned zones (`locked`), only empty trees, and a full carried load. The HUD uses it for
 * its prompts, so the rules live in one place.
 */
export function harvestBlock(ctx: SimContext, targetIds: readonly number[]): HarvestBlock | null {
  return blockFor(ctx, targetIds, ownedTargets(ctx, targetIds));
}

/**
 * Runs one harvest step of `dtS` seconds on the targeted trees (the caller resolves aiming into tree ids and only
 * calls this while the tool is in use). Sends a `harvested` event when olives were taken.
 */
export function harvestStep(ctx: SimContext, targetIds: readonly number[], dtS: number): HarvestResult {
  const { state, store } = ctx;
  const owned = ownedTargets(ctx, targetIds);
  const blockedBy = blockFor(ctx, targetIds, owned);
  if (blockedBy !== null) {
    state.accumulators.active = 0;
    return { taken: 0, trees: [], blocked: blockedBy };
  }
  const capacity = carryCapacity(state);
  const space = capacity - state.carried;

  const desired = toolRate(state) * dtS + state.accumulators.active;
  const whole = floorWithTolerance(desired);
  const trees = takeSplit(store, owned, Math.min(whole, space));
  const taken = trees.reduce((sum, t) => sum + t.amount, 0);
  // Fractions are only kept while the full rate is flowing; a clamped step cannot bank olives for later.
  state.accumulators.active = taken === whole ? Math.max(0, desired - whole) : 0;
  state.carried += taken;
  state.stats.harvested += taken;
  if (taken > 0) ctx.events.emit('harvested', { amount: taken, trees });
  return { taken, trees, blocked: state.carried >= capacity ? 'full' : null };
}
