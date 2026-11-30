import { describe, expect, it } from 'vitest';
import { mulberry32, randomInt } from '../core/rng.ts';
import { createAggregateTreeStore } from './aggregate-tree-store.ts';
import { createMemoryTreeStore } from './memory-tree-store.ts';
import { walkFrontier, type TreeStore, type ZoneSpec } from './tree-store.ts';

const ZONES: ZoneSpec[] = [
  { trees: 1, olivesPerTree: 50 },
  { trees: 4, olivesPerTree: 100 },
  { trees: 10, olivesPerTree: 30 },
];

/** Sums remaining olives by scanning, to cross-check the aggregates. */
function scan(store: TreeStore): { total: number; perZone: number[] } {
  const perZone = Array.from({ length: store.zoneCount }, () => 0);
  for (let id = 0; id < store.treeCount; id++) {
    const zone = store.zoneOf(id);
    perZone[zone] = (perZone[zone] ?? 0) + store.remaining(id);
  }
  return { total: perZone.reduce((a, b) => a + b, 0), perZone };
}

describe.each([
  ['memory', createMemoryTreeStore],
  ['aggregate', createAggregateTreeStore],
])('%s tree store', (_name, create) => {
  it('starts full', () => {
    const store = create(ZONES);
    expect(store.totalRemaining()).toBe(50 + 400 + 300);
    expect(store.zoneRemaining(1)).toBe(400);
    expect(store.zoneCount).toBe(3);
  });

  it('uses contiguous, ordered zone ranges', () => {
    const store = create(ZONES);
    let expectedStart = 0;
    for (let z = 0; z < store.zoneCount; z++) {
      const range = store.zoneRange(z);
      expect(range.start).toBe(expectedStart);
      for (let id = range.start; id < range.end; id++) expect(store.zoneOf(id)).toBe(z);
      expectedStart = range.end;
    }
    expect(expectedStart).toBe(store.treeCount);
  });

  it('take() never goes below zero and returns what was taken', () => {
    const store = create(ZONES);
    expect(store.take(0, 20)).toBe(20);
    expect(store.take(0, 1_000)).toBe(30);
    expect(store.take(0, 5)).toBe(0);
    expect(store.remaining(0)).toBe(0);
    expect(store.zoneRemaining(0)).toBe(0);
  });

  it('rejects bad ids and amounts', () => {
    const store = create(ZONES);
    expect(() => store.take(-1, 1)).toThrow(RangeError);
    expect(() => store.take(store.treeCount, 1)).toThrow(RangeError);
    expect(() => store.take(0, 1.5)).toThrow(RangeError);
    expect(() => store.take(0, -1)).toThrow(RangeError);
    expect(() => store.zoneRange(9)).toThrow(RangeError);
  });

  it.each([
    { trees: 1.5, olivesPerTree: 10 },
    { trees: -1, olivesPerTree: 10 },
    { trees: 2, olivesPerTree: 2.5 },
    { trees: 2, olivesPerTree: -10 },
    { trees: 2, olivesPerTree: Number.NaN },
  ])('rejects zone specs that are not non-negative whole numbers: %o', (zone) => {
    expect(() => create([{ trees: 1, olivesPerTree: 50 }, zone])).toThrow(RangeError);
  });

  it('accepts empty zones', () => {
    const store = create([{ trees: 0, olivesPerTree: 0 }]);
    expect(store.totalRemaining()).toBe(0);
  });

  it('keeps aggregates consistent under random operations', () => {
    const store = create(ZONES);
    const rng = mulberry32(99);
    for (let i = 0; i < 2_000; i++) {
      store.take(randomInt(rng, 0, store.treeCount), randomInt(rng, 0, 40));
      if (i % 100 === 0) {
        const { total, perZone } = scan(store);
        expect(store.totalRemaining()).toBe(total);
        perZone.forEach((v, z) => expect(store.zoneRemaining(z)).toBe(v));
      }
    }
  });
});

describe('createMemoryTreeStore', () => {
  it('tracks individual trees', () => {
    const store = createMemoryTreeStore(ZONES);
    expect(store.treeCount).toBe(15);
    store.take(2, 100);
    expect(store.remaining(2)).toBe(0);
    expect(store.remaining(3)).toBe(100);
  });

  it('rejects trees that do not fit in 32 bits', () => {
    expect(() => createMemoryTreeStore([{ trees: 1, olivesPerTree: 2 ** 32 }])).toThrow(RangeError);
  });
});

