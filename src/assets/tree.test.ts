import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from './geometry.ts';
import { buildOliveTree, type TreeLod } from './tree.ts';

/**
 * Counts the lower-trunk bark faces (centroid below 0.8 m, painted redder than green) whose normal points away from
 * or towards the trunk's centre line, estimated as the mean of those faces' centroids. Inward faces are culled from
 * outside, which makes the trunk look hollow.
 */
function trunkFaceDirections(seed: number, lod: TreeLod): { outward: number; inward: number } {
  const geometry = buildOliveTree(seed, { lod }).geometry;
  const p = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  const faces: { cx: number; cz: number; nx: number; nz: number }[] = [];
  for (let i = 0; i < p.count; i += 3) {
    if (color.getY(i) > color.getX(i)) continue;
    if ((p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3 > 0.8) continue;
    const ux = p.getX(i + 1) - p.getX(i);
    const uy = p.getY(i + 1) - p.getY(i);
    const uz = p.getZ(i + 1) - p.getZ(i);
    const vx = p.getX(i + 2) - p.getX(i);
    const vy = p.getY(i + 2) - p.getY(i);
    const vz = p.getZ(i + 2) - p.getZ(i);
    faces.push({
      cx: (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3,
      cz: (p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)) / 3,
      nx: uy * vz - uz * vy,
      nz: ux * vy - uy * vx,
    });
  }
  const mx = faces.reduce((sum, f) => sum + f.cx, 0) / faces.length;
  const mz = faces.reduce((sum, f) => sum + f.cz, 0) / faces.length;
  let outward = 0;
  let inward = 0;
  for (const f of faces) {
    if (f.nx * (f.cx - mx) + f.nz * (f.cz - mz) > 0) outward++;
    else inward++;
  }
  return { outward, inward };
}

describe('buildOliveTree trunk', () => {
  it('faces outwards in both LODs, so it reads as a solid body', () => {
    for (const lod of ['near', 'mid'] as const) {
      for (const seed of SEEDS.slice(0, 10)) {
        const { outward, inward } = trunkFaceDirections(seed, lod);
        expect(outward).toBeGreaterThan(0);
        expect(inward).toBe(0);
      }
    }
  });
});

const SEEDS = Array.from({ length: 40 }, (_, i) => 1000 + i * 37);

describe('buildOliveTree (near)', () => {
  it('stays within 300–600 triangles for many seeds', () => {
    for (const seed of SEEDS) {
      const tris = triangleCount(buildOliveTree(seed).geometry);
      expect(tris).toBeGreaterThanOrEqual(300);
      expect(tris).toBeLessThanOrEqual(600);
    }
  });

  it('has no NaN positions, a colour per vertex and a plausible size', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const tree = buildOliveTree(seed);
      expect(hasInvalidPositions(tree.geometry)).toBe(false);
      expect(tree.geometry.getAttribute('color').count).toBe(tree.geometry.getAttribute('position').count);
      expect(tree.height).toBeGreaterThan(2.5);
      expect(tree.height).toBeLessThan(6);
      expect(tree.trunkRadius).toBeGreaterThan(0.15);
    }
  });

  it('is deterministic per seed and varies between seeds', () => {
    const a = buildOliveTree(7).geometry.getAttribute('position').array;
    const b = buildOliveTree(7).geometry.getAttribute('position').array;
    const c = buildOliveTree(8).geometry.getAttribute('position').array;
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
  });

  it('scales', () => {
    expect(buildOliveTree(7, { scale: 2 }).height).toBeCloseTo(buildOliveTree(7).height * 2, 0);
    expect(buildOliveTree(7, { scale: 2 }).canopyBottom).toBeCloseTo(buildOliveTree(7).canopyBottom * 2, 0);
  });

  it('reports where the canopy starts: above head height on the trunk, below the top', () => {
    for (const seed of SEEDS.slice(0, 10)) {
      const tree = buildOliveTree(seed);
      expect(tree.canopyBottom).toBeGreaterThan(0.5);
      expect(tree.canopyBottom).toBeLessThan(tree.height - 1);
    }
    expect(buildOliveTree(3, { lod: 'mid' }).canopyBottom).toBeGreaterThan(0.5);
  });
});

describe('buildOliveTree (mid)', () => {
  it('is 48 triangles (a four-sided trunk and two blobs)', () => {
    for (const seed of SEEDS) expect(triangleCount(buildOliveTree(seed, { lod: 'mid' }).geometry)).toBe(48);
  });

  it('can widen the trunk without changing the proportions (Elder trees)', () => {
    const plain = buildOliveTree(3);
    const elder = buildOliveTree(3, { trunkWidth: 1.6 });
    expect(elder.trunkRadius).toBeCloseTo(plain.trunkRadius * 1.6);
    expect(elder.canopyRadius).toBe(plain.canopyRadius);
  });

  it('has no NaN positions and is deterministic', () => {
    const a = buildOliveTree(3, { lod: 'mid' }).geometry;
    expect(hasInvalidPositions(a)).toBe(false);
    expect(Array.from(a.getAttribute('position').array)).toEqual(
      Array.from(buildOliveTree(3, { lod: 'mid' }).geometry.getAttribute('position').array),
    );
  });
});
