import { describe, expect, it } from 'vitest';
import { DEFAULT_QUALITY, parseQuality, pixelRatioFor, QUALITY_NAMES, QUALITY_PRESETS } from './renderer.ts';

describe('quality presets', () => {
  it('grow from low to high', () => {
    const presets = QUALITY_NAMES.map((name) => QUALITY_PRESETS[name]);
    for (let i = 1; i < presets.length; i++) {
      expect(presets[i]?.shadowMapSize).toBeGreaterThan(presets[i - 1]?.shadowMapSize ?? Infinity);
      expect(presets[i]?.maxPixelRatio).toBeGreaterThan(presets[i - 1]?.maxPixelRatio ?? Infinity);
    }
    expect(QUALITY_PRESETS.low.antialias).toBe(false);
  });

  it('parses names case-insensitively with a default', () => {
    expect(parseQuality('HIGH')).toBe('high');
    expect(parseQuality('ultra')).toBe(DEFAULT_QUALITY);
    expect(parseQuality(null)).toBe(DEFAULT_QUALITY);
  });

  it('caps the pixel ratio', () => {
    expect(pixelRatioFor(QUALITY_PRESETS.low, 2)).toBe(1);
    expect(pixelRatioFor(QUALITY_PRESETS.high, 3)).toBe(2);
    expect(pixelRatioFor(QUALITY_PRESETS.medium, 1)).toBe(1);
    expect(pixelRatioFor(QUALITY_PRESETS.medium, Number.NaN)).toBe(1);
    expect(pixelRatioFor(QUALITY_PRESETS.high, 0.25)).toBe(0.5);
  });
});
