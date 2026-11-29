/**
 * The shared tree variants of the grove (docs/ART_DIRECTION.md § 4) and the per-tree placement derived from the
 * layout: 8 seeded grove variants for Z1–Z5 and 4 Elder variants for Z6 (silver canopy, wider trunk, drawn at
 * 2.5–3× scale), each with a near and a mid LOD geometry that share their proportions.
 *
 * The catalog also answers "where and how big is tree `id`" for aiming, collisions and the representative olives,
 * so every system agrees on the same tree.
 */
import type { BufferGeometry } from 'three';
import { buildOliveTree, type OliveTreeAsset } from '../assets/tree.ts';
import { deriveSeed } from '../core/rng.ts';
import {
  ELDER_VARIANTS,
  GROVE_VARIANTS,
  treeTraits,
  treeX,
  treeZ,
  zoneOfTree,
  type GroveLayout,
  type TreeTraits,
} from '../world/layout.ts';
import type { TreeBounds } from '../world/spatial.ts';

/** Total variants: the grove variants first, then the Elder ones. */
export const TREE_VARIANT_COUNT = GROVE_VARIANTS + ELDER_VARIANTS;

/** Extra silver in the Elder canopy. */
const ELDER_SILVER = 0.45;

/** Elder trunks are this much wider than a grove tree's of the same seed. */
const ELDER_TRUNK_WIDTH = 1.6;

/** One variant: its two LOD geometries and its size at scale 1. */
export interface TreeVariant {
  readonly near: BufferGeometry;
  readonly mid: BufferGeometry;
  readonly height: number;
  readonly canopyRadius: number;
  readonly canopyBottom: number;
  readonly trunkRadius: number;
}

/** Where a tree stands and how it is drawn. */
export interface TreePlacement {
  readonly id: number;
  readonly zone: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly angle: number;
  readonly scale: number;
  /** Index into {@link TreeCatalog.variants}. */
  readonly variant: number;
}

/** The variants plus placement helpers. */
export interface TreeCatalog {
  readonly variants: readonly TreeVariant[];
  /** The widest canopy of any tree (Elder trees at their largest scale). */
  readonly maxCanopyRadius: number;
  /** Placement of a grid tree (ids ≥ 1; zone 0 is drawn by the base). */
  readonly placementOf: (id: number) => TreePlacement;
  /** The aiming shape of a grid tree. */
  readonly boundsOf: (id: number) => TreeBounds;
  /** Trunk radius of a grid tree (cheap: no ground height), for its collision circle. */
  readonly trunkRadiusOf: (id: number) => number;
  readonly dispose: () => void;
}

/** Variant index of a tree from its traits. */
export function variantIndex(traits: Pick<TreeTraits, 'elder' | 'variant'>): number {
  return traits.elder ? GROVE_VARIANTS + traits.variant : traits.variant;
}

/** Builds the variants for a world seed. */
export function createTreeCatalog(layout: GroveLayout, heightAt: (x: number, z: number) => number): TreeCatalog {
  const seed = layout.seed;
  const build = (index: number): TreeVariant => {
    const elder = index >= GROVE_VARIANTS;
    const variantSeed = deriveSeed(seed, elder ? `elder-variant-${index - GROVE_VARIANTS}` : `grove-variant-${index}`);
    const options = elder ? { silver: ELDER_SILVER, trunkWidth: ELDER_TRUNK_WIDTH } : {};
    const near: OliveTreeAsset = buildOliveTree(variantSeed, options);
    const mid = buildOliveTree(variantSeed, { ...options, lod: 'mid' });
    return {
      near: near.geometry,
      mid: mid.geometry,
      height: near.height,
      canopyRadius: near.canopyRadius,
      canopyBottom: near.canopyBottom,
      trunkRadius: near.trunkRadius,
    };
  };
  const variants = Array.from({ length: TREE_VARIANT_COUNT }, (_, i) => build(i));
  const maxCanopyRadius = Math.max(...variants.map((v, i) => v.canopyRadius * (i >= GROVE_VARIANTS ? 3 : 1.15)));
  const traits: TreeTraits = { elder: false, variant: 0, angle: 0, scale: 1 };

  const placementOf = (id: number): TreePlacement => {
    const zone = zoneOfTree(layout, id);
    treeTraits(seed, id, zone, traits);
    const x = treeX(layout, id);
    const z = treeZ(layout, id);
    return {
      id,
      zone,
      x,
      y: heightAt(x, z),
      z,
      angle: traits.angle,
      scale: traits.scale,
      variant: variantIndex(traits),
    };
  };

  const boundsOf = (id: number): TreeBounds => {
    const p = placementOf(id);
    const v = variants[p.variant] ?? variants[0];
    const s = p.scale;
    return {
      id,
      x: p.x,
      z: p.z,
      baseY: p.y,
      height: (v?.height ?? 4) * s,
      canopyRadius: (v?.canopyRadius ?? 2) * s,
      canopyBottom: (v?.canopyBottom ?? 1.5) * s,
      trunkRadius: (v?.trunkRadius ?? 0.3) * s,
    };
  };

  const trunkRadiusOf = (id: number): number => {
    treeTraits(seed, id, zoneOfTree(layout, id), traits);
    return (variants[variantIndex(traits)]?.trunkRadius ?? 0.3) * traits.scale;
  };

  return {
    variants,
    maxCanopyRadius,
    placementOf,
    boundsOf,
    trunkRadiusOf,
    dispose: () => {
      for (const v of variants) {
        v.near.dispose();
        v.mid.dispose();
      }
    },
  };
}
