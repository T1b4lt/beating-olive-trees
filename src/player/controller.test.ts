import { describe, expect, it } from 'vitest';
import { BASE_WALK_SPEED_MPS, SPRINT_MULTIPLIER } from '../config/constants.ts';
import { JUMP_HEIGHT_M, MAX_PITCH_RAD } from '../config/player.ts';
import { boxCollider, circleCollider } from '../core/collision.ts';
import {
  applyLook,
  clampToRadius,
  createPlayerState,
  DEFAULT_TUNING,
  flyVertical,
  horizontalSpeed,
  jetpackFlight,
  JETPACK_CLIMB_MPS,
  IDLE_INTENT,
  removeVelocityIntoPush,
  stepPlayer,
  wishVelocity,
  wrapAngle,
  type MoveIntent,
  type PlayerEnvironment,
  type PlayerState,
} from './controller.ts';

const flat: PlayerEnvironment = { heightAt: () => 0, colliders: [], boundsRadius: 1000 };
const forward: MoveIntent = { forward: 1, right: 0, sprint: false, jump: false, descend: false };

/** Runs `seconds` of 60 fps frames. */
function simulate(state: PlayerState, intent: MoveIntent, seconds: number, env = flat): PlayerState {
  let s = state;
  for (let t = 0; t < seconds; t += 1 / 60) s = stepPlayer(s, intent, 1 / 60, env);
  return s;
}

describe('wishVelocity', () => {
  it('walks towards -Z at yaw 0 at the base speed', () => {
    const v = wishVelocity(forward, 0, DEFAULT_TUNING);
    expect(v.x).toBeCloseTo(0);
    expect(v.z).toBeCloseTo(-BASE_WALK_SPEED_MPS);
  });

  it('strafes right towards +X and rotates with yaw', () => {
    const right = wishVelocity({ ...IDLE_INTENT, right: 1 }, 0, DEFAULT_TUNING);
    expect(right.x).toBeCloseTo(BASE_WALK_SPEED_MPS);
    const turned = wishVelocity(forward, Math.PI / 2, DEFAULT_TUNING); // turned left: looks towards -X
    expect(turned.x).toBeCloseTo(-BASE_WALK_SPEED_MPS);
    expect(turned.z).toBeCloseTo(0);
  });

  it('does not let diagonals go faster and applies sprint', () => {
    const diag = wishVelocity({ forward: 1, right: 1, sprint: true, jump: false, descend: false }, 0.3, DEFAULT_TUNING);
    expect(Math.hypot(diag.x, diag.z)).toBeCloseTo(BASE_WALK_SPEED_MPS * SPRINT_MULTIPLIER);
  });
});

