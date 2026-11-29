import { describe, expect, it } from 'vitest';
import { rayCylinderDistance, raycastTrees, type TreeBounds } from './spatial.ts';

const TREE: TreeBounds = { id: 7, x: 0, z: 0, baseY: 0, height: 4, radius: 2 };

/** A normalised direction. */
function dir(x: number, y: number, z: number) {
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

describe('rayCylinderDistance', () => {
  it('hits the side of the cylinder', () => {
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, -1), TREE, 10)).toBeCloseTo(3);
  });

  it('respects the maximum distance', () => {
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, -1), TREE, 2.9)).toBeNull();
  });

  it('misses beside, above and behind', () => {
    expect(rayCylinderDistance({ x: 3, y: 1.7, z: 5 }, dir(0, 0, -1), TREE, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 5, z: 5 }, dir(0, 0, -1), TREE, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 1.7, z: 5 }, dir(0, 0, 1), TREE, 10)).toBeNull();
  });

  it('hits the top cap when looking down', () => {
    expect(rayCylinderDistance({ x: 0, y: 6, z: 0 }, dir(0, -1, 0), TREE, 10)).toBeCloseTo(2);
    expect(rayCylinderDistance({ x: 3, y: 6, z: 0 }, dir(0, -1, 0), TREE, 10)).toBeNull();
  });

  it('hits at 0 from inside', () => {
    expect(rayCylinderDistance({ x: 0.5, y: 1.7, z: 0 }, dir(1, 0.2, 0), TREE, 10)).toBe(0);
  });

  it('handles horizontal rays at the slab edges', () => {
    expect(rayCylinderDistance({ x: 0, y: -1, z: 5 }, dir(0, 0, -1), TREE, 10)).toBeNull();
    expect(rayCylinderDistance({ x: 0, y: 3.9, z: 5 }, dir(0, 0, -1), TREE, 10)).toBeCloseTo(3);
  });

  it('enters through the top when looking down at an angle', () => {
    const d = rayCylinderDistance({ x: 0, y: 5, z: 3 }, dir(0, -1, -1), TREE, 10);
    expect(d).not.toBeNull();
    expect(d ?? 0).toBeCloseTo(Math.SQRT2, 5);
  });
});

describe('raycastTrees', () => {
  it('returns the nearest tree on the ray', () => {
    const near: TreeBounds = { ...TREE, id: 1, z: -4 };
    const far: TreeBounds = { ...TREE, id: 2, z: -12 };
    expect(raycastTrees([far, near], { x: 0, y: 1.7, z: 0 }, dir(0, 0, -1), 20)).toEqual({ id: 1, distance: 2 });
    expect(raycastTrees([far, near], { x: 0, y: 1.7, z: 0 }, dir(0, 0, 1), 20)).toBeNull();
  });
});
