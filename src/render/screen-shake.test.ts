import { describe, expect, it } from 'vitest';
import { TOOL_MODELS } from '../assets/tools.ts';
import {
  addTrauma,
  createScreenShake,
  decayTrauma,
  MAX_SHAKE_RAD,
  SCREEN_SHAKE,
  shakeOffset,
  TRAUMA_DECAY_PER_S,
} from './screen-shake.ts';

describe('screen shake', () => {
  it('trauma adds up to 1 and decays to its floor', () => {
    expect(addTrauma(0.7, 0.5)).toBe(1);
    expect(addTrauma(0.2, -1)).toBe(0.2);
    expect(decayTrauma(1, 1 / TRAUMA_DECAY_PER_S)).toBeCloseTo(0);
    expect(decayTrauma(1, 10, 0.3)).toBe(0.3);
    expect(decayTrauma(0.1, 0.01, 0.3)).toBe(0.3);
  });

  it('offsets are bounded and vanish without trauma', () => {
    for (const v of Object.values(shakeOffset(0, 3))) expect(Math.abs(v)).toBe(0);
    for (let t = 0; t < 5; t += 0.013) {
      const o = shakeOffset(1, t);
      for (const v of [o.pitch, o.yaw, o.roll]) expect(Math.abs(v)).toBeLessThanOrEqual(MAX_SHAKE_RAD + 1e-9);
    }
  });

  it('small hits shake far less than big ones (trauma squared)', () => {
    const peak = (trauma: number) => {
      let max = 0;
      for (let t = 0; t < 5; t += 0.01) max = Math.max(max, Math.abs(shakeOffset(trauma, t).pitch));
      return max;
    };
    expect(peak(0.25)).toBeLessThan(peak(1) * 0.1);
  });

  it('light tools never shake the screen; the uplink shakes it most', () => {
    expect(SCREEN_SHAKE.hands).toEqual({ perBeat: 0, sustained: 0 });
    expect(SCREEN_SHAKE.rake).toEqual({ perBeat: 0, sustained: 0 });
    for (const model of TOOL_MODELS) {
      expect(SCREEN_SHAKE[model].perBeat).toBeLessThanOrEqual(SCREEN_SHAKE['orbital-uplink'].perBeat);
    }
  });

  it('a disabled update clears the shake, and the first kick after it counts', () => {
    const shake = createScreenShake();
    shake.kick(1);
    shake.update(0.01, 0, true);
    expect(shake.trauma()).toBeGreaterThan(0.9);
    shake.update(0.01, 0.5, false);
    expect(shake.trauma()).toBe(0);
    shake.kick(0.5);
    expect(shake.trauma()).toBe(0.5);
    shake.update(0.01, 0.6, true);
    expect(shake.trauma()).toBe(0.6);
  });
});
