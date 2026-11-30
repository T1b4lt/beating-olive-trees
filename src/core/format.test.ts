import { afterEach, describe, expect, it } from 'vitest';
import {
  ENGLISH_NUMBER_STYLE,
  formatDuration,
  formatFixed,
  formatNumber,
  formatRate,
  numberStyle,
  setNumberStyle,
  type NumberStyle,
} from './format.ts';

describe('formatNumber (full)', () => {
  it('groups thousands', () => {
    expect(formatNumber(0, 'full')).toBe('0');
    expect(formatNumber(999, 'full')).toBe('999');
    expect(formatNumber(1000, 'full')).toBe('1,000');
    expect(formatNumber(6_207_705_060_500, 'full')).toBe('6,207,705,060,500');
  });

  it('truncates fractions and keeps the sign', () => {
    expect(formatNumber(1234.99, 'full')).toBe('1,234');
    expect(formatNumber(-1234.5, 'full')).toBe('-1,234');
  });

  it('handles values above the safe integer range', () => {
    expect(formatNumber(1e21, 'full')).toBe('1,000,000,000,000,000,000,000');
  });
});

describe('formatNumber (short)', () => {
  it('shows plain integers below 10,000', () => {
    expect(formatNumber(0)).toBe('0');
    expect(formatNumber(42.9)).toBe('42');
    expect(formatNumber(9_999)).toBe('9,999');
    expect(formatNumber(9_999.99)).toBe('9,999');
  });

  it.each([
    [10_000, '10.0 K'],
    [12_345, '12.3 K'],
    [100_000, '100 K'],
    [999_999, '999 K'],
    [1e6, '1.00 M'],
    [1_250_000, '1.25 M'],
    [3_400_000, '3.40 M'],
    [999_999_999, '999 M'],
    [1e9, '1.00 B'],
    [12e9, '12.0 B'],
    [1e12, '1.00 T'],
    [1.5e12, '1.50 T'],
    [999.99e12, '999 T'],
    [1e15, '1.00 Qa'],
    [2e15, '2.00 Qa'],
    [999e15, '999 Qa'],
    [1e18, '1.00e18'],
    [1.239e20, '1.23e20'],
  ])('formats %d as %s', (value, expected) => {
    expect(formatNumber(value)).toBe(expected);
  });

  it('truncates instead of rounding up', () => {
    expect(formatNumber(1_999_999)).toBe('1.99 M');
    expect(formatNumber(1_150_000)).toBe('1.15 M');
  });

  it('handles negatives and non-finite values', () => {
    expect(formatNumber(-2_500_000)).toBe('-2.50 M');
    expect(formatNumber(Infinity)).toBe('∞');
    expect(formatNumber(-Infinity)).toBe('-∞');
    expect(formatNumber(NaN)).toBe('—');
  });
});

describe('formatRate', () => {
  it('adds a sign and the per-second unit', () => {
    expect(formatRate(1_250_000)).toBe('+1.25 M/s');
    expect(formatRate(60)).toBe('+60/s');
    expect(formatRate(0)).toBe('+0/s');
    expect(formatRate(-300)).toBe('-300/s');
  });

  it('keeps one decimal for small fractional rates', () => {
    expect(formatRate(1.25)).toBe('+1.2/s');
  });

  it('supports the full mode', () => {
    expect(formatRate(1_250_000, 'full')).toBe('+1,250,000/s');
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0s'],
    [34.9, '34s'],
    [60, '1m 00s'],
    [3329, '55m 29s'],
    [3600, '1h 00m 00s'],
    [3723, '1h 02m 03s'],
    [-5, '0s'],
    [Infinity, '∞'],
  ])('formats %d s as %s', (seconds, expected) => {
    expect(formatDuration(seconds)).toBe(expected);
  });
});

describe('number styles', () => {
  const spanish: NumberStyle = { group: '.', decimal: ',', suffixes: ['mil', 'M', 'mil M', 'B', 'mil B'] };
  afterEach(() => setNumberStyle(ENGLISH_NUMBER_STYLE));

  it('is English by default', () => {
    expect(numberStyle()).toBe(ENGLISH_NUMBER_STYLE);
    expect(formatFixed(1.25, 2)).toBe('1.25');
  });

  it('uses the separators and suffixes of the active style', () => {
    setNumberStyle(spanish);
    expect(formatNumber(1_234_567, 'full')).toBe('1.234.567');
    expect(formatNumber(12_345)).toBe('12,3 mil');
    expect(formatNumber(3_400_000)).toBe('3,40 M');
    expect(formatNumber(1.5e12)).toBe('1,50 B');
    expect(formatNumber(1.239e20)).toBe('1,23e20');
    expect(formatRate(2.5)).toBe('+2,5/s');
    expect(formatFixed(0.75, 2)).toBe('0,75');
  });
});
