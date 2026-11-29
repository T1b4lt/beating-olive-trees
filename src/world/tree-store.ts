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
