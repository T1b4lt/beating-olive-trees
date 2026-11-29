import { describe, expect, it } from 'vitest';
import { FOG_DENSITY, FOG_HIGH_FACTOR, FOG_THIN_HEIGHT_M, fogDensityAt, viewRangeFor } from './scene.ts';

describe('fog', () => {
  it('keeps the ground density near the ground and thins out up to the jetpack ceiling', () => {
    expect(fogDensityAt(FOG_DENSITY, 1.7)).toBe(FOG_DENSITY);
    expect(fogDensityAt(FOG_DENSITY, FOG_THIN_HEIGHT_M)).toBeCloseTo(FOG_DENSITY * FOG_HIGH_FACTOR);
    expect(fogDensityAt(FOG_DENSITY, 1_000)).toBeCloseTo(FOG_DENSITY * FOG_HIGH_FACTOR);
    expect(fogDensityAt(FOG_DENSITY, 150)).toBeLessThan(FOG_DENSITY);
  });

  it('hides the end of the mid trees (1.2 km) behind most of the fog on the ground', () => {
    const visibility = Math.exp(-((FOG_DENSITY * 1_200) ** 2));
    expect(visibility).toBeLessThan(0.15);
    expect(Math.exp(-((FOG_DENSITY * 150) ** 2))).toBeGreaterThan(0.9);
  });

  it('draws as far as the fog lets anything through, capped at 6 km', () => {
    expect(viewRangeFor(FOG_DENSITY)).toBeGreaterThan(1_500);
    expect(Math.exp(-((FOG_DENSITY * viewRangeFor(FOG_DENSITY)) ** 2))).toBeLessThan(0.01);
    expect(viewRangeFor(0)).toBe(6_000);
    expect(viewRangeFor(1e-6)).toBe(6_000);
  });
});
