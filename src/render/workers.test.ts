import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { SHAKE_PRIORITY } from './tree-shake.ts';
import {
  createWorkerCrews,
  CREW_SHAKE_RADIUS_M,
  CREW_SNAP_M,
  crewStep,
  HIVE_DRONES,
  hiredCrews,
  hiveDronePosition,
} from './workers.ts';

/** Ten trees in a row along +X, 5 m apart (id 0 at x = 0). */
const positions = Float32Array.from({ length: 20 }, (_, k) => (k % 2 === 0 ? (k / 2) * 5 : 0));

describe('hiredCrews', () => {
  it('draws one crew per hired type, the most advanced first', () => {
    expect(hiredCrews([0, 0, 0, 0, 0, 0, 0])).toEqual([]);
    expect(hiredCrews([3, 0, 1, 0, 0, 0, 0])).toEqual(['mechanised', 'labourer']);
    expect(hiredCrews([1, 1, 1, 1, 5, 5, 5])).toEqual([
      'nanite',
      'hive',
      'robot',
      'convoy',
      'mechanised',
      'crew',
      'labourer',
    ]);
  });
});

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
  it('draws a crew per hired type at its site and shakes their trees', () => {
    const shaken: number[] = [];
    const crews = createWorkerCrews({
      seed: 1,
      material: new MeshStandardMaterial(),
      positions,
      heightAt: () => 0,
      shake: (id) => shaken.push(id),
    });
    const frame = { dtS: 0.1, workers: [2, 1, 0, 0], sites: [4, 1], playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(crews.group.children).toHaveLength(2);
    expect(crews.sites()).toEqual([1, 4]);
    expect(crews.positions()).toEqual([
      { x: 5, z: 0 },
      { x: 20, z: 0 },
    ]);
    expect(shaken.length).toBeGreaterThan(0);
    crews.update({ ...frame, workers: [0, 0, 0, 0] });
    expect(crews.group.children).toHaveLength(0);
    crews.dispose();
  });

  it('draws the robots, the drone hive and the nanite mist (A5–A7)', () => {
    const crews = createWorkerCrews({
      seed: 2,
      material: new MeshStandardMaterial(),
      positions,
      heightAt: () => 0,
      shake: () => undefined,
    });
    crews.update({
      dtS: 0.1,
      workers: [0, 0, 0, 0, 1, 1, 1],
      sites: [-1, -1, -1, -1, 2, 4, 6],
      playerX: 0,
      playerZ: 0,
    });
    const names = crews.group.children.map((c) => c.name || c.children.map((k) => k.name).join('+'));
    expect(names).toEqual(['crew-nanite', 'crew-hive+crew-hive-drones', 'crew-robot']);
    crews.dispose();
  });

  it('shakes only the trees near the player, with the crew priority', () => {
    const shaken: { id: number; priority: number }[] = [];
    const crews = createWorkerCrews({
      seed: 1,
      material: new MeshStandardMaterial(),
      positions,
      heightAt: () => 0,
      shake: (id, _x, _z, _a, _d, priority) => shaken.push({ id, priority }),
    });
    const frame = { dtS: 0.1, workers: [1, 0, 0, 0], sites: [4], playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(shaken.length).toBeGreaterThan(0);
    expect(shaken.every((s) => s.priority === SHAKE_PRIORITY.crew)).toBe(true);
    shaken.length = 0;
    crews.update({ ...frame, playerZ: CREW_SHAKE_RADIUS_M + 50 });
    expect(crews.group.children).toHaveLength(1);
    expect(shaken).toHaveLength(0);
    crews.dispose();
  });

  it('stays where the simulation puts it, wherever the player goes, and walks to its next tree', () => {
    const crews = createWorkerCrews({
      seed: 1,
      material: new MeshStandardMaterial(),
      positions,
      heightAt: () => 0,
      shake: () => undefined,
    });
    const frame = { dtS: 0.5, workers: [1], sites: [2], playerX: 0, playerZ: 0 };
    crews.update(frame);
    crews.update({ ...frame, playerX: 45 });
    expect(crews.positions()).toEqual([{ x: 10, z: 0 }]);
    crews.update({ ...frame, sites: [3] });
    expect(crews.positions()[0]?.x).toBeCloseTo(12);
    crews.update({ ...frame, sites: [3], dtS: 5 });
    expect(crews.positions()).toEqual([{ x: 15, z: 0 }]);
    expect(crews.update({ ...frame, sites: [-1] })).toBeUndefined();
    expect(crews.group.children).toHaveLength(0);
    crews.dispose();
  });
});
