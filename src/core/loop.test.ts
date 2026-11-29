import { describe, expect, it } from 'vitest';
import { FixedStepClock, FrameTimer } from './loop.ts';

describe('FixedStepClock', () => {
  it('runs one step per 1/hz seconds and keeps the remainder', () => {
    const clock = new FixedStepClock({ hz: 20 });
    const steps: number[] = [];
    expect(clock.advance(0.12, (dt) => steps.push(dt))).toBe(2);
    expect(steps).toEqual([0.05, 0.05]);
    expect(clock.alpha).toBeCloseTo(0.4);
    expect(clock.advance(0.03, () => undefined)).toBe(1);
  });

  it('accumulates small frames until a step is due', () => {
    const clock = new FixedStepClock({ hz: 20 });
    let count = 0;
    for (let i = 0; i < 60; i++) count += clock.advance(1 / 60, () => undefined);
    expect(count).toBe(20);
  });

  it('applies the time scale and pauses at 0', () => {
    const clock = new FixedStepClock({ hz: 20 });
    clock.timeScale = 10;
    expect(clock.advance(0.1, () => undefined)).toBe(20);
    clock.timeScale = 0;
    expect(clock.advance(1, () => undefined)).toBe(0);
  });

  it('clamps long frames and caps steps per advance', () => {
    const clock = new FixedStepClock({ hz: 20, maxFrameS: 0.25 });
    expect(clock.advance(10, () => undefined)).toBe(5);
    const capped = new FixedStepClock({ hz: 20, maxStepsPerAdvance: 3 });
    expect(capped.advance(0.25, () => undefined)).toBe(3);
    expect(capped.alpha).toBeLessThanOrEqual(1);
  });

  it('ignores non-positive frames, resets, and validates hz', () => {
    const clock = new FixedStepClock({ hz: 20 });
    expect(clock.advance(-1, () => undefined)).toBe(0);
    clock.advance(0.04, () => undefined);
    clock.reset();
    expect(clock.alpha).toBe(0);
    expect(() => new FixedStepClock({ hz: 0 })).toThrow(RangeError);
  });
});

describe('FrameTimer', () => {
  it('returns 0 on the first tick, then seconds since the last tick', () => {
    const timer = new FrameTimer(0.1);
    expect(timer.tick(1000)).toBe(0);
    expect(timer.tick(1016)).toBeCloseTo(0.016);
  });

  it('clamps long gaps and ignores time going backwards', () => {
    const timer = new FrameTimer(0.1);
    timer.tick(0);
    expect(timer.tick(5000)).toBe(0.1);
    expect(timer.tick(4000)).toBe(0);
  });

  it('starts over after reset', () => {
    const timer = new FrameTimer();
    timer.tick(0);
    timer.reset();
    expect(timer.tick(500)).toBe(0);
  });
});
