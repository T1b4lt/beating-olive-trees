import { describe, expect, it } from 'vitest';
import { MOVEMENT } from '../config/movement.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import {
  buildFarmTrailer,
  buildHandlebars,
  buildMule,
  buildOliveHeap,
  buildPickupCab,
  buildRoadTrainTrailer,
  buildShakerTractor,
  buildStraddleHarvester,
  buildTipperTruck,
  buildTractorTrailer,
  buildWheelbarrow,
  RIDE_MODELS,
  rideModelFor,
} from './vehicles.ts';

describe('ride rigs', () => {
  it('gives the bicycle, moped, quad and pickup to M3–M7, the control arms to the jetpack, nothing to walking', () => {
    expect(RIDE_MODELS).toHaveLength(MOVEMENT.length);
    expect([0, 1, 2, 3, 4, 5, 6, 7].map(rideModelFor)).toEqual([
      null,
      null,
      'bicycle',
      'moped',
      'quad',
      'pickup',
      'pickup',
      'jetpack',
    ]);
  });

  it.each(['bicycle', 'moped', 'quad', 'jetpack'] as const)(
    '%s handlebars are valid and in front of the camera',
    (model) => {
      const geometry = buildHandlebars(model, 2);
      expect(hasInvalidPositions(geometry)).toBe(false);
      expect(triangleCount(geometry)).toBeLessThan(800);
      expect(geometry.boundingBox?.max.z).toBeLessThan(0.3);
    },
  );

  it('builds the pickup cab', () => {
    const geometry = buildPickupCab(1);
    expect(hasInvalidPositions(geometry)).toBe(false);
    expect(triangleCount(geometry)).toBeLessThan(800);
  });
});

describe('carriers and machines', () => {
  it.each([
    ['wheelbarrow', buildWheelbarrow],
    ['mule', buildMule],
    ['tractor and trailer', buildTractorTrailer],
    ['tipper truck', buildTipperTruck],
    ['road train trailer', buildRoadTrainTrailer],
  ])('%s stands on the ground, fits its length and has a heap spot', (_name, build) => {
    const asset = build(3);
    expect(hasInvalidPositions(asset.geometry)).toBe(false);
    expect(triangleCount(asset.geometry)).toBeLessThan(2000);
    const box = asset.geometry.boundingBox;
    expect(box?.min.y).toBeGreaterThanOrEqual(-0.1);
    expect((box?.max.z ?? 0) - (box?.min.z ?? 0)).toBeLessThan(asset.length + 1.2);
    expect(asset.heap.width).toBeGreaterThan(0);
  });

  it.each([
    ['shaker tractor', buildShakerTractor],
    ['farm trailer', buildFarmTrailer],
    ['straddle harvester', buildStraddleHarvester],
  ])('%s is valid and within budget', (_name, build) => {
    const geometry = build(4);
    expect(hasInvalidPositions(geometry)).toBe(false);
    expect(triangleCount(geometry)).toBeLessThan(2000);
  });

  it('builds an olive heap sitting on its base', () => {
    const heap = buildOliveHeap(1, 2, 3);
    heap.computeBoundingBox();
    expect(heap.boundingBox?.min.y).toBeGreaterThan(-0.1);
    expect(heap.boundingBox?.max.z).toBeLessThan(1.3);
  });
});
