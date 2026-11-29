/**
 * Seeded 2D value noise and fractal (fBm) noise.
 *
 * Used for terrain hills and colour patches. Value noise on an integer lattice with smoothstep interpolation is
 * cheap, deterministic per seed and smooth enough for gentle low-poly hills.
 */
import { hash2, hashToUnit } from './rng.ts';

/** Smoothstep easing of `t` in [0, 1]. */
function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Lattice value in [-1, 1) for integer coordinates. */
function lattice(ix: number, iy: number, seed: number): number {
  return hashToUnit(hash2(ix, iy, seed)) * 2 - 1;
}

/** Smooth 2D value noise in [-1, 1]. The same (`x`, `y`, `seed`) always gives the same value. */
export function valueNoise2(x: number, y: number, seed = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const tx = fade(x - x0);
  const ty = fade(y - y0);
  const a = lattice(x0, y0, seed);
  const b = lattice(x0 + 1, y0, seed);
  const c = lattice(x0, y0 + 1, seed);
  const d = lattice(x0 + 1, y0 + 1, seed);
  const top = a + (b - a) * tx;
  const bottom = c + (d - c) * tx;
  return top + (bottom - top) * ty;
}

/**
 * Fractal Brownian motion: `octaves` layers of {@link valueNoise2}, each at double frequency and half amplitude.
 * The result is normalised back to [-1, 1].
 */
export function fbm2(x: number, y: number, seed = 0, octaves = 4): number {
  let sum = 0;
  let amplitude = 1;
  let frequency = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * valueNoise2(x * frequency, y * frequency, seed + i * 1013);
    norm += amplitude;
    amplitude *= 0.5;
    frequency *= 2;
  }
  return sum / norm;
}

/** Hermite smoothstep: 0 below `edge0`, 1 above `edge1`, smooth in between. */
export function smoothstep(edge0: number, edge1: number, value: number): number {
  if (edge0 === edge1) return value < edge0 ? 0 : 1;
  const t = Math.min(Math.max((value - edge0) / (edge1 - edge0), 0), 1);
  return fade(t);
}
