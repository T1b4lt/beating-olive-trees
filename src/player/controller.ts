/**
 * First-person movement (see docs/GAME_DESIGN.md § 4): walk, sprint, jump, gravity and collision against a small list
 * of static colliders, plus the jetpack's free flight (M8, {@link FlightTuning}). Everything here is pure math on
 * plain objects, with no DOM or three.js, so it is unit-tested; `game.ts` copies the result onto the camera.
 */
import { BASE_WALK_SPEED_MPS, SPRINT_MULTIPLIER } from '../config/constants.ts';
import {
  AIR_ACCELERATION,
  GRAVITY_MPS2,
  GROUND_ACCELERATION,
  JUMP_HEIGHT_M,
  MAX_PITCH_RAD,
  PLAYER_RADIUS_M,
} from '../config/player.ts';
import { resolveCollisions, type Collider } from '../core/collision.ts';

/** The player's body. Positions are the feet, in metres; angles are radians (three.js 'YXZ' Euler order). */
export interface PlayerState {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Horizontal velocity, m/s. */
  readonly vx: number;
  readonly vz: number;
  /** Vertical velocity, m/s (positive is up). */
  readonly vy: number;
  /** Rotation around the vertical axis. 0 looks towards -Z. */
  readonly yaw: number;
  /** Rotation around the camera's X axis. Positive looks up. */
  readonly pitch: number;
  readonly grounded: boolean;
}

/** What the player wants to do this frame, already decoded from the keyboard. */
export interface MoveIntent {
  /** -1 (back) … 1 (forward). */
  readonly forward: number;
  /** -1 (left) … 1 (right). */
  readonly right: number;
  readonly sprint: boolean;
  /** Jump; with the jetpack, fly up while held. */
  readonly jump: boolean;
  /** With the jetpack: fly down while held. */
  readonly descend: boolean;
}

/** An intent that does nothing (used while paused). */
export const IDLE_INTENT: MoveIntent = { forward: 0, right: 0, sprint: false, jump: false, descend: false };

/** The static world the body moves through. */
export interface PlayerEnvironment {
  /** Ground height at a point, in metres. */
  readonly heightAt: (x: number, z: number) => number;
  readonly colliders: readonly Collider[];
  /** The player is kept within this distance of the origin (the edge of the terrain). */
  readonly boundsRadius: number;
}

/** Movement tuning. Defaults come from `config/`. */
export interface PlayerTuning {
  readonly walkSpeed: number;
  readonly sprintMultiplier: number;
  readonly gravity: number;
  readonly jumpSpeed: number;
  readonly radius: number;
  readonly groundAcceleration: number;
  readonly airAcceleration: number;
  /** Longest physics sub-step, in seconds; larger frames are split so fast movement cannot tunnel. */
  readonly maxSubStepS: number;
  /** When walking downhill, snap to the ground if it is at most this far below the feet. */
  readonly stepDown: number;
  /** Free flight (the jetpack), or `null` to walk. */
  readonly flight: FlightTuning | null;
}

/**
 * The jetpack (M8, docs/UPGRADES.md § 4): `Space` lifts off and climbs, `C` descends, and with neither held the
 * player hovers in place (no fuel, no gravity). Touching the ground lands. The feet never go higher than
 * `maxAltitude` above the ground below them.
 */
export interface FlightTuning {
  /** Highest the feet may be above the ground, in metres. */
  readonly maxAltitude: number;
  /** Vertical speed while climbing or descending, in m/s. */
  readonly climbSpeed: number;
  /** How fast the vertical speed reaches its target (1/s, exponential smoothing). */
  readonly acceleration: number;
}

/** Jetpack climb and descent speed, in m/s: the full 300 m ceiling in about ten seconds. */
export const JETPACK_CLIMB_MPS = 30;

/** Jetpack responsiveness, vertically and (in the air) horizontally, in 1/s. */
export const JETPACK_ACCELERATION = 4;

/** The jetpack's flight tuning for a ceiling of `maxAltitude` metres. */
export function jetpackFlight(maxAltitude: number): FlightTuning {
  return { maxAltitude, climbSpeed: JETPACK_CLIMB_MPS, acceleration: JETPACK_ACCELERATION };
}

