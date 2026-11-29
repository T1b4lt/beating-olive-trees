import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildHand } from './hands.ts';

describe('buildHand', () => {
  it('is a small, valid, low-poly mesh', () => {
    const hand = buildHand(1);
    expect(hasInvalidPositions(hand)).toBe(false);
    expect(triangleCount(hand)).toBeLessThanOrEqual(150);
    const size = hand.boundingBox?.getSize(hand.boundingBox.max.clone());
    expect(size?.z).toBeLessThan(0.6);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(buildHand(4).getAttribute('position').array)).toEqual(
      Array.from(buildHand(4).getAttribute('position').array),
    );
  });
});
