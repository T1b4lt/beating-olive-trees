/**
 * Seeded pseudo-random numbers and integer hashes.
 *
 * Everything procedural (layout jitter, asset variation) must be reproducible from a seed, so `Math.random()` is
 * never used directly. The generator is mulberry32: tiny, fast and good enough for games (not for cryptography).
 */

/** A random number source that returns floats in [0, 1). */
export type Rng = () => number;

/** Creates a mulberry32 generator. The same seed always gives the same sequence. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a hash of a string, as an unsigned integer. Useful to turn names into seeds. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mixes a 32-bit integer into a well-distributed unsigned 32-bit hash (murmur3 finaliser). */
export function hashInt(value: number): number {
  let h = value >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Hashes a pair of integers (for example grid coordinates) together with a seed. */
export function hash2(x: number, y: number, seed = 0): number {
  return hashInt(hashInt(hashInt(seed) ^ (x | 0)) ^ (y | 0));
}

/** Maps an unsigned 32-bit hash to a float in [0, 1). */
export function hashToUnit(hash: number): number {
  return (hash >>> 0) / 4294967296;
}

/** Derives an independent child seed from a parent seed and a key, so sub-systems do not share sequences. */
export function deriveSeed(seed: number, key: string | number): number {
  const keyHash = typeof key === 'string' ? hashString(key) : hashInt(key);
  return hashInt((seed >>> 0) ^ keyHash);
}

/** Uniform float in [`min`, `max`). */
export function randomRange(rng: Rng, min: number, max: number): number {
  return min + (max - min) * rng();
}

/** Uniform integer in [`min`, `maxExclusive`). */
export function randomInt(rng: Rng, min: number, maxExclusive: number): number {
  if (maxExclusive <= min) throw new RangeError('randomInt: maxExclusive must be greater than min');
  return min + Math.floor((maxExclusive - min) * rng());
}

/** A seeded shuffle of `items` (Fisher–Yates) into a new array, for example so trees that share olive slots drop them in a different order. */
export function shuffled<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(rng, 0, i + 1);
    const a = result[i] as T;
    result[i] = result[j] as T;
    result[j] = a;
  }
  return result;
}
