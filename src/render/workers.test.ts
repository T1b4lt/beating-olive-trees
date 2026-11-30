import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { SHAKE_PRIORITY } from './tree-shake.ts';
import {
  createWorkerCrews,
  CREW_SHAKE_RADIUS_M,
  HIVE_DRONES,
  hiredCrews,
  hiveDronePosition,
  workerSites,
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

describe('workerSites', () => {
  const base = { positions, hasOlives: () => true, x: 0, z: 0, count: 2, spacingM: 1 };

  it('picks trees from the frontier on, nearest to the player first', () => {
    expect(workerSites({ ...base, frontier: 3, end: 10 })).toEqual([3, 4]);
    expect(workerSites({ ...base, frontier: 3, end: 10, x: 42 })).toEqual([8, 9]);
  });

  it('skips empty trees, stays inside the window and the owned end', () => {
    expect(workerSites({ ...base, frontier: 0, end: 10, hasOlives: (id) => id % 2 === 1 })).toEqual([1, 3]);
    expect(workerSites({ ...base, frontier: 0, end: 10, x: 50, window: 3 })).toEqual([2, 1]);
    expect(workerSites({ ...base, frontier: 0, end: 2, x: 50 })).toEqual([1, 0]);
    expect(workerSites({ ...base, frontier: 10, end: 10 })).toEqual([]);
  });

  it('keeps the sites apart', () => {
    expect(workerSites({ ...base, frontier: 0, end: 10, count: 3, spacingM: 8 })).toEqual([0, 2, 4]);
  });
});

describe('createWorkerCrews', () => {
  it('draws a crew per hired type at the frontier and shakes their trees', () => {
    const shaken: number[] = [];
    const crews = createWorkerCrews({
      seed: 1,
      material: new MeshStandardMaterial(),
      positions,
      hasOlives: () => true,
      heightAt: () => 0,
      shake: (id) => shaken.push(id),
    });
    const frame = { dtS: 0.1, workers: [2, 1, 0, 0], frontier: 4, end: 10, playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(crews.group.children).toHaveLength(2);
    expect(crews.sites()).toHaveLength(2);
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
      hasOlives: () => true,
      heightAt: () => 0,
      shake: () => undefined,
    });
    crews.update({ dtS: 0.1, workers: [0, 0, 0, 0, 1, 1, 1], frontier: 0, end: 10, playerX: 0, playerZ: 0 });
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
      hasOlives: () => true,
      heightAt: () => 0,
      shake: (id, _x, _z, _a, _d, priority) => shaken.push({ id, priority }),
    });
    const frame = { dtS: 0.1, workers: [1, 0, 0, 0], frontier: 4, end: 10, playerX: 0, playerZ: 0 };
    crews.update(frame);
    expect(shaken.length).toBeGreaterThan(0);
    expect(shaken.every((s) => s.priority === SHAKE_PRIORITY.crew)).toBe(true);
    shaken.length = 0;
    crews.update({ ...frame, playerZ: CREW_SHAKE_RADIUS_M + 50 });
    expect(crews.group.children).toHaveLength(1);
    expect(shaken).toHaveLength(0);
    crews.dispose();
  });
});
