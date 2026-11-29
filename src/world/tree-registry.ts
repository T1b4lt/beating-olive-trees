/**
 * The trees that exist in the 3D world, mapped to their ids in the `TreeStore` (docs/ARCHITECTURE.md § 5).
 *
 * Phase 3 registers only the hand-placed trees around the base: Grandpa's Tree (Zone 0) and the 20 trees of the
 * Backyard Orchard (Zone 1). Phase 4 replaces this with the deterministic layout of the whole grove. Zone ranges are
 * contiguous in the store, so the n-th tree of a zone has id `zoneRange(zone).start + n`.
 */
import type { Occlusion, TreeHit, TreeBounds, Vec3 } from './spatial.ts';
import { raycastTrees } from './spatial.ts';
import type { TreeStore } from './tree-store.ts';

/** Where a tree stands and its aiming shape, before it has an id. */
export type TreePlacementBounds = Omit<TreeBounds, 'id'>;

/** The registered trees and queries on them. */
export interface TreeRegistry {
  /** Every registered tree, in id order. */
  readonly trees: readonly TreeBounds[];
  /** The registered tree with this id, if any. */
  readonly byId: (id: number) => TreeBounds | undefined;
  /**
   * The nearest registered tree hit by a ray within `maxDistance` (`dir` normalised), stopped by the registry's
   * occlusion (buildings, terrain).
   */
  readonly raycast: (origin: Vec3, dir: Vec3, maxDistance: number) => TreeHit | null;
}

/**
 * Gives ids to the trees of each zone, in order: `zones[z]` lists the placements of zone `z`. Throws a `RangeError`
 * when a zone has more placements than trees in the store, so the world and the store can never disagree silently.
 * `occlusion` lists what blocks the aim (buildings, terrain).
 */
export function createTreeRegistry(
  store: TreeStore,
  zones: readonly (readonly TreePlacementBounds[])[],
  occlusion: Occlusion = {},
): TreeRegistry {
  const trees: TreeBounds[] = [];
  zones.forEach((placements, zone) => {
    const range = store.zoneRange(zone);
    if (placements.length > range.end - range.start) {
      throw new RangeError(
        `Zone ${zone} has ${placements.length} placed trees but ${range.end - range.start} in the store`,
      );
    }
    placements.forEach((p, i) => trees.push({ id: range.start + i, ...p }));
  });
  const byId = new Map(trees.map((t) => [t.id, t]));
  return {
    trees,
    byId: (id) => byId.get(id),
    raycast: (origin, dir, maxDistance) => raycastTrees(trees, origin, dir, maxDistance, occlusion),
  };
}
