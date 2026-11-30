/**
 * The grove's trees on screen (docs/ARCHITECTURE.md § 5.4): near and mid LOD `InstancedMesh`es per variant, fed by
 * chunk streaming around the camera within a per-frame time budget.
 *
 * - Every 64 m chunk of the layout within {@link MID_RADIUS_M} of the camera is built once into a cache entry: the
 *   instance matrices of all its trees, sorted by variant and then by a per-tree thinning key.
 * - Chunks within {@link NEAR_RADIUS_M} use the near LOD. Their trees are sorted one by one every time the camera
 *   moves or turns: trees within {@link CLOSE_RADIUS_M} go to the **close** meshes, which cast shadows (behind the
 *   camera too), and the others to the **near** meshes if they are in the view frustum. That is at most a few
 *   thousand matrices to copy.
 * - Chunks within {@link MID_RADIUS_M} use the **mid** LOD, thinned beyond {@link THIN_START_M} so the instance
 *   count stays within budget (the canopy map on the terrain fills the ground in between). Whole chunks in a widened
 *   frustum are copied, at most {@link MID_COMPACT_HZ} times a second. A chunk crossing the near/mid line keeps its
 *   old LOD until the mid meshes have been rebuilt ({@link drawsNear}), so it is never missing or drawn twice.
 * - The instance colour carries the tree's remaining fraction; the tree material turns harvested canopies
 *   silver-green and keeps loaded ones dark (docs/GAME_DESIGN.md § 7.1). Dirty chunks from the store rewrite only
 *   their own slice.
 */