describe('stepPlayer', () => {
  const start = createPlayerState(0, 0, 0, () => 0);

  it('reaches walk speed and covers about 4 m per second', () => {
    const s = simulate(start, forward, 2);
    expect(horizontalSpeed(s)).toBeCloseTo(BASE_WALK_SPEED_MPS, 1);
    expect(-s.z).toBeGreaterThan(7);
    expect(-s.z).toBeLessThan(8.1);
  });

  it('slows to a stop when there is no input', () => {
    const moving = simulate(start, forward, 1);
    const stopped = simulate(moving, IDLE_INTENT, 1);
    expect(horizontalSpeed(stopped)).toBeLessThan(0.01);
  });

  it('jumps to about the configured height and lands again', () => {
    let s = stepPlayer(start, { ...IDLE_INTENT, jump: true }, 1 / 60, flat);
    expect(s.grounded).toBe(false);
    let peak = 0;
    for (let i = 0; i < 120; i++) {
      s = stepPlayer(s, IDLE_INTENT, 1 / 60, flat);
      peak = Math.max(peak, s.y);
    }
    expect(peak).toBeGreaterThan(JUMP_HEIGHT_M * 0.9);
    expect(peak).toBeLessThan(JUMP_HEIGHT_M * 1.1);
    expect(s.grounded).toBe(true);
    expect(s.y).toBe(0);
  });

  it('cannot jump in mid-air', () => {
    const air: PlayerState = { ...start, y: 3, grounded: false };
    const s = stepPlayer(air, { ...IDLE_INTENT, jump: true }, 1 / 60, flat);
    expect(s.vy).toBeLessThan(0);
  });

  it('follows the terrain height and sticks to it going downhill', () => {
    const slope: PlayerEnvironment = { ...flat, heightAt: (_x, z) => z * 0.2 };
    const s = simulate(createPlayerState(0, 0, 0, slope.heightAt), forward, 1, slope);
    expect(s.y).toBeCloseTo(s.z * 0.2, 5);
    expect(s.grounded).toBe(true);
  });

  it('stops at a tree trunk and slides along a wall', () => {
    const tree: PlayerEnvironment = { ...flat, colliders: [circleCollider(0, -3, 0.4)] };
    const blocked = simulate(start, forward, 3, tree);
    expect(Math.hypot(blocked.x, blocked.z + 3)).toBeGreaterThanOrEqual(0.4 + DEFAULT_TUNING.radius - 1e-6);

    const wall: PlayerEnvironment = { ...flat, colliders: [boxCollider(0, -3, 20, 1)] };
    const diagonal: MoveIntent = { forward: 1, right: 1, sprint: false, jump: false, descend: false };
    const slid = simulate(start, diagonal, 3, wall);
    expect(slid.z).toBeGreaterThanOrEqual(-2.5 + DEFAULT_TUNING.radius - 1e-6);
    expect(slid.x).toBeGreaterThan(3);
  });

  it('resolves a spawn inside a collider to its boundary without gaining speed', () => {
    const house: PlayerEnvironment = { ...flat, colliders: [boxCollider(0, -14, 12, 8)] };
    const sprint = BASE_WALK_SPEED_MPS * SPRINT_MULTIPLIER;
    for (const intent of [IDLE_INTENT, forward, { ...forward, sprint: true }]) {
      let s = createPlayerState(0, -14, 0, () => 0);
      for (let frame = 0; frame < 120; frame++) {
        s = stepPlayer(s, intent, 1 / 60, house);
        expect(horizontalSpeed(s)).toBeLessThanOrEqual(sprint + 1e-9);
      }
      const insideX = Math.abs(s.x) < 6 + DEFAULT_TUNING.radius - 1e-6;
      const insideZ = Math.abs(s.z + 14) < 4 + DEFAULT_TUNING.radius - 1e-6;
      expect(insideX && insideZ).toBe(false);
    }
    // Standing still, the body stops at the boundary instead of sliding away for metres.
    const idle = simulate(
      createPlayerState(0, -14, 0, () => 0),
      IDLE_INTENT,
      2,
      house,
    );
    expect(Math.abs(idle.z + 14)).toBeLessThan(4 + DEFAULT_TUNING.radius + 0.01);
    expect(horizontalSpeed(idle)).toBeLessThan(1e-6);
  });

  it('keeps sliding along a wall at the tangential part of the walk speed', () => {
    const wall: PlayerEnvironment = { ...flat, colliders: [boxCollider(0, -3, 40, 1)] };
    const diagonal: MoveIntent = { forward: 1, right: 1, sprint: false, jump: false, descend: false };
    const s = simulate(start, diagonal, 3, wall);
    expect(Math.abs(s.vz)).toBeLessThan(1e-6);
    expect(s.vx).toBeCloseTo(BASE_WALK_SPEED_MPS / Math.SQRT2, 2);
    expect(horizontalSpeed(s)).toBeLessThanOrEqual(BASE_WALK_SPEED_MPS + 1e-9);
  });

  it('does not tunnel through a thin trunk at sprint speed with a long frame', () => {
    const tree: PlayerEnvironment = { ...flat, colliders: [circleCollider(0, -1, 0.2)] };
    const s = stepPlayer({ ...start, vz: -6 }, { ...forward, sprint: true }, 0.1, tree);
    expect(s.z).toBeGreaterThan(-1);
  });

  it('keeps the player inside the world bounds', () => {
    const small: PlayerEnvironment = { ...flat, boundsRadius: 5 };
    const s = simulate(start, forward, 5, small);
    expect(Math.hypot(s.x, s.z)).toBeLessThanOrEqual(5 + 1e-9);
  });

  it('ignores zero or negative frame times', () => {
    expect(stepPlayer(start, forward, 0, flat)).toBe(start);
  });
});

describe('applyLook', () => {
  const start = createPlayerState(0, 0, 0, () => 0);

  it('turns left when the mouse moves left and clamps pitch', () => {
    expect(applyLook(start, -100, 0, 0.01).yaw).toBeCloseTo(1);
    expect(applyLook(start, 0, -100_000, 0.01).pitch).toBe(MAX_PITCH_RAD);
    expect(applyLook(start, 0, 100_000, 0.01).pitch).toBe(-MAX_PITCH_RAD);
  });
});

