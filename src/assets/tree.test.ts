import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildOliveTree } from './tree.ts';

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 37);

describe('buildOliveTree (near)', () => {
  it('stays within 300–600 triangles for many seeds', () => {
    for (const seed of SEEDS) {
      const tris = triangleCount(buildOliveTree(seed).geometry);
      expect(tris).toBeGreaterThanOrEqual(300);
      expect(tris).toBeLessThanOrEqual(600);
    }
  });

  it('has no NaN positions, a colour per vertex and a plausible size', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const tree = buildOliveTree(seed);
      expect(hasInvalidPositions(tree.geometry)).toBe(false);
      expect(tree.geometry.getAttribute('color').count).toBe(tree.geometry.getAttribute('position').count);
      expect(tree.height).toBeGreaterThan(2.5);
      expect(tree.height).toBeLessThan(6);
      expect(tree.trunkRadius).toBeGreaterThan(0.15);
    }
  });

  it('is deterministic per seed and varies between seeds', () => {
    const a = buildOliveTree(7).geometry.getAttribute('position').array;
    const b = buildOliveTree(7).geometry.getAttribute('position').array;
    const c = buildOliveTree(8).geometry.getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it('scales', () => {
    expect(buildOliveTree(7, { scale: 2 }).height).toBeCloseTo(buildOliveTree(7).height * 2, 0);
    expect(buildOliveTree(7, { scale: 2 }).canopyBottom).toBeCloseTo(buildOliveTree(7).canopyBottom * 2, 0);
  });

  it('reports where the canopy starts: above head height on the trunk, below the top', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const tree = buildOliveTree(seed);
      expect(tree.canopyBottom).toBeGreaterThan(0.5);
      expect(tree.canopyBottom).toBeLessThan(tree.height - 1);
    }
    expect(buildOliveTree(3, { lod: 'mid' }).canopyBottom).toBeGreaterThan(0.5);
  });
});

describe('buildOliveTree (mid)', () => {
  it('is 48 triangles (a four-sided trunk and two blobs)', () => {
    for (const seed of SEEDS) expect(triangleCount(buildOliveTree(seed, { lod: 'mid' }).geometry)).toBe(48);
  });

  it('can widen the trunk without changing the proportions (Elder trees)', () => {
    const plain = buildOliveTree(3);
    const elder = buildOliveTree(3, { trunkWidth: 1.6 });
    expect(elder.trunkRadius).toBeCloseTo(plain.trunkRadius * 1.6);
    expect(elder.canopyRadius).toBe(plain.canopyRadius);
  });

  it('has no NaN positions and is deterministic', () => {
    const a = buildOliveTree(3, { lod: 'mid' }).geometry;
    expect(hasInvalidPositions(a)).toBe(false);
    expect(Array.from(a.getAttribute('position').array)).toEqual(
      Array.from(buildOliveTree(3, { lod: 'mid' }).geometry.getAttribute('position').array),
    );
  });
});
