import { describe, expect, it } from 'vitest';
import { TOOLS } from '../config/tools.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import {
  buildCab,
  buildHandRake,
  buildHandTool,
  buildLeftHandTool,
  buildToolGlow,
  buildUmbrella,
  CAB_MODELS,
  FANTASY_MODELS,
  HANDHELD_MODELS,
  isCabModel,
  isFantasyModel,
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
  it('gives every tool its own model', () => {
    expect(TOOL_MODELS).toHaveLength(TOOLS.length);
    expect(toolModelFor(0)).toBe('hands');
    expect(toolModelFor(1)).toBe('rake');
    TOOLS.forEach((_tool, i) => expect(toolModelFor(i)).toBe(TOOL_MODELS[i]));
    expect(new Set(TOOL_MODELS).size).toBe(TOOL_MODELS.length);
    expect(toolModelFor(14)).toBe('chrono-vara');
    expect(toolModelFor(99)).toBe('chrono-vara');
  });

  it('marks the fantasy and sci-fi tools (T11–T15), the ones that work on an area', () => {
    TOOLS.forEach((tool, i) => {
      const model = toolModelFor(i);
      expect(isFantasyModel(model), tool.id).toBe(tool.kind !== 'real');
      expect(isFantasyModel(model)).toBe(tool.targeting.mode === 'area' || tool.targeting.mode === 'zone');
    });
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
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('fantasy tool models', () => {
  it.each(FANTASY_MODELS)('%s has a valid body and a glow, near the hand and within budget', (model) => {
    const body = buildHandTool(model, 3);
    const glow = buildToolGlow(model, 3);
    for (const geometry of [body, glow]) {
      if (!geometry) throw new Error(`${model} has no glow`);
      expect(hasInvalidPositions(geometry)).toBe(false);
      expect(triangleCount(geometry)).toBeLessThanOrEqual(600);
      geometry.computeBoundingBox();
      const box = geometry.boundingBox;
      // In hand space: in front of the grip (the chrono-vara reaches like the vara), never behind the camera.
      expect(box?.max.z).toBeLessThan(0.25);
      expect(box?.min.z).toBeGreaterThan(-3);
      expect(box?.max.y).toBeLessThan(0.7);
    }
  });

  it('gives the real tools no glow', () => {
    for (const model of ['hands', ...HANDHELD_MODELS, ...CAB_MODELS] as const) {
      expect(buildToolGlow(model, 1)).toBeNull();
    }
  });
});
