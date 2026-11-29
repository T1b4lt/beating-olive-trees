import { describe, expect, it } from 'vitest';
import { snapToShadowTexel } from './sky.ts';

const dot = (a: readonly number[], b: readonly number[]) => a.reduce((s, v, i) => s + v * (b[i] ?? 0), 0);

describe('snapToShadowTexel', () => {
  const dir = [0.4, 0.8, -0.3].map((v, _i, arr) => v / Math.hypot(...arr)) as [number, number, number];

  it('keeps the depth along the light direction and moves less than one texel diagonal', () => {
    const p: [number, number, number] = [12.34, 1.7, -56.78];
    const snapped = snapToShadowTexel(p, dir, 0.03);
    expect(dot(snapped, dir)).toBeCloseTo(dot(p, dir));
    const moved = Math.hypot(snapped[0] - p[0], snapped[1] - p[1], snapped[2] - p[2]);
    expect(moved).toBeLessThanOrEqual(0.03 * Math.SQRT2 + 1e-9);
  });

  it('is stable: nearby positions in the same texel snap to the same point', () => {
    const a = snapToShadowTexel([10, 1.7, 10], dir, 1);
    const b = snapToShadowTexel([10.0001, 1.7, 10.0001], dir, 1);
    a.forEach((v, i) => expect(v).toBeCloseTo(b[i] ?? Number.NaN));
  });

  it('handles a sun straight overhead', () => {
    const snapped = snapToShadowTexel([1.26, 0, 2.74], [0, 1, 0], 0.5);
    expect(snapped[0]).toBeCloseTo(1.5);
    expect(snapped[2]).toBeCloseTo(2.5);
  });
});