/** Take-off speed that reaches `height` metres under `gravity`. */
export function jumpSpeedFor(height: number, gravity: number): number {
  return Math.sqrt(2 * gravity * height);
}

/** The default tuning (boots, see docs/UPGRADES.md § 4). */
export const DEFAULT_TUNING: PlayerTuning = {
  walkSpeed: BASE_WALK_SPEED_MPS,
  sprintMultiplier: SPRINT_MULTIPLIER,
  gravity: GRAVITY_MPS2,
  jumpSpeed: jumpSpeedFor(JUMP_HEIGHT_M, GRAVITY_MPS2),
  radius: PLAYER_RADIUS_M,
  groundAcceleration: GROUND_ACCELERATION,
  airAcceleration: AIR_ACCELERATION,
  maxSubStepS: 1 / 120,
  stepDown: 0.35,
  flight: null,
};

/** Creates a standing player at (`x`, `z`) on the ground, looking along `yaw`. */
export function createPlayerState(
  x: number,
  z: number,
  yaw: number,
  heightAt: (x: number, z: number) => number,
): PlayerState {
  return { x, y: heightAt(x, z), z, vx: 0, vz: 0, vy: 0, yaw, pitch: 0, grounded: true };
}

/** Applies a mouse movement of (`dx`, `dy`) pixels. Pitch is clamped so the view never flips. */
export function applyLook(
  state: PlayerState,
  dx: number,
  dy: number,
  sensitivity: number,
  invertY = false,
): PlayerState {
  const yaw = wrapAngle(state.yaw - dx * sensitivity);
  const signedDy = invertY ? -dy : dy;
  const pitch = Math.min(Math.max(state.pitch - signedDy * sensitivity, -MAX_PITCH_RAD), MAX_PITCH_RAD);
  return { ...state, yaw, pitch };
}

/** Wraps an angle into (-π, π]. */
export function wrapAngle(angle: number): number {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a <= -Math.PI) a += twoPi;
  if (a > Math.PI) a -= twoPi;
  return a;
}

/**
 * The horizontal velocity the player is asking for: the intent rotated by `yaw`, normalised so diagonals are not
 * faster, times the walk speed (and the sprint multiplier).
 */
export function wishVelocity(intent: MoveIntent, yaw: number, tuning: PlayerTuning): { x: number; z: number } {
  let f = intent.forward;
  let r = intent.right;
  const length = Math.hypot(f, r);
  if (length < 1e-9) return { x: 0, z: 0 };
  if (length > 1) {
    f /= length;
    r /= length;
  }
  const speed = tuning.walkSpeed * (intent.sprint ? tuning.sprintMultiplier : 1);
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // Forward is (-sin, -cos) and right is (cos, -sin) for a three.js camera rotated by `yaw` around Y.
  return { x: (-sin * f + cos * r) * speed, z: (-cos * f - sin * r) * speed };
}

/** Moves the body for `dtS` seconds, splitting long frames into sub-steps. */
export function stepPlayer(
  state: PlayerState,
  intent: MoveIntent,
  dtS: number,
  env: PlayerEnvironment,
  tuning: PlayerTuning = DEFAULT_TUNING,
): PlayerState {
  if (!(dtS > 0)) return state;
  const steps = Math.max(1, Math.ceil(dtS / tuning.maxSubStepS));
  const subDt = dtS / steps;
  let current = state;
  for (let i = 0; i < steps; i++) current = subStep(current, intent, subDt, env, tuning, i === 0);
  return current;
}

