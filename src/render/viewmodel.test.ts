import { describe, expect, it } from 'vitest';
import { MeshStandardMaterial } from 'three';
import { CAB_MODELS, FANTASY_MODELS, HANDHELD_MODELS } from '../assets/tools.ts';
import {
  actionPose,
  cabPose,
  glowLevel,
  createViewmodel,
  ridePose,
  swapStep,
  SWAP_S,
  swayStep,
  viewmodelPose,
} from './viewmodel.ts';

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
    for (const model of ['hands', ...HANDHELD_MODELS, ...FANTASY_MODELS, ...CAB_MODELS] as const) {
      const pose = actionPose(model, 1.3, 0);
      expect(pose.right).toEqual({ x: 0, y: 0, z: 0, rx: 0, rz: 0 });
      expect(pose.left).toEqual({ x: 0, y: 0, z: 0, rx: 0, rz: 0 });
    }
  });

  it('moves the hands while in use and stays bounded', () => {
    for (const model of ['hands', ...HANDHELD_MODELS, ...FANTASY_MODELS] as const) {
      let moved = 0;
      for (let p = 0; p < Math.PI * 2; p += 0.05) {
        const { right, left } = actionPose(model, p, 3); // amount clamped to 1
        for (const pose of [right, left]) {
          for (const v of [pose.x, pose.y, pose.z]) expect(Math.abs(v)).toBeLessThan(0.15);
          for (const v of [pose.rx, pose.rz]) expect(Math.abs(v)).toBeLessThan(1.2);
        }
        moved = Math.max(moved, Math.abs(right.y) + Math.abs(right.z), Math.abs(left.x) + Math.abs(left.y));
      }
      expect(moved, model).toBeGreaterThan(0.03);
    }
  });
});

