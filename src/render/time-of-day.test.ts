import { describe, expect, it } from 'vitest';
import { hexToRgb, sampleTimeOfDay, sunDirectionFrom, TIME_OF_DAY_KEYFRAMES } from './time-of-day.ts';

describe('TIME_OF_DAY_KEYFRAMES', () => {
  it('runs dawn → golden hour, sorted from 0 to 1', () => {
    expect(TIME_OF_DAY_KEYFRAMES.map((k) => k.name)).toEqual(['dawn', 'morning', 'noon', 'afternoon', 'golden hour']);
    const ats = TIME_OF_DAY_KEYFRAMES.map((k) => k.at);
    expect(ats[0]).toBe(0);
    expect(ats.at(-1)).toBe(1);
    expect([...ats].sort((a, b) => a - b)).toEqual(ats);
  });

  it('uses the palette dawn sky colours', () => {
    expect(TIME_OF_DAY_KEYFRAMES[0]?.skyTop).toBe(0x7fa6d9);
    expect(TIME_OF_DAY_KEYFRAMES[0]?.skyHorizon).toBe(0xf4c9a0);
  });
});

describe('sampleTimeOfDay', () => {
  it('returns the keyframes exactly at their positions', () => {
    for (const k of TIME_OF_DAY_KEYFRAMES) {
      const s = sampleTimeOfDay(k.at);
      expect(s.skyTop).toEqual(hexToRgb(k.skyTop));
      expect(s.sunIntensity).toBeCloseTo(k.sunIntensity);
      const dir = sunDirectionFrom(k.sunElevationDeg, k.sunAzimuthDeg);
      s.sunDirection.forEach((v, i) => expect(v).toBeCloseTo(dir[i] ?? Number.NaN));
    }
  });

  it('blends between keyframes and clamps outside [0, 1]', () => {
    const mid = sampleTimeOfDay(0.125);
    const dawn = TIME_OF_DAY_KEYFRAMES[0];
    const morning = TIME_OF_DAY_KEYFRAMES[1];
    expect(mid.sunIntensity).toBeCloseTo(((dawn?.sunIntensity ?? 0) + (morning?.sunIntensity ?? 0)) / 2);
    expect(sampleTimeOfDay(-3)).toEqual(sampleTimeOfDay(0));
    expect(sampleTimeOfDay(7)).toEqual(sampleTimeOfDay(1));
    expect(sampleTimeOfDay(Number.NaN)).toEqual(sampleTimeOfDay(0));
  });

  it('keeps the sun above the horizon all day, highest at noon', () => {
    let highest = { f: 0, y: -1 };
    for (let f = 0; f <= 1; f += 0.01) {
      const [x, y, z] = sampleTimeOfDay(f).sunDirection;
      expect(Math.hypot(x, y, z)).toBeCloseTo(1);
      expect(y).toBeGreaterThan(0);
      if (y > highest.y) highest = { f, y };
    }
    expect(highest.f).toBeCloseTo(0.5, 1);
  });

  it('moves the sun from east to west', () => {
    expect(sampleTimeOfDay(0).sunDirection[0]).toBeGreaterThan(0);
    expect(sampleTimeOfDay(1).sunDirection[0]).toBeLessThan(0);
  });

  it('is continuous', () => {
    for (let f = 0; f < 1; f += 0.001) {
      const a = sampleTimeOfDay(f);
      const b = sampleTimeOfDay(f + 0.001);
      expect(Math.abs(a.sunIntensity - b.sunIntensity)).toBeLessThan(0.02);
      expect(Math.abs(a.fog[0] - b.fog[0])).toBeLessThan(0.01);
    }
  });
});

describe('helpers', () => {
  it('hexToRgb splits channels', () => {
    expect(hexToRgb(0xff8000)).toEqual([1, 128 / 255, 0]);
  });

  it('sunDirectionFrom points south at azimuth 180', () => {
    const [x, y, z] = sunDirectionFrom(0, 180);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
    expect(z).toBeCloseTo(1);
  });
});
