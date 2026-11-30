/**
 * Terrain (docs/ART_DIRECTION.md § 4 "Ground", docs/ARCHITECTURE.md § 5.4): chunked low-poly ground over the whole
 * grove and beyond, with the canopy progress map drawn on it.
 *
 * - {@link terrainHeight} is a pure function and the single source of truth for the ground height: the tiles sample
 *   it at their vertices, and the controller, the trees and the walls sample it directly. The base clearing and the
 *   Zone 1 ring are perfectly flat; beyond them gentle seeded hills rise, with broad valleys further out.
 * - The ground is a quadtree of square tiles, each a 32 × 32 grid: 128 m tiles (4 m cells) near the camera, up to
 *   4 km tiles far away ({@link selectTerrainTiles}, pure and tested). Tiles have skirts that hide the cracks
 *   between levels, and are built within a per-frame time budget. An old tile is removed as soon as the new tiles
 *   over its area exist ({@link removableTiles}), so there is never a hole and stale tiles do not pile up.
 * - The terrain material samples the canopy progress map (`canopy-map.ts`) and paints faux canopy blobs on the
 *   ground beyond the full mid-LOD trees, coloured loaded or harvested. Fog hides the transitions.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  RGFormat,
  UnsignedByteType,
  Vector2,
  Vector3,
  Vector4,
  type PerspectiveCamera,
} from 'three';
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { fbm2, smoothstep } from '../core/noise.ts';
import { deriveSeed, hash2, hashToUnit } from '../core/rng.ts';
import { mix } from '../assets/geometry.ts';
import { PALETTE } from '../assets/palette.ts';
import type { CanopyMap } from './canopy-map.ts';
import { uploadPlan } from './canopy-map.ts';

/** Radius of the perfectly flat area: the base clearing plus the Zone 1 ring and a margin. */
export const FLAT_RADIUS_M = 42;

/** Distance over which the hills fade in beyond the flat area. */
const HILL_FADE_M = 90;

/** Height of the shallow bowl of hills around the base, reached a few hundred metres out. */
const BOWL_HEIGHT_M = 14;

/**
 * Side of the quadtree root: it covers the whole grove (about ±9 km) with a wide margin, wide enough that the ending's
 * aerial view (docs/GAME_DESIGN.md § 10) loses the land's edge in the haze before it reaches it.
 */
export const TERRAIN_ROOT_M = 65_536;

/** Smallest tile (4 m cells). */
export const TERRAIN_MIN_TILE_M = 128;

/** Grid cells per tile side. */
export const TERRAIN_TILE_SEGMENTS = 32;

/** A tile splits while the camera is closer than its size times this factor. */
export const TERRAIN_SPLIT_FACTOR = 0.8;

/** The last world seed and its derived terrain seeds (deriving them is a string hash: not per sample). */
let seedMemo = { seed: NaN, terrain: 0, grass: 0 };

/** The derived seeds of a world seed, memoised for the last seed used. */
function terrainSeeds(seed: number): { terrain: number; grass: number } {
  if (seedMemo.seed !== seed) {
    seedMemo = { seed, terrain: deriveSeed(seed, 'terrain'), grass: deriveSeed(seed, 'grass') };
  }
  return seedMemo;
}

/** Ground height in metres at world (`x`, `z`) for a world `seed`. Pure and deterministic. */
export function terrainHeight(x: number, z: number, seed: number): number {
  const r = Math.hypot(x, z);
  if (r <= FLAT_RADIUS_M) return 0;
  const s = terrainSeeds(seed).terrain;
  const hills = 9 * (fbm2(x / 170, z / 170, s, 3) + 0.3) + 2.5 * fbm2(x / 55, z / 55, s + 77, 2);
  // The base sits in a shallow bowl of hills that levels out a few hundred metres away.
  const out = (r - FLAT_RADIUS_M) / 450;
  const bowl = BOWL_HEIGHT_M * (1 - Math.exp(-out * out));
  // Broad valleys and ridges further out (the Valley Terraces and beyond).
  const broad = 22 * fbm2(x / 1_100, z / 1_100, s + 151, 3) * smoothstep(400, 1_800, r);
  return Math.max(0, hills + bowl + broad) * smoothstep(FLAT_RADIUS_M, FLAT_RADIUS_M + HILL_FADE_M, r);
}

