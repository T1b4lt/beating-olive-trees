import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  chunkLodFor,
  keepFraction,
  keptCount,
  MID_RADIUS_M,
  NEAR_RADIUS_M,
  THIN_START_M,
  writeTreeMatrix,
} from './trees.ts';

describe('tree LOD rules', () => {
  it('picks the near LOD, then the mid LOD, then nothing', () => {
    expect(chunkLodFor(0)).toBe('near');
    expect(chunkLodFor(NEAR_RADIUS_M - 1)).toBe('near');
    expect(chunkLodFor(NEAR_RADIUS_M)).toBe('mid');
    expect(chunkLodFor(MID_RADIUS_M - 1)).toBe('mid');
    expect(chunkLodFor(MID_RADIUS_M)).toBeNull();
  });

  it('keeps every mid tree up to the thinning start, then (start / d)²', () => {
    expect(keepFraction(THIN_START_M)).toBe(1);
    expect(keepFraction(THIN_START_M * 2)).toBeCloseTo(0.25);
    expect(keepFraction(MID_RADIUS_M)).toBeCloseTo((THIN_START_M / MID_RADIUS_M) ** 2);
  });

  it('stays within the mid-instance budget of ART_DIRECTION (≤ 40,000) on the densest grid', () => {
    // Expected mid trees around the camera on the 7 m grid: density × ∫ keep(r) · 2πr dr from the near radius.
    const density = 1 / 49;
    let total = 0;
    for (let r = NEAR_RADIUS_M; r < MID_RADIUS_M; r += 1) total += density * keepFraction(r) * 2 * Math.PI * r;
    expect(total).toBeLessThan(40_000);
  });
});

describe('keptCount', () => {
  const keys = new Float32Array([0.05, 0.1, 0.3, 0.31, 0.7, 0.9]);

  it('counts the sorted keys below the kept share within a range', () => {
    expect(keptCount(keys, 0, 6, 1)).toBe(6);
    expect(keptCount(keys, 0, 6, 0.3)).toBe(2);
    expect(keptCount(keys, 2, 6, 0.5)).toBe(2);
    expect(keptCount(keys, 0, 6, 0)).toBe(0);
    expect(keptCount(keys, 3, 3, 0.5)).toBe(0);
  });
});

describe('writeTreeMatrix', () => {
  it('matches Matrix4.compose for a Y rotation, a uniform scale and a translation', () => {
    const out = new Float32Array(32);
    writeTreeMatrix(out, 16, 3, -2, 7, 1.1, 2.5);
    const expected = new Matrix4().compose(
      new Vector3(3, -2, 7),
      new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.1),
      new Vector3(2.5, 2.5, 2.5),
    );
    expected.elements.forEach((v, i) => expect(out[16 + i]).toBeCloseTo(v, 5));
  });
});