import {
  Color,
  Frustum,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Quaternion,
  RGBADepthPacking,
  Sphere,
  Vector2,
  Vector3,
  Vector4,
  type BufferGeometry,
  type PerspectiveCamera,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { PALETTE } from '../assets/palette.ts';
import { treeThinningKey, type GroveLayout } from '../world/layout.ts';
import { TREE_VARIANT_COUNT, type TreeCatalog } from './tree-catalog.ts';
import { MAX_SHAKES, type TreeShakeUniforms } from './tree-shake.ts';

/** Trees nearer than this cast shadows (the sun's shadow frustum is 60 m across). */
export const CLOSE_RADIUS_M = 35;

/** Near LOD radius. */
export const NEAR_RADIUS_M = 150;

/** Mid LOD radius; beyond it only the canopy map on the terrain shows the grove. */
export const MID_RADIUS_M = 1_200;

/** Mid trees are all drawn up to this distance, then thinned as `(THIN_START_M / d)²`. */
export const THIN_START_M = 300;

/** Most mid compactions per second. */
export const MID_COMPACT_HZ = 10;

/** Default build budget per frame, in milliseconds (docs/ARCHITECTURE.md § 5.4). */
export const TREE_BUDGET_MS = 2;

/** Extra distance before a cached chunk is dropped (hysteresis). */
const EVICT_MARGIN_M = 120;

/** How far the camera moves before the wanted chunk set is recomputed. */
const RESCAN_MOVE_M = 8;

/** Radius of a chunk's bounding sphere beyond its half diagonal (the tallest Elder trees). */
const SPHERE_HEIGHT_M = 16;

/** The LOD of a chunk whose nearest point is `d` metres away, or `null` beyond the mid radius. Pure. */
export function chunkLodFor(d: number): 'near' | 'mid' | null {
  if (d < NEAR_RADIUS_M) return 'near';
  if (d < MID_RADIUS_M) return 'mid';
  return null;
}

/** The LOD a chunk is wanted at, or drawn with right now (`null`: not drawn). */
export type ChunkLod = 'near' | 'mid' | null;

/**
 * Whether a chunk goes into the near meshes this frame, given the LOD it is `wanted` at, the one it is `drawn` with
 * now, and whether the mid meshes are rebuilt this frame. Pure.
 *
 * The near meshes are rebuilt whenever their chunk set changes, the mid meshes at most {@link MID_COMPACT_HZ} times
 * a second. So a chunk crossing the near/mid line keeps its old LOD until the mid side catches up: moving outward it
 * stays near until the mid meshes hold it (no hole), moving inward it stays mid until the mid meshes drop it (no
 * double copy). Either way it is drawn by exactly one group, and the frame budget is unchanged: no extra mid
 * rebuilds, and at most a few chunks stay in the cheap near sort for up to 1 / {@link MID_COMPACT_HZ} s.
 */
export function drawsNear(wanted: ChunkLod, drawn: ChunkLod, midRebuilt: boolean): boolean {
  if (midRebuilt) return wanted === 'near';
  if (wanted === 'near') return drawn !== 'mid';
  return wanted === 'mid' && drawn === 'near';
}

/** Camera movement, in metres, or turn, in radians, after which the near trees are sorted again. */
const NEAR_RESORT_MOVE_M = 1;
const NEAR_RESORT_TURN_RAD = 0.02;

/** Share of mid trees drawn at distance `d`: 1 up to {@link THIN_START_M}, then `(THIN_START_M / d)²`. Pure. */
export function keepFraction(d: number): number {
  return d <= THIN_START_M ? 1 : (THIN_START_M / d) ** 2;
}

/** Writes the matrix of a Y rotation, a uniform scale and a translation (column-major, like `Matrix4`). */
export function writeTreeMatrix(
  out: Float32Array,
  offset: number,
  x: number,
  y: number,
  z: number,
  angle: number,
  scale: number,
): void {
  const c = Math.cos(angle) * scale;
  const s = Math.sin(angle) * scale;
  out[offset] = c;
  out[offset + 1] = 0;
  out[offset + 2] = -s;
  out[offset + 3] = 0;
  out[offset + 4] = 0;
  out[offset + 5] = scale;
  out[offset + 6] = 0;
  out[offset + 7] = 0;
  out[offset + 8] = s;
  out[offset + 9] = 0;
  out[offset + 10] = c;
  out[offset + 11] = 0;
  out[offset + 12] = x;
  out[offset + 13] = y;
  out[offset + 14] = z;
  out[offset + 15] = 1;
}

/** The GLSL declarations of the shake uniforms. */
const SHAKE_UNIFORMS_GLSL = `uniform vec4 treeShakes[${MAX_SHAKES}];\nuniform float treeTime;`;

/** The GLSL that sways an instance standing on a shake slot (after `#include <begin_vertex>`). */
const SHAKE_VERTEX_GLSL = /* glsl */ `
#include <begin_vertex>
#ifdef USE_INSTANCING
  // Shaking trees (render/tree-shake.ts): an instance standing on a shake slot sways, more the higher the vertex.
  vec2 treeAt = vec2( instanceMatrix[ 3 ][ 0 ], instanceMatrix[ 3 ][ 2 ] );
  float treeSway = 0.0;
  for ( int i = 0; i < ${MAX_SHAKES}; i ++ ) {
    vec2 treeOff = treeAt - treeShakes[ i ].xy;
    treeSway += step( dot( treeOff, treeOff ), 0.04 ) * treeShakes[ i ].z;
  }
  if ( treeSway > 0.0 ) {
    float treeLift = max( transformed.y - 0.5, 0.0 );
    transformed.x += sin( treeTime * 41.0 + transformed.y * 2.3 ) * treeSway * treeLift;
    transformed.z += cos( treeTime * 33.0 + transformed.y * 1.9 ) * treeSway * treeLift;
  }
#endif
`;

/** Empty shake slots (amplitude 0), for a tree material without a shake controller. */
function stillShakes(): TreeShakeUniforms {
  return { treeShakes: { value: Array.from({ length: MAX_SHAKES }, () => new Vector4()) }, treeTime: { value: 0 } };
}

/**
 * Patches a shader (in `onBeforeCompile`) so its instances sway with the shake slots: binds the shared uniforms and
 * injects the sway after `begin_vertex`. Used by the colour material and the shadow depth material alike, so the
 * shadows sway with the trees.
 */
function patchShake(shader: WebGLProgramParametersWithUniforms, shake: TreeShakeUniforms): void {
  shader.uniforms.treeShakes = shake.treeShakes;
  shader.uniforms.treeTime = shake.treeTime;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${SHAKE_UNIFORMS_GLSL}`)
    .replace('#include <begin_vertex>', SHAKE_VERTEX_GLSL);
}

/** Options of {@link createTreeMaterial}. */
export interface TreeMaterialOptions {
  /**
   * The ring of Zone 5, "The Sea of Olives" (inner and outer radius from the origin, metres): its loaded trees are
   * tinted a deeper purple, impossibly heavy with fruit. The trees are told apart by their trunk position on the GPU,
   * so no instance data is needed.
   */
  readonly overloadRing?: readonly [number, number];
}

/** How much deeper (and more purple) a loaded leaf is: a grove tree, and a Zone 5 tree. */
export const LOADED_TINT = [0.8, 0.72, 0.84] as const;
export const OVERLOADED_TINT = [0.6, 0.46, 0.66] as const;

/**
 * The tree material: the shared flat, vertex-coloured look, plus a tint from the instance colour's red channel,
 * read as the tree's remaining fraction. Leaves (vertices greener than red) go from dark and loaded (1) to plain
 * silver-green (0); bark is untouched; Zone 5's loaded trees are darker still ({@link TreeMaterialOptions}). With
 * `shake` (render/tree-shake.ts) the instances standing on a shake slot sway.
 */
export function createTreeMaterial(shake?: TreeShakeUniforms, options: TreeMaterialOptions = {}): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  const harvested = new Color(PALETTE.leafSilver);
  const leaf = new Color(PALETTE.leaf);
  const leafLuma = 0.2126 * leaf.r + 0.7152 * leaf.g + 0.0722 * leaf.b;
  // Without a shake controller the slots stay empty (amplitude 0), so the same shader works everywhere.
  const shakeUniforms = shake ?? stillShakes();
  // An empty ring (inner > outer) when there is no Zone 5.
  const ring = options.overloadRing ?? [1, 0];
  material.onBeforeCompile = (shader) => {
    shader.uniforms.treeHarvested = { value: harvested };
    shader.uniforms.treeLeafLuma = { value: leafLuma };
    shader.uniforms.treeOverloadRing = { value: new Vector2(ring[0], ring[1]) };
    patchShake(shader, shakeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform vec3 treeHarvested;\nuniform float treeLeafLuma;\nuniform vec2 treeOverloadRing;`,
      )
      .replace(
        '#include <color_vertex>',
        /* glsl */ `
#if defined( USE_COLOR )
  vColor = vec4( 1.0 );
  vColor.rgb *= color;
  #ifdef USE_INSTANCING_COLOR
    float treeRemaining = clamp( instanceColor.r, 0.0, 1.0 );
    float treeLeaf = step( vColor.r * 1.05, vColor.g );
    float treeShade = dot( vColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) / treeLeafLuma;
    // Loaded: a deeper, slightly purple green (olive clusters), darker still in the Sea of Olives (Zone 5).
    // Harvested: plain silver-green.
    #ifdef USE_INSTANCING
      float treeRadius = length( ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xz );
      float treeOverload = step( treeOverloadRing.x, treeRadius ) * step( treeRadius, treeOverloadRing.y );
    #else
      float treeOverload = 0.0;
    #endif
    vec3 treeLoaded = vColor.rgb * mix( vec3( ${LOADED_TINT.join(', ')} ), vec3( ${OVERLOADED_TINT.join(', ')} ), treeOverload );
    vec3 treeBare = treeHarvested * treeShade * 0.92;
    vColor.rgb = mix( vColor.rgb, mix( treeBare, treeLoaded, treeRemaining ), treeLeaf );
  #endif
#endif
`,
      );
  };
  material.customProgramCacheKey = () => 'tree-remaining-tint-shake-overload';
  return material;
}

