import { describe, expect, it } from 'vitest';
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { PLAYER_RADIUS_M } from '../config/player.ts';
import { overlapsAny } from '../core/collision.ts';
import { BASE_BUILDINGS, decorativeZ1Trees, facing, GRANDPAS_TREE, SPAWN, TREE_VARIANTS } from './base-layout.ts';
import { createBase } from './base.ts';
import { MeshStandardMaterial } from 'three';

describe('facing', () => {
  it('turns local +Z towards the target', () => {
    const a = facing(0, 0, 1, 0);
    expect(Math.sin(a)).toBeCloseTo(1);
    expect(Math.cos(a)).toBeCloseTo(0);
  });
});

describe('decorativeZ1Trees', () => {
  const trees = decorativeZ1Trees(5);

  it('places trees in the Zone 1 ring, at least ~7 m apart', () => {
    for (const t of trees) {
      const r = Math.hypot(t.x, t.z);
      expect(r).toBeGreaterThanOrEqual(BASE_CLEARING_RADIUS_M);
      expect(r).toBeLessThanOrEqual(35);
      expect(t.variant).toBeLessThan(TREE_VARIANTS);
    }
    for (let i = 0; i < trees.length; i++) {
      for (let j = i + 1; j < trees.length; j++) {
        const a = trees[i];
        const b = trees[j];
        if (!a || !b) continue;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(6.5);
      }
    }
  });

  it('is deterministic per seed', () => {
    expect(decorativeZ1Trees(5)).toEqual(trees);
    expect(decorativeZ1Trees(6)).not.toEqual(trees);
  });
});

describe('base layout', () => {
  const material = new MeshStandardMaterial();
  const base = createBase({ seed: 1, material, heightAt: () => 0, signTexture: null });

  it('keeps the spawn point free and reachable', () => {
    expect(overlapsAny({ x: SPAWN.x, z: SPAWN.z }, PLAYER_RADIUS_M, base.colliders)).toBe(false);
  });

  it('puts Grandpa’s Tree right next to the hopper', () => {
    const d = Math.hypot(GRANDPAS_TREE.x - BASE_BUILDINGS.hopper.x, GRANDPAS_TREE.z - BASE_BUILDINGS.hopper.z);
    expect(d).toBeLessThan(8);
  });

  it('leaves walkable gaps: the courtyard centre line and the hopper front are free', () => {
    for (let z = 13; z > -9; z -= 0.5) {
      expect(overlapsAny({ x: -3, z }, PLAYER_RADIUS_M, base.colliders)).toBe(false);
    }
    expect(overlapsAny({ x: 8.2, z: 3 }, PLAYER_RADIUS_M, base.colliders)).toBe(false);
  });

  it('keeps every building inside the clearing', () => {
    for (const b of Object.values(BASE_BUILDINGS)) {
      expect(Math.hypot(b.x, b.z)).toBeLessThan(BASE_CLEARING_RADIUS_M - 8);
    }
  });

  it('builds a small scene graph (few draw calls)', () => {
    expect(base.group.children.length).toBeLessThanOrEqual(3 + TREE_VARIANTS);
    base.dispose();
  });
});
