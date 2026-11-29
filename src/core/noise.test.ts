import { describe, expect, it } from 'vitest';
import { fbm2, smoothstep, valueNoise2 } from './noise.ts';

describe('valueNoise2', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(valueNoise2(3.7, -1.2, 5)).toBe(valueNoise2(3.7, -1.2, 5));
    expect(valueNoise2(3.7, -1.2, 5)).not.toBe(valueNoise2(3.7, -1.2, 6));
  });

  it('stays in [-1, 1] and is continuous across lattice cells', () => {
    for (let i = 0; i < 500; i++) {
      const x = i * 0.137 - 30;
      const v = valueNoise2(x, x * 0.5, 1);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(Math.abs(valueNoise2(2 - 1e-6, 0.5, 1) - valueNoise2(2 + 1e-6, 0.5, 1))).toBeLessThan(1e-4);
  });
});

describe('fbm2', () => {
  it('stays in [-1, 1]', () => {
    for (let i = 0; i < 200; i++) {
      const v = fbm2(i * 0.31, i * -0.17, 9, 5);
      expect(Math.abs(v)).toBeLessThanOrEqual(1);
    }
  });
});

describe('smoothstep', () => {
  it('clamps and eases', () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(smoothstep(1, 1, 0.5)).toBe(0);
  });
});
