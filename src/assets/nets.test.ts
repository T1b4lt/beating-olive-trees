import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildNetRoller, buildNetSheet, NET_HOLE, NET_RINGS, NET_SECTORS } from './nets.ts';

describe('net assets', () => {
  it.each([1, 2, 3])('tier %i sheet is a flat ring of unit radius facing up', (tier) => {
    const sheet = buildNetSheet(tier, 4);
    expect(hasInvalidPositions(sheet)).toBe(false);
    expect(triangleCount(sheet)).toBe(NET_SECTORS * NET_RINGS * 2);
    sheet.computeBoundingBox();
    expect(sheet.boundingBox?.max.x).toBeCloseTo(1);
    expect(sheet.boundingBox?.max.y).toBe(0);
    const normal = sheet.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(normal.getY(i)).toBeGreaterThan(0.99);
    const position = sheet.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      expect(Math.hypot(position.getX(i), position.getZ(i))).toBeGreaterThanOrEqual(NET_HOLE - 1e-6);
    }
  });

  it('paints jute and nylon nets differently', () => {
    const jute = Array.from(buildNetSheet(1, 1).getAttribute('color').array).slice(0, 3);
    const nylon = Array.from(buildNetSheet(2, 1).getAttribute('color').array).slice(0, 3);
    expect(jute).not.toEqual(nylon);
  });

  it('builds a small roller machine', () => {
    const roller = buildNetRoller(2);
    expect(hasInvalidPositions(roller)).toBe(false);
    expect(triangleCount(roller)).toBeLessThan(200);
  });
});
