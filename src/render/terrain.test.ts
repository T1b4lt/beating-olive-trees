import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from '../assets/geometry.ts';
import { buildTerrainGeometry, createHeightField, FLAT_RADIUS_M, terrainHeight, TERRAIN_SIZE_M } from './terrain.ts';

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

describe('buildTerrainGeometry', () => {
  const geometry = buildTerrainGeometry(1, 100, 10);

  it('has two upward-facing triangles per cell and matches the height function', () => {
    expect(triangleCount(geometry)).toBe(200);
    expect(hasInvalidPositions(geometry)).toBe(false);
    const normals = geometry.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) expect(normals.getY(i)).toBeGreaterThan(0);
    const positions = geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i += 7) {
      expect(positions.getY(i)).toBeCloseTo(terrainHeight(positions.getX(i), positions.getZ(i), 1), 4);
    }
  });

  it('covers the requested size', () => {
    expect(geometry.boundingBox?.min.x).toBeCloseTo(-50);
    expect(geometry.boundingBox?.max.z).toBeCloseTo(50);
    expect(TERRAIN_SIZE_M).toBeGreaterThan(600);
  });
});
