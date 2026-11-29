import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildHandRake, buildToolPole, toolModelFor } from './tools.ts';

describe('tool models', () => {
  it.each([
    ['rake', buildHandRake],
    ['pole', buildToolPole],
  ])('%s is a small, valid, low-poly mesh pointing away from the camera', (_name, build) => {
    const geometry = build(3);
    expect(hasInvalidPositions(geometry)).toBe(false);
    expect(triangleCount(geometry)).toBeLessThanOrEqual(200);
    const box = geometry.boundingBox;
    expect(box?.min.z).toBeLessThan(-0.3);
    expect(box?.max.z).toBeLessThan(0.2);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(buildHandRake(5).getAttribute('color').array)).toEqual(
      Array.from(buildHandRake(5).getAttribute('color').array),
    );
  });

  it('maps tools to models, with the pole as the fallback', () => {
    expect(toolModelFor(0)).toBe('hands');
    expect(toolModelFor(1)).toBe('rake');
    expect(toolModelFor(2)).toBe('pole');
    expect(toolModelFor(14)).toBe('pole');
  });
});
