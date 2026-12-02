import { MeshStandardMaterial, type InstancedMesh } from 'three';
import { describe, expect, it } from 'vitest';
import { SHAKE_PRIORITY } from './tree-shake.ts';
import {
  createWorkerCrews,
  CREW_DRAW_RADIUS_M,
  CREW_SET_OUT_M,
  CREW_SHAKE_RADIUS_M,
  CREW_SNAP_M,
  crewStep,
  HIVE_DRONES,
  hiveDronePosition,
} from './workers.ts';

/** Ten trees in a row along +X, 5 m apart (id 0 at x = 0). */
const positions = Float32Array.from({ length: 20 }, (_, k) => (k % 2 === 0 ? (k / 2) * 5 : 0));

describe('hiveDronePosition', () => {
  it('keeps every drone circling the crown, above the ground', () => {
    for (let i = 0; i < HIVE_DRONES; i++) {
      for (let t = 0; t < 30; t += 0.37) {
        const p = hiveDronePosition(i, t);
        const r = Math.hypot(p.x, p.z);
        expect(r).toBeGreaterThan(1.5);
        expect(r).toBeLessThan(6);
        expect(p.y).toBeGreaterThan(3);
        expect(p.y).toBeLessThan(8);
      }
    }
  });
});

describe('crewStep', () => {
  it('places a new crew at its tree', () => {
    expect(crewStep(null, { x: 5, z: 6 }, 4, 0.1)).toEqual({ x: 5, z: 6, arrived: true, heading: null });
  });

  it('travels towards the tree at its speed, facing it', () => {
    const move = crewStep({ x: 0, z: 0 }, { x: 10, z: 0 }, 4, 0.5);
    expect(move.x).toBeCloseTo(2);
    expect(move.z).toBeCloseTo(0);
    expect(move.arrived).toBe(false);
    expect(move.heading).toBeCloseTo(Math.PI / 2);
  });

  it('arrives without overshooting', () => {
    expect(crewStep({ x: 0, z: 0 }, { x: 0, z: 1 }, 4, 1)).toEqual({ x: 0, z: 1, arrived: true, heading: 0 });
  });

  it('appears at a far tree instead of travelling', () => {
    const move = crewStep({ x: 0, z: 0 }, { x: CREW_SNAP_M + 1, z: 0 }, 4, 0.1);
    expect(move).toEqual({ x: CREW_SNAP_M + 1, z: 0, arrived: true, heading: null });
  });
});

describe('createWorkerCrews', () => {
  const make = (
    shake: (id: number, priority: number) => void = () => undefined,
    home?: { x: number; z: number },
    hasOlives: (id: number) => boolean = () => true,
  ) =>
    createWorkerCrews({
      seed: 1,
      material: new MeshStandardMaterial(),
      positions,
      heightAt: () => 0,
      hasOlives,
      shake: (id, _x, _z, _a, _d, priority) => shake(id, priority),
      ...(home ? { home } : {}),
    });

  it('draws every crew on its own, one instanced mesh per kind, and shakes their trees', () => {
    const shaken: number[] = [];
    const crews = make((id) => shaken.push(id));
    const frame = { dtS: 0.1, workers: [2, 1], sites: [[4, 6], [1]], playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(crews.group.children.map((c) => c.name)).toEqual(['crew-labourer', 'crew-crew']);
    const labourers = crews.group.children[0] as InstancedMesh;
    expect(labourers.count).toBe(2);
    expect(crews.sites()).toEqual([4, 6, 1]);
    expect(crews.positions()).toEqual([
      { x: 20, z: 0 },
      { x: 30, z: 0 },
      { x: 5, z: 0 },
    ]);
    expect(crews.drawn()).toBe(3);
    expect(shaken).toEqual([4, 6, 1]);
    crews.update({ ...frame, workers: [0, 0] });
    expect(crews.group.children).toHaveLength(0);
    crews.dispose();
  });

  it('draws the robots, the drone hives and the nanite mists (A5–A7)', () => {
    const crews = make();
    crews.update({
      dtS: 0.1,
      workers: [0, 0, 0, 0, 1, 2, 1],
      sites: [[], [], [], [], [2], [4, 5], [6]],
      playerX: 0,
      playerZ: 0,
    });
    const names = crews.group.children.map((c) => c.name);
    expect(names).toEqual(['crew-robot', 'crew-hive', 'crew-hive-drones', 'crew-nanite']);
    const drones = crews.group.children[2] as InstancedMesh;
    expect(drones.count).toBe(2 * HIVE_DRONES);
    crews.dispose();
  });

  it('draws only the crews near the player, and shakes only the trees close by, with the crew priority', () => {
    const shaken: { id: number; priority: number }[] = [];
    const crews = make((id, priority) => shaken.push({ id, priority }));
    const frame = { dtS: 0.1, workers: [1], sites: [[4]], playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(shaken.length).toBeGreaterThan(0);
    expect(shaken.every((s) => s.priority === SHAKE_PRIORITY.crew)).toBe(true);
    shaken.length = 0;
    crews.update({ ...frame, playerZ: CREW_SHAKE_RADIUS_M + 50 });
    expect(crews.drawn()).toBe(1);
    expect(shaken).toHaveLength(0);
    crews.update({ ...frame, playerZ: CREW_DRAW_RADIUS_M + 50 });
    expect(crews.drawn()).toBe(0);
    expect(crews.group.children).toHaveLength(0);
    expect(crews.positions()).toEqual([{ x: 20, z: 0 }]); // still working, only not drawn
    crews.dispose();
  });

  it('does not shake an empty tree (the grove harvested, the crews standing still)', () => {
    const shaken: number[] = [];
    const crews = make(
      (id) => shaken.push(id),
      undefined,
      (id) => id !== 4,
    );
    crews.update({ dtS: 0, workers: [2], sites: [[4, 5]], playerX: 20, playerZ: 0 });
    expect(crews.drawn()).toBe(2);
    expect(shaken).toEqual([5]);
    crews.dispose();
  });

  it('stays where the simulation puts it, wherever the player goes, and walks to its next tree', () => {
    const crews = make();
    const frame = { dtS: 0.5, workers: [1], sites: [[2]], playerX: 0, playerZ: 0 };
    crews.update(frame);
    crews.update({ ...frame, playerX: 45 });
    expect(crews.positions()).toEqual([{ x: 10, z: 0 }]);
    crews.update({ ...frame, sites: [[3]] });
    expect(crews.positions()[0]?.x).toBeCloseTo(12);
    crews.update({ ...frame, sites: [[3]], dtS: 5 });
    expect(crews.positions()).toEqual([{ x: 15, z: 0 }]);
    crews.update({ ...frame, sites: [[-1]] });
    expect(crews.group.children).toHaveLength(0);
    crews.dispose();
  });

  it('sets a new crew out from the farmhouse when its tree is near enough', () => {
    const crews = make(undefined, { x: 0, z: 10 });
    const frame = { dtS: 0.5, workers: [1], sites: [[0]], playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(crews.positions()[0]?.z).toBeCloseTo(8); // 4 m/s × 0.5 s towards tree 0 at the origin
    crews.update({ ...frame, dtS: 5 });
    expect(crews.positions()).toEqual([{ x: 0, z: 0 }]);
    // A far first tree: the crew appears there.
    const far = make(undefined, { x: -CREW_SET_OUT_M - 10, z: 0 });
    far.update({ ...frame, sites: [[1]] });
    expect(far.positions()).toEqual([{ x: 5, z: 0 }]);
    crews.dispose();
    far.dispose();
  });
});