describe.each([
  ['memory', createMemoryTreeStore],
  ['aggregate', createAggregateTreeStore],
])('%s takeFromFrontier', (_name, create) => {
  it('walks outward, passes emptied trees and stops at the end', () => {
    const store = create(ZONES);
    const end = store.zoneRange(1).end;
    const first = store.takeFromFrontier(0, end, 70);
    expect(first.taken).toBe(70);
    expect(store.remaining(0)).toBe(0);
    expect(first.frontier).toBe(1);
    const all = store.takeFromFrontier(first.frontier, end, 1e9);
    expect(all.taken).toBe(380);
    expect(store.zoneRemaining(1)).toBe(0);
    expect(all.frontier).toBe(end);
    expect(store.takeFromFrontier(all.frontier, end, 10)).toEqual({ taken: 0, frontier: end });
  });

  it('matches the generic walk under random operations', () => {
    const a = create(ZONES);
    const b = create(ZONES);
    const rng = mulberry32(5);
    let fa = 0;
    let fb = 0;
    for (let i = 0; i < 300; i++) {
      const id = randomInt(rng, 0, a.treeCount);
      const bite = randomInt(rng, 0, 30);
      a.take(id, bite);
      b.take(id, bite);
      const amount = randomInt(rng, 0, 60);
      const ra = a.takeFromFrontier(fa, a.treeCount, amount);
      const rb = walkFrontier(b, fb, b.treeCount, amount);
      expect(ra).toEqual(rb);
      fa = ra.frontier;
      fb = rb.frontier;
    }
  });
});

describe('createMemoryTreeStore chunks', () => {
  /** Three chunks: ids 0–4, 5–9 and 10–14. */
  const chunked = () => createMemoryTreeStore(ZONES, { chunkCount: 3, chunkOf: (id) => Math.floor(id / 5) });

  it('marks changed chunks dirty once until drained', () => {
    const store = chunked();
    expect(store.drainDirtyChunks()).toEqual([]);
    store.take(12, 1);
    store.take(3, 1);
    store.take(13, 1);
    store.take(4, 0);
    expect(store.drainDirtyChunks()).toEqual([2, 0]);
    expect(store.drainDirtyChunks()).toEqual([]);
    store.takeFromFrontier(0, 15, 599); // chunk 0 holds 449 now, chunk 1 holds 150
    expect(store.drainDirtyChunks()).toEqual([0, 1]);
  });

  it('keeps aggregates and live-tree counts consistent under random operations (property test)', () => {
    for (const seed of [1, 2, 3, 4]) {
      const store = chunked();
      const rng = mulberry32(seed);
      let frontier = 0;
      for (let i = 0; i < 1_500; i++) {
        if (rng() < 0.8) store.take(randomInt(rng, 0, store.treeCount), randomInt(rng, 0, 60));
        else frontier = store.takeFromFrontier(frontier, store.treeCount, randomInt(rng, 0, 120)).frontier;
        if (i % 50 === 0) {
          const { total, perZone } = scan(store);
          expect(store.totalRemaining()).toBe(total);
          perZone.forEach((v, z) => expect(store.zoneRemaining(z)).toBe(v));
          for (let c = 0; c < 3; c++) {
            let live = 0;
            for (let id = c * 5; id < c * 5 + 5; id++) if (store.remaining(id) > 0) live++;
            expect(store.chunkLiveTrees(c)).toBe(live);
          }
          for (let id = 0; id < frontier; id++) expect(store.remaining(id)).toBe(0);
        }
      }
    }
  });

  it('exports, restores and resets remaining olives and aggregates cleanly', () => {
    const store = chunked();
    const initialTotal = store.totalRemaining();
    store.take(0, 50); // empties tree 0 in chunk 0
    store.take(7, 10); // zone 2 tree (starts at 30)
    const snapshot = store.exportRemaining();
    // Mutating the store after export must not mutate the snapshot.
    store.take(12, 15);
    expect(snapshot[12]).toBe(30);

    const restored = chunked();
    restored.restore(snapshot);
    expect(restored.remaining(0)).toBe(0);
    expect(restored.remaining(7)).toBe(20);
    expect(restored.remaining(12)).toBe(30);
    expect(restored.chunkLiveTrees(0)).toBe(4);
    expect(restored.totalRemaining()).toBe(initialTotal - 60);
    expect(() => restored.restore(new Uint32Array(1))).toThrow(RangeError);

    restored.reset();
    expect(restored.totalRemaining()).toBe(initialTotal);
    expect(restored.chunkLiveTrees(0)).toBe(5);
  });
});
