/**
 * Per-tree in-memory `TreeStore`: one `Uint32Array` entry per tree plus per-zone aggregates.
 *
 * This is the shape of the real store (docs/ARCHITECTURE.md § 5.2) without chunk tracking, which arrives with the
 * world layout in Phase 4. Tests use it with small custom zones.
 */
import type { IdRange, TreeStore, ZoneSpec } from './tree-store.ts';
import { assertTakeAmount, assertZoneSpec } from './tree-store.ts';

/**
 * Creates a per-tree store with every tree full. Throws a `RangeError` when a zone's `trees` or `olivesPerTree` is not
 * a non-negative whole number, or when `olivesPerTree` does not fit in 32 bits.
 */
export function createMemoryTreeStore(zones: readonly ZoneSpec[]): TreeStore {
  const ranges: IdRange[] = [];
  let next = 0;
  for (const zone of zones) {
    assertZoneSpec(zone);
    if (zone.olivesPerTree >= 2 ** 32) throw new RangeError('createMemoryTreeStore: olivesPerTree must fit in 32 bits');
    ranges.push({ start: next, end: next + zone.trees });
    next += zone.trees;
  }
  const treeCount = next;
  const olives = new Uint32Array(treeCount);
  const treeZone = new Uint8Array(treeCount);
  const zoneTotals = new Float64Array(zones.length);
  zones.forEach((zone, z) => {
    const range = ranges[z];
    if (!range) return;
    olives.fill(zone.olivesPerTree, range.start, range.end);
    treeZone.fill(z, range.start, range.end);
    zoneTotals[z] = zone.trees * zone.olivesPerTree;
  });
  let total = zoneTotals.reduce((sum, v) => sum + v, 0);

  const checkTree = (treeId: number): void => {
    if (!Number.isInteger(treeId) || treeId < 0 || treeId >= treeCount) throw new RangeError(`Unknown tree ${treeId}`);
  };

  return {
    treeCount,
    zoneCount: zones.length,
    zoneOf: (treeId) => {
      checkTree(treeId);
      return treeZone[treeId] ?? 0;
    },
    zoneRange: (zone) => {
      const range = ranges[zone];
      if (!range) throw new RangeError(`Unknown zone ${zone}`);
      return range;
    },
    remaining: (treeId) => {
      checkTree(treeId);
      return olives[treeId] ?? 0;
    },
    zoneRemaining: (zone) => zoneTotals[zone] ?? 0,
    totalRemaining: () => total,
    take: (treeId, amount) => {
      checkTree(treeId);
      assertTakeAmount(amount);
      const left = olives[treeId] ?? 0;
      const taken = Math.min(left, amount);
      if (taken === 0) return 0;
      olives[treeId] = left - taken;
      const zone = treeZone[treeId] ?? 0;
      zoneTotals[zone] = (zoneTotals[zone] ?? 0) - taken;
      total -= taken;
      return taken;
    },
  };
}
