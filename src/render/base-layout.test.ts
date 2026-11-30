import { describe, expect, it } from 'vitest';
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { PLAYER_RADIUS_M } from '../config/player.ts';
import { overlapsAny } from '../core/collision.ts';
import {
  BASE_BEACON,
  BASE_BUILDINGS,
  BASE_PROPS,
  facing,
  GRANDPAS_TREE,
  HOPPER_MOUTH,
  INTERACTION_SPOTS,
  SHOP_COUNTER,
  SPAWN,
  UPGRADE_BUILDINGS,
} from './base-layout.ts';
import { createBase } from './base.ts';
import { LAYOUT_DEFAULTS } from '../world/layout.ts';
import { MeshStandardMaterial } from 'three';

describe('facing', () => {
  it('turns local +Z towards the target', () => {
    const a = facing(0, 0, 1, 0);
    expect(Math.sin(a)).toBeCloseTo(1);
    expect(Math.cos(a)).toBeCloseTo(0);
  });
});

describe('base layout', () => {
  const material = new MeshStandardMaterial();
  const base = createBase({ seed: 1, material, heightAt: () => 0, signTexture: null });
  const staticColliders = base.colliders.length;
  // Every check below holds with all the upgrade buildings standing.
  base.setUpgrades({ washer: true, weighbridge: true, mill: true, bottling: true, exchange: true });

  it('adds and removes the upgrade buildings’ colliders in place', () => {
    const other = createBase({ seed: 2, material, heightAt: () => 0, signTexture: null });
    const colliders = other.colliders;
    const before = colliders.length;
    other.setUpgrades({ washer: false, weighbridge: false, mill: true, bottling: false, exchange: false });
    expect(colliders.length).toBeGreaterThan(before);
    expect(other.blockers.length).toBeGreaterThan(0);
    other.setUpgrades({ washer: false, weighbridge: false, mill: false, bottling: false, exchange: false });
    expect(colliders.length).toBe(before);
    expect(base.colliders.length).toBeGreaterThan(staticColliders);
    other.dispose();
  });

  it('puts the beacon pad on free ground, away from the other spots', () => {
    expect(overlapsAny({ x: BASE_BEACON.x, z: BASE_BEACON.z }, 1.4, base.colliders)).toBe(false);
    for (const spot of INTERACTION_SPOTS) {
      expect(Math.hypot(spot.x - BASE_BEACON.x, spot.z - BASE_BEACON.z)).toBeGreaterThan(spot.radius + 1.6);
    }
  });

  it('keeps the upgrade buildings apart from each other and from the props', () => {
    const spots = [
      ...Object.values(UPGRADE_BUILDINGS),
      ...BASE_PROPS,
      BASE_BEACON,
      SPAWN,
      ...Object.values(BASE_BUILDINGS),
    ];
    const { bottling, exchange } = UPGRADE_BUILDINGS;
    for (const b of [bottling, exchange]) {
      for (const other of spots) {
        if (other === b) continue;
        expect(Math.hypot(other.x - b.x, other.z - b.z)).toBeGreaterThan(5);
      }
    }
  });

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
    for (const b of [...Object.values(BASE_BUILDINGS), ...Object.values(UPGRADE_BUILDINGS)]) {
      expect(Math.hypot(b.x, b.z)).toBeLessThan(BASE_CLEARING_RADIUS_M - 8);
    }
  });

  it('describes Grandpa’s Tree where the world layout puts tree 0', () => {
    expect(base.grandpa).toMatchObject({ zone: 0, x: GRANDPAS_TREE.x, z: GRANDPAS_TREE.z });
    expect(base.grandpa.height).toBeGreaterThan(2);
    expect(LAYOUT_DEFAULTS.zone0).toEqual({ x: GRANDPAS_TREE.x, z: GRANDPAS_TREE.z });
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
    const grandpa = base.grandpa;
    for (const spot of INTERACTION_SPOTS) {
      expect(Math.hypot(spot.x - GRANDPAS_TREE.x, spot.z - GRANDPAS_TREE.z) - spot.radius).toBeGreaterThan(
        grandpa.canopyRadius * 0.9,
      );
    }
  });

  it('puts the shop counter in front of the shop and the hopper mouth on top of the hopper', () => {
    expect(SHOP_COUNTER.x).toBeLessThan(BASE_BUILDINGS.shop.x);
    expect(SHOP_COUNTER.z).toBeCloseTo(BASE_BUILDINGS.shop.z);
    expect(HOPPER_MOUTH.y).toBeGreaterThan(2);
  });

  it('builds a small scene graph (few draw calls): three meshes plus one per upgrade building', () => {
    expect(base.group.children.length).toBeLessThanOrEqual(3 + Object.keys(UPGRADE_BUILDINGS).length);
    base.dispose();
  });
});