describe('helpers', () => {
  it('wrapAngle stays in (-π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(0.5)).toBe(0.5);
  });

  it('removeVelocityIntoPush only removes the part against the push', () => {
    expect(removeVelocityIntoPush(3, -4, 0, 0.1)).toEqual({ x: 3, z: 0 });
    expect(removeVelocityIntoPush(3, 4, 0, 0.1)).toEqual({ x: 3, z: 4 });
    expect(removeVelocityIntoPush(3, -4, 0, 0)).toEqual({ x: 3, z: -4 });
    const r = removeVelocityIntoPush(0, 0, 5, 5);
    expect(Math.hypot(r.x, r.z)).toBe(0);
  });

  it('clampToRadius projects onto the circle', () => {
    expect(clampToRadius(6, 8, 5)).toEqual({ x: 3, z: 4 });
    expect(clampToRadius(1, 1, 5)).toEqual({ x: 1, z: 1 });
  });
});

describe('jetpack flight', () => {
  const tuning = { ...DEFAULT_TUNING, walkSpeed: 70, flight: jetpackFlight(300) };
  const fly = (state: PlayerState, intent: MoveIntent, seconds: number, env = flat): PlayerState => {
    let s = state;
    for (let t = 0; t < seconds; t += 1 / 60) s = stepPlayer(s, intent, 1 / 60, env, tuning);
    return s;
  };
  const up: MoveIntent = { ...IDLE_INTENT, jump: true };
  const down: MoveIntent = { ...IDLE_INTENT, descend: true };

  it('lifts off with Space and climbs at the jetpack speed', () => {
    const s = fly(
      createPlayerState(0, 0, 0, () => 0),
      up,
      3,
    );
    expect(s.grounded).toBe(false);
    expect(s.vy).toBeCloseTo(JETPACK_CLIMB_MPS, 0);
    expect(s.y).toBeGreaterThan(50);
  });

  it('hovers without gravity when no key is held', () => {
    const airborne = fly(
      createPlayerState(0, 0, 0, () => 0),
      up,
      2,
    );
    const hovering = fly(airborne, IDLE_INTENT, 3);
    const later = fly(hovering, IDLE_INTENT, 5);
    expect(Math.abs(later.vy)).toBeLessThan(0.01);
    expect(later.y).toBeCloseTo(hovering.y, 0);
    expect(later.grounded).toBe(false);
  });

  it('never climbs above the ceiling over the ground below', () => {
    const hill = { ...flat, heightAt: (x: number) => x * 0.1 };
    const s = fly(createPlayerState(0, 0, 0, hill.heightAt), up, 20, hill);
    expect(s.y).toBeLessThanOrEqual(hill.heightAt(s.x) + 300 + 1e-9);
    expect(s.y).toBeCloseTo(300, 3);
  });

  it('descends with C and lands on the ground', () => {
    const airborne = fly(
      createPlayerState(0, 0, 0, () => 0),
      up,
      2,
    );
    const landed = fly(airborne, down, 10);
    expect(landed.grounded).toBe(true);
    expect(landed.y).toBe(0);
  });

  it('walks on the ground and does not jump with gravity', () => {
    const s = fly(
      createPlayerState(0, 0, 0, () => 0),
      forward,
      2,
    );
    expect(s.grounded).toBe(true);
    expect(s.y).toBe(0);
    expect(horizontalSpeed(s)).toBeCloseTo(70, 0);
  });

  it('flyVertical stays on the ground without lift and lands below it', () => {
    const flight = jetpackFlight(300);
    expect(flyVertical({ y: 2, vy: 0, grounded: true }, { jump: false, descend: true }, 0.1, 2, flight)).toEqual({
      y: 2,
      vy: 0,
      grounded: true,
    });
    expect(flyVertical({ y: 2.1, vy: -30, grounded: false }, { jump: false, descend: true }, 0.1, 2, flight)).toEqual({
      y: 2,
      vy: 0,
      grounded: true,
    });
  });

  it('applies invertY in applyLook', () => {
    const base = createPlayerState(0, 0, 0, () => 0);
    const normal = applyLook(base, 0, 10, 0.01, false);
    const inverted = applyLook(base, 0, 10, 0.01, true);
    expect(normal.pitch).toBeCloseTo(-0.1);
    expect(inverted.pitch).toBeCloseTo(0.1);
  });
});
