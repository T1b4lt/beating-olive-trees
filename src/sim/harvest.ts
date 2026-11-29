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
 * so the full amount is taken whenever the trees hold enough. Returns what was taken from each tree.
 */
export function takeSplit(store: TreeStore, treeIds: readonly number[], amount: number): TreeHarvest[] {
  const takenById = new Map<number, number>();
  let pending = treeIds.filter((id) => store.remaining(id) > 0);
  let left = amount;
  while (left > 0 && pending.length > 0) {
    const share = Math.floor(left / pending.length);
    let extra = left - share * pending.length;
    const stillFull: number[] = [];
    for (const id of pending) {
      const want = share + (extra > 0 ? 1 : 0);
      if (extra > 0) extra--;
      const got = want > 0 ? store.take(id, want) : 0;
      if (got > 0) takenById.set(id, (takenById.get(id) ?? 0) + got);
      left -= got;
      if (store.remaining(id) > 0) stillFull.push(id);
    }
    // Every round either takes everything that is left or empties at least one tree, so this always ends.
    pending = stillFull;
  }
  return [...takenById].map(([treeId, taken]) => ({ treeId, amount: taken }));
}

/**
 * Runs one harvest step of `dtS` seconds on the targeted trees (the caller resolves aiming into tree ids and only
 * calls this while the tool is in use). Sends a `harvested` event when olives were taken.
 */
export function harvestStep(ctx: SimContext, targetIds: readonly number[], dtS: number): HarvestResult {
  const { state, store } = ctx;
  const unique = [...new Set(targetIds)];
  const owned = unique.filter((id) => store.zoneOf(id) <= state.owned.zones);
  const idle = (blocked: HarvestBlock): HarvestResult => {
    state.accumulators.active = 0;
    return { taken: 0, trees: [], blocked };
  };
  if (owned.length === 0) return idle(unique.length === 0 ? 'no-targets' : 'locked');
  if (owned.every((id) => store.remaining(id) === 0)) return idle('empty');
  const capacity = carryCapacity(state);
  const space = capacity - state.carried;
  if (space <= 0) return idle('full');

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
