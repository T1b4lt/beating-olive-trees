import { describe, expect, it } from 'vitest';
import { clamp, floorWithTolerance, lerp, ringOuterRadius } from './math.ts';

describe('clamp', () => {
  it('returns the value when inside the range', () => {
    expect(clamp(5, 0, 10)).toBe(5);
  });

  it('clamps to the bounds', () => {
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
  });

  it('throws when min is greater than max', () => {
    expect(() => clamp(1, 2, 0)).toThrow(RangeError);
  });
});

describe('lerp', () => {
  it('interpolates between endpoints', () => {
    expect(lerp(0, 10, 0)).toBe(0);
    expect(lerp(0, 10, 0.25)).toBe(2.5);
    expect(lerp(0, 10, 1)).toBe(10);
  });
});

describe('ringOuterRadius', () => {
  it('matches the zone radii in the design document', () => {
    // Zone 1: 20 trees on a 7 m grid around the 30 m base clearing → ≈ 35 m.
    expect(ringOuterRadius(30, 20, 7)).toBeCloseTo(34.8, 1);
  });

  it('returns the inner radius for an empty ring', () => {
    expect(ringOuterRadius(12, 0, 7)).toBe(12);
  });

  it('rejects invalid arguments', () => {
    expect(() => ringOuterRadius(0, 10, 0)).toThrow(RangeError);
  });
});

describe('floorWithTolerance', () => {
  it('floors like Math.floor away from integers', () => {
    expect(floorWithTolerance(2.7)).toBe(2);
    expect(floorWithTolerance(0)).toBe(0);
  });

  it('absorbs floating-point drift just below an integer', () => {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += 0.1;
    expect(Math.floor(sum)).toBe(0);
    expect(floorWithTolerance(sum)).toBe(1);
  });
});
