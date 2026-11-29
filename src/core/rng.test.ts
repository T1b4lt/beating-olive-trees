import { describe, expect, it } from 'vitest';
import {
  deriveSeed,
  hash2,
  hashInt,
  hashString,
  hashToUnit,
  mulberry32,
  randomInt,
  randomRange,
  shuffled,
} from './rng.ts';

describe('mulberry32', () => {
  it('is deterministic per seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 10 }, a);
    const seqB = Array.from({ length: 10 }, b);
    expect(seqA).toEqual(seqB);
  });

  it('gives different sequences for different seeds', () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });

  it('stays in [0, 1) and is roughly uniform', () => {
    const rng = mulberry32(7);
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 10_000).toBeCloseTo(0.5, 1);
  });
});

describe('hashes', () => {
  it('hashString matches the FNV-1a reference values', () => {
    expect(hashString('')).toBe(0x811c9dc5);
    expect(hashString('a')).toBe(0xe40c292c);
  });

  it('hashInt and hash2 are deterministic unsigned 32-bit integers', () => {
    expect(hashInt(123)).toBe(hashInt(123));
    expect(hash2(3, 4, 9)).toBe(hash2(3, 4, 9));
    expect(hash2(3, 4, 9)).not.toBe(hash2(4, 3, 9));
    expect(hash2(3, 4, 9)).not.toBe(hash2(3, 4, 10));
    expect(Number.isInteger(hash2(-5, 8))).toBe(true);
    expect(hash2(-5, 8)).toBeGreaterThanOrEqual(0);
  });

  it('hashToUnit maps to [0, 1)', () => {
    expect(hashToUnit(0)).toBe(0);
    expect(hashToUnit(0xffffffff)).toBeLessThan(1);
  });

  it('deriveSeed gives distinct, stable child seeds', () => {
    expect(deriveSeed(1, 'trees')).toBe(deriveSeed(1, 'trees'));
    expect(deriveSeed(1, 'trees')).not.toBe(deriveSeed(1, 'olives'));
    expect(deriveSeed(1, 5)).not.toBe(deriveSeed(2, 5));
  });
});

describe('randomRange and randomInt', () => {
  it('respect their bounds', () => {
    const rng = mulberry32(3);
    for (let i = 0; i < 1000; i++) {
      const f = randomRange(rng, -2, 5);
      expect(f).toBeGreaterThanOrEqual(-2);
      expect(f).toBeLessThan(5);
      const n = randomInt(rng, 1, 4);
      expect([1, 2, 3]).toContain(n);
    }
  });

  it('randomInt rejects an empty range', () => {
    expect(() => randomInt(mulberry32(1), 3, 3)).toThrow(RangeError);
  });
});

describe('shuffled', () => {
  it('returns a seeded permutation and leaves the input alone', () => {
    const items = Array.from({ length: 20 }, (_, i) => i);
    const a = shuffled(items, mulberry32(1));
    expect(a).not.toEqual(items);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
    expect(shuffled(items, mulberry32(1))).toEqual(a);
    expect(shuffled(items, mulberry32(2))).not.toEqual(a);
    expect(items[0]).toBe(0);
    expect(shuffled([], mulberry32(1))).toEqual([]);
  });
});
