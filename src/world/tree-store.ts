/**
 * The `TreeStore` interface: remaining olives per tree, plus per-zone aggregates.
 *
 * The simulation (`src/sim`) only talks to this interface. Tree ids are given in radial order (see
 * docs/ARCHITECTURE.md § 5.1), so every zone is a contiguous id range and the worker frontier is simply the lowest
 * id that still has olives.
 */

/** A half-open id range `[start, end)`. */
export interface IdRange {
  /** First id in the range. */
  readonly start: number;
  /** One past the last id in the range. */
  readonly end: number;
}

/** Remaining olives per tree and per zone. Methods are arrow properties so they can be passed around unbound. */
export interface TreeStore {
  /** Number of trees (ids are `0 … treeCount − 1`). */
  readonly treeCount: number;
  /** Number of zones. */
  readonly zoneCount: number;
  /** Zone index of a tree. Throws for an unknown id. */
  readonly zoneOf: (treeId: number) => number;
  /** Id range of a zone. Throws for an unknown zone. */
  readonly zoneRange: (zone: number) => IdRange;
  /** Olives left on one tree. */
  readonly remaining: (treeId: number) => number;
  /** Olives left in one zone (an aggregate, never recomputed by scanning). */
  readonly zoneRemaining: (zone: number) => number;
  /** Olives left in the whole grove: the main HUD counter. */
  readonly totalRemaining: () => number;
  /** Removes up to `amount` whole olives from a tree and returns how many were actually taken. */
  readonly take: (treeId: number, amount: number) => number;
  /**
   * Takes up to `amount` whole olives walking ids upward from `frontier` (radial order), stopping before `end`. Trees
   * emptied on the way are passed, so the returned `frontier` is the first id below `end` that still has olives (or
   * `end`). This is how workers harvest (docs/ARCHITECTURE.md § 5.2): amortised O(1) per tree.
   */
  readonly takeFromFrontier: (frontier: number, end: number, amount: number) => FrontierTake;
}

/** Result of {@link TreeStore.takeFromFrontier}. */
export interface FrontierTake {
  /** Whole olives taken. */
  readonly taken: number;
  /** The new frontier: the lowest id at or after the old one, below `end`, that may still have olives. */
  readonly frontier: number;
}

/**
 * A per-tree store that also groups trees into the layout's chunks (docs/ARCHITECTURE.md § 5.2): it marks the chunk
 * of every tree that changes as dirty for the renderer, and counts the trees with olives left in each chunk so
 * spatial queries can skip empty chunks.
 */
export interface ChunkedTreeStore extends TreeStore {
  /** Number of chunks. */
  readonly chunkCount: number;
  /** Returns the chunks changed since the last call (each once, in the order they first changed) and clears them. */
  readonly drainDirtyChunks: () => number[];
  /** Trees in a chunk that still have olives. */
  readonly chunkLiveTrees: (chunk: number) => number;
  /** Returns a snapshot copy of the per-tree remaining olives array (safe for async persistence). */
  readonly exportRemaining: () => Uint32Array;
  /** Replaces all per-tree remaining olives and recomputes zone totals and chunk live counters. */
  readonly restore: (remaining: Uint32Array) => void;
  /** Resets every tree to its initial full olive count (for starting a new game). */
  readonly reset: () => void;
}

/**
 * The generic frontier walk on any store, used by stores without a faster loop of their own. It stops at the first
 * tree that keeps olives once `amount` is used up; trees already empty are passed even then.
 */
export function walkFrontier(
  store: Pick<TreeStore, 'remaining' | 'take'>,
  frontier: number,
  end: number,
  amount: number,
): FrontierTake {
  let id = frontier;
  let left = amount;
  while (id < end && (left > 0 || store.remaining(id) === 0)) {
    left -= store.take(id, left);
    if (store.remaining(id) > 0) break;
    id++;
  }
  return { taken: amount - left, frontier: id };
}

/** Olives and tree count of one zone, used to build a store. */
export interface ZoneSpec {
  /** Number of trees in the zone. */
  readonly trees: number;
  /** Olives on each tree at the start. */
  readonly olivesPerTree: number;
}

/** Validates `amount` for `take()`: it must be a non-negative integer. */
export function assertTakeAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) throw new RangeError(`take: amount must be a whole number ≥ 0`);
}

/** Validates a zone spec: `trees` and `olivesPerTree` must be non-negative whole numbers. Throws a `RangeError`. */
export function assertZoneSpec(zone: ZoneSpec): void {
  if (!Number.isInteger(zone.trees) || zone.trees < 0) {
    throw new RangeError(`ZoneSpec: trees must be a whole number ≥ 0 (got ${zone.trees})`);
  }
  if (!Number.isInteger(zone.olivesPerTree) || zone.olivesPerTree < 0) {
    throw new RangeError(`ZoneSpec: olivesPerTree must be a whole number ≥ 0 (got ${zone.olivesPerTree})`);
  }
}

/** A set of ids to test against (a `ReadonlySet<number>` will do). */
export interface IdSet {
  readonly has: (id: number) => boolean;
}

/**
 * Where the worker crews find their next tree (docs/ECONOMY.md § 2, docs/ARCHITECTURE.md § 5.2): the grove split into
 * parcels (the layout's 64 m chunks). A crew empties the trees of one parcel, then moves to the nearest parcel that
 * still has olives in the owned zones. No two crews work the same tree (`busy`), and a parcel takes only a few crews
 * (`full`). Parcel and tree ids are plain numbers; `-1` means "none".
 */
export interface WorkSites {
  /** The parcel a tree stands in. */
  readonly parcelOf: (treeId: number) => number;
  /** The first tree of a parcel with olives left, an id below `end` (the owned zones) and not `busy`, or `-1`. */
  readonly nextInParcel: (parcel: number, end: number, busy?: IdSet) => number;
  /**
   * The parcel nearest to `from` with a free tree that has olives and an id below `end`, skipping the `full` parcels,
   * or `-1` when none is close enough: the caller then falls back to the frontier.
   */
  readonly nearestParcel: (from: number, end: number, full: IdSet, busy?: IdSet) => number;
}
