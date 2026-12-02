/**
 * Work sites for the worker crews (docs/ECONOMY.md § 2, docs/ARCHITECTURE.md § 5.2): the {@link WorkSites} of a
 * layout, using its 64 m chunks as parcels.
 *
 * - The trees of a parcel are its slice of the chunk index (`chunkTreeIds`), ids ascending. Owned trees are the ids
 *   below the end of the owned zones, so they are a prefix of the slice and the scan stops at the first unowned id.
 * - The nearest parcel is found on square rings of chunks around the crew's parcel, skipping parcels without live
 *   trees (`chunkLiveTrees`), parcels already full of crews and parcels wholly beyond the owned zones. Trees other
 *   crews work on (`busy`) are passed over. Once a ring
 *   has a candidate, one more ring is checked (a corner of ring k can be farther than a side of ring k + 1) and the
 *   closest centre wins. Past {@link MAX_PARCEL_RINGS} rings the search gives up and the crew falls back to the
 *   worker frontier, so a search never scans the whole grid.
 */
import type { GroveLayout } from './layout.ts';
import { zoneOfTree } from './layout.ts';
import type { ChunkedTreeStore, IdSet, WorkSites } from './tree-store.ts';

/** How many rings of parcels around a crew are searched (6 rings of 64 m ≈ 384 m). */
export const MAX_PARCEL_RINGS = 6;

/** What {@link createWorkSites} reads from the store. */
export type WorkSitesStore = Pick<ChunkedTreeStore, 'remaining' | 'chunkLiveTrees'>;

/** Creates the work sites of a layout over its per-tree store. */
export function createWorkSites(
  layout: GroveLayout,
  store: WorkSitesStore,
  maxRings: number = MAX_PARCEL_RINGS,
): WorkSites {
  const { chunkGrid: grid, chunkSize: size, chunkOrigin: origin, chunkOffsets, chunkTreeIds, positions } = layout;

  const parcelOf = (treeId: number): number => {
    const cx = Math.min(grid - 1, Math.max(0, Math.floor(((positions[treeId * 2] ?? 0) - origin) / size)));
    const cz = Math.min(grid - 1, Math.max(0, Math.floor(((positions[treeId * 2 + 1] ?? 0) - origin) / size)));
    return cz * grid + cx;
  };

  const nextInParcel = (parcel: number, end: number, busy?: IdSet): number => {
    if (parcel < 0 || parcel >= grid * grid || store.chunkLiveTrees(parcel) === 0) return -1;
    const last = chunkOffsets[parcel + 1] ?? 0;
    for (let i = chunkOffsets[parcel] ?? 0; i < last; i++) {
      const id = chunkTreeIds[i] ?? 0;
      if (id >= end) return -1;
      if (store.remaining(id) > 0 && !busy?.has(id)) return id;
    }
    return -1;
  };

  /** Squared distance from the origin to the nearest point of a chunk. */
  const nearestToOrigin2 = (cx: number, cz: number): number => {
    const x0 = origin + cx * size;
    const z0 = origin + cz * size;
    const dx = Math.max(x0, 0, -(x0 + size));
    const dz = Math.max(z0, 0, -(z0 + size));
    return dx * dx + dz * dz;
  };

  const nearestParcel = (from: number, end: number, full: IdSet, busy?: IdSet): number => {
    if (end <= 0) return -1;
    const lastOwned = Math.min(end, layout.treeCount) - 1;
    const reach = (layout.rings[zoneOfTree(layout, lastOwned)]?.outer ?? 0) + 1;
    const reach2 = reach * reach;
    const fx = from % grid;
    const fz = Math.floor(from / grid);
    let best = -1;
    let bestD2 = Infinity;
    let foundRing = -1;

    const consider = (cx: number, cz: number): void => {
      if (cx < 0 || cz < 0 || cx >= grid || cz >= grid) return;
      const d2 = (cx - fx) ** 2 + (cz - fz) ** 2;
      if (d2 >= bestD2) return;
      const parcel = cz * grid + cx;
      if (store.chunkLiveTrees(parcel) === 0 || full.has(parcel)) return;
      if (nearestToOrigin2(cx, cz) > reach2) return;
      if (nextInParcel(parcel, end, busy) < 0) return;
      best = parcel;
      bestD2 = d2;
    };

    for (let k = 0; k <= maxRings; k++) {
      if (foundRing >= 0 && k > foundRing + 1) break;
      if (k === 0) {
        consider(fx, fz);
      } else {
        for (let dx = -k; dx <= k; dx++) {
          consider(fx + dx, fz - k);
          consider(fx + dx, fz + k);
        }
        for (let dz = -k + 1; dz <= k - 1; dz++) {
          consider(fx - k, fz + dz);
          consider(fx + k, fz + dz);
        }
      }
      if (best >= 0 && foundRing < 0) foundRing = k;
    }
    return best;
  };

  return { parcelOf, nextInParcel, nearestParcel };
}
