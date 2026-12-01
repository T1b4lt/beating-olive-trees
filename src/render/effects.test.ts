import { Color, MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  createEffects,
  fallTime,
  launchVelocity,
  MAX_PARTICLES,
  particlePosition,
  particleScale,
  streamDensity,
} from './effects.ts';

describe('ballistics', () => {
  it('lands on the target after the flight time', () => {
    const from = { x: 1, y: 1.2, z: -2 };
    const to = { x: 5, y: 2.5, z: 0.5 };
    const v = launchVelocity(from, to, 0.55, 12);
    const end = particlePosition(from, v, 12, 0.55);
    expect(end.x).toBeCloseTo(to.x);
    expect(end.y).toBeCloseTo(to.y);
    expect(end.z).toBeCloseTo(to.z);
  });

  it('starts at the start point and falls under gravity', () => {
    const start = { x: 0, y: 3, z: 0 };
    expect(particlePosition(start, { x: 0, y: 0, z: 0 }, 10, 0)).toEqual(start);
    expect(particlePosition(start, { x: 0, y: 0, z: 0 }, 10, 1).y).toBeCloseTo(-2);
  });
});

describe('fallTime', () => {
  it('lands a thrown particle exactly on the ground', () => {
    const t = fallTime(3, 0.4, 12);
    const at = particlePosition({ x: 0, y: 3, z: 0 }, { x: 0, y: 0.4, z: 0 }, 12, t);
    expect(at.y).toBeCloseTo(0, 6);
    expect(fallTime(0, 0, 12)).toBe(0);
  });
});

describe('particleScale', () => {
  it('stays within bounds and vanishes outside the life', () => {
    for (const kind of ['pop', 'pick', 'pour'] as const) {
      for (let t = 0; t <= 1; t += 0.01) {
        const s = particleScale(kind, t, 1);
        expect(s).toBeGreaterThanOrEqual(0);
        expect(s).toBeLessThanOrEqual(1.4);
      }
      expect(particleScale(kind, -0.1, 1)).toBe(0);
      expect(particleScale(kind, 1.1, 1)).toBe(0);
      expect(particleScale(kind, 0.5, 0)).toBe(0);
    }
  });

  it('makes a pop swell first', () => {
    expect(particleScale('pop', 0.07, 1)).toBeGreaterThan(1.2);
    expect(particleScale('pop', 0.5, 1)).toBe(1);
  });
});

describe('createEffects', () => {
  it('spawns, moves and retires particles, capped by the pool', () => {
    const effects = createEffects(new MeshStandardMaterial(), 1);
    const p = { x: 0, y: 2, z: 0 };
    effects.pop(p, { x: 1, y: 0, z: 0 }, new Color());
    effects.pick(p, { x: 0, y: 1, z: 3 }, new Color());
    effects.pour(p, { x: 5, y: 2.5, z: 0 }, 10);
    expect(effects.active()).toBe(12);
    effects.update(0.1);
    // Poured olives start one after another, so not every particle is drawn yet.
    expect(effects.mesh.count).toBeGreaterThan(1);
    expect(effects.mesh.count).toBeLessThan(12);
    effects.update(2);
    expect(effects.active()).toBe(0);
    expect(effects.mesh.count).toBe(0);
    effects.pour(p, p, MAX_PARTICLES + 50);
    expect(effects.active()).toBe(MAX_PARTICLES);
    effects.dispose();
  });
});

describe('streamDensity', () => {
  it('thickens with better tools and stays within the pool', () => {
    expect(streamDensity(0)).toEqual({ perTree: 1, perFrame: 3 });
    expect(streamDensity(9).perFrame).toBeGreaterThan(streamDensity(2).perFrame);
    expect(streamDensity(99)).toEqual(streamDensity(9));
    expect(streamDensity(-1)).toEqual(streamDensity(0));
    // Twenty frames of the thickest stream still fit in the pool, with room left for pops and pours.
    expect(streamDensity(99).perFrame * 20).toBeLessThan(MAX_PARTICLES);
  });
});
