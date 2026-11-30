import { describe, expect, it } from 'vitest';
import { TOOLS } from '../config/tools.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import {
  buildCab,
  buildHandRake,
  buildHandTool,
  buildLeftHandTool,
  buildUmbrella,
  CAB_MODELS,
  HANDHELD_MODELS,
  isCabModel,
  TOOL_MODELS,
  toolModelFor,
} from './tools.ts';

describe('handheld tool models', () => {
  it.each(HANDHELD_MODELS)('%s is a small, valid, low-poly mesh pointing away from the camera', (model) => {
    const geometry = buildHandTool(model, 3);
    expect(hasInvalidPositions(geometry)).toBe(false);
    expect(triangleCount(geometry)).toBeLessThanOrEqual(400);
    const box = geometry.boundingBox;
    expect(box?.min.z).toBeLessThan(-0.3);
    expect(box?.max.z).toBeLessThan(0.2);
  });

  it('get longer with the poles that reach further', () => {
    const length = (model: (typeof HANDHELD_MODELS)[number]): number =>
      -(buildHandTool(model, 1).boundingBox?.min.z ?? 0);
    expect(length('vara')).toBeGreaterThan(length('rake'));
    expect(length('telescopic')).toBeGreaterThan(length('vara'));
  });

  it('only gives the pneumatic rig a second comb in the left hand', () => {
    for (const model of HANDHELD_MODELS) {
      const left = buildLeftHandTool(model, 2);
      expect(left !== null, model).toBe(model === 'pneumatic-comb');
    }
  });

  it('is deterministic per seed', () => {
    expect(Array.from(buildHandRake(5).getAttribute('color').array)).toEqual(
      Array.from(buildHandRake(5).getAttribute('color').array),
    );
  });
});

describe('cab models', () => {
  it.each(CAB_MODELS)('%s has a valid body in front of the camera, within budget', (model) => {
    const cab = buildCab(model, 4);
    expect(hasInvalidPositions(cab.body)).toBe(false);
    expect(triangleCount(cab.body)).toBeLessThanOrEqual(1500);
    expect(cab.body.boundingBox?.min.z).toBeLessThan(-0.5);
    for (const moving of [cab.arm, cab.umbrella]) if (moving) expect(hasInvalidPositions(moving)).toBe(false);
  });

  it('gives the trunk shakers a clamp arm and only the umbrella shaker an umbrella', () => {
    expect(buildCab('trunk-shaker', 1).arm).not.toBeNull();
    expect(buildCab('trunk-shaker', 1).umbrella).toBeNull();
    expect(buildCab('umbrella-shaker', 1).umbrella).not.toBeNull();
    expect(buildCab('straddle', 1).arm).toBeNull();
  });

  it('builds an umbrella that opens upwards around its centre', () => {
    const umbrella = buildUmbrella(1);
    umbrella.computeBoundingBox();
    expect(umbrella.boundingBox?.min.y).toBeCloseTo(0, 1);
    expect(umbrella.boundingBox?.max.y).toBeGreaterThan(0.5);
    expect(umbrella.boundingBox?.max.x).toBeGreaterThan(2);
  });
});

describe('toolModelFor', () => {
  it('gives every real tool its own model and the fantasy tools the vara for now', () => {
    expect(toolModelFor(0)).toBe('hands');
    expect(toolModelFor(1)).toBe('rake');
    TOOLS.slice(0, 10).forEach((_tool, i) => expect(toolModelFor(i)).toBe(TOOL_MODELS[i]));
    expect(new Set(TOOL_MODELS).size).toBe(TOOL_MODELS.length);
    expect(toolModelFor(14)).toBe('vara');
  });

  it('marks the vehicle tools (T8–T10) as cabs', () => {
    expect(TOOL_MODELS.map((m) => isCabModel(m))).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
    ]);
  });
});
