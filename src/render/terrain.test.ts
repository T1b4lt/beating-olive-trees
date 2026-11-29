import { describe, expect, it } from 'vitest';
import { hasInvalidPositions, triangleCount } from '../assets/geometry.ts';
import {
  buildTerrainTile,
  createHeightField,
  FLAT_RADIUS_M,
  nextTileToBuild,
  removableTiles,
  selectTerrainTiles,
  terrainHeight,
  TERRAIN_MIN_TILE_M,
  TERRAIN_ROOT_M,
  tileKey,
  tilesOverlap,
  type TerrainTile,
} from './terrain.ts';

/** A point on the ground plane. */
interface Point {
  readonly x: number;
  readonly z: number;
}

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

describe('tilesOverlap', () => {
  it('needs shared area, not just a shared edge', () => {
    const a = { x0: 0, z0: 0, size: 128 };
    expect(tilesOverlap(a, { x0: 64, z0: 64, size: 128 })).toBe(true);
    expect(tilesOverlap(a, { x0: 32, z0: 32, size: 32 })).toBe(true);
    expect(tilesOverlap(a, { x0: -256, z0: -256, size: 512 })).toBe(true);
    expect(tilesOverlap(a, { x0: 128, z0: 0, size: 128 })).toBe(false);
    expect(tilesOverlap(a, { x0: 0, z0: -128, size: 128 })).toBe(false);
  });
});

describe('nextTileToBuild', () => {
  const near = { x0: 0, z0: 0, size: 128 };
  const coarse = { x0: -2_048, z0: -2_048, size: 1_024 };
  const fine = (k: number): TerrainTile => ({ x0: -2_048 + k * 128, z0: -2_048, size: 128 });

  it('builds nearest first while few tiles are stale', () => {
    expect(nextTileToBuild([], [], 10)).toBe(-1);
    expect(nextTileToBuild([near, coarse], [fine(0), fine(1)], 60)).toBe(0);
  });

  it('builds first the tile that frees the most stale tiles beyond the soft cap', () => {
    const stale = Array.from({ length: 30 }, (_, k) => fine(k % 8));
    expect(nextTileToBuild([near, coarse], stale, 60)).toBe(1);
  });
});

describe('removableTiles', () => {
  const parent = { x0: 0, z0: 0, size: 256 };
  const kids = [
    { x0: 0, z0: 0, size: 128 },
    { x0: 128, z0: 0, size: 128 },
    { x0: 0, z0: 128, size: 128 },
    { x0: 128, z0: 128, size: 128 },
  ];
  const keys = (tiles: readonly { x0: number; z0: number; size: number }[]): Set<string> => new Set(tiles.map(tileKey));

  it('keeps a split tile until all four children are built, then removes it', () => {
    const three = kids.slice(0, 3);
    expect(removableTiles([parent, ...three], kids, keys([parent, ...three]))).toEqual([]);
    expect(removableTiles([parent, ...kids], kids, keys([parent, ...kids]))).toEqual([parent]);
  });

  it('keeps the children of a merged tile until the parent is built, then removes them', () => {
    expect(removableTiles(kids, [parent], keys(kids))).toEqual([]);
    expect(removableTiles([...kids, parent], [parent], keys([...kids, parent]))).toEqual(kids);
  });

  it('removes a stale tile right away when nothing missing overlaps it, even while others are queued', () => {
    const far = { x0: 4096, z0: 4096, size: 128 };
    const queued = { x0: -512, z0: -512, size: 128 };
    const present = [far, parent];
    expect(removableTiles(present, [parent, queued], keys(present))).toEqual([far]);
  });

  /**
   * Streams tiles like `createTerrain` for a camera flying along +z at `speed` m/s, 60 m up, at 10 frames a second
   * with `perFrame` tiles built per frame (nearest first). Calls `check` around every removal.
   */
  const fly = (
    speed: number,
    perFrame: number,
    check: (frame: number, before: ReadonlySet<string>, after: ReadonlySet<string>, camera: Point) => void,
  ): number => {
    const range = 6_000;
    const present = new Map<string, TerrainTile>();
    const camera = { x: 0, z: -6_000 };
    let wanted = selectTerrainTiles(camera.x, camera.z, 60, range);
    for (const t of wanted) present.set(tileKey(t), t);
    let queue: TerrainTile[] = [];
    let selectedZ = camera.z;
    let most = 0;
    for (let frame = 0; frame < 400; frame++) {
      camera.z += speed / 10;
      camera.x = Math.sin(frame / 40) * 600;
      if (Math.abs(camera.z - selectedZ) > 12) {
        selectedZ = camera.z;
        wanted = selectTerrainTiles(camera.x, camera.z, 60, range);
        const centre = (t: TerrainTile): number =>
          Math.hypot(t.x0 + t.size / 2 - camera.x, t.z0 + t.size / 2 - camera.z);
        queue = wanted.filter((t) => !present.has(tileKey(t))).sort((a, b) => centre(a) - centre(b));
      }
      const wantedKeys = new Set(wanted.map(tileKey));
      const first = nextTileToBuild(
        queue,
        [...present.values()].filter((t) => !wantedKeys.has(tileKey(t))),
        wanted.length,
      );
      if (first > 0) queue.unshift(...queue.splice(first, 1));
      for (const t of queue.splice(0, perFrame)) present.set(tileKey(t), t);
      const before = new Set(present.keys());
      for (const t of removableTiles(present.values(), wanted, before)) present.delete(tileKey(t));
      check(frame, before, new Set(present.keys()), camera);
      most = Math.max(most, present.size);
    }
    return most;
  };

  /** Whether a point is on one of the tiles with these keys. */
  const covered = (keys: ReadonlySet<string>, x: number, z: number): boolean => {
    for (const key of keys) {
      const [x0 = 0, z0 = 0, size = 0] = key.split(',').map(Number);
      if (x >= x0 && x < x0 + size && z >= z0 && z < z0 + size) return true;
    }
    return false;
  };

  /** Points on a 125 m grid within 1 km of the camera. */
  const around = (camera: Point): Point[] => {
    const points: Point[] = [];
    for (let dx = -1_000; dx <= 1_000; dx += 125)
      for (let dz = -1_000; dz <= 1_000; dz += 125) points.push({ x: camera.x + dx + 0.5, z: camera.z + dz + 0.5 });
    return points;
  };

  it('never uncovers ground, and keeps the tile count bounded, while flying far faster than tiles are built', () => {
    // 300 m/s with 1 tile per frame. Removing stale tiles only once the queue was empty peaked near 490 tiles here,
    // and removing covered ones without the soft cap near 215.
    const most = fly(300, 1, (frame, before, after, camera) => {
      if (frame % 10 !== 0) return;
      for (const p of around(camera)) if (covered(before, p.x, p.z)) expect(covered(after, p.x, p.z)).toBe(true);
    });
    expect(most).toBeLessThan(150);
  });

  it('keeps the ground around the camera covered at a fast hover', () => {
    // 140 m/s with 3 tiles per frame (a slow 10 fps headless frame on the 1.5 ms budget).
    const most = fly(140, 3, (frame, _before, after, camera) => {
      if (frame % 10 !== 0) return;
      for (const p of around(camera)) expect(covered(after, p.x, p.z)).toBe(true);
    });
    expect(most).toBeLessThan(150);
  });
});
