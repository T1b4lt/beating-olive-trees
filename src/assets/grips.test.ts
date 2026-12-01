import { describe, expect, it } from 'vitest';
import { Euler, Vector3 } from 'three';
import { FIST_MOUNT, HANDLEBAR_ARM, handlebarArmFor, THROTTLE_ARM, toolGripFor } from './grips.ts';
import { HAND_GRIPS, POWER_GRIP } from './hands.ts';
import { CAB_MODELS, FANTASY_MODELS, HANDHELD_MODELS, TOOL_MODELS } from './tools.ts';

describe('toolGripFor', () => {
  it('gives every model valid hand shapes and bounded wrist bends and rolls', () => {
    for (const model of TOOL_MODELS) {
      const grip = toolGripFor(model);
      for (const rig of [grip.right, grip.left]) {
        expect(HAND_GRIPS).toContain(rig.grip);
        expect(Math.abs(rig.wrist)).toBeLessThanOrEqual(0.8);
        expect(Math.abs(rig.roll)).toBeLessThanOrEqual(Math.PI / 2);
      }
    }
  });

  it('mounts every handheld tool in the right hand, and only the pneumatic rig in the left', () => {
    for (const model of [...HANDHELD_MODELS, ...FANTASY_MODELS]) {
      expect(toolGripFor(model).tool).not.toBeNull();
      expect(toolGripFor(model).leftTool === null).toBe(model !== 'pneumatic-comb');
    }
    for (const model of [...CAB_MODELS, 'hands' as const]) expect(toolGripFor(model).tool).toBeNull();
  });

  it('holds the real poles in a fist with the wrist bent down to aim them ahead', () => {
    for (const model of HANDHELD_MODELS) {
      const grip = toolGripFor(model);
      expect(grip.right.grip).toBe('power');
      expect(grip.right.wrist).toBeLessThan(0);
      expect(grip.tool).toBe(FIST_MOUNT);
    }
  });

  it('turns a fist-held tool to come out of the top of the fist, leaning forward', () => {
    const [rx, ry, rz] = FIST_MOUNT.rotation;
    const ahead = new Vector3(0, 0, -1).applyEuler(new Euler(rx, ry, rz));
    expect(ahead.y).toBeGreaterThan(0);
    expect(ahead.z).toBeLessThan(0);
    // Close to the fist's handle (the extra forward lean and outward turn are small).
    expect(ahead.angleTo(POWER_GRIP.axis)).toBeLessThan(0.45);
    expect(FIST_MOUNT.position).toEqual([POWER_GRIP.centre.x, POWER_GRIP.centre.y, POWER_GRIP.centre.z]);
  });

  it('grips handlebars with palm-down fists', () => {
    expect(HANDLEBAR_ARM.grip).toBe('power');
    expect(HANDLEBAR_ARM.roll).toBeGreaterThan(1);
    expect(handlebarArmFor('bicycle')).toBe(HANDLEBAR_ARM);
  });

  it("holds the jetpack's upright throttles thumb-up, the fist's handle vertical", () => {
    expect(handlebarArmFor('jetpack')).toBe(THROTTLE_ARM);
    const axis = POWER_GRIP.axis.clone().applyEuler(new Euler(THROTTLE_ARM.wrist, 0, 0));
    expect(axis.y).toBeCloseTo(1);
    expect(Math.abs(THROTTLE_ARM.roll)).toBeLessThan(0.3);
  });
});
