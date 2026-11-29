import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildOliveGeometry, OLIVE_COLORS, oliveMix, pickOliveVariant } from './olive.ts';
import { PALETTE } from './palette.ts';

describe('buildOliveGeometry', () => {
  it('is an 80-triangle ellipsoid elongated along Z', () => {
    const geometry = buildOliveGeometry({ radius: 1 });
    expect(triangleCount(geometry)).toBe(80);
    expect(hasInvalidPositions(geometry)).toBe(false);
    geometry.computeBoundingBox();
    const size = geometry.boundingBox?.getSize(geometry.boundingBox.max.clone());
    expect(size?.z).toBeCloseTo(2.5);
    expect(size?.x).toBeLessThanOrEqual(2);
    expect(geometry.getAttribute('color').count).toBe(240);
  });

  it('has a cheap detail-0 version', () => {
    expect(triangleCount(buildOliveGeometry({ detail: 0 }))).toBe(20);
    expect(triangleCount(buildOliveGeometry({ detail: 'far' }))).toBe(8);
  });
});

describe('olive colours', () => {
  it('match the palette', () => {
    expect(OLIVE_COLORS).toEqual({
      ripe: PALETTE.oliveRipe,
      veraison: PALETTE.oliveVeraison,
      green: PALETTE.oliveGreen,
    });
  });
});

describe('oliveMix', () => {
  it('sums to 1, is deterministic and skews dark', () => {
    const mix = oliveMix(42);
    expect(mix.ripe + mix.veraison + mix.green).toBeCloseTo(1);
    expect(oliveMix(42)).toEqual(mix);
    expect(oliveMix(42, 1).ripe).toBeCloseTo(1);
    expect(oliveMix(42, 0.5).ripe).toBeGreaterThan(mix.ripe);
  });

  it('picks variants by cumulative share', () => {
    const mix = { ripe: 0.5, veraison: 0.3, green: 0.2 };
    expect(pickOliveVariant(mix, 0.1)).toBe('ripe');
    expect(pickOliveVariant(mix, 0.6)).toBe('veraison');
    expect(pickOliveVariant(mix, 0.95)).toBe('green');
  });
});
