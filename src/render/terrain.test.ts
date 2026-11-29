import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from '../assets/geometry.ts';
import {
  buildTerrainTile,
  createHeightField,
  FLAT_RADIUS_M,
  selectTerrainTiles,
  terrainHeight,
  TERRAIN_MIN_TILE_M,
  TERRAIN_ROOT_M,
  tileKey,
} from './terrain.ts';

describe('terrainHeight', () => {
  it('is exactly flat across the base and the Zone 1 ring', () => {
    for (let a = 0; a < Math.PI * 2; a += 0.3) {
      for (const r of [0, 10, 30, 35, FLAT_RADIUS_M - 0.01]) {
        expect(terrainHeight(Math.cos(a) * r, Math.sin(a) * r, 1)).toBe(0);
      }
    }
  });

  it('rises into gentle hills further out, never below the base', () => {
    let max = 0;
    for (let x = -340; x <= 340; x += 10) {
      for (let z = -340; z <= 340; z += 10) {
        const h = terrainHeight(x, z, 1);
        expect(h).toBeGreaterThanOrEqual(0);
        max = Math.max(max, h);
      }
    }
    expect(max).toBeGreaterThan(5);
    expect(max).toBeLessThan(40);
  });

  it('is smooth (no cliffs) and deterministic per seed', () => {
    for (let x = 40; x < 300; x += 1.3) {
      const slope = Math.abs(terrainHeight(x + 0.5, x * 0.3, 2) - terrainHeight(x, x * 0.3, 2)) / 0.5;
      expect(slope).toBeLessThan(0.6);
    }
    expect(terrainHeight(150, -80, 9)).toBe(createHeightField(9)(150, -80));
    expect(terrainHeight(150, -80, 9)).not.toBe(terrainHeight(150, -80, 10));
  });
});

describe('terrainHeight far out', () => {
  it('stays within a believable range over the whole 9 km grove', () => {
    let max = 0;
    for (let x = -9_000; x <= 9_000; x += 250) {
      for (let z = -9_000; z <= 9_000; z += 250) {
        const h = terrainHeight(x, z, 3);
        expect(h).toBeGreaterThanOrEqual(0);
        max = Math.max(max, h);
      }
    }
    expect(max).toBeGreaterThan(15);
    expect(max).toBeLessThan(80);
  });
});

describe('buildTerrainTile', () => {
  const tile = { x0: 100, z0: -60, size: 40 };
  const geometry = buildTerrainTile(1, tile, 10);

  it('has two upward-facing triangles per cell plus skirts, and matches the height function', () => {
    expect(triangleCount(geometry)).toBe(200 + 4 * 10 * 2);
    expect(hasInvalidPositions(geometry)).toBe(false);
    const normals = geometry.getAttribute('normal');
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < 600; i++) expect(normals.getY(i)).toBeGreaterThan(0);
    for (let i = 0; i < 600; i += 7) {
      expect(positions.getY(i)).toBeCloseTo(terrainHeight(positions.getX(i), positions.getZ(i), 1), 4);
    }
  });

  it('winds every skirt face outward', () => {
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const cx = tile.x0 + tile.size / 2;
    const cz = tile.z0 + tile.size / 2;
    for (let i = 600; i < positions.count; i++) {
      const out = (positions.getX(i) - cx) * normals.getX(i) + (positions.getZ(i) - cz) * normals.getZ(i);
      expect(out).toBeGreaterThan(0);
    }
  });

  it('covers the requested square', () => {
    expect(geometry.boundingBox?.min.x).toBeCloseTo(100);
    expect(geometry.boundingBox?.max.z).toBeCloseTo(-20);
  });
});

describe('selectTerrainTiles', () => {
  /** Total area of the tiles. */
  const area = (tiles: readonly { size: number }[]): number => tiles.reduce((sum, t) => sum + t.size * t.size, 0);

  it('uses the finest tiles under the camera and coarser ones far away, without overlaps', () => {
    const tiles = selectTerrainTiles(10, 20, 2, 3_000);
    const under = tiles.find((t) => t.x0 <= 10 && t.x0 + t.size > 10 && t.z0 <= 20 && t.z0 + t.size > 20);
    expect(under?.size).toBe(TERRAIN_MIN_TILE_M);
    expect(Math.max(...tiles.map((t) => t.size))).toBeGreaterThan(1_000);
    expect(new Set(tiles.map(tileKey)).size).toBe(tiles.length);
    // Leaves of a quadtree never overlap: their area never exceeds the root's.
    expect(area(tiles)).toBeLessThanOrEqual(TERRAIN_ROOT_M ** 2);
    expect(tiles.length).toBeLessThan(150);
  });

  it('covers the whole range around the camera', () => {
    const tiles = selectTerrainTiles(-4_000, 2_500, 1.7, 2_000);
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      for (const r of [0, 300, 1_000, 1_900]) {
        const x = -4_000 + Math.cos(a) * r;
        const z = 2_500 + Math.sin(a) * r;
        expect(tiles.some((t) => t.x0 <= x && t.x0 + t.size > x && t.z0 <= z && t.z0 + t.size > z)).toBe(true);
      }
    }
  });

  it('needs fewer, coarser tiles from high above', () => {
    const ground = selectTerrainTiles(0, 0, 2, 3_000);
    const high = selectTerrainTiles(0, 0, 400, 3_000);
    expect(Math.min(...high.map((t) => t.size))).toBeGreaterThan(TERRAIN_MIN_TILE_M);
    expect(high.length).toBeLessThan(ground.length);
  });
});
