import { describe, expect, it } from 'vitest';
import { triangleCount } from '../assets/geometry.ts';
import { buildLayout, ELDER_VARIANTS, GROVE_VARIANTS, treeX, treeZ } from '../world/layout.ts';
import { createTreeCatalog, TREE_VARIANT_COUNT } from './tree-catalog.ts';

const layout = buildLayout({
  seed: 12,
  zones: [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
    { trees: 30, spacingM: 7 },
    { trees: 30, spacingM: 7 },
    { trees: 30, spacingM: 7 },
    { trees: 30, spacingM: 7 },
    { trees: 60, spacingM: 10 },
  ],
});
const catalog = createTreeCatalog(layout, () => 2);

describe('createTreeCatalog', () => {
  it('builds the grove and Elder variants with both LODs', () => {
    expect(catalog.variants).toHaveLength(TREE_VARIANT_COUNT);
    expect(TREE_VARIANT_COUNT).toBe(GROVE_VARIANTS + ELDER_VARIANTS);
    for (const v of catalog.variants) {
      expect(triangleCount(v.mid)).toBeLessThan(triangleCount(v.near));
      expect(v.height).toBeGreaterThan(2.5);
    }
    // Elder trunks are wider.
    const grove = catalog.variants[0]?.trunkRadius ?? 0;
    const elder = catalog.variants[GROVE_VARIANTS]?.trunkRadius ?? 0;
    expect(elder).toBeGreaterThan(grove * 1.2);
  });

  it('places trees on the layout and the ground, Elder trees at 2.5–3× scale', () => {
    const z1 = catalog.placementOf(5);
    expect(z1).toMatchObject({ id: 5, zone: 1, x: treeX(layout, 5), z: treeZ(layout, 5), y: 2 });
    expect(z1.variant).toBeLessThan(GROVE_VARIANTS);
    const elderId = layout.treeCount - 1;
    const elder = catalog.placementOf(elderId);
    expect(elder.zone).toBe(6);
    expect(elder.variant).toBeGreaterThanOrEqual(GROVE_VARIANTS);
    expect(elder.scale).toBeGreaterThanOrEqual(2.5);
    expect(elder.scale).toBeLessThanOrEqual(3);
  });

  it('gives aiming bounds and trunk radii scaled like the drawn tree', () => {
    const id = layout.treeCount - 1;
    const p = catalog.placementOf(id);
    const v = catalog.variants[p.variant];
    const bounds = catalog.boundsOf(id);
    expect(bounds.height).toBeCloseTo((v?.height ?? 0) * p.scale);
    expect(bounds.baseY).toBe(2);
    expect(catalog.trunkRadiusOf(id)).toBeCloseTo(bounds.trunkRadius);
    expect(catalog.maxCanopyRadius).toBeGreaterThanOrEqual(bounds.canopyRadius);
    catalog.dispose();
  });
});
