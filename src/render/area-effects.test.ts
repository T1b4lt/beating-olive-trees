import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import {
  areaSites,
  createAreaEffects,
  DIVE_S,
  dronePosition,
  FLOAT_S,
  floatPosition,
  ghostPose,
  pulseRadius,
  RING_SEGMENTS,
  ringRibbon,
  SPIRAL_FLIGHT_S,
  SPIRAL_RISE_S,
  spiralPosition,
  type AreaEffectsFrame,
  type AreaSite,
} from './area-effects.ts';

const site = (id: number, x: number, z: number): AreaSite => ({ id, x, y: 0, z, crownY: 3, crownRadius: 2 });

describe('areaSites', () => {
  it('keeps the pool trees with olives inside the area, nearest first, at most `max`', () => {
    const pool = [0, 4, 7, 2, 9, 5];
    const at: Record<number, AreaSite> = {
      4: site(4, 1, 0),
      7: site(7, 50, 0), // outside
      2: site(2, 2, 2),
      9: site(9, 3, 0),
      5: site(5, 4, 0),
    };
    const sites = areaSites(
      pool,
      { x: 0, z: 0, radius: 10 },
      (id) => id !== 9,
      (id) => at[id] ?? site(id, 0, 0),
      2,
    );
    // Grandpa's Tree (id 0) is never a site; 7 is outside, 9 is bare.
    expect(sites.map((s) => s.id)).toEqual([4, 2]);
  });
});

describe('ringRibbon', () => {
  it('lays an inner and an outer edge on the terrain, lifted above it', () => {
    const out = new Float32Array((RING_SEGMENTS + 1) * 6);
    ringRibbon(out, 10, -5, 20, 2, 0.5, (x) => x * 0.1);
    for (let i = 0; i <= RING_SEGMENTS; i++) {
      const [ix, iy, iz, ox, oy, oz] = Array.from(out.subarray(i * 6, i * 6 + 6));
      expect(Math.hypot((ix ?? 0) - 10, (iz ?? 0) + 5)).toBeCloseTo(19, 4);
      expect(Math.hypot((ox ?? 0) - 10, (oz ?? 0) + 5)).toBeCloseTo(21, 4);
      expect(iy).toBeCloseTo(oy ?? NaN, 6);
    }
    // The first vertex pair sits at angle 0: x = 10 + 20, ground 3 + lift 0.5.
    expect(out[1]).toBeCloseTo(3.5, 5);
  });

  it('never gives a negative inner radius', () => {
    const out = ringRibbon(new Float32Array((RING_SEGMENTS + 1) * 6), 0, 0, 0.2, 2, 0, () => 0);
    expect(out[0]).toBeCloseTo(0, 6);
  });
});

describe('pulseRadius', () => {
  it('grows from 0 to the radius once per period, the pulses evenly out of step', () => {
    expect(pulseRadius(0, 0, 3, 1, 25)).toBe(0);
    expect(pulseRadius(0.5, 0, 3, 1, 25)).toBeCloseTo(12.5);
    expect(pulseRadius(0, 1, 3, 1, 25)).toBeCloseTo(25 / 3);
    for (let t = 0; t < 5; t += 0.07) expect(pulseRadius(t, 2, 3, 0.9, 500)).toBeLessThan(500);
  });
});

describe('olive streams', () => {
  const origin = { x: 5, y: 3, z: -2 };

  it('spirals a harp olive up, then lands it at the player', () => {
    const top = spiralPosition(origin, { x: 0, y: 1.3, z: 0 }, SPIRAL_RISE_S, 0.4);
    expect(top.y).toBeCloseTo(origin.y + 7, 5);
    const end = spiralPosition(origin, { x: 0, y: 1.3, z: 0 }, SPIRAL_RISE_S + SPIRAL_FLIGHT_S, 0.4);
    expect(end).toEqual({ x: 0, y: expect.closeTo(1.3, 5) as number, z: 0 });
  });

  it('floats a fork olive up and a little outward', () => {
    const start = floatPosition(origin, 0, 1);
    const end = floatPosition(origin, FLOAT_S, 1);
    expect(start.y).toBeCloseTo(origin.y, 5);
    expect(end.y).toBeCloseTo(origin.y + 2.6, 5);
    expect(Math.hypot(end.x - origin.x, end.z - origin.z)).toBeLessThan(1);
  });
});

