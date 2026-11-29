/**
 * Zone-level `TreeStore`: each zone is modelled as one "virtual tree" whose id is the zone index.
 *
 * The balance simulator uses it because tracking 3.16 M individual trees adds nothing to the economy: the bot only
 * needs how many olives are left in each owned zone. With one virtual tree per zone, the real `sim/harvest.ts` and
 * `sim/workers.ts` code runs unchanged (the worker frontier walks zones instead of trees).
 */
import type { TreeStore, ZoneSpec } from './tree-store.ts';
import { assertTakeAmount, assertZoneSpec, walkFrontier } from './tree-store.ts';

/**
 * Creates a store with one virtual tree per zone, holding all of that zone's olives. Throws a `RangeError` when a
 * zone's `trees` or `olivesPerTree` is not a non-negative whole number.
 */
export function createAggregateTreeStore(zones: readonly ZoneSpec[]): TreeStore {
  zones.forEach(assertZoneSpec);
  const left = zones.map((zone) => zone.trees * zone.olivesPerTree);
  let total = left.reduce((sum, v) => sum + v, 0);

  const check = (id: number): void => {
    if (!Number.isInteger(id) || id < 0 || id >= zones.length) throw new RangeError(`Unknown zone or tree ${id}`);
  };

  const store: TreeStore = {
    treeCount: zones.length,
    zoneCount: zones.length,
    zoneOf: (treeId) => (check(treeId), treeId),
    zoneRange: (zone) => (check(zone), { start: zone, end: zone + 1 }),
    remaining: (treeId) => (check(treeId), left[treeId] ?? 0),
    zoneRemaining: (zone) => left[zone] ?? 0,
    totalRemaining: () => total,
    take: (treeId, amount) => {
      check(treeId);
      assertTakeAmount(amount);
      const available = left[treeId] ?? 0;
      const taken = Math.min(available, amount);
      left[treeId] = available - taken;
      total -= taken;
      return taken;
    },
    takeFromFrontier: (frontier, end, amount) => {
      assertTakeAmount(amount);
      return walkFrontier(store, frontier, end, amount);
    },
  };
  return store;
}