describe('cabPose', () => {
  it('rests when idle and for handheld tools', () => {
    expect(cabPose('trunk-shaker', 2, 0)).toEqual({ x: 0, y: 0, rz: 0, arm: 0, umbrella: 0 });
    expect(cabPose('vara', 2, 1)).toEqual({ x: 0, y: 0, rz: 0, arm: 0, umbrella: 0 });
  });

  it('clamps first, then shakes; only the umbrella shaker opens its umbrella', () => {
    const start = cabPose('trunk-shaker', 0.05, 1);
    expect(start.arm).toBeLessThan(0.1);
    let maxShake = 0;
    for (let p = Math.PI * 0.6; p < Math.PI * 1.8; p += 0.01) {
      const pose = cabPose('trunk-shaker', p, 1);
      expect(pose.arm).toBeCloseTo(1);
      expect(pose.umbrella).toBe(0);
      maxShake = Math.max(maxShake, Math.abs(pose.y));
    }
    expect(maxShake).toBeGreaterThan(0.01);
    expect(cabPose('umbrella-shaker', Math.PI, 1).umbrella).toBeCloseTo(1);
  });

  it('stays bounded for every cab', () => {
    for (const model of CAB_MODELS) {
      for (let p = 0; p < Math.PI * 4; p += 0.03) {
        const pose = cabPose(model, p, 1);
        expect(Math.abs(pose.x)).toBeLessThan(0.03);
        expect(Math.abs(pose.y)).toBeLessThan(0.03);
        expect(Math.abs(pose.rz)).toBeLessThan(0.03);
        for (const v of [pose.arm, pose.umbrella]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

describe('ridePose', () => {
  it('only bumps while moving and leans into turns', () => {
    expect(ridePose(1.3, 0, 0).y).toBeCloseTo(0);
    let bumped = 0;
    for (let t = 0; t < 2; t += 0.01) bumped = Math.max(bumped, Math.abs(ridePose(t, 1, 0).y));
    expect(bumped).toBeGreaterThan(0.002);
    expect(bumped).toBeLessThan(0.02);
    expect(ridePose(0, 0, 0.02).rz).toBeLessThan(0);
  });
});

describe('swapStep', () => {
  it('lowers the shown rig, switches at the bottom and raises the new one', () => {
    let state = { shown: 'tool:hands', lower: 0 };
    state = swapStep(state, 'ride:bicycle', SWAP_S / 2);
    expect(state).toEqual({ shown: 'tool:hands', lower: 0.5 });
    state = swapStep(state, 'ride:bicycle', SWAP_S);
    expect(state).toEqual({ shown: 'ride:bicycle', lower: 1 });
    state = swapStep(state, 'ride:bicycle', SWAP_S / 4);
    expect(state.shown).toBe('ride:bicycle');
    expect(state.lower).toBeCloseTo(0.75);
    state = swapStep(state, 'ride:bicycle', 10);
    expect(state.lower).toBe(0);
  });

  it('turns back without switching when the wanted rig changes back mid-way', () => {
    let state = swapStep({ shown: 'tool:vara', lower: 0 }, 'tool:rake', SWAP_S / 2);
    state = swapStep(state, 'tool:vara', SWAP_S / 4);
    expect(state.shown).toBe('tool:vara');
    expect(state.lower).toBeCloseTo(0.25);
  });
});

describe('createViewmodel', () => {
  it('switches tool models and animates without errors', () => {
    const viewmodel = createViewmodel(1, new MeshStandardMaterial());
    expect(viewmodel.tool()).toBe('hands');
    viewmodel.setTool(1);
    expect(viewmodel.tool()).toBe('rake');
    viewmodel.setTool(7);
    expect(viewmodel.tool()).toBe('trunk-shaker');
    const frame = { dtS: 1 / 60, speed: 0, maxSpeed: 6, grounded: true, lookDx: 0, lookDy: 0, using: true };
    for (let i = 0; i < 30; i++) viewmodel.update(frame);
    expect(viewmodel.shown()).toBe('tool:trunk-shaker');
    for (let tool = 0; tool < 15; tool++) {
      viewmodel.setTool(tool);
      for (let i = 0; i < 30; i++) viewmodel.update(frame);
    }
    viewmodel.dispose();
  });

  it('shows the ride while moving and the tool when using it; the straddle cab lifts the eyes', () => {
    const viewmodel = createViewmodel(2, new MeshStandardMaterial());
    viewmodel.setTool(3);
    viewmodel.setRide(2); // bicycle
    const frame = { dtS: 1 / 60, speed: 10, maxSpeed: 15, grounded: true, lookDx: 0, lookDy: 0, using: false };
    for (let i = 0; i < 40; i++) viewmodel.update(frame);
    expect(viewmodel.shown()).toBe('ride:bicycle');
    for (let i = 0; i < 40; i++) viewmodel.update({ ...frame, using: true });
    expect(viewmodel.shown()).toBe('tool:telescopic');
    viewmodel.setRide(5);
    viewmodel.setTool(9); // the straddle harvester keeps its own cab while driving
    for (let i = 0; i < 300; i++) viewmodel.update(frame);
    expect(viewmodel.shown()).toBe('tool:straddle');
    expect(viewmodel.eyeLift()).toBeGreaterThan(2);
    viewmodel.dispose();
  });
});

describe('glowLevel', () => {
  it('breathes at rest and burns brighter while the tool works, within [0.55, 1]', () => {
    let restMax = 0;
    let usedMax = 0;
    for (let t = 0; t < 10; t += 0.01) {
      const rest = glowLevel(t, 0);
      const used = glowLevel(t, 1);
      for (const v of [rest, used]) {
        expect(v).toBeGreaterThanOrEqual(0.55);
        expect(v).toBeLessThanOrEqual(1);
      }
      restMax = Math.max(restMax, rest);
      usedMax = Math.max(usedMax, used);
    }
    expect(usedMax).toBeGreaterThan(restMax + 0.2);
  });
});