describe('dronePosition', () => {
  const centre = { x: 0, y: 0, z: 0 };

  it('orbits the player without a target', () => {
    for (let i = 0; i < 40; i++) {
      const p = dronePosition(i, 3.3, centre, null);
      const r = Math.hypot(p.x, p.z);
      expect(r).toBeGreaterThan(3);
      expect(r).toBeLessThan(9);
      expect(p.y).toBeGreaterThan(1.5);
    }
  });

  it('dives to its tree and comes back within a dive', () => {
    const target = { x: 30, y: 4, z: 0 };
    let nearest = Infinity;
    for (let t = 0; t < DIVE_S; t += 0.01) {
      const p = dronePosition(0, t, centre, target);
      nearest = Math.min(nearest, Math.hypot(p.x - target.x, p.y - target.y, p.z - target.z));
    }
    expect(nearest).toBeLessThan(0.5);
    const home = dronePosition(0, 0, centre, target);
    expect(home).toEqual(dronePosition(0, 0, centre, null));
  });
});

describe('ghostPose', () => {
  it('stands at the crown edge facing the trunk and swings', () => {
    const tree = site(12, 100, 50);
    const swings = new Set<number>();
    for (let t = 0; t < 1; t += 0.05) {
      const pose = ghostPose(3, tree, t);
      expect(Math.hypot(pose.x - 100, pose.z - 50)).toBeCloseTo(1.7, 5);
      // Facing +Z rotated by yaw points at the trunk.
      const fx = Math.sin(pose.yaw);
      const fz = Math.cos(pose.yaw);
      expect(fx * (100 - pose.x) + fz * (50 - pose.z)).toBeGreaterThan(1.6);
      swings.add(Math.round(pose.swing * 10));
    }
    expect(swings.size).toBeGreaterThan(3);
  });
});

describe('createAreaEffects', () => {
  const make = (): { effects: ReturnType<typeof createAreaEffects>; shaken: number[]; dropped: number[] } => {
    const shaken: number[] = [];
    const dropped: number[] = [];
    const effects = createAreaEffects({
      seed: 1,
      material: new MeshStandardMaterial(),
      heightAt: () => 0,
      shake: (id) => shaken.push(id),
      drop: (id) => dropped.push(id),
    });
    return { effects, shaken, dropped };
  };
  const frame = (overrides: Partial<AreaEffectsFrame>): AreaEffectsFrame => ({
    dtS: 0.1,
    tool: 'tuning-fork',
    area: { x: 0, z: 0, y: 0, radius: 25, aimed: false },
    using: true,
    feet: { x: 0, y: 0, z: 0 },
    eye: { x: 0, y: 1.7, z: 0 },
    sites: [site(3, 4, 0), site(4, -5, 2)],
    ...overrides,
  });

  it('draws nothing for the real tools', () => {
    const { effects, shaken } = make();
    effects.update(frame({ tool: 'vara', area: null }));
    expect(effects.shown()).toEqual({ ring: false, pulses: 0, beam: false, olives: 0, drones: 0, ghosts: 0 });
    expect(shaken).toEqual([]);
    effects.dispose();
  });

  it('rings, floats olives and shakes the sites with the fork', () => {
    const { effects, shaken } = make();
    for (let i = 0; i < 10; i++) effects.update(frame({}));
    const shown = effects.shown();
    expect(shown.ring).toBe(true);
    expect(shown.pulses).toBe(3);
    expect(shown.olives).toBeGreaterThan(0);
    expect(shaken).toContain(3);
    effects.dispose();
  });

  it('fires the beam with the uplink, flies the swarm with the baton and raises ghosts with the chrono-vara', () => {
    const { effects, dropped } = make();
    for (let i = 0; i < 10; i++) {
      effects.update(frame({ tool: 'orbital-uplink', area: { x: 100, z: 0, y: 0, radius: 500, aimed: true } }));
    }
    expect(effects.shown().beam).toBe(true);
    expect(dropped.length).toBeGreaterThan(0);
    effects.update(frame({ tool: 'swarm-baton', using: false }));
    expect(effects.shown().drones).toBeGreaterThan(0);
    expect(effects.shown().beam).toBe(false);
    for (let i = 0; i < 10; i++) effects.update(frame({ tool: 'chrono-vara' }));
    expect(effects.shown().ghosts).toBe(2);
    effects.dispose();
  });
});