/** Returns a `heightAt(x, z)` function bound to a world seed. */
export function createHeightField(seed: number): (x: number, z: number) => number {
  return (x, z) => terrainHeight(x, z, seed);
}

/** A square terrain tile: its corner with the lowest coordinates, and its side. */
export interface TerrainTile {
  readonly x0: number;
  readonly z0: number;
  readonly size: number;
}

/** The key of a tile in the tile cache. */
export function tileKey(tile: TerrainTile): string {
  return `${tile.x0},${tile.z0},${tile.size}`;
}

/**
 * The quadtree leaves to draw for a camera at (`x`, `z`), `height` metres above the ground, out to `range` metres.
 * A tile splits into four while the camera is within `size × TERRAIN_SPLIT_FACTOR` of it (in 3D). Pure.
 */
export function selectTerrainTiles(x: number, z: number, height: number, range: number): TerrainTile[] {
  const tiles: TerrainTile[] = [];
  const visit = (x0: number, z0: number, size: number): void => {
    const dx = Math.max(x0 - x, 0, x - (x0 + size));
    const dz = Math.max(z0 - z, 0, z - (z0 + size));
    const flat = Math.hypot(dx, dz);
    if (flat > range) return;
    const d = Math.hypot(flat, Math.max(0, height));
    if (size > TERRAIN_MIN_TILE_M && d < size * TERRAIN_SPLIT_FACTOR) {
      const half = size / 2;
      visit(x0, z0, half);
      visit(x0 + half, z0, half);
      visit(x0, z0 + half, half);
      visit(x0 + half, z0 + half, half);
      return;
    }
    tiles.push({ x0, z0, size });
  };
  visit(-TERRAIN_ROOT_M / 2, -TERRAIN_ROOT_M / 2, TERRAIN_ROOT_M);
  return tiles;
}

/** Whether two tiles share some area (touching edges do not count). Pure. */
export function tilesOverlap(a: TerrainTile, b: TerrainTile): boolean {
  return a.x0 < b.x0 + b.size && b.x0 < a.x0 + a.size && a.z0 < b.z0 + b.size && b.z0 < a.z0 + a.size;
}

/**
 * The tiles in the scene that can be removed now: the ones no longer wanted whose whole area is covered by wanted
 * tiles that are already built (`built` holds the {@link tileKey}s in the scene). A stale tile over a wanted tile
 * still in the build queue stays, so the ground never shows a hole; every other stale tile goes at once, so they do
 * not pile up (z-fighting, memory, draw calls) while the camera moves faster than tiles are built. Pure.
 */
export function removableTiles(
  present: Iterable<TerrainTile>,
  wanted: readonly TerrainTile[],
  built: ReadonlySet<string>,
): TerrainTile[] {
  const wantedKeys = new Set(wanted.map(tileKey));
  const missing = wanted.filter((t) => !built.has(tileKey(t)));
  const removable: TerrainTile[] = [];
  for (const tile of present) {
    if (wantedKeys.has(tileKey(tile))) continue;
    if (missing.some((m) => tilesOverlap(m, tile))) continue;
    removable.push(tile);
  }
  return removable;
}

/**
 * Stale tiles allowed, as a share of the wanted tiles, before the build queue puts first the tile that frees the
 * most of them ({@link nextTileToBuild}). Below it the queue is nearest first.
 */
export const STALE_TILE_SOFT_CAP = 0.25;

/**
 * Which queued tile to build next: the first (nearest), unless the stale tiles exceed the soft cap
 * ({@link STALE_TILE_SOFT_CAP} of `wantedCount`, at least 8). Then it is the queued tile overlapping the most stale
 * tiles, since building it lets {@link removableTiles} drop them. Returns −1 for an empty queue. Pure.
 */
