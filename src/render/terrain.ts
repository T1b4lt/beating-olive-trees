/**
 * Terrain, first version (docs/ART_DIRECTION.md § 4 "Ground"): a single chunk of low-poly ground around the base.
 * The base clearing and the Zone 1 ring are perfectly flat; beyond them gentle seeded hills rise, and the ground
 * is vertex-coloured in patches of reddish soil and dry grass.
 *
 * {@link terrainHeight} is a pure function and the single source of truth for the ground height: the mesh samples
 * it at its vertices, and the first-person controller samples it directly. Between vertices the two differ by a few
 * centimetres on the hills (the mesh is linear), and not at all on the flat base.
 */
import { BufferAttribute, BufferGeometry, Color, Mesh, type Material } from 'three';
import { BASE_CLEARING_RADIUS_M } from '../config/constants.ts';
import { fbm2, smoothstep } from '../core/noise.ts';
import { deriveSeed, hash2, hashToUnit } from '../core/rng.ts';
import { mix, paintFaces } from '../assets/geometry.ts';
import { PALETTE } from '../assets/palette.ts';

/** Side of the single terrain chunk, in metres (centred on the base). */
export const TERRAIN_SIZE_M = 700;

/** Grid cells per side (5 m cells). */
export const TERRAIN_SEGMENTS = 140;

/** Radius of the perfectly flat area: the base clearing plus the Zone 1 ring and a margin. */
export const FLAT_RADIUS_M = 42;

/** Distance over which the hills fade in beyond the flat area. */
const HILL_FADE_M = 90;

/** Ground height in metres at world (`x`, `z`) for a world `seed`. Pure and deterministic. */
export function terrainHeight(x: number, z: number, seed: number): number {
  const r = Math.hypot(x, z);
  if (r <= FLAT_RADIUS_M) return 0;
  const s = deriveSeed(seed, 'terrain');
  const hills = 9 * (fbm2(x / 170, z / 170, s, 3) + 0.3) + 2.5 * fbm2(x / 55, z / 55, s + 77, 2);
  // A slow rise towards the horizon makes the base sit in a shallow bowl of hills.
  const bowl = 0.00006 * (r - FLAT_RADIUS_M) ** 2;
  return Math.max(0, hills + bowl) * smoothstep(FLAT_RADIUS_M, FLAT_RADIUS_M + HILL_FADE_M, r);
}

/** Returns a `heightAt(x, z)` function bound to a world seed. */
export function createHeightField(seed: number): (x: number, z: number) => number {
  return (x, z) => terrainHeight(x, z, seed);
}

/** Ground colour for one face, from its centre, normal and a per-face random value. */
function groundColor(x: number, z: number, normalY: number, seed: number, random: number, out: Color): Color {
  const r = Math.hypot(x, z);
  const jitter = 0.94 + random * 0.1;
  if (r < BASE_CLEARING_RADIUS_M - 3) {
    // The courtyard: packed, sun-bleached earth.
    return out.copy(mix(PALETTE.soil, PALETTE.dryGrass, 0.35)).multiplyScalar(jitter * 1.04);
  }
  if (r < FLAT_RADIUS_M - 2) {
    // The Zone 1 orchard: tilled soil.
    return out.copy(mix(PALETTE.soil, PALETTE.dryGrass, 0.08 * random)).multiplyScalar(jitter);
  }
  // Patches of dry grass on soil; steeper faces show more bare soil.
  const patch = smoothstep(-0.1, 0.25, fbm2(x / 40, z / 40, deriveSeed(seed, 'grass'), 2));
  const grass = patch * smoothstep(0.85, 0.97, normalY);
  return out.copy(mix(PALETTE.soil, PALETTE.dryGrass, grass)).multiplyScalar(jitter);
}

/**
 * Builds the terrain geometry: a grid of `segments`² cells over `size` metres, two triangles per cell with
 * alternating diagonals, non-indexed so every face has its own colour. Pure (no DOM / WebGL).
 */
export function buildTerrainGeometry(seed: number, size = TERRAIN_SIZE_M, segments = TERRAIN_SEGMENTS): BufferGeometry {
  const cell = size / segments;
  const half = size / 2;
  const heights = new Float32Array((segments + 1) * (segments + 1));
  for (let j = 0; j <= segments; j++) {
    for (let i = 0; i <= segments; i++) {
      heights[j * (segments + 1) + i] = terrainHeight(-half + i * cell, -half + j * cell, seed);
    }
  }
  const positions = new Float32Array(segments * segments * 6 * 3);
  let o = 0;
  const put = (i: number, j: number): void => {
    positions[o++] = -half + i * cell;
    positions[o++] = heights[j * (segments + 1) + i] ?? 0;
    positions[o++] = -half + j * cell;
  };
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
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  const color = new Color();
  const colorSeed = deriveSeed(seed, 'ground-colour');
  paintFaces(geometry, (face, centroid, normal) =>
    groundColor(centroid.x, centroid.z, normal.y, seed, hashToUnit(hash2(face, 0, colorSeed)), color),
  );
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** The terrain mesh and its height function. */
export interface Terrain {
  readonly mesh: Mesh;
  readonly heightAt: (x: number, z: number) => number;
  /** The controller keeps the player within this radius (inside the chunk). */
  readonly boundsRadius: number;
  readonly dispose: () => void;
}

/** Creates the terrain mesh with the shared world material. The caller owns (and disposes) the material. */
export function createTerrain(seed: number, material: Material): Terrain {
  const geometry = buildTerrainGeometry(seed);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'terrain';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return {
    mesh,
    heightAt: createHeightField(seed),
    boundsRadius: TERRAIN_SIZE_M / 2 - 20,
    dispose: () => geometry.dispose(),
  };
}