/** One physics sub-step. A jump can only start on the first sub-step of a frame. */
function subStep(
  state: PlayerState,
  intent: MoveIntent,
  dt: number,
  env: PlayerEnvironment,
  tuning: PlayerTuning,
  allowJump: boolean,
): PlayerState {
  const { flight } = tuning;
  const wish = wishVelocity(intent, state.yaw, tuning);
  // The jetpack steers in the air as well as on the ground.
  const airAccel = flight ? Math.max(flight.acceleration, tuning.airAcceleration) : tuning.airAcceleration;
  const accel = state.grounded ? tuning.groundAcceleration : airAccel;
  const blend = 1 - Math.exp(-accel * dt);
  let vx = state.vx + (wish.x - state.vx) * blend;
  let vz = state.vz + (wish.z - state.vz) * blend;

  // Horizontal move, then collision and the world edge.
  const target = { x: state.x + vx * dt, z: state.z + vz * dt };
  const moved = resolveCollisions(target, tuning.radius, env.colliders);
  const bounded = clampToRadius(moved.x, moved.z, env.boundsRadius);
  // A push never adds speed: only the velocity into the push is removed, so the player slides along walls.
  ({ x: vx, z: vz } = removeVelocityIntoPush(vx, vz, bounded.x - target.x, bounded.z - target.z));
  const x = bounded.x;
  const z = bounded.z;

  // Vertical move.
  if (flight) return { ...state, x, z, vx, vz, ...flyVertical(state, intent, dt, env.heightAt(x, z), flight) };
  let vy = state.vy;
  let grounded = state.grounded;
  if (grounded && allowJump && intent.jump) {
    vy = tuning.jumpSpeed;
    grounded = false;
  }
  vy -= tuning.gravity * dt;
  let y = state.y + vy * dt;
  const ground = env.heightAt(x, z);
  if (y <= ground) {
    y = ground;
    vy = 0;
    grounded = true;
  } else if (grounded && vy <= 0 && y - ground <= tuning.stepDown) {
    // Walking downhill: stay glued to the ground instead of hopping.
    y = ground;
    vy = 0;
  } else {
    grounded = false;
  }

  return { ...state, x, y, z, vx, vz, vy, grounded };
}

/**
 * The vertical part of a jetpack sub-step: the vertical speed eases towards climbing (`jump`), descending
 * (`descend`) or hovering (neither, or both), the feet stay between the ground and the ceiling, and touching the
 * ground lands. Pure.
 */
export function flyVertical(
  state: Pick<PlayerState, 'y' | 'vy' | 'grounded'>,
  intent: Pick<MoveIntent, 'jump' | 'descend'>,
  dt: number,
  ground: number,
  flight: FlightTuning,
): { y: number; vy: number; grounded: boolean } {
  const direction = (intent.jump ? 1 : 0) - (intent.descend ? 1 : 0);
  // On the ground without lifting off: walk (stay glued to the ground, as when walking downhill).
  if (state.grounded && direction <= 0) return { y: ground, vy: 0, grounded: true };
  const blend = 1 - Math.exp(-flight.acceleration * dt);
  let vy = state.vy + (direction * flight.climbSpeed - state.vy) * blend;
  let y = state.y + vy * dt;
  const ceiling = ground + flight.maxAltitude;
  if (y >= ceiling) {
    y = ceiling;
    vy = Math.min(vy, 0);
  }
  if (y <= ground) return { y: ground, vy: 0, grounded: true };
  return { y, vy, grounded: false };
}

/**
 * Removes the part of the velocity (`vx`, `vz`) that points against a collision push (`px`, `pz`), the vector the
 * resolver moved the body by. The tangential part is kept, so the result is never faster than the input. Pure.
 */
export function removeVelocityIntoPush(vx: number, vz: number, px: number, pz: number): { x: number; z: number } {
  const length = Math.hypot(px, pz);
  if (length < 1e-9) return { x: vx, z: vz };
  const nx = px / length;
  const nz = pz / length;
  const into = vx * nx + vz * nz;
  if (into >= 0) return { x: vx, z: vz };
  return { x: vx - into * nx, z: vz - into * nz };
}

/** Keeps a point within `radius` of the origin. */
export function clampToRadius(x: number, z: number, radius: number): { x: number; z: number } {
  const dist = Math.hypot(x, z);
  if (dist <= radius) return { x, z };
  const scale = radius / dist;
  return { x: x * scale, z: z * scale };
}

/** Horizontal speed in m/s (drives the viewmodel bob). */
export function horizontalSpeed(state: PlayerState): number {
  return Math.hypot(state.vx, state.vz);
}