export function nextTileToBuild(
  queue: readonly TerrainTile[],
  stale: readonly TerrainTile[],
  wantedCount: number,
): number {
  if (queue.length === 0) return -1;
  if (stale.length <= Math.max(8, wantedCount * STALE_TILE_SOFT_CAP)) return 0;
  let best = 0;
  let bestFreed = -1;
  queue.forEach((tile, i) => {
    let freed = 0;
    for (const old of stale) if (tilesOverlap(tile, old)) freed++;
    if (freed > bestFreed) {
      best = i;
      bestFreed = freed;
    }
  });
  return best;
}

/** Linear-space ground colours, resolved once. */
const SOIL = new Color(PALETTE.soil);
const DRY_GRASS = new Color(PALETTE.dryGrass);
const COURTYARD = mix(PALETTE.soil, PALETTE.dryGrass, 0.35);

/** Ground colour for one face, from its centre, normal and a per-face random value. Writes into `out`. */
function groundColor(x: number, z: number, normalY: number, seed: number, random: number, out: Color): Color {
  const r = Math.hypot(x, z);
  const jitter = 0.94 + random * 0.1;
  if (r < BASE_CLEARING_RADIUS_M - 3) {
    // The courtyard: packed, sun-bleached earth.
    return out.copy(COURTYARD).multiplyScalar(jitter * 1.04);
  }
  if (r < FLAT_RADIUS_M - 2) {
    // The Zone 1 orchard: tilled soil.
    return out.lerpColors(SOIL, DRY_GRASS, 0.08 * random).multiplyScalar(jitter);
  }
  // Patches of dry grass on soil; steeper faces (and the tile skirts) show more bare soil.
  const patch = smoothstep(-0.1, 0.25, fbm2(x / 40, z / 40, terrainSeeds(seed).grass, 2));
  const grass = patch * smoothstep(0.85, 0.97, normalY);
  return out.lerpColors(SOIL, DRY_GRASS, grass).multiplyScalar(jitter);
}

/**
 * Builds one tile: a grid of `segments`² cells, two triangles per cell with alternating diagonals, non-indexed so
 * every face has its own colour, plus a skirt hanging below each edge (it hides cracks against coarser or finer
 * neighbours). Pure (no DOM / WebGL).
 */