/**
 * The shadow depth material of the trees that cast shadows (`InstancedMesh.customDepthMaterial`, read by the sun's
 * shadow pass): the default depth material plus the same sway, sharing the shake uniforms, so the shadows sway with
 * the trees.
 */
export function createTreeDepthMaterial(shake?: TreeShakeUniforms): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
  const shakeUniforms = shake ?? stillShakes();
  material.onBeforeCompile = (shader) => patchShake(shader, shakeUniforms);
  material.customProgramCacheKey = () => 'tree-depth-shake';
  return material;
}

/** Options for {@link createTreeLayer}. */
export interface TreeLayerOptions {
  readonly layout: GroveLayout;
  readonly catalog: TreeCatalog;
  readonly material: MeshStandardMaterial;
  /** The shadow depth material of the close trees (`createTreeDepthMaterial`), so their shadows sway; owned by the caller. */
  readonly depthMaterial?: MeshDepthMaterial;
  /** A tree's remaining fraction in [0, 1] (olives left over its starting olives). */
  readonly fraction: (id: number) => number;
}

/** Counters for the debug panel and the performance report. */
export interface TreeLayerStats {
  readonly cachedChunks: number;
  readonly queuedChunks: number;
  readonly close: number;
  readonly near: number;
  readonly mid: number;
}

