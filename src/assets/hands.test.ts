import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildHand, FOREARM_LENGTH_M } from './hands.ts';

describe('buildHand', () => {
  it('is a valid medium-poly mesh within its budget', () => {
    const hand = buildHand(1);
    expect(hasInvalidPositions(hand)).toBe(false);
    const tris = triangleCount(hand);
    expect(tris).toBeGreaterThan(400);
    expect(tris).toBeLessThanOrEqual(1500);
  });

  it('has a whole forearm running back from the wrist, so the arm leaves the screen', () => {
    const box = buildHand(1).boundingBox;
    expect(box?.max.z).toBeGreaterThan(FOREARM_LENGTH_M * 0.9);
    // The fingers stay a hand's length in front of the wrist.
    expect(box?.min.z).toBeGreaterThan(-0.2);
    expect(box?.min.z).toBeLessThan(-0.1);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(buildHand(4).getAttribute('position').array)).toEqual(
      Array.from(buildHand(4).getAttribute('position').array),
    );
  });
});