export function buildTerrainTile(seed: number, tile: TerrainTile, segments = TERRAIN_TILE_SEGMENTS): BufferGeometry {
  const { x0, z0, size } = tile;
  const cell = size / segments;
  const n = segments + 1;
  const heights = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) heights[j * n + i] = terrainHeight(x0 + i * cell, z0 + j * cell, seed);
  }
  const skirt = cell * 0.5 + 2;
  const positions = new Float32Array((segments * segments * 6 + segments * 4 * 6) * 3);
  let o = 0;
  const putXYZ = (x: number, y: number, z: number): void => {
    positions[o++] = x;
    positions[o++] = y;
    positions[o++] = z;
  };
  const put = (i: number, j: number): void => putXYZ(x0 + i * cell, heights[j * n + i] ?? 0, z0 + j * cell);
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      // Counter-clockwise seen from above (+Y), so the faces point up.
      if ((i + j) % 2 === 0) {
        put(i, j);
        put(i, j + 1);
        put(i + 1, j + 1);
        put(i, j);
        put(i + 1, j + 1);
        put(i + 1, j);
      } else {
        put(i, j);
        put(i, j + 1);
        put(i + 1, j);
        put(i + 1, j);
        put(i, j + 1);
        put(i + 1, j + 1);
      }
    }
  }
  // Skirts: one quad per edge cell, wound to face outward.
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const quad = (i1: number, j1: number, i2: number, j2: number, outX: number, outZ: number): void => {
    const p1 = { x: x0 + i1 * cell, y: heights[j1 * n + i1] ?? 0, z: z0 + j1 * cell };
    const p2 = { x: x0 + i2 * cell, y: heights[j2 * n + i2] ?? 0, z: z0 + j2 * cell };
    a.set(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z);
    b.set(0, -skirt, 0);
    c.crossVectors(a, b);
    const flip = c.x * outX + c.z * outZ < 0;
    const tri = (p: typeof p1, q: typeof p1, r: typeof p1): void => {
      if (flip) {
        putXYZ(p.x, p.y, p.z);
        putXYZ(r.x, r.y, r.z);
        putXYZ(q.x, q.y, q.z);
      } else {
        putXYZ(p.x, p.y, p.z);
        putXYZ(q.x, q.y, q.z);
        putXYZ(r.x, r.y, r.z);
      }
    };
    const d1 = { ...p1, y: p1.y - skirt };
    const d2 = { ...p2, y: p2.y - skirt };
    tri(p1, p2, d1);
    tri(p2, d2, d1);
  };
  for (let k = 0; k < segments; k++) {
    quad(k, 0, k + 1, 0, 0, -1);
    quad(k, segments, k + 1, segments, 0, 1);
    quad(0, k, 0, k + 1, -1, 0);
    quad(segments, k, segments, k + 1, 1, 0);
  }
  // Flat normals and one colour per face, in a single pass (no per-face allocations).
  const normals = new Float32Array(positions.length);
  const colors = new Float32Array(positions.length);
  const color = new Color();
  const faceSeed = hash2(Math.round(x0), Math.round(z0), deriveSeed(seed, 'ground-colour'));
  for (let f = 0, p = 0; p < positions.length; f++, p += 9) {
    const ax = positions[p] ?? 0;
    const ay = positions[p + 1] ?? 0;
    const az = positions[p + 2] ?? 0;
    const e1x = (positions[p + 3] ?? 0) - ax;
    const e1y = (positions[p + 4] ?? 0) - ay;
    const e1z = (positions[p + 5] ?? 0) - az;
    const e2x = (positions[p + 6] ?? 0) - ax;
    const e2y = (positions[p + 7] ?? 0) - ay;
    const e2z = (positions[p + 8] ?? 0) - az;
    let nx = e1y * e2z - e1z * e2y;
    let ny = e1z * e2x - e1x * e2z;
    let nz = e1x * e2y - e1y * e2x;
    const length = Math.hypot(nx, ny, nz) || 1;
    nx /= length;
    ny /= length;
    nz /= length;
    const cx = (ax + (positions[p + 3] ?? 0) + (positions[p + 6] ?? 0)) / 3;
    const cz = (az + (positions[p + 5] ?? 0) + (positions[p + 8] ?? 0)) / 3;
    groundColor(cx, cz, ny, seed, hashToUnit(hash2(f, size, faceSeed)), color);
    for (let v = 0; v < 3; v++) {
      normals[p + v * 3] = nx;
      normals[p + v * 3 + 1] = ny;
      normals[p + v * 3 + 2] = nz;
      colors[p + v * 3] = color.r;
      colors[p + v * 3 + 1] = color.g;
      colors[p + v * 3 + 2] = color.b;
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Where the faux canopy starts and is fully drawn, in metres from the camera (3D, so it also shows from the air),
 * under the thinned mid trees.
 */
export const CANOPY_FADE_M = { start: 320, end: 520 } as const;

/** Options for {@link createTerrain}. */
export interface TerrainOptions {
  readonly seed: number;
  /** The canopy progress map to draw. */
  readonly canopy: CanopyMap;
  /** Radius beyond which the faux canopy uses the Elder Grove's wider spacing. */
  readonly elderRadius: number;
  /** The player is kept within this radius. */
  readonly boundsRadius: number;
}

/** The terrain, its height function and its canopy texture. */
export interface Terrain {
  readonly group: Group;
  readonly material: MeshStandardMaterial;
  readonly heightAt: (x: number, z: number) => number;
  /** The controller keeps the player within this radius. */
  readonly boundsRadius: number;
  /** Streams tiles for the camera within `budgetMs`, out to `range` metres. Call every frame. */
  readonly update: (camera: PerspectiveCamera, range: number, budgetMs?: number) => void;
  /** Builds every tile the camera needs right now, whatever the cost (startup, teleport). */
  readonly prime: (camera: PerspectiveCamera, range: number) => void;
  /** Uploads the canopy texels changed since the last call. */
  readonly uploadCanopy: () => void;
  /** Number of tiles in the scene. */
  readonly tileCount: () => number;
  readonly dispose: () => void;
}

/** Camera movement before the tile selection is recomputed. */
const RESELECT_MOVE_M = 12;

/** Creates the terrain. Add `group` to the scene. */
export function createTerrain(options: TerrainOptions): Terrain {
  const { seed, canopy } = options;
  const heightAt = createHeightField(seed);
  const group = new Group();
  group.name = 'terrain';

  const texture = new DataTexture(canopy.data, canopy.size, canopy.size, RGFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  // The first upload sends the whole map, so what is already marked dirty needs no partial upload.
  canopy.takeDirty();

  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95, metalness: 0 });
  const span = canopy.size * canopy.texel;
  const uniforms = {
    canopyMap: { value: texture },
    canopyRect: { value: new Vector4(canopy.origin, canopy.origin, 1 / span, 1 / span) },
    canopyCamera: { value: new Vector3() },
    canopyFade: { value: new Vector2(CANOPY_FADE_M.start, CANOPY_FADE_M.end) },
    canopyElderRadius: { value: options.elderRadius },
    canopyLoaded: { value: new Color(PALETTE.leaf).multiply(new Color(0.78, 0.7, 0.8)) },
    canopyHarvested: { value: new Color(PALETTE.leafSilver).multiplyScalar(0.9) },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCanopyWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\n  vCanopyWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CANOPY_FRAGMENT_HEADER}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${CANOPY_FRAGMENT_BODY}`);
  };
  material.customProgramCacheKey = () => 'terrain-canopy';

  const tiles = new Map<string, { readonly tile: TerrainTile; readonly mesh: Mesh }>();
  let wanted: TerrainTile[] = [];
  let wantedKeys = new Set<string>();
  let queue: TerrainTile[] = [];
  const selectedAt = new Vector3(Infinity, 0, Infinity);
  let selectedRange = 0;

  const addTile = (tile: TerrainTile): void => {
    const mesh = new Mesh(buildTerrainTile(seed, tile), material);
    mesh.name = `terrain-${tileKey(tile)}`;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    tiles.set(tileKey(tile), { tile, mesh });
    group.add(mesh);
  };

  /** Removes the stale tiles whose area the wanted tiles already cover ({@link removableTiles}). */
  const removeCovered = (): void => {
    const built = new Set(tiles.keys());
    const present = Array.from(tiles.values(), (t) => t.tile);
    for (const tile of removableTiles(present, wanted, built)) {
      const key = tileKey(tile);
      const entry = tiles.get(key);
      if (!entry) continue;
      entry.mesh.removeFromParent();
      entry.mesh.geometry.dispose();
      tiles.delete(key);
    }
  };

  const select = (camera: PerspectiveCamera, range: number): void => {
    const p = camera.position;
    selectedAt.copy(p);
    selectedRange = range;
    const height = p.y - heightAt(p.x, p.z);
    wanted = selectTerrainTiles(p.x, p.z, height, range);
    wantedKeys = new Set(wanted.map(tileKey));
    const centre = (t: TerrainTile): number => Math.hypot(t.x0 + t.size / 2 - p.x, t.z0 + t.size / 2 - p.z);
    queue = wanted.filter((t) => !tiles.has(tileKey(t))).sort((a, b) => centre(a) - centre(b));
  };

  const update = (camera: PerspectiveCamera, range: number, budgetMs = 1.5): void => {
    uniforms.canopyCamera.value.copy(camera.position);
    let changed = false;
    if (selectedAt.distanceTo(camera.position) > RESELECT_MOVE_M || Math.abs(range - selectedRange) > range * 0.1) {
      select(camera, range);
      changed = true;
    }
    const start = performance.now();
    // Nearest first; while stale tiles pile up (the camera outruns the builds), the tile that frees the most first.
    const stale: TerrainTile[] = [];
    for (const [key, { tile }] of tiles) if (!wantedKeys.has(key)) stale.push(tile);
    const first = nextTileToBuild(queue, stale, wanted.length);
    if (first > 0) queue.unshift(...queue.splice(first, 1));
    while (queue.length > 0 && performance.now() - start < budgetMs) {
      const tile = queue.shift();
      if (tile && !tiles.has(tileKey(tile))) {
        addTile(tile);
        changed = true;
      }
    }
    // An old tile goes as soon as the new tiles over it exist, so a level change never leaves a hole.
    if (changed) removeCovered();
  };

  const prime = (camera: PerspectiveCamera, range: number): void => {
    uniforms.canopyCamera.value.copy(camera.position);
    select(camera, range);
    for (const tile of queue) if (!tiles.has(tileKey(tile))) addTile(tile);
    queue = [];
    removeCovered();
  };

  const uploadCanopy = (): void => {
    const rects = canopy.takeDirty();
    if (rects.length === 0) return;
    const plan = uploadPlan(rects, canopy.size);
    if (plan === 'full') {
      texture.clearUpdateRanges(); // no update ranges: the whole map in one call
      texture.needsUpdate = true;
      return;
    }
    for (const rect of plan) {
      // three's partial upload counts four components per texel; ranges in those units map to whole texels.
      for (let j = rect.j0; j <= rect.j1; j++)
        texture.addUpdateRange((j * canopy.size + rect.i0) * 4, (rect.i1 - rect.i0 + 1) * 4);
    }
    texture.needsUpdate = true;
  };

  return {
    group,
    material,
    heightAt,
    boundsRadius: options.boundsRadius,
    update,
    prime,
    uploadCanopy,
    tileCount: () => tiles.size,
    dispose: () => {
      group.removeFromParent();
      for (const { mesh } of tiles.values()) mesh.geometry.dispose();
      tiles.clear();
      material.dispose();
      texture.dispose();
    },
  };
}

const CANOPY_FRAGMENT_HEADER = /* glsl */ `
uniform sampler2D canopyMap;
uniform vec4 canopyRect;
uniform vec3 canopyCamera;
uniform vec2 canopyFade;
uniform float canopyElderRadius;
uniform vec3 canopyLoaded;
uniform vec3 canopyHarvested;
varying vec3 vCanopyWorld;
float canopyHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
`;

/** Faux canopy blobs on a jittered grid at the tree spacing, faded in with distance and coloured by the map. */
const CANOPY_FRAGMENT_BODY = /* glsl */ `
{
  float canopyDistance = length( vCanopyWorld - canopyCamera );
  float canopyFadeIn = smoothstep( canopyFade.x, canopyFade.y, canopyDistance );
  if ( canopyFadeIn > 0.0 ) {
    vec2 canopyUv = ( vCanopyWorld.xz - canopyRect.xy ) * canopyRect.zw;
    vec2 canopyTexel = texture2D( canopyMap, canopyUv ).rg;
    float canopyCover = canopyTexel.g;
    if ( canopyCover > 0.004 ) {
      float canopyFraction = clamp( canopyTexel.r / canopyCover, 0.0, 1.0 );
      bool canopyElder = length( vCanopyWorld.xz ) > canopyElderRadius;
      float canopySpacing = canopyElder ? 10.0 : 7.0;
      float canopyRadius = canopyElder ? 0.56 : 0.36;
      vec2 canopyCell = vCanopyWorld.xz / canopySpacing;
      vec2 canopyId = floor( canopyCell );
      vec2 canopyJitter = vec2( canopyHash( canopyId ), canopyHash( canopyId + 17.0 ) ) * 0.3 - 0.15;
      float canopyBlob = 1.0 - smoothstep( canopyRadius - 0.06, canopyRadius + 0.04, length( fract( canopyCell ) - 0.5 - canopyJitter ) );
      // Far away the blobs are smaller than a pixel: blend towards their average cover instead of shimmering.
      float canopyAa = clamp( length( fwidth( canopyCell ) ) * 1.4 - 0.2, 0.0, 1.0 );
      canopyBlob = mix( canopyBlob, min( 1.0, 3.2 * canopyRadius * canopyRadius ), canopyAa );
      vec3 canopyColor = mix( canopyHarvested, canopyLoaded, canopyFraction ) * ( 0.85 + 0.3 * canopyHash( canopyId + 5.0 ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, canopyColor, canopyBlob * canopyCover * canopyFadeIn );
    }
  }
}
`;
