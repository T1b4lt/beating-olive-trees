import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { buildOliveTree } from '../assets/tree.ts';
import { createOliveVisuals, OLIVES_PER_TREE, visibleOliveCount } from './olives.ts';

describe('visibleOliveCount', () => {
  it('is proportional to the fraction left, up to the maximum', () => {
    expect(visibleOliveCount(500, 500)).toBe(OLIVES_PER_TREE);
    expect(visibleOliveCount(250, 500, 60)).toBe(30);
    expect(visibleOliveCount(3_000, 3_000, 60)).toBe(60);
  });

  it('keeps the last olive visible until the tree is empty', () => {
    expect(visibleOliveCount(1, 3_000, 60)).toBe(1);
    expect(visibleOliveCount(0, 3_000, 60)).toBe(0);
  });

  it('handles odd inputs', () => {
    expect(visibleOliveCount(600, 500, 60)).toBe(60);
    expect(visibleOliveCount(10, 0, 60)).toBe(0);
    expect(visibleOliveCount(Number.NaN, 10, 60)).toBe(0);
    expect(visibleOliveCount(5, 10, 0)).toBe(0);
  });

  it('drops one olive at a time while picking one olive at a time', () => {
    let last = visibleOliveCount(500, 500);
    for (let left = 499; left >= 0; left--) {
      const now = visibleOliveCount(left, 500);
      expect(last - now).toBeLessThanOrEqual(1);
      last = now;
    }
    expect(last).toBe(0);
  });
});

describe('createOliveVisuals', () => {
  const tree = buildOliveTree(9);
  const left = new Map([
    [0, 500],
    [1, 3_000],
    [2, 3_000],
  ]);
  const trees = new Map(
    [
      { id: 0, x: 0, y: 0, z: 0, angle: 0, scale: 1, geometry: tree.geometry, seed: 1 },
      { id: 1, x: 10, y: 0, z: 0, angle: 1, scale: 1.1, geometry: tree.geometry, seed: 2 },
      { id: 2, x: 20, y: 0, z: 0, angle: 2, scale: 1, geometry: tree.geometry, seed: 3 },
    ].map((t) => [t.id, t]),
  );
  const visuals = createOliveVisuals({
    treeOf: (id) => trees.get(id) ?? null,
    material: new MeshStandardMaterial(),
    initialOlives: (id) => (id === 0 ? 500 : 3_000),
    remaining: (id) => left.get(id) ?? 0,
    capacity: 2,
    fineCount: 1,
  });
  visuals.setTrees([0, 1, 2]);

  it('starts with full trees and pops olives as they are harvested', () => {
    expect(visuals.shownCount(0)).toBe(OLIVES_PER_TREE);
    expect(visuals.shownCount(2)).toBe(0); // beyond the capacity
    expect(visuals.update()).toEqual([]);
    left.set(0, 250);
    const popped = visuals.update();
    expect(popped).toHaveLength(OLIVES_PER_TREE / 2);
    expect(popped.every((p) => p.treeId === 0)).toBe(true);
    expect(visuals.shownCount(0)).toBe(OLIVES_PER_TREE / 2);
  });

  it('moves trees in and out of the pool without pops', () => {
    visuals.setTrees([2, 0]);
    expect(visuals.shownCount(1)).toBe(0);
    expect(visuals.shownCount(2)).toBe(OLIVES_PER_TREE);
    expect(visuals.shownCount(0)).toBe(OLIVES_PER_TREE / 2);
    expect(visuals.update()).toEqual([]);
    expect(visuals.visibleInstances()).toBe(OLIVES_PER_TREE * 1.5);
    visuals.setTrees([0, 1]);
  });

  it('places olives around their own tree', () => {
    const olive = visuals.visibleOlive(1, 0.5);
    expect(olive).not.toBeNull();
    expect(Math.hypot((olive?.x ?? 0) - 10, olive?.z ?? 0)).toBeLessThan(4);
    left.set(1, 0);
    visuals.update();
    expect(visuals.visibleOlive(1, 0.5)).toBeNull();
    visuals.dispose();
  });
});
