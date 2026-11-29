import { describe, expect, it } from 'vitest';
import { boxCollider } from '../core/collision.ts';
import { createMemoryTreeStore } from './memory-tree-store.ts';
import { createTreeRegistry } from './tree-registry.ts';

const STORE = () =>
  createMemoryTreeStore([
    { trees: 1, olivesPerTree: 500 },
    { trees: 3, olivesPerTree: 100 },
    { trees: 10, olivesPerTree: 10 },
  ]);
const AT = (x: number, z: number) => ({
  x,
  z,
  baseY: 0,
  height: 4,
  canopyRadius: 1,
  canopyBottom: 1,
  trunkRadius: 0.3,
});

describe('createTreeRegistry', () => {
  it('gives each zone its contiguous store ids, in order', () => {
    const registry = createTreeRegistry(STORE(), [[AT(0, 0)], [AT(10, 0), AT(20, 0), AT(30, 0)]]);
    expect(registry.trees.map((t) => t.id)).toEqual([0, 1, 2, 3]);
    expect(registry.byId(2)?.x).toBe(20);
    expect(registry.byId(9)).toBeUndefined();
  });

  it('allows fewer placements than trees, but not more', () => {
    expect(createTreeRegistry(STORE(), [[], [AT(0, 0)]]).trees).toEqual([{ id: 1, ...AT(0, 0) }]);
    expect(() => createTreeRegistry(STORE(), [[AT(0, 0), AT(1, 1)]])).toThrow(RangeError);
  });

  it('raycasts against the registered trees', () => {
    const registry = createTreeRegistry(STORE(), [[AT(0, -3)], [AT(0, 3)]]);
    // Canopy centre at 2.5 m, 1 m wide: entered 2 m away.
    expect(registry.raycast({ x: 0, y: 2.5, z: 0 }, { x: 0, y: 0, z: -1 }, 5)).toEqual({ id: 0, distance: 2 });
    expect(registry.raycast({ x: 0, y: 2.5, z: 0 }, { x: 0, y: 0, z: 1 }, 5)?.id).toBe(1);
  });

  it('stops the ray at its blockers', () => {
    const wall = { collider: boxCollider(0, -1.5, 4, 0.2), bottom: 0, top: 3 };
    const registry = createTreeRegistry(STORE(), [[AT(0, -3)], [AT(0, 3)]], { blockers: [wall] });
    expect(registry.raycast({ x: 0, y: 2.5, z: 0 }, { x: 0, y: 0, z: -1 }, 5)).toBeNull();
    expect(registry.raycast({ x: 0, y: 2.5, z: 0 }, { x: 0, y: 0, z: 1 }, 5)?.id).toBe(1);
  });
});
