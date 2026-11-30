import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildBeaconPad, buildGateLeaf, buildGatePillar, buildOutpost, buildWallSegment } from './walls.ts';

describe.each([
  ['wall segment', buildWallSegment, 48],
  ['gate pillar', buildGatePillar, 30],
  ['gate leaf', buildGateLeaf, 80],
  ['outpost', buildOutpost, 600],
  ['beacon pad', buildBeaconPad, 400],
] as const)('%s builder', (_name, build, budget) => {
  const geometry = build(5);

  it('is within its triangle budget, with valid mergeable attributes', () => {
    expect(triangleCount(geometry)).toBeGreaterThan(0);
    expect(triangleCount(geometry)).toBeLessThanOrEqual(budget);
    expect(hasInvalidPositions(geometry)).toBe(false);
    expect(Object.keys(geometry.attributes).sort()).toEqual(['color', 'normal', 'position']);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(build(5).getAttribute('position').array)).toEqual(
      Array.from(geometry.getAttribute('position').array),
    );
  });
});
