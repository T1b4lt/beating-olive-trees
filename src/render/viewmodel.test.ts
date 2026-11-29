import { describe, expect, it } from 'vitest';
import { swayStep, viewmodelPose } from './viewmodel.ts';

const rest = { timeS: 0, walkPhase: 0, moveFactor: 0, swayX: 0, swayY: 0 };

describe('viewmodelPose', () => {
  it('only breathes when standing still', () => {
    for (let t = 0; t < 10; t += 0.1) {
      const pose = viewmodelPose({ ...rest, timeS: t, walkPhase: t * 5 });
      expect(pose.x).toBe(0);
      expect(Math.abs(pose.y)).toBeLessThanOrEqual(0.004);
    }
  });

  it('bobs more when moving and stays bounded', () => {
    let maxStill = 0;
    let maxMoving = 0;
    for (let p = 0; p < Math.PI * 4; p += 0.05) {
      maxStill = Math.max(maxStill, Math.abs(viewmodelPose({ ...rest, walkPhase: p }).y));
      const moving = viewmodelPose({ ...rest, walkPhase: p, moveFactor: 5 }); // clamped to 1
      maxMoving = Math.max(maxMoving, Math.abs(moving.y));
      expect(Math.abs(moving.x)).toBeLessThan(0.06);
      expect(Math.abs(moving.rx)).toBeLessThan(0.1);
      expect(Math.abs(moving.rz)).toBeLessThan(0.1);
    }
    expect(maxMoving).toBeGreaterThan(maxStill);
    expect(maxMoving).toBeLessThan(0.06);
  });
});

describe('swayStep', () => {
  it('lags against mouse movement, is clamped and settles back', () => {
    let sway = { x: 0, y: 0 };
    for (let i = 0; i < 30; i++) sway = swayStep(sway, 400, -400, 1 / 60);
    expect(sway.x).toBeLessThan(0);
    expect(sway.x).toBeGreaterThanOrEqual(-0.035);
    expect(sway.y).toBeLessThan(0);
    for (let i = 0; i < 120; i++) sway = swayStep(sway, 0, 0, 1 / 60);
    expect(Math.abs(sway.x)).toBeLessThan(1e-3);
  });

  it('does nothing for a zero frame', () => {
    expect(swayStep({ x: 0.01, y: 0 }, 100, 0, 0)).toEqual({ x: 0.01, y: 0 });
  });
});
