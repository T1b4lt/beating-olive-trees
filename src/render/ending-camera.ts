/**
 * The ending's camera flight (docs/GAME_DESIGN.md § 10, step 2): the camera rises out of the player's head over 10
 * seconds to high above the grove, holds on the whole harvested disc in the sunset, then comes down beside Grandpa's
 * Tree, where the last olive waits.
 *
 * Pure (no three.js): the shot is a function of the time since the flight started, so it is unit-tested.
 * `game.ts` applies the pose to the camera every frame and thins the fog with the height.
 */
import type { Vec3 } from '../world/spatial.ts';

/** Seconds the camera takes to rise out of the player's head to the aerial view. */
export const ENDING_RISE_S = 10;

/** Seconds the aerial view holds, drifting slowly round the grove. */
export const ENDING_HOLD_S = 7;

/** Seconds the camera takes to come down beside Grandpa's Tree. */
export const ENDING_DESCENT_S = 9;

/** Length of the whole flight. */
export const ENDING_FLIGHT_S = ENDING_RISE_S + ENDING_HOLD_S + ENDING_DESCENT_S;

/** How far the aerial view drifts round the grove's centre while it holds, in radians. */
const HOLD_DRIFT_RAD = 0.12;

/** A camera position and the point it looks at. */
export interface CameraPose {
  readonly position: Vec3;
  readonly target: Vec3;
}

/** The part of the flight at a time. */
export type EndingPhase = 'rise' | 'hold' | 'descent' | 'done';

/** The part of the flight `timeS` seconds after it started. */
export function endingPhase(timeS: number): EndingPhase {
  if (timeS < ENDING_RISE_S) return 'rise';
  if (timeS < ENDING_RISE_S + ENDING_HOLD_S) return 'hold';
  if (timeS < ENDING_FLIGHT_S) return 'descent';
  return 'done';
}

/** Smootherstep of `t` clamped to [0, 1]: eases in and out with no jerk at either end. */
export function smootherstep(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({
  x: lerp(a.x, b.x, t),
  y: lerp(a.y, b.y, t),
  z: lerp(a.z, b.z, t),
});

/**
 * Geometric blend of two heights above the ground (both clamped to at least 1 m): equal ratios in equal times, so a
 * climb from 2 m to 7 km feels like one steady rise instead of a jump off the ground.
 */
export function heightBlend(from: number, to: number, t: number): number {
  const a = Math.max(from, 1);
  const b = Math.max(to, 1);
  return a * (b / a) ** t;
}

/**
 * The aerial view over a grove of radius `groveRadius` metres centred on the origin: high on the side away from the
 * setting sun (`sunAzimuthDeg`, clockwise from north), looking past the centre towards the sunset, so the low sun
 * lights the harvested disc and its glow fills the sky above it.
 */
export function aerialPose(groveRadius: number, sunAzimuthDeg: number): CameraPose {
  const away = ((sunAzimuthDeg + 180) * Math.PI) / 180;
  const distance = groveRadius * 1.05;
  const height = groveRadius * 0.8;
  return {
    // Azimuth clockwise from north (-Z): east is +X.
    position: { x: Math.sin(away) * distance, y: height, z: -Math.cos(away) * distance },
    target: { x: -Math.sin(away) * groveRadius * 0.15, y: 0, z: Math.cos(away) * groveRadius * 0.15 },
  };
}

/** `pose` turned by `angle` radians round the vertical axis through the origin (the grove's centre). */
export function orbit(pose: CameraPose, angle: number): CameraPose {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const turn = (p: Vec3): Vec3 => ({ x: p.x * c - p.z * s, y: p.y, z: p.x * s + p.z * c });
  return { position: turn(pose.position), target: turn(pose.target) };
}

/** What the flight needs: where it starts, the aerial view, where it lands, and the ground height. */
export interface EndingFlight {
  /** The player's eyes and the point they look at when the last olive is delivered. */
  readonly start: CameraPose;
  readonly aerial: CameraPose;
  /** The eyes of the player standing beside Grandpa's Tree, looking at the last olive. */
  readonly landing: CameraPose;
  readonly heightAt: (x: number, z: number) => number;
}

/** Blends two poses, the height above the ground geometrically, the ground position with its own easing. */
function blendPoses(
  from: CameraPose,
  to: CameraPose,
  heightT: number,
  groundT: number,
  targetT: number,
  heightAt: EndingFlight['heightAt'],
): CameraPose {
  const fromLift = from.position.y - heightAt(from.position.x, from.position.z);
  const toLift = to.position.y - heightAt(to.position.x, to.position.z);
  const x = lerp(from.position.x, to.position.x, groundT);
  const z = lerp(from.position.z, to.position.z, groundT);
  const y = heightAt(x, z) + heightBlend(fromLift, toLift, heightT);
  return { position: { x, y, z }, target: lerpVec(from.target, to.target, targetT) };
}

/**
 * The camera pose `timeS` seconds into the flight. Rising, the camera first goes straight up and only then glides
 * over to the aerial view, its gaze swinging from the player's view to the grove; coming down, it glides over to
 * Grandpa's Tree while still high and settles on the last olive at the end. After the flight it stays at the landing.
 */
export function endingCameraAt(flight: EndingFlight, timeS: number): CameraPose {
  const { start, aerial, landing, heightAt } = flight;
  const held = orbit(aerial, HOLD_DRIFT_RAD);
  switch (endingPhase(timeS)) {
    case 'rise': {
      const u = timeS / ENDING_RISE_S;
      const e = smootherstep(u);
      return blendPoses(start, aerial, e, smootherstep((u - 0.2) / 0.8), smootherstep(u * 1.25), heightAt);
    }
    case 'hold':
      return orbit(aerial, smootherstep((timeS - ENDING_RISE_S) / ENDING_HOLD_S) * HOLD_DRIFT_RAD);
    case 'descent': {
      const u = (timeS - ENDING_RISE_S - ENDING_HOLD_S) / ENDING_DESCENT_S;
      return blendPoses(
        held,
        landing,
        smootherstep(u),
        smootherstep(u / 0.75),
        smootherstep((u - 0.3) / 0.7),
        heightAt,
      );
    }
    case 'done':
      return landing;
  }
}

/** Yaw and pitch (the player controller's angles) that look from `from` at `to`. */
export function lookAngles(from: Vec3, to: Vec3): { readonly yaw: number; readonly pitch: number } {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(to.y - from.y, Math.hypot(dx, dz)) };
}