/** The streamed trees. */
export interface TreeLayer {
  readonly group: Group;
  /** Streams chunks and refreshes the instances. Call every frame with the build budget in milliseconds. */
  readonly update: (camera: PerspectiveCamera, budgetMs?: number) => void;
  /** Builds every chunk the camera needs right now, whatever the cost (after a teleport). */
  readonly prime: (camera: PerspectiveCamera) => void;
  /** Re-reads the remaining fraction of the trees of these chunks. */
  readonly refreshChunks: (chunks: Iterable<number>) => void;
  /** Rewrites the remaining-fraction tint for every currently cached chunk (after a save restore or new game). */
  readonly refreshAll: () => void;
  readonly stats: () => TreeLayerStats;
  readonly dispose: () => void;
}

type GroupName = 'close' | 'near' | 'mid';
const GROUPS: readonly GroupName[] = ['close', 'near', 'mid'];

/** One cached chunk. */
interface ChunkEntry {
  readonly chunk: number;
  readonly minX: number;
  readonly minZ: number;
  readonly sphere: Sphere;
  /** Ids sorted by variant, then by thinning key. */
  readonly ids: Uint32Array;
  readonly keys: Float32Array;
  readonly matrices: Float32Array;
  readonly fractions: Float32Array;
  /** `variantStart[v] … variantStart[v + 1]` is variant `v`. */
  readonly variantStart: Uint32Array;
  /** Where the entry sits in the mid meshes, per variant (−1 when not placed; unused for near chunks). */
  readonly placedAt: Int32Array;
  readonly placedCount: Uint32Array;
  /** The LOD the chunk is drawn with right now. */
  group: ChunkLod;
  /** The LOD the chunk is wanted at for the current camera (its distance only). */
  wanted: ChunkLod;
  distance: number;
}

/** One group: a mesh per variant, grown on demand. */
interface MeshGroup {
  readonly name: GroupName;
  readonly meshes: InstancedMesh[];
  entries: ChunkEntry[];
  signature: number;
}

