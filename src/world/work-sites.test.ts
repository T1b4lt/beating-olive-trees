import { describe, expect, it } from 'vitest';
import { buildLayout, chunkOfTree, treeX, treeZ, type GroveLayout, type LayoutZone } from './layout.ts';
import { createMemoryTreeStore } from './memory-tree-store.ts';
import { createWorkSites } from './work-sites.ts';

/** A small grove: Z0, two 7 m zones, then a 10 m zone. */
const SMALL: readonly LayoutZone[] = [
  { trees: 1, spacingM: null },
  { trees: 20, spacingM: 7 },
  { trees: 400, spacingM: 7 },
  { trees: 900, spacingM: 10 },
];

function grove(): { layout: GroveLayout; store: ReturnType<typeof createMemoryTreeStore> } {
  const layout = buildLayout({ seed: 3, zones: SMALL });
  const store = createMemoryTreeStore(
    SMALL.map((z) => ({ trees: z.trees, olivesPerTree: 10 })),
    { chunkCount: layout.chunkGrid * layout.chunkGrid, chunkOf: (id) => chunkOfTree(layout, id) },
  );
  return { layout, store };
}

const parcelTrees = (layout: GroveLayout, parcel: number): number[] =>
  Array.from(layout.chunkTreeIds.subarray(layout.chunkOffsets[parcel], layout.chunkOffsets[parcel + 1]));

describe('createWorkSites', () => {
  it('maps a tree to its chunk', () => {
    const { layout, store } = grove();
    const sites = createWorkSites(layout, store);
    for (const id of [0, 5, 300, 1_000]) expect(sites.parcelOf(id)).toBe(chunkOfTree(layout, id));
  });

  it('gives the first owned tree with olives of a parcel', () => {
    const { layout, store } = grove();
    const sites = createWorkSites(layout, store);
    const parcel = sites.parcelOf(500);
    const trees = parcelTrees(layout, parcel);
    expect(sites.nextInParcel(parcel, layout.treeCount)).toBe(trees[0]);
    store.take(trees[0] ?? 0, 10);
    expect(sites.nextInParcel(parcel, layout.treeCount)).toBe(trees[1]);
    // Nothing owned there when the owned zones end before its trees.
    expect(sites.nextInParcel(parcel, trees[0] ?? 0)).toBe(-1);
    for (const id of trees) store.take(id, 10);
    expect(sites.nextInParcel(parcel, layout.treeCount)).toBe(-1);
    expect(sites.nextInParcel(-1, layout.treeCount)).toBe(-1);
  });

  it('passes over the trees other crews work on', () => {
    const { layout, store } = grove();
    const sites = createWorkSites(layout, store);
    const parcel = sites.parcelOf(500);
    const trees = parcelTrees(layout, parcel);
    expect(sites.nextInParcel(parcel, layout.treeCount, new Set([trees[0] ?? 0]))).toBe(trees[1]);
    // A parcel whose every tree is taken is no candidate.
    expect(sites.nearestParcel(parcel, layout.treeCount, new Set(), new Set(trees))).not.toBe(parcel);
  });

  it('finds the nearest parcel with owned olives, skipping full ones', () => {
    const { layout, store } = grove();
    const sites = createWorkSites(layout, store);
    const home = sites.parcelOf(0);
    const end = layout.zoneStarts[2] ?? 0; // Z0 and Z1 owned
    expect(sites.nearestParcel(home, end, new Set())).toBe(home);
    const first = sites.nearestParcel(home, end, new Set([home]));
    expect(first).not.toBe(home);
    expect(sites.nextInParcel(first, end)).toBeGreaterThanOrEqual(0);
    const second = sites.nearestParcel(home, end, new Set([home, first]));
    expect([home, first]).not.toContain(second);
  });

  it('prefers the closer parcel', () => {
    const { layout, store } = grove();
    const sites = createWorkSites(layout, store);
    // From a far Z3 tree, the result is no farther than any other live owned parcel it could reach.
    const from = sites.parcelOf(layout.treeCount - 1);
    const found = sites.nearestParcel(from, layout.treeCount, new Set());
    expect(found).toBe(from);
    const others = sites.nearestParcel(from, layout.treeCount, new Set([from]));
    const grid = layout.chunkGrid;
    const d = (p: number): number =>
      Math.hypot((p % grid) - (from % grid), Math.floor(p / grid) - Math.floor(from / grid));
    expect(d(others)).toBeLessThanOrEqual(1.5);
  });

  it('gives up beyond its search rings or the owned zones', () => {
    const { layout, store } = grove();
    const end = layout.zoneStarts[2] ?? 0;
    const near = createWorkSites(layout, store, 0);
    const far = layout.treeCount - 1;
    // A parcel at the edge of the grove, with only Z1 owned: nothing within zero rings.
    expect(near.nearestParcel(near.parcelOf(far), end, new Set())).toBe(-1);
    expect(Math.hypot(treeX(layout, far), treeZ(layout, far))).toBeGreaterThan(150);
    expect(near.nearestParcel(0, 0, new Set())).toBe(-1);
  });
});
