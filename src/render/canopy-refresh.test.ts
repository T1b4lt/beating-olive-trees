import { describe, expect, it } from 'vitest';
import { buildLayout, chunkOfTree, zoneOfTree } from '../world/layout.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import { countMismatchedTexels, createCanopyMap } from './canopy-map.ts';
import { createCanopyRefresher, planBlock, rectCost } from './canopy-refresh.ts';

const zones = [
  { trees: 1, spacingM: null, olivesPerTree: 10 },
  { trees: 20, spacingM: 7, olivesPerTree: 10 },
  { trees: 400, spacingM: 7, olivesPerTree: 10 },
  { trees: 4_000, spacingM: 7, olivesPerTree: 10 },
];
const layout = buildLayout({ seed: 9, zones });
const SIZE = 128;
const TEXEL = 9;

/** A store, a live map and its refresher, plus a check against a map rebuilt from scratch. */
function setup(blockTexels = 16, clock = { t: 0, tick: 1 }) {
  const store = createMemoryTreeStore(zones, {
    chunkCount: layout.chunkGrid ** 2,
    chunkOf: (id) => chunkOfTree(layout, id),
  });
  const fraction = (id: number): number => store.remaining(id) / (zones[zoneOfTree(layout, id)]?.olivesPerTree ?? 1);
  const canopy = createCanopyMap({ layout, fraction, size: SIZE, texel: TEXEL });
  canopy.rebuild();
  const refresher = createCanopyRefresher({
    canopy,
    layout,
    texel: canopy.texel,
    origin: canopy.origin,
    blockTexels,
    now: () => (clock.t += clock.tick),
  });
  const stale = (): number => {
    const reference = createCanopyMap({ layout, fraction, size: SIZE, texel: TEXEL });
    reference.rebuild();
    return countMismatchedTexels(canopy.data, reference.data);
  };
  /** One "frame": the workers take `amount` olives from the frontier, and the dirty chunks are queued. */
  let frontier = 0;
  const workers = (amount: number): void => {
    frontier = store.takeFromFrontier(frontier, store.treeCount, amount).frontier;
    refresher.markChunks(store.drainDirtyChunks());
  };
  return { store, canopy, refresher, stale, workers };
}

const costOptions = { layout, texel: TEXEL, origin: -(SIZE * TEXEL) / 2 };

describe('rectCost', () => {
  it('counts the trees of the scanned chunks plus the texels', () => {
    const empty = rectCost({ i0: 0, j0: 0, i1: 0, j1: 0 }, costOptions);
    expect(empty).toBe(1); // a corner texel: no trees nearby
    const all = rectCost({ i0: 0, j0: 0, i1: SIZE - 1, j1: SIZE - 1 }, costOptions);
    expect(all).toBe(layout.treeCount + SIZE * SIZE);
  });
});

describe('planBlock', () => {
  it('refreshes a single chunk on its own and many neighbouring chunks as one rectangle', () => {
    const { canopy } = setup();
    const centre = Math.floor(layout.chunkGrid / 2) * layout.chunkGrid + Math.floor(layout.chunkGrid / 2);
    const one = planBlock([canopy.chunkRect(centre + 3)], costOptions);
    expect(one.rects).toHaveLength(1);
    const block = [0, 1, 2].flatMap((dz) => [0, 1, 2].map((dx) => centre + 3 + dz * layout.chunkGrid + dx));
    const plan = planBlock(
      block.map((c) => canopy.chunkRect(c)),
      costOptions,
    );
    expect(plan.rects).toHaveLength(1);
    expect(plan.cost).toBeLessThan(block.reduce((sum, c) => sum + rectCost(canopy.chunkRect(c), costOptions), 0));
  });

  it('keeps far-apart chunks separate', () => {
    const { canopy } = setup();
    const g = layout.chunkGrid;
    const plan = planBlock([canopy.chunkRect(2 * g + 2), canopy.chunkRect((g - 3) * g + g - 3)], costOptions);
    expect(plan.rects).toHaveLength(2);
  });

  it('plans nothing for no chunks', () => {
    expect(planBlock([], costOptions)).toEqual({ rects: [], cost: 0 });
  });
});

describe('createCanopyRefresher', () => {
  it('queues each block once however often its chunks are marked', () => {
    const { refresher } = setup(16);
    const every = Array.from({ length: layout.chunkGrid ** 2 }, (_, c) => c);
    for (let i = 0; i < 5; i++) refresher.markChunks(every);
    const queued = refresher.pendingBlocks();
    expect(queued).toBeGreaterThan(0);
    expect(queued).toBeLessThanOrEqual((SIZE / 16) ** 2);
    expect(refresher.flush()).toBe(queued);
    expect(refresher.pendingBlocks()).toBe(0);
  });

  it('stops after the time budget but always refreshes at least one block', () => {
    const clock = { t: 0, tick: 1 };
    const { refresher, workers } = setup(16, clock);
    workers(4_425 * 10); // empty the whole grove
    const queued = refresher.pendingBlocks();
    expect(queued).toBeGreaterThan(3);
    expect(refresher.step(0)).toBe(1);
    expect(refresher.step(2.5)).toBe(3); // the clock moves 1 ms per read
    expect(refresher.pendingBlocks()).toBe(queued - 4);
    expect(refresher.step(Infinity)).toBe(queued - 4);
    expect(refresher.step(Infinity)).toBe(0);
  });

  it('matches the store after many bulk worker steps and draining', () => {
    const { refresher, stale, workers } = setup(16);
    for (let frame = 0; frame < 40; frame++) {
      workers(1_100); // about 110 trees per frame, across many chunks
      refresher.step(3); // three blocks per frame with the fake clock
    }
    expect(stale()).toBeGreaterThan(0); // the budget left a backlog
    refresher.flush();
    expect(stale()).toBe(0);
  });

  it('catches up within a bounded number of budgeted steps once the workers stop', () => {
    const { store, refresher, stale, workers } = setup(16);
    workers(store.totalRemaining()); // the whole grove in one tick
    // The backlog is at most one full map of blocks, so it drains in that many one-block steps.
    let steps = 0;
    while (refresher.pendingBlocks() > 0) {
      refresher.step(0);
      steps++;
    }
    expect(steps).toBeLessThanOrEqual((SIZE / 16) ** 2);
    expect(stale()).toBe(0);
    expect(store.totalRemaining()).toBe(0);
  });

  it('matches the store with the default block size and a partly harvested grove', () => {
    const { refresher, stale, workers } = setup(64);
    workers(2_000);
    workers(7);
    refresher.flush();
    expect(stale()).toBe(0);
  });
});
