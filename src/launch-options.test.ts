import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED } from './config/constants.ts';
import { parseLaunchOptions } from './launch-options.ts';

describe('parseLaunchOptions', () => {
  it('has sensible defaults', () => {
    expect(parseLaunchOptions('')).toEqual({ debug: false, seed: DEFAULT_SEED, quality: 'medium', timeOfDay: 0.25 });
  });

  it('reads debug, seed, quality and time of day', () => {
    expect(parseLaunchOptions('?debug&seed=1234&quality=high&tod=0.9')).toEqual({
      debug: true,
      seed: 1234,
      quality: 'high',
      timeOfDay: 0.9,
    });
    expect(parseLaunchOptions('?debug=1').debug).toBe(true);
    expect(parseLaunchOptions('?debug=0').debug).toBe(false);
  });

  it('falls back on invalid values and clamps the time of day', () => {
    const options = parseLaunchOptions('?seed=abc&quality=ultra&tod=7');
    expect(options.seed).toBe(DEFAULT_SEED);
    expect(options.quality).toBe('medium');
    expect(options.timeOfDay).toBe(1);
  });
});