/** Creates the tree layer. Add `group` to the scene. */
export function createTreeLayer(options: TreeLayerOptions): TreeLayer {
  const { layout, catalog, material, depthMaterial, fraction } = options;
  const group = new Group();
  group.name = 'trees';
  const cache = new Map<number, ChunkEntry>();
  let queue: number[] = [];
  const scanAt = new Vector3(Infinity, 0, Infinity);
  let lastMidCompactMs = -Infinity;
  let midDirty = true;
  const frustum = new Frustum();
  const projection = new Matrix4();
  const sphere = new Sphere();
  const cameraPosition = new Vector3();
  const cameraQuaternion = new Quaternion();
  const nearSortedAt = new Vector3(Infinity, 0, Infinity);
  const nearSortedTurn = new Quaternion();
  let nearEntries: ChunkEntry[] = [];
  let nearSignatureNow = -1;
  let nearDirty = true;

  const makeMesh = (name: GroupName, variant: number, capacity: number): InstancedMesh => {
    const v = catalog.variants[variant];
    const geometry: BufferGeometry | undefined = name === 'mid' ? v?.mid : v?.near;
    if (!geometry) throw new Error(`Missing tree variant ${variant}`);
    const mesh = new InstancedMesh(geometry, material, capacity);
    mesh.name = `trees-${name}-${variant}`;
    mesh.count = 0;
    mesh.frustumCulled = false; // culled per chunk before compaction
    mesh.castShadow = name === 'close';
    if (mesh.castShadow && depthMaterial) mesh.customDepthMaterial = depthMaterial;
    mesh.receiveShadow = name !== 'mid';
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    group.add(mesh);
    return mesh;
  };

  const groups: Record<GroupName, MeshGroup> = {
    close: { name: 'close', meshes: [], entries: [], signature: -1 },
    near: { name: 'near', meshes: [], entries: [], signature: -1 },
    mid: { name: 'mid', meshes: [], entries: [], signature: -1 },
  };
  for (const name of GROUPS) {
    for (let v = 0; v < TREE_VARIANT_COUNT; v++)
      groups[name].meshes.push(makeMesh(name, v, name === 'mid' ? 2048 : 256));
  }

  /** Makes sure variant `v` of a group holds `count` instances, replacing its mesh with a bigger one if needed. */
  const ensureCapacity = (g: MeshGroup, v: number, count: number): InstancedMesh => {
    const mesh = g.meshes[v];
    if (!mesh) throw new Error('Missing tree mesh');
    if (count <= mesh.instanceMatrix.count) return mesh;
    const bigger = makeMesh(g.name, v, Math.ceil(count * 1.5));
    mesh.removeFromParent();
    mesh.dispose();
    g.meshes[v] = bigger;
    return bigger;
  };

  /** Nearest distance from the camera to a chunk (horizontal, plus the height above the trees). */
  const chunkDistance = (minX: number, minZ: number, groundY: number, camera: Vector3): number => {
    const size = layout.chunkSize;
    const dx = Math.max(minX - camera.x, 0, camera.x - (minX + size));
    const dz = Math.max(minZ - camera.z, 0, camera.z - (minZ + size));
    const dy = Math.max(0, camera.y - groundY - 10);
    return Math.hypot(dx, dz, dy);
  };

  const buildEntry = (chunk: number): ChunkEntry => {
    const start = layout.chunkOffsets[chunk] ?? 0;
    const end = layout.chunkOffsets[chunk + 1] ?? 0;
    const placements = [];
    for (let k = start; k < end; k++) {
      const id = layout.chunkTreeIds[k] ?? 0;
      if (id === 0) continue; // Grandpa's Tree belongs to the base
      placements.push({ p: catalog.placementOf(id), key: treeThinningKey(layout.seed, id) });
    }
    placements.sort((a, b) => a.p.variant - b.p.variant || a.key - b.key);
    const n = placements.length;
    const ids = new Uint32Array(n);
    const keys = new Float32Array(n);
    const matrices = new Float32Array(n * 16);
    const fractions = new Float32Array(n);
    const variantStart = new Uint32Array(TREE_VARIANT_COUNT + 1);
    let sumY = 0;
    placements.forEach(({ p, key }, i) => {
      ids[i] = p.id;
      keys[i] = key;
      writeTreeMatrix(matrices, i * 16, p.x, p.y, p.z, p.angle, p.scale);
      fractions[i] = fraction(p.id);
      variantStart[p.variant + 1] = (variantStart[p.variant + 1] ?? 0) + 1;
      sumY += p.y;
    });
    for (let v = 0; v < TREE_VARIANT_COUNT; v++)
      variantStart[v + 1] = (variantStart[v + 1] ?? 0) + (variantStart[v] ?? 0);
    const cx = chunk % layout.chunkGrid;
    const cz = Math.floor(chunk / layout.chunkGrid);
    const minX = layout.chunkOrigin + cx * layout.chunkSize;
    const minZ = layout.chunkOrigin + cz * layout.chunkSize;
    const half = layout.chunkSize / 2;
    const centreY = n > 0 ? sumY / n + 5 : 5;
    return {
      chunk,
      minX,
      minZ,
      sphere: new Sphere(new Vector3(minX + half, centreY, minZ + half), half * Math.SQRT2 + SPHERE_HEIGHT_M),
      ids,
      keys,
      matrices,
      fractions,
      variantStart,
      placedAt: new Int32Array(TREE_VARIANT_COUNT).fill(-1),
      placedCount: new Uint32Array(TREE_VARIANT_COUNT),
      group: null,
      wanted: null,
      distance: Infinity,
    };
  };

  /** Recomputes which chunks are wanted, queues the missing ones (nearest first) and drops the far ones. */
  const rescan = (camera: Vector3): void => {
    scanAt.copy(camera);
    const reach = MID_RADIUS_M + layout.chunkSize;
    const size = layout.chunkSize;
    const lo = (v: number): number => Math.max(0, Math.floor((v - reach - layout.chunkOrigin) / size));
    const hi = (v: number): number =>
      Math.min(layout.chunkGrid - 1, Math.floor((v + reach - layout.chunkOrigin) / size));
    const wanted: { chunk: number; d: number }[] = [];
    for (let cz = lo(camera.z); cz <= hi(camera.z); cz++) {
      for (let cx = lo(camera.x); cx <= hi(camera.x); cx++) {
        const chunk = cz * layout.chunkGrid + cx;
        if (cache.has(chunk)) continue;
        const count = (layout.chunkOffsets[chunk + 1] ?? 0) - (layout.chunkOffsets[chunk] ?? 0);
        if (count === 0) continue;
        const minX = layout.chunkOrigin + cx * size;
        const minZ = layout.chunkOrigin + cz * size;
        // The ground height of a chunk is not known before it is built; the camera's own is close enough here.
        const d = chunkDistance(minX, minZ, camera.y - 12, camera);
        if (d < MID_RADIUS_M) wanted.push({ chunk, d });
      }
    }
    wanted.sort((a, b) => a.d - b.d);
    queue = wanted.map((w) => w.chunk);
    for (const [chunk, entry] of cache) {
      const d = chunkDistance(entry.minX, entry.minZ, entry.sphere.center.y - 5, camera);
      if (d > MID_RADIUS_M + EVICT_MARGIN_M) {
        if (entry.group === 'near') nearDirty = true;
        if (entry.group === 'mid') midDirty = true;
        cache.delete(chunk);
      }
    }
  };

  /** Builds queued chunks until the budget is spent. Returns whether anything was built. */
  const drain = (budgetMs: number): boolean => {
    const start = performance.now();
    let built = false;
    while (queue.length > 0 && performance.now() - start < budgetMs) {
      const chunk = queue.shift();
      if (chunk === undefined || cache.has(chunk)) continue;
      cache.set(chunk, buildEntry(chunk));
      built = true;
    }
    return built;
  };

  /** Copies the visible mid chunks (their kept trees) into the mid meshes. */
  const compact = (g: MeshGroup, entries: ChunkEntry[]): void => {
    const keep = new Set(entries);
    for (const entry of g.entries) {
      if (keep.has(entry)) continue;
      // A chunk that moved to the near LOD this frame keeps its new group.
      if (entry.group === 'mid') entry.group = null;
      entry.placedAt.fill(-1);
      entry.placedCount.fill(0);
    }
    g.entries = entries;
    for (let v = 0; v < TREE_VARIANT_COUNT; v++) {
      let total = 0;
      const counts = entries.map((e) => {
        const from = e.variantStart[v] ?? 0;
        const to = e.variantStart[v + 1] ?? 0;
        const n = keptCount(e.keys, from, to, keepFraction(e.distance));
        total += n;
        return n;
      });
      const mesh = ensureCapacity(g, v, total);
      const matrixArray = mesh.instanceMatrix.array as Float32Array;
      const colorArray = mesh.instanceColor?.array as Float32Array | undefined;
      let offset = 0;
      entries.forEach((e, i) => {
        const n = counts[i] ?? 0;
        const from = e.variantStart[v] ?? 0;
        e.group = 'mid';
        e.placedAt[v] = n > 0 ? offset : -1;
        e.placedCount[v] = n;
        if (n === 0) return;
        matrixArray.set(e.matrices.subarray(from * 16, (from + n) * 16), offset * 16);
        if (colorArray) for (let k = 0; k < n; k++) colorArray[(offset + k) * 3] = e.fractions[from + k] ?? 1;
        offset += n;
      });
      mesh.count = offset;
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, Math.max(1, offset) * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, Math.max(1, offset) * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  };

  /** Sorts the trees of the near chunks into the close and near meshes, one by one. */
  const compactNear = (entries: ChunkEntry[]): void => {
    const keep = new Set(entries);
    for (const entry of nearEntries) if (entry.group === 'near' && !keep.has(entry)) entry.group = null;
    nearEntries = entries;
    for (const entry of entries) entry.group = 'near';
    const close2 = CLOSE_RADIUS_M * CLOSE_RADIUS_M;
    for (let v = 0; v < TREE_VARIANT_COUNT; v++) {
      let total = 0;
      for (const e of entries) total += (e.variantStart[v + 1] ?? 0) - (e.variantStart[v] ?? 0);
      const closeMesh = ensureCapacity(groups.close, v, total);
      const nearMesh = ensureCapacity(groups.near, v, total);
      const outputs = [closeMesh, nearMesh];
      const counts = [0, 0];
      for (const e of entries) {
        for (let i = e.variantStart[v] ?? 0, end = e.variantStart[v + 1] ?? 0; i < end; i++) {
          const m = i * 16;
          const x = e.matrices[m + 12] ?? 0;
          const y = e.matrices[m + 13] ?? 0;
          const z = e.matrices[m + 14] ?? 0;
          const scale = e.matrices[m + 5] ?? 1;
          const dx = x - cameraPosition.x;
          const dz = z - cameraPosition.z;
          const dy = Math.max(0, cameraPosition.y - y - 10);
          let target = 0;
          if (dx * dx + dz * dz + dy * dy >= close2) {
            sphere.center.set(x, y + 2.5 * scale, z);
            sphere.radius = 3.5 * scale + 1;
            if (!frustum.intersectsSphere(sphere)) continue;
            target = 1;
          }
          const mesh = outputs[target];
          const at = counts[target] ?? 0;
          if (!mesh) continue;
          (mesh.instanceMatrix.array as Float32Array).set(e.matrices.subarray(m, m + 16), at * 16);
          const color = mesh.instanceColor?.array as Float32Array | undefined;
          if (color) color[at * 3] = e.fractions[i] ?? 1;
          counts[target] = at + 1;
        }
      }
      outputs.forEach((mesh, k) => {
        const count = counts[k] ?? 0;
        mesh.count = count;
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, Math.max(1, count) * 16);
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) {
          mesh.instanceColor.clearUpdateRanges();
          mesh.instanceColor.addUpdateRange(0, Math.max(1, count) * 3);
          mesh.instanceColor.needsUpdate = true;
        }
      });
    }
    nearSortedAt.copy(cameraPosition);
    nearSortedTurn.copy(cameraQuaternion);
    nearDirty = false;
  };

  /** Sorts the cached chunks into groups for this camera and compacts the groups that changed. */
  const place = (camera: PerspectiveCamera, force: boolean): void => {
    camera.updateMatrixWorld();
    cameraQuaternion.copy(camera.quaternion);
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(projection);
    // What the mid meshes would hold if rebuilt now.
    const mid: ChunkEntry[] = [];
    let midSignature = 0;
    for (const entry of cache.values()) {
      const d = chunkDistance(entry.minX, entry.minZ, entry.sphere.center.y - 5, cameraPosition);
      entry.distance = d;
      entry.wanted = chunkLodFor(d);
      if (entry.wanted !== 'mid') continue;
      sphere.center.copy(entry.sphere.center);
      sphere.radius = entry.sphere.radius + 20 + d * 0.27;
      if (!frustum.intersectsSphere(sphere)) continue;
      mid.push(entry);
      midSignature = (Math.imul(midSignature, 31) + entry.chunk + 1) | 0;
    }
    const now = performance.now();
    const g = groups.mid;
    const midChanged = midSignature !== g.signature || midDirty;
    const midRebuilt = force || (midChanged && now - lastMidCompactMs >= 1000 / MID_COMPACT_HZ);
    // The near meshes: the near chunks, plus the ones crossing the near/mid line that the mid meshes do not hold yet.
    const near: ChunkEntry[] = [];
    let nearSignature = 0;
    for (const entry of cache.values()) {
      if (!drawsNear(entry.wanted, entry.group, midRebuilt)) continue;
      near.push(entry);
      nearSignature = (Math.imul(nearSignature, 31) + entry.chunk + 1) | 0;
    }
    const moved = nearSortedAt.distanceTo(cameraPosition) > NEAR_RESORT_MOVE_M;
    const turned = Math.abs(nearSortedTurn.dot(cameraQuaternion)) < Math.cos(NEAR_RESORT_TURN_RAD / 2);
    if (
      force ||
      nearDirty ||
      moved ||
      turned ||
      nearSignature !== nearSignatureNow ||
      near.length !== nearEntries.length
    ) {
      compactNear(near);
      nearSignatureNow = nearSignature;
    }
    if (midRebuilt) {
      compact(g, mid);
      g.signature = midSignature;
      lastMidCompactMs = now;
      midDirty = false;
    }
  };

  const update = (camera: PerspectiveCamera, budgetMs = TREE_BUDGET_MS): void => {
    cameraPosition.copy(camera.position);
    if (scanAt.distanceTo(cameraPosition) > RESCAN_MOVE_M || (queue.length === 0 && cache.size === 0)) {
      rescan(cameraPosition);
    }
    const built = drain(budgetMs);
    if (built) midDirty = true;
    place(camera, false);
  };

  const prime = (camera: PerspectiveCamera): void => {
    cameraPosition.copy(camera.position);
    rescan(cameraPosition);
    // Near chunks now; mid chunks keep streaming within the frame budget.
    const nearQueue = queue.filter((chunk) => {
      const cx = chunk % layout.chunkGrid;
      const cz = Math.floor(chunk / layout.chunkGrid);
      const minX = layout.chunkOrigin + cx * layout.chunkSize;
      const minZ = layout.chunkOrigin + cz * layout.chunkSize;
      return chunkDistance(minX, minZ, cameraPosition.y - 12, cameraPosition) < NEAR_RADIUS_M;
    });
    for (const chunk of nearQueue) if (!cache.has(chunk)) cache.set(chunk, buildEntry(chunk));
    queue = queue.filter((chunk) => !cache.has(chunk));
    midDirty = true;
    place(camera, true);
  };

  const refreshChunks = (chunks: Iterable<number>): void => {
    for (const chunk of chunks) {
      const entry = cache.get(chunk);
      if (!entry) continue;
      for (let i = 0; i < entry.ids.length; i++) entry.fractions[i] = fraction(entry.ids[i] ?? 0);
      if (entry.group === 'near') {
        nearDirty = true;
        continue;
      }
      const g = entry.group === 'mid' ? groups.mid : null;
      if (!g) continue;
      for (let v = 0; v < TREE_VARIANT_COUNT; v++) {
        const at = entry.placedAt[v] ?? -1;
        const n = entry.placedCount[v] ?? 0;
        const color = g.meshes[v]?.instanceColor;
        if (at < 0 || n === 0 || !color) continue;
        const array = color.array as Float32Array;
        const from = entry.variantStart[v] ?? 0;
        for (let k = 0; k < n; k++) array[(at + k) * 3] = entry.fractions[from + k] ?? 1;
        color.addUpdateRange(at * 3, n * 3);
        color.needsUpdate = true;
      }
    }
  };

  return {
    group,
    update,
    prime,
    refreshChunks,
    refreshAll: () => refreshChunks(cache.keys()),
    stats: () => ({
      cachedChunks: cache.size,
      queuedChunks: queue.length,
      close: groups.close.meshes.reduce((s, m) => s + m.count, 0),
      near: groups.near.meshes.reduce((s, m) => s + m.count, 0),
      mid: groups.mid.meshes.reduce((s, m) => s + m.count, 0),
    }),
    dispose: () => {
      group.removeFromParent();
      for (const name of GROUPS) for (const mesh of groups[name].meshes) mesh.dispose();
      cache.clear();
    },
  };
}

/** How many of the keys in `[from, to)` (sorted ascending) are below `keep`. */
export function keptCount(keys: Float32Array, from: number, to: number, keep: number): number {
  if (keep >= 1) return to - from;
  let lo = from;
  let hi = to;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((keys[mid] ?? 1) < keep) lo = mid + 1;
    else hi = mid;
  }
  return lo - from;
}
