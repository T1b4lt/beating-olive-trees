import { describe, expect, it } from 'vitest';
import { mulberry32, randomInt } from '../core/rng.ts';
import { createAggregateTreeStore } from './aggregate-tree-store.ts';
import { createMemoryTreeStore } from './memory-tree-store.ts';
import type { TreeStore, ZoneSpec } from './tree-store.ts';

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
