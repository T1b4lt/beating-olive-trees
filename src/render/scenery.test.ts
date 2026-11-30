import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { buildLayout, type LayoutZone } from '../world/layout.ts';
import { fieldWalls, terraceRadii } from '../world/scenery.ts';
import { createScenery } from './scenery.ts';

const ZONES: readonly LayoutZone[] = [
  { trees: 1, spacingM: null },
  { trees: 20, spacingM: 7 },
  { trees: 400, spacingM: 7 },
  { trees: 2_000, spacingM: 7 },
  { trees: 6_000, spacingM: 7 },
];

describe('createScenery', () => {
  it('draws the landmarks and field walls, and terraces only near the camera', () => {
    const layout = buildLayout({ seed: 3, zones: ZONES });
    const scenery = createScenery({
      layout,
      seed: 1,
      material: new MeshStandardMaterial(),
      heightAt: () => 0,
      fieldWalls: fieldWalls(layout),
    });
    expect(scenery.group.getObjectByName('scenery-static')).toBeDefined();
    scenery.update(5_000, 0);
    expect(scenery.terraceCount()).toBe(0);
    scenery.update(terraceRadii(layout)[1] ?? 0, 0);
    expect(scenery.terraceCount()).toBeGreaterThan(10);
    scenery.dispose();
  });
});
