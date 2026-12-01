import { describe, expect, it } from 'vitest';
import {
  FOG_DENSITY,
  FOG_HIGH_FACTOR,
  FOG_SKY_FACTOR,
  FOG_SKY_HEIGHT_M,
  FOG_THIN_HEIGHT_M,
  fogDensityAt,
  SKY_VIEW_RANGE_M,
  viewRangeFor,
} from './scene.ts';

describe('fog', () => {
  it('keeps the ground density near the ground and thins out up to the jetpack ceiling', () => {
    expect(fogDensityAt(FOG_DENSITY, 1.7)).toBe(FOG_DENSITY);
    expect(fogDensityAt(FOG_DENSITY, FOG_THIN_HEIGHT_M)).toBeCloseTo(FOG_DENSITY * FOG_HIGH_FACTOR);
    expect(fogDensityAt(FOG_DENSITY, 1_000)).toBeLessThan(FOG_DENSITY * FOG_HIGH_FACTOR);
    expect(fogDensityAt(FOG_DENSITY, 1_000)).toBeGreaterThan(FOG_DENSITY * FOG_HIGH_FACTOR * 0.9);
    // The ending's flight: the whole 18 km disc reads through the haze from the sky.
    expect(fogDensityAt(FOG_DENSITY, FOG_SKY_HEIGHT_M)).toBeCloseTo(FOG_DENSITY * FOG_SKY_FACTOR);
    expect(fogDensityAt(FOG_DENSITY, 20_000)).toBeCloseTo(FOG_DENSITY * FOG_SKY_FACTOR);
    expect(Math.exp(-((fogDensityAt(FOG_DENSITY, 7_000) * 12_000) ** 2))).toBeGreaterThan(0.5);
    // …while the land's edge, 30 km and more away, is lost in the haze.
    expect(Math.exp(-((fogDensityAt(FOG_DENSITY, 7_000) * 30_000) ** 2))).toBeLessThan(0.05);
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
    expect(viewRangeFor(1e-6, SKY_VIEW_RANGE_M)).toBe(SKY_VIEW_RANGE_M);
    expect(viewRangeFor(FOG_DENSITY, SKY_VIEW_RANGE_M)).toBe(viewRangeFor(FOG_DENSITY));
  });
});
