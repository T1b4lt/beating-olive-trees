import { describe, expect, it } from 'vitest';
import { buildLayout, chunkOfTree, treeX, treeZ } from '../world/layout.ts';
import { countMismatchedTexels, createCanopyMap, merge, uploadPlan } from './canopy-map.ts';

const layout = buildLayout({
  seed: 9,
  zones: [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
    { trees: 400, spacingM: 7 },
    { trees: 3_000, spacingM: 7 },
  ],
});

describe('createCanopyMap', () => {
  const left = new Map<number, number>();
  const map = createCanopyMap({ layout, fraction: (id) => left.get(id) ?? 1, size: 128, texel: 9 });
  map.rebuild();

  it('covers the grove and leaves the base clearing and the outside empty', () => {
    expect(map.sample(0, 0)).toBeNull();
    expect(map.sample(layout.outerWall + 60, 0)).toBeNull();
    const ring = layout.rings[3];
    const mid = ring ? (ring.inner + ring.outer) / 2 : 0;
    expect(map.sample(mid, 0)).toBeCloseTo(1, 1);
    expect(map.sample(0, -mid)).toBeCloseTo(1, 1);
  });

  it('reports the whole map dirty after a rebuild, then only what changed', () => {
    expect(map.takeDirty()).toEqual([{ i0: 0, j0: 0, i1: 127, j1: 127 }]);
    expect(map.takeDirty()).toEqual([]);
  });

  it('turns a harvested patch silver after refreshing its chunks', () => {
    const ring = layout.rings[3];
    const x = ring ? (ring.inner + ring.outer) / 2 : 0;
    const chunks = new Set<number>();
    for (let id = 1; id < layout.treeCount; id++) {
      if (Math.hypot(treeX(layout, id) - x, treeZ(layout, id)) < 40) {
        left.set(id, 0);
        chunks.add(chunkOfTree(layout, id));
      }
    }
    expect(map.sample(x, 0)).toBeCloseTo(1, 1);
    map.refreshChunks(chunks);
    expect(map.sample(x, 0)).toBeLessThan(0.1);
    const dirty = map.takeDirty();
    expect(dirty.length).toBe(chunks.size);
    // Far away nothing changed.
    expect(map.sample(-x, 0)).toBeCloseTo(1, 1);
  });

  it('merges rectangles into their bounding box', () => {
    expect(
      merge([
        { i0: 2, j0: 5, i1: 4, j1: 9 },
        { i0: 0, j0: 7, i1: 3, j1: 12 },
      ]),
    ).toEqual({ i0: 0, j0: 5, i1: 4, j1: 12 });
  });

  it('refreshes a chunk rectangle like refreshChunks, and clamps rectangles to the map', () => {
    const chunk = chunkOfTree(layout, 30);
    const rect = map.chunkRect(chunk);
    expect(rect.i0).toBeLessThanOrEqual(rect.i1);
    expect(rect.j0).toBeLessThanOrEqual(rect.j1);
    map.takeDirty();
    map.refreshRect({ i0: -5, j0: -5, i1: 500, j1: 2 });
    expect(map.takeDirty()).toEqual([{ i0: 0, j0: 0, i1: 127, j1: 2 }]);
  });
});

describe('countMismatchedTexels', () => {
  it('counts texels where either byte differs', () => {
    expect(countMismatchedTexels(new Uint8Array([1, 2, 3, 4, 5, 6]), new Uint8Array([1, 2, 0, 4, 5, 0]))).toBe(2);
    expect(countMismatchedTexels(new Uint8Array(4), new Uint8Array(4))).toBe(0);
    expect(() => countMismatchedTexels(new Uint8Array(2), new Uint8Array(4))).toThrow(RangeError);
  });
});

describe('uploadPlan', () => {
  it('keeps small rectangles partial and uploads a large share of the map whole', () => {
    const small = [{ i0: 0, j0: 0, i1: 9, j1: 9 }];
    expect(uploadPlan(small, 100)).toBe(small);
    expect(uploadPlan([{ i0: 0, j0: 0, i1: 49, j1: 49 }], 100)).toBe('full');
    expect(uploadPlan([], 100)).toEqual([]);
  });
});
