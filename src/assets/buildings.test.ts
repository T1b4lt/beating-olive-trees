import { describe, expect, it } from 'vitest';
import {
  buildBench,
  buildChapel,
  buildCortijo,
  buildHopper,
  buildLeaningVara,
  buildBottlingStand,
  buildOilMill,
  buildOliveExchange,
  buildPipelineInlet,
  buildPot,
  buildShop,
  buildSilo,
  buildSleepingDog,
  buildWasher,
  buildWeighbridge,
  buildWell,
  type BuildingAsset,
} from './buildings.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';

/** Every builder with its triangle budget. */
const BUILDERS: readonly [string, (seed: number) => BuildingAsset, number][] = [
  ['cortijo', buildCortijo, 2500],
  ['hopper', buildHopper, 600],
  ['shop', buildShop, 2000],
  ['silo', buildSilo, 1200],
  ['bench', buildBench, 200],
  ['well', buildWell, 400],
  ['sleeping dog', buildSleepingDog, 150],
  ['pot', buildPot, 300],
  ['leaning vara', buildLeaningVara, 40],
  ['washer', buildWasher, 300],
  ['weighbridge', buildWeighbridge, 400],
  ['oil mill', buildOilMill, 2500],
  ['bottling stand', buildBottlingStand, 2500],
  ['olive exchange', buildOliveExchange, 2500],
  ['pipeline inlet', buildPipelineInlet, 400],
  ['chapel', buildChapel, 2500],
];

describe.each(BUILDERS)('%s builder', (_name, build, budget) => {
  const asset = build(11);

  it('returns a valid, coloured geometry within the triangle budget', () => {
    expect(hasInvalidPositions(asset.geometry)).toBe(false);
    const tris = triangleCount(asset.geometry);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(budget);
    expect(asset.geometry.getAttribute('color').count).toBe(asset.geometry.getAttribute('position').count);
    expect(asset.geometry.getAttribute('normal')).toBeDefined();
    expect(asset.geometry.getAttribute('uv')).toBeUndefined();
  });

  it('stands on the ground and has colliders', () => {
    const box = asset.geometry.boundingBox;
    expect(box?.min.y).toBeGreaterThanOrEqual(-0.05);
    expect(asset.colliders.length).toBeGreaterThan(0);
  });

  it('is deterministic per seed', () => {
    expect(Array.from(build(11).geometry.getAttribute('position').array)).toEqual(
      Array.from(asset.geometry.getAttribute('position').array),
    );
  });
});

describe('buildShop', () => {
  it('returns a textured chalkboard plane', () => {
    const shop = buildShop(1);
    expect(shop.signGeometry.getAttribute('uv')).toBeDefined();
    expect(shop.signSize.width).toBeGreaterThan(shop.signSize.height);
  });
});
