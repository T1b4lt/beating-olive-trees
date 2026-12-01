import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildForearm, buildHand, FOREARM_LENGTH_M, HAND_GRIPS, PINCH_POINT, POWER_GRIP } from './hands.ts';

describe('buildHand', () => {
  it('is a valid medium-poly mesh within its budget for every grip', () => {
    for (const grip of HAND_GRIPS) {
      const hand = buildHand(1, grip);
      expect(hasInvalidPositions(hand)).toBe(false);
      const tris = triangleCount(hand);
      expect(tris).toBeGreaterThan(300);
      expect(tris).toBeLessThanOrEqual(1200);
    }
  });

  it('has the palm towards -X and the fingers a hand length ahead of the wrist', () => {
    const box = buildHand(1, 'relaxed').boundingBox;
    // The fingers curl towards the palm side (-X) more than the back of the hand (+X) sticks out.
    expect(Math.abs(box?.min.x ?? 0)).toBeGreaterThan(Math.abs(box?.max.x ?? 0));
    expect(box?.min.z).toBeLessThan(-0.12);
    expect(box?.min.z).toBeGreaterThan(-0.2);
  });

  it('closes the fist round its handle: in front of the palm, the axis leaning forward from straight up', () => {
    expect(POWER_GRIP.centre.x).toBeLessThan(-0.015);
    expect(POWER_GRIP.axis.y).toBeGreaterThan(0.8);
    expect(POWER_GRIP.axis.z).toBeLessThan(0);
    expect(POWER_GRIP.axis.length()).toBeCloseTo(1);
    // A power grip reaches less far forward than open fingers.
    const fist = buildHand(1, 'power').boundingBox;
    const open = buildHand(1, 'relaxed').boundingBox;
    expect(fist?.min.z).toBeGreaterThan(open?.min.z ?? 0);
  });

  it('pinches in front of the knuckles', () => {
    expect(PINCH_POINT.z).toBeLessThan(-0.1);
    expect(PINCH_POINT.y).toBeGreaterThan(0);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(buildHand(4, 'power').getAttribute('position').array)).toEqual(
      Array.from(buildHand(4, 'power').getAttribute('position').array),
    );
  });
});

describe('buildForearm', () => {
  it('runs back from the wrist to the elbow, so the arm leaves the screen', () => {
    const forearm = buildForearm(1);
    expect(hasInvalidPositions(forearm)).toBe(false);
    expect(triangleCount(forearm)).toBeLessThanOrEqual(400);
    const box = forearm.boundingBox;
    expect(box?.max.z).toBeGreaterThan(FOREARM_LENGTH_M * 0.9);
    // Downwards towards the elbow.
    expect(box?.min.y).toBeLessThan(-0.1);
  });
});
