/** Small numeric helpers shared by simulation, world and rendering code. */

/** Restricts `value` to the inclusive range [`min`, `max`]. */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) throw new RangeError(`clamp: min (${min}) is greater than max (${max})`);
  return Math.min(max, Math.max(min, value));
}

/** Linear interpolation between `a` and `b`; `t` = 0 gives `a`, `t` = 1 gives `b` (not clamped). */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Outer radius of a ring that holds `count` items on a square grid of `spacing` metres,
 * starting at `innerRadius`. Used to size the grove zones (see docs/GAME_DESIGN.md § 5.1).
 */
export function ringOuterRadius(innerRadius: number, count: number, spacing: number): number {
  if (innerRadius < 0 || count < 0 || spacing <= 0) throw new RangeError('ringOuterRadius: invalid arguments');
  return Math.sqrt(innerRadius * innerRadius + (count * spacing * spacing) / Math.PI);
}

/**
 * `Math.floor` that tolerates binary floating-point drift: 10 × 0.1 sums to 0.9999999999999999, which should count
 * as 1 whole olive. Values within `epsilon` below an integer round up to it.
 */
export function floorWithTolerance(value: number, epsilon = 1e-9): number {
  return Math.floor(value + epsilon);
}
