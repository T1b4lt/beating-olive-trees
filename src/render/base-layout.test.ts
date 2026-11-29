import { describe, expect, it } from 'vitest';
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { PLAYER_RADIUS_M } from '../config/player.ts';
import { overlapsAny } from '../core/collision.ts';
import {
  BASE_BUILDINGS,
  zone1Trees,
  facing,
  GRANDPAS_TREE,
  HOPPER_MOUTH,
  INTERACTION_SPOTS,
  SHOP_COUNTER,
  SPAWN,
  TREE_VARIANTS,
} from './base-layout.ts';
import { createBase } from './base.ts';
import { MeshStandardMaterial } from 'three';

describe('facing', () => {
  it('turns local +Z towards the target', () => {
    const a = facing(0, 0, 1, 0);
    expect(Math.sin(a)).toBeCloseTo(1);
    expect(Math.cos(a)).toBeCloseTo(0);
  });
});

describe('zone1Trees', () => {
  const trees = zone1Trees(5);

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
    expect(zone1Trees(5)).toEqual(trees);
    expect(zone1Trees(6)).not.toEqual(trees);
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

  it('lists Grandpa’s Tree and the 20 Zone 1 trees with their bounding cylinders', () => {
    expect(base.trees).toHaveLength(21);
    expect(base.trees[0]).toMatchObject({ zone: 0, x: GRANDPAS_TREE.x, z: GRANDPAS_TREE.z });
    const z1 = zone1Trees(1);
    base.trees.slice(1).forEach((tree, i) => {
      expect(tree.zone).toBe(1);
      expect(tree.x).toBe(z1[i]?.x);
      expect(tree.height).toBeGreaterThan(2);
      expect(tree.canopyRadius).toBeGreaterThan(1);
    });
  });

  it('puts every interaction spot where the player can stand', () => {
    for (const spot of INTERACTION_SPOTS) {
      // Somewhere within the radius, on the courtyard side, must be free of colliders.
      let reachable = false;
      for (let r = 0; r <= spot.radius && !reachable; r += 0.25) {
        for (let a = 0; a < Math.PI * 2 && !reachable; a += Math.PI / 16) {
          const p = { x: spot.x + Math.cos(a) * r, z: spot.z + Math.sin(a) * r };
          reachable = !overlapsAny(p, PLAYER_RADIUS_M, base.colliders);
        }
      }
      expect(reachable, spot.kind).toBe(true);
    }
  });

  it('keeps the spots apart from the harvesting area around Grandpa’s Tree', () => {
    const grandpa = base.trees[0];
    for (const spot of INTERACTION_SPOTS) {
      expect(Math.hypot(spot.x - GRANDPAS_TREE.x, spot.z - GRANDPAS_TREE.z) - spot.radius).toBeGreaterThan(
        (grandpa?.canopyRadius ?? 0) * 0.9,
      );
    }
  });

  it('puts the shop counter in front of the shop and the hopper mouth on top of the hopper', () => {
    expect(SHOP_COUNTER.x).toBeLessThan(BASE_BUILDINGS.shop.x);
    expect(SHOP_COUNTER.z).toBeCloseTo(BASE_BUILDINGS.shop.z);
    expect(HOPPER_MOUTH.y).toBeGreaterThan(2);
  });

  it('builds a small scene graph (few draw calls)', () => {
    expect(base.group.children.length).toBeLessThanOrEqual(3 + TREE_VARIANTS);
    base.dispose();
  });
});
