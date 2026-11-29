import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { actionPose, createViewmodel, swayStep, viewmodelPose } from './viewmodel.ts';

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

describe('actionPose', () => {
  it('is still at rest', () => {
    for (const model of ['hands', 'rake', 'pole'] as const) {
      const pose = actionPose(model, 1.3, 0);
      expect(pose.right).toEqual({ x: 0, y: 0, z: 0, rx: 0, rz: 0 });
      expect(pose.left).toEqual({ x: 0, y: 0, z: 0, rx: 0, rz: 0 });
    }
  });

  it('moves the hands while in use and stays bounded', () => {
    for (const model of ['hands', 'rake', 'pole'] as const) {
      let moved = 0;
      for (let p = 0; p < Math.PI * 2; p += 0.05) {
        const { right, left } = actionPose(model, p, 3); // amount clamped to 1
        for (const pose of [right, left]) {
          for (const v of [pose.x, pose.y, pose.z]) expect(Math.abs(v)).toBeLessThan(0.15);
          for (const v of [pose.rx, pose.rz]) expect(Math.abs(v)).toBeLessThan(1.2);
        }
        moved = Math.max(moved, Math.abs(right.y) + Math.abs(right.z));
      }
      expect(moved, model).toBeGreaterThan(0.03);
    }
  });
});

describe('createViewmodel', () => {
  it('switches tool models and animates without errors', () => {
    const viewmodel = createViewmodel(1, new MeshStandardMaterial());
    expect(viewmodel.tool()).toBe('hands');
    viewmodel.setTool(1);
    expect(viewmodel.tool()).toBe('rake');
    viewmodel.setTool(7);
    expect(viewmodel.tool()).toBe('pole');
    const frame = { dtS: 1 / 60, speed: 0, maxSpeed: 6, grounded: true, lookDx: 0, lookDy: 0, using: true };
    for (let i = 0; i < 30; i++) viewmodel.update(frame);
    viewmodel.dispose();
  });
});
