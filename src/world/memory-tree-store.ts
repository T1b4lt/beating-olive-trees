/**
 * Per-tree in-memory `TreeStore` (docs/ARCHITECTURE.md § 5.2): one `Uint32Array` entry per tree, per-zone
 * aggregates updated on every change, and chunk tracking for the renderer.
 *
 * With a `chunkOf` option (the layout's chunk of each tree) every change marks that chunk as dirty, and each chunk
 * counts its trees with olives left. Without it the store has a single chunk, which is what the small test groves
 * use.
 */
import type { ChunkedTreeStore, IdRange, ZoneSpec } from './tree-store.ts';
import { assertTakeAmount, assertZoneSpec } from './tree-store.ts';

/** Chunk options for {@link createMemoryTreeStore}. */
export interface MemoryTreeStoreOptions {
  /** Number of chunks; `chunkOf` must return values in `[0, chunkCount)`. */
  readonly chunkCount: number;
  /** The chunk of a tree id. */
  readonly chunkOf: (treeId: number) => number;
}

/**
 * Creates a per-tree store with every tree full. Throws a `RangeError` when a zone's `trees` or `olivesPerTree` is not
 * a non-negative whole number, or when `olivesPerTree` does not fit in 32 bits.
 */
export function createMemoryTreeStore(
  zones: readonly ZoneSpec[],
  options: MemoryTreeStoreOptions = { chunkCount: 1, chunkOf: () => 0 },
): ChunkedTreeStore {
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
  const zoneTotals = new Float64Array(zones.length);
  const { chunkCount, chunkOf } = options;
  const live = new Uint32Array(chunkCount);
  const dirtyFlags = new Uint8Array(chunkCount);
  let dirty: number[] = [];
  let total = 0;

  /** Recomputes `zoneTotals`, `total`, and `live` from `olives`, and clears dirty flags. */
  const recomputeAggregates = (): void => {
    zoneTotals.fill(0);
    live.fill(0);
    dirtyFlags.fill(0);
    dirty = [];
    let sum = 0;
    for (let z = 0; z < zones.length; z++) {
      const range = ranges[z];
      if (!range) continue;
      let zSum = 0;
      for (let id = range.start; id < range.end; id++) {
        const count = olives[id] ?? 0;
        zSum += count;
        if (count > 0) {
          const c = chunkOf(id);
          live[c] = (live[c] ?? 0) + 1;
        }
      }
      zoneTotals[z] = zSum;
      sum += zSum;
    }
    total = sum;
  };

  /** Fills every tree with its zone's full initial olives and recomputes aggregates. */
  const fillInitial = (): void => {
    zones.forEach((zone, z) => {
      const range = ranges[z];
      if (!range) return;
      olives.fill(zone.olivesPerTree, range.start, range.end);
    });
    recomputeAggregates();
  };
  fillInitial();

  const checkTree = (treeId: number): void => {
    if (!Number.isInteger(treeId) || treeId < 0 || treeId >= treeCount) throw new RangeError(`Unknown tree ${treeId}`);
  };

  /** Zone of an id, by binary search over the (few) zone ranges. */
  const zoneOf = (treeId: number): number => {
    let lo = 0;
    let hi = ranges.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((ranges[mid]?.start ?? 0) <= treeId) lo = mid;
      else hi = mid - 1;
    }
    // Empty zones share their start with the next zone: step forward to the zone that really holds the id.
    while (lo < ranges.length - 1 && (ranges[lo]?.end ?? 0) <= treeId) lo++;
    return lo;
  };

  /** Takes from a checked id and keeps every aggregate in step. */
  const takeUnchecked = (treeId: number, amount: number): number => {
    const left = olives[treeId] ?? 0;
    const taken = Math.min(left, amount);
    if (taken === 0) return 0;
    olives[treeId] = left - taken;
    const zone = zoneOf(treeId);
    zoneTotals[zone] = (zoneTotals[zone] ?? 0) - taken;
    total -= taken;
    const chunk = chunkOf(treeId);
    if (taken === left) live[chunk] = (live[chunk] ?? 1) - 1;
    if (dirtyFlags[chunk] === 0) {
      dirtyFlags[chunk] = 1;
      dirty.push(chunk);
    }
    return taken;
  };

  return {
    treeCount,
    zoneCount: zones.length,
    chunkCount,
    zoneOf: (treeId) => {
      checkTree(treeId);
      return zoneOf(treeId);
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
      return takeUnchecked(treeId, amount);
    },
    takeFromFrontier: (frontier, end, amount) => {
      assertTakeAmount(amount);
      const stop = Math.min(end, treeCount);
      let id = Math.max(0, frontier);
      let left = amount;
      // Same walk as `walkFrontier`, on the array directly.
      while (id < stop && (left > 0 || olives[id] === 0)) {
        left -= takeUnchecked(id, left);
        if ((olives[id] ?? 0) > 0) break;
        id++;
      }
      return { taken: amount - left, frontier: Math.max(id, frontier) };
    },
    drainDirtyChunks: () => {
      const drained = dirty;
      dirty = [];
      for (const chunk of drained) dirtyFlags[chunk] = 0;
      return drained;
    },
    chunkLiveTrees: (chunk) => live[chunk] ?? 0,
    exportRemaining: () => olives.slice(),
    restore: (remaining) => {
      if (remaining.length !== treeCount) {
        throw new RangeError(`restore: expected ${treeCount} trees, got ${remaining.length}`);
      }
      olives.set(remaining);
      recomputeAggregates();
    },
    reset: () => fillInitial(),
  };
}
