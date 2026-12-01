import { describe, expect, it } from 'vitest';
import {
  lookDirection,
  MAX_INTERACT_ALTITUDE_M,
  nearestInteractable,
  promptFor,
  withPipeline,
  type PromptInput,
} from './interaction.ts';

describe('lookDirection', () => {
  it('looks towards -Z at yaw 0 and is normalised', () => {
    const d = lookDirection(0, 0);
    expect(d.x).toBeCloseTo(0);
    expect(d.y).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(-1);
    const e = lookDirection(1.1, -0.4);
    expect(Math.hypot(e.x, e.y, e.z)).toBeCloseTo(1);
  });

  it('turns left with positive yaw and up with positive pitch', () => {
    expect(lookDirection(Math.PI / 2, 0).x).toBeCloseTo(-1);
    expect(lookDirection(0, Math.PI / 2).y).toBeCloseTo(1);
  });
});

describe('nearestInteractable', () => {
  const points = [
    { kind: 'hopper', x: 0, z: 0, radius: 3 },
    { kind: 'shop', x: 5, z: 0, radius: 3 },
  ] as const;

  it('picks the closest point in range', () => {
    expect(nearestInteractable(points, 1, 0)).toBe('hopper');
    expect(nearestInteractable(points, 2.9, 0)).toBe('shop');
    expect(nearestInteractable(points, 0, 4)).toBeNull();
  });

  it('blocks interactions above the ground-altitude limit', () => {
    expect(nearestInteractable(points, 0, 0, MAX_INTERACT_ALTITUDE_M)).toBe('hopper');
    expect(nearestInteractable(points, 0, 0, MAX_INTERACT_ALTITUDE_M + 0.1)).toBeNull();
  });
});

describe('promptFor', () => {
  const base: PromptInput = { interactable: null, aimingAtTree: false, aimBlock: null, carried: 0, capacity: 100 };

  it('puts the last olive of the ending first', () => {
    expect(promptFor({ ...base, interactable: 'hopper', aimingAtTree: true, aimingAtLastOlive: true })).toBe(
      'last-olive',
    );
    expect(promptFor({ ...base, aimingAtTree: true, aimBlock: 'empty', aimingAtLastOlive: false })).toBe('bare');
  });

  it('says what E does at the hopper and the shop', () => {
    expect(promptFor({ ...base, interactable: 'hopper', carried: 5 })).toBe('deposit');
    expect(promptFor({ ...base, interactable: 'hopper' })).toBe('hopper-empty');
    expect(promptFor({ ...base, closedGate: true, aimingAtTree: true })).toBe('gate');
    expect(promptFor({ ...base, closedGate: true, carried: 100 })).toBe('full');
    expect(promptFor({ ...base, interactable: 'shop', carried: 100 })).toBe('shop');
    expect(promptFor({ ...base, interactable: 'beacon', carried: 100 })).toBe('beacon');
  });

  it('warns about a full load before anything about trees', () => {
    expect(promptFor({ ...base, carried: 100 })).toBe('full');
    expect(promptFor({ ...base, carried: 100, aimingAtTree: true, aimBlock: 'locked' })).toBe('full');
  });

  it('describes the aimed tree', () => {
    expect(promptFor({ ...base, aimingAtTree: true, aimBlock: 'locked' })).toBe('locked');
    expect(promptFor({ ...base, aimingAtTree: true, aimBlock: 'empty' })).toBe('bare');
    expect(promptFor({ ...base, aimingAtTree: true, aimBlock: null })).toBe('harvest');
    expect(promptFor(base)).toBeNull();
  });
});

describe('withPipeline', () => {
  it('points a full load at the pipeline when there is one', () => {
    expect(withPipeline('full', 3)).toBe('full-pipeline');
    expect(withPipeline('full', null)).toBe('full');
    expect(withPipeline('harvest', 3)).toBe('harvest');
    expect(withPipeline(null, 3)).toBeNull();
  });
});
