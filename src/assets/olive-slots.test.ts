import { BoxGeometry, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { part } from './geometry.ts';
import { cachedCanopyOliveSlots, canopyOliveSlots, rayHitsAny } from './olive-slots.ts';
import { PALETTE } from './palette.ts';
import { buildOliveTree } from './tree.ts';

describe('canopyOliveSlots', () => {
  const tree = buildOliveTree(42);

  it('returns the requested number of finite points in the canopy', () => {
    const slots = canopyOliveSlots(tree.geometry, 60, 7);
    expect(slots).toHaveLength(60);
    for (const s of slots) {
      for (const v of [s.x, s.y, s.z, s.nx, s.ny, s.nz]) expect(Number.isFinite(v)).toBe(true);
      expect(Math.hypot(s.nx, s.ny, s.nz)).toBeCloseTo(1);
      // Above the trunk and within the canopy footprint (plus a little slack for the jitter).
      expect(s.y).toBeGreaterThan(1);
      expect(s.y).toBeLessThanOrEqual(tree.height + 0.1);
      expect(Math.hypot(s.x, s.z)).toBeLessThan(tree.canopyRadius * 2);
    }
  });

  it('is deterministic per seed', () => {
    expect(canopyOliveSlots(tree.geometry, 10, 3)).toEqual(canopyOliveSlots(tree.geometry, 10, 3));
    expect(canopyOliveSlots(tree.geometry, 10, 3)).not.toEqual(canopyOliveSlots(tree.geometry, 10, 4));
  });

  it('ignores bark and handles degenerate requests', () => {
    const bark = part(new BoxGeometry(1, 1, 1), PALETTE.trunk);
    expect(canopyOliveSlots(bark, 10, 1)).toEqual([]);
    expect(canopyOliveSlots(tree.geometry, 0, 1)).toEqual([]);
  });
});

describe('rayHitsAny', () => {
  // One triangle in the plane z = -1.
  const triangle = new Float32Array([-1, -1, -1, 1, -1, -1, 0, 1, -1]);

  it('hits a triangle in front of the ray, from either side', () => {
    expect(rayHitsAny(new Vector3(0, 0, 0), new Vector3(0, 0, -1), triangle)).toBe(true);
    expect(rayHitsAny(new Vector3(0, 0, -2), new Vector3(0, 0, 1), triangle)).toBe(true);
  });

  it('misses triangles behind or beside the ray', () => {
    expect(rayHitsAny(new Vector3(0, 0, 0), new Vector3(0, 0, 1), triangle)).toBe(false);
    expect(rayHitsAny(new Vector3(3, 0, 0), new Vector3(0, 0, -1), triangle)).toBe(false);
  });
});

describe('canopyOliveSlots visibility', () => {
  it('keeps almost every olive outside the other canopy blobs', () => {
    const tree = buildOliveTree(77);
    const position = tree.geometry.getAttribute('position');
    const color = tree.geometry.getAttribute('color');
    const leaves: number[] = [];
    for (let i = 0; i < position.count; i += 3) {
      if (color.getY(i) <= color.getX(i)) continue;
      for (let v = 0; v < 3; v++) leaves.push(position.getX(i + v), position.getY(i + v), position.getZ(i + v));
    }
    const triangles = new Float32Array(leaves);
    const started = performance.now();
    const slots = canopyOliveSlots(tree.geometry, 60, 5);
    expect(performance.now() - started).toBeLessThan(250);
    const exposed = slots.filter((s) => {
      const n = new Vector3(s.nx, s.ny, s.nz);
      return !rayHitsAny(new Vector3(s.x, s.y, s.z).addScaledVector(n, 0.03), n, triangles);
    });
    expect(exposed.length).toBeGreaterThanOrEqual(54);
  });
});

describe('cachedCanopyOliveSlots', () => {
  it('computes the slots of a geometry once and reuses them', () => {
    const tree = buildOliveTree(11);
    const first = cachedCanopyOliveSlots(tree.geometry, 20, 3);
    expect(first).toEqual(canopyOliveSlots(tree.geometry, 20, 3));
    expect(cachedCanopyOliveSlots(tree.geometry, 20, 3)).toBe(first);
  });

  it('keeps separate entries per geometry, count and seed', () => {
    const a = buildOliveTree(11);
    const b = buildOliveTree(12);
    const slots = cachedCanopyOliveSlots(a.geometry, 20, 3);
    expect(cachedCanopyOliveSlots(b.geometry, 20, 3)).not.toBe(slots);
    expect(cachedCanopyOliveSlots(a.geometry, 10, 3)).toHaveLength(10);
    expect(cachedCanopyOliveSlots(a.geometry, 20, 4)).not.toEqual(slots);
  });
});
