/**
 * The deterministic layout of the whole grove (docs/ARCHITECTURE.md § 5.1). Pure TypeScript, no DOM or three.js, so
 * it runs in Node tests, on the main thread and in `layout.worker.ts`.
 *
 * 1. Grid candidates: a square grid per spacing (7 m for Z1–Z5, 10 m for Z6) with a seeded offset and a seeded
 *    ±1 m jitter per point. The base clearing is left out, and so is a small clearing around every outpost and
 *    every landmark (the Z1 well and the Z2 chapel, docs/GAME_DESIGN.md § 5.2).
 * 2. Candidates are sorted by distance to the origin, and each zone takes the next `trees` of them. Between two
 *    zones a 4 m **lane** is left empty for the ring wall. A zone whose spacing differs from the previous one starts
 *    a new grid beyond it (Z6 on the 10 m grid, outside Z5).
 * 3. Tree ids are given in that radial order, so every zone is a contiguous id range and the worker frontier walks
 *    outward from the base. Zone 0 is a single hand-placed tree (Grandpa's Tree) with id 0.
 * 4. A chunk index (64 m square chunks) in CSR form: the ids of chunk `c` are
 *    `chunkTreeIds[chunkOffsets[c] … chunkOffsets[c + 1])`, in ascending id order.
 *
 * Every array is a typed array, so the worker can transfer the result to the main thread without copying.
 */
import { deriveSeed, hash2, hashToUnit } from '../core/rng.ts';

/** What the layout needs to know about a zone. */
export interface LayoutZone {
  /** Exact number of trees in the zone. */
  readonly trees: number;
  /** Grid spacing in metres; `null` for the hand-placed zone 0. */
  readonly spacingM: number | null;
}

/** A point on the ground. */
export interface GroundPoint {
  readonly x: number;
  readonly z: number;
}

/** Options for {@link buildLayout}. Everything but `seed` and `zones` has a default from the design documents. */
export interface LayoutOptions {
  readonly seed: number;
  readonly zones: readonly LayoutZone[];
  /** Radius of the base clearing, in metres (no grid tree inside it). */
  readonly clearingRadiusM?: number;
  /** Where the hand-placed zone 0 tree stands. */
  readonly zone0?: GroundPoint;
  /** Empty lane between two zones, for the ring wall, in metres. */
  readonly laneM?: number;
  /** Largest jitter of a grid point along each axis, in metres. */
  readonly jitterM?: number;
  /** Side of a chunk of the spatial index, in metres. */
  readonly chunkSizeM?: number;
  /** First zone with outposts. */
  readonly outpostMinZone?: number;
  /** Radius kept free of trees around an outpost, in metres. */
  readonly outpostClearanceM?: number;
  /** Landmarks with a clearing of their own (zone flavour scenery). Landmarks of missing zones are skipped. */
  readonly landmarks?: readonly LandmarkSpec[];
}

/** Scenery that needs a clearing among the trees. */
export type LandmarkKind = 'well' | 'chapel';

/** Where a landmark goes: a zone, an angle round the base (on the zone's middle radius) and its clearing. */
export interface LandmarkSpec {
  readonly kind: LandmarkKind;
  readonly zone: number;
  /** Angle on the XZ plane (`x = r·cos a`, `z = r·sin a`). */
  readonly angle: number;
  /** Radius kept free of trees, in metres. */
  readonly clearanceM: number;
}

/** A placed landmark. */
export interface Landmark extends LandmarkSpec {
  readonly x: number;
  readonly z: number;
}

/** Defaults for {@link LayoutOptions} (docs/GAME_DESIGN.md § 5). */
export const LAYOUT_DEFAULTS = {
  clearingRadiusM: 30,
  zone0: { x: -0.5, z: 0.5 },
  laneM: 4,
  jitterM: 1,
  chunkSizeM: 64,
  outpostMinZone: 3,
  outpostClearanceM: 6,
  /** The Z1 well (south-west) and the Z2 chapel (north-west), between the gates. */
  landmarks: [
    { kind: 'well', zone: 1, angle: (3 * Math.PI) / 4, clearanceM: 3.5 },
    { kind: 'chapel', zone: 2, angle: (-3 * Math.PI) / 4, clearanceM: 9 },
  ] as readonly LandmarkSpec[],
} as const;

/** A compass point. The world's north is −Z and east is +X. */
export type Compass = 'N' | 'E' | 'S' | 'W';

/** The four compass points with their angle on the XZ plane (`x = r·cos a`, `z = r·sin a`). */
export const COMPASS_POINTS: readonly { readonly dir: Compass; readonly angle: number }[] = [
  { dir: 'N', angle: -Math.PI / 2 },
  { dir: 'E', angle: 0 },
  { dir: 'S', angle: Math.PI / 2 },
  { dir: 'W', angle: Math.PI },
];

/** Radii of one zone's ring. */
export interface ZoneRing {
  /** Distance of the zone's nearest tree to the origin. */
  readonly inner: number;
  /** Distance of the zone's farthest tree. */
  readonly outer: number;
  /** Radius of the wall on the zone's inner boundary (`null` for zone 0, which has none). */
  readonly wall: number | null;
}

/** A deposit point of a zone (docs/GAME_DESIGN.md § 5.3). */
export interface Outpost {
  readonly zone: number;
  readonly dir: Compass;
  readonly x: number;
  readonly z: number;
}

/** The built layout. Plain data plus typed arrays (structured-clone and transfer friendly). */
export interface GroveLayout {
  readonly seed: number;
  readonly treeCount: number;
  readonly zoneCount: number;
  /** `zoneStarts[z] … zoneStarts[z + 1]` is the id range of zone `z` (length `zoneCount + 1`). */
  readonly zoneStarts: Uint32Array;
  /** Interleaved tree positions: `x = positions[2·id]`, `z = positions[2·id + 1]`. */
  readonly positions: Float32Array;
  readonly rings: readonly ZoneRing[];
  /** Radius of the wall around the last zone (the edge of the grove). */
  readonly outerWall: number;
  readonly outposts: readonly Outpost[];
  /** Landmarks standing in their own clearings (the Z1 well, the Z2 chapel). */
  readonly landmarks: readonly Landmark[];
  /** Side of a chunk, in metres. */
  readonly chunkSize: number;
  /** Chunks per side of the square chunk grid. */
  readonly chunkGrid: number;
  /** World coordinate of the grid's corner on both axes (the grid covers `[origin, −origin]`). */
  readonly chunkOrigin: number;
  /** CSR offsets, length `chunkGrid² + 1`. */
  readonly chunkOffsets: Uint32Array;
  /** Tree ids grouped by chunk, length `treeCount`. */
  readonly chunkTreeIds: Uint32Array;
}

/** Largest number of grid candidates per spacing group (the sort key packs the index into 22 bits). */
const MAX_CANDIDATES = 2 ** 22;

/** Precision of the distance part of the sort key: 0.1 mm. */
const KEY_SCALE = 1e4;

/** Analytic ring radii of the zones (lanes included), used to place the outposts before the trees exist. */
export function estimateRings(options: LayoutOptions): { inner: number; outer: number }[] {
  const clearing = options.clearingRadiusM ?? LAYOUT_DEFAULTS.clearingRadiusM;
  const lane = options.laneM ?? LAYOUT_DEFAULTS.laneM;
  const rings: { inner: number; outer: number }[] = [];
  let outer = clearing - lane / 2;
  options.zones.forEach((zone, z) => {
    if (z === 0 || zone.spacingM === null) {
      rings.push({ inner: 0, outer: 0 });
      return;
    }
    const inner = outer + lane;
    outer = Math.sqrt(inner * inner + (zone.trees * zone.spacingM * zone.spacingM) / Math.PI);
    rings.push({ inner, outer });
  });
  return rings;
}

/** The outposts: four per zone from `outpostMinZone`, at N, E, S and W on the ring's middle radius (estimated). */
export function outpostSites(options: LayoutOptions): Outpost[] {
  const minZone = options.outpostMinZone ?? LAYOUT_DEFAULTS.outpostMinZone;
  const sites: Outpost[] = [];
  estimateRings(options).forEach((ring, zone) => {
    if (zone < minZone || ring.outer <= 0) return;
    const mid = (ring.inner + ring.outer) / 2;
    for (const { dir, angle } of COMPASS_POINTS) {
      sites.push({ zone, dir, x: round3(Math.cos(angle) * mid), z: round3(Math.sin(angle) * mid) });
    }
  });
  return sites;
}

/** The landmarks on their zones' estimated middle radius. */
export function landmarkSites(options: LayoutOptions): Landmark[] {
  const rings = estimateRings(options);
  const specs = options.landmarks ?? LAYOUT_DEFAULTS.landmarks;
  return specs
    .filter((spec) => (rings[spec.zone]?.outer ?? 0) > 0)
    .map((spec) => {
      const ring = rings[spec.zone] ?? { inner: 0, outer: 0 };
      const mid = (ring.inner + ring.outer) / 2;
      return { ...spec, x: round3(Math.cos(spec.angle) * mid), z: round3(Math.sin(spec.angle) * mid) };
    });
}

/** A circle kept free of trees. */
interface Clearing {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Rounds to millimetres (keeps outpost coordinates tidy, and exactly 0 on the axes). */
function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded === 0 ? 0 : rounded;
}

/** Sorted grid candidates of one spacing. */
interface Candidates {
  readonly x: Float64Array;
  readonly z: Float64Array;
  /** Candidate indices in radial order. */
  readonly order: Uint32Array;
  readonly count: number;
}

/**
 * Grid candidates with spacing `spacing` between radii `minR` and `maxR`, sorted by distance. Points inside a
 * clearing (outposts, landmarks) are skipped.
 */
function gridCandidates(
  seed: number,
  spacing: number,
  jitter: number,
  minR: number,
  maxR: number,
  clearings: readonly Clearing[],
): Candidates {
  const gridSeed = deriveSeed(seed, `grid-${spacing}`);
  const offX = hashToUnit(hash2(1, 0, gridSeed)) * spacing;
  const offZ = hashToUnit(hash2(2, 0, gridSeed)) * spacing;
  const jitterX = deriveSeed(gridSeed, 'jitter-x');
  const jitterZ = deriveSeed(gridSeed, 'jitter-z');
  const lo = Math.floor((-maxR - jitter - offX) / spacing);
  const hi = Math.ceil((maxR + jitter) / spacing);
  const estimate = Math.ceil((Math.PI * (maxR * maxR - minR * minR)) / (spacing * spacing) + 8 * maxR + 64);
  if (estimate >= MAX_CANDIDATES) throw new RangeError('buildLayout: too many grid candidates for one spacing');
  const xs = new Float64Array(estimate);
  const zs = new Float64Array(estimate);
  const keys = new Float64Array(estimate);
  const minR2 = minR * minR;
  const maxR2 = maxR * maxR;
  let count = 0;
  for (let j = lo; j <= hi; j++) {
    const gz = offZ + j * spacing;
    if (Math.abs(gz) > maxR + jitter) continue;
    for (let i = lo; i <= hi; i++) {
      const gx = offX + i * spacing;
      const x = gx + (hashToUnit(hash2(i, j, jitterX)) * 2 - 1) * jitter;
      const z = gz + (hashToUnit(hash2(i, j, jitterZ)) * 2 - 1) * jitter;
      const r2 = x * x + z * z;
      if (r2 < minR2 || r2 > maxR2) continue;
      let blocked = false;
      for (const site of clearings) {
        const dx = x - site.x;
        const dz = z - site.z;
        if (dx * dx + dz * dz < site.radius * site.radius) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (count >= estimate) throw new RangeError('buildLayout: candidate estimate exceeded');
      xs[count] = x;
      zs[count] = z;
      // Distance in 0.1 mm steps in the high bits, the index in the low 22 bits: a plain numeric sort orders by
      // distance and breaks ties by grid order, deterministically.
      keys[count] = Math.round(Math.sqrt(r2) * KEY_SCALE) * MAX_CANDIDATES + count;
      count++;
    }
  }
  const sorted = keys.subarray(0, count).sort();
  const order = new Uint32Array(count);
  for (let k = 0; k < count; k++) order[k] = (sorted[k] ?? 0) % MAX_CANDIDATES;
  return { x: xs, z: zs, order, count };
}

/** Validates the zones: whole, non-negative counts, a spacing for every zone but zone 0. */
function assertZones(zones: readonly LayoutZone[]): void {
  if (zones.length === 0) throw new RangeError('buildLayout: no zones');
  zones.forEach((zone, z) => {
    if (!Number.isInteger(zone.trees) || zone.trees < 0) throw new RangeError(`buildLayout: zone ${z} trees`);
    if (z === 0 && zone.trees !== 1) throw new RangeError('buildLayout: zone 0 is exactly one hand-placed tree');
    if (z > 0 && !(zone.spacingM !== null && zone.spacingM > 0)) {
      throw new RangeError(`buildLayout: zone ${z} needs a positive spacing`);
    }
  });
}

/** Builds the layout. The same options always give the same layout; a different seed gives a different one. */
export function buildLayout(options: LayoutOptions): GroveLayout {
  const { seed, zones } = options;
  assertZones(zones);
  const clearing = options.clearingRadiusM ?? LAYOUT_DEFAULTS.clearingRadiusM;
  const lane = options.laneM ?? LAYOUT_DEFAULTS.laneM;
  const jitter = options.jitterM ?? LAYOUT_DEFAULTS.jitterM;
  const chunkSize = options.chunkSizeM ?? LAYOUT_DEFAULTS.chunkSizeM;
  const clearance = options.outpostClearanceM ?? LAYOUT_DEFAULTS.outpostClearanceM;
  const zone0 = options.zone0 ?? LAYOUT_DEFAULTS.zone0;
  const outposts = outpostSites(options);
  const landmarks = landmarkSites(options);
  const clearings: Clearing[] = [
    ...outposts.map((o) => ({ x: o.x, z: o.z, radius: clearance })),
    ...landmarks.map((l) => ({ x: l.x, z: l.z, radius: l.clearanceM })),
  ];
  const estimates = estimateRings(options);

  const treeCount = zones.reduce((sum, zone) => sum + zone.trees, 0);
  const positions = new Float32Array(treeCount * 2);
  const zoneStarts = new Uint32Array(zones.length + 1);
  const rings: ZoneRing[] = [{ inner: 0, outer: Math.hypot(zone0.x, zone0.z), wall: null }];
  positions[0] = zone0.x;
  positions[1] = zone0.z;
  zoneStarts[1] = 1;
  let next = 1;
  // The outer edge of the previous zone; the first ring zone starts half a lane outside the clearing.
  let previousOuter = clearing - lane / 2;

  let z = 1;
  while (z < zones.length) {
    // A group of consecutive zones that share one grid spacing.
    const spacing = zones[z]?.spacingM ?? 1;
    let last = z;
    while (last + 1 < zones.length && zones[last + 1]?.spacingM === spacing) last++;
    const groupStart = previousOuter + lane;
    let maxR = (estimates[last]?.outer ?? groupStart) + 2 * spacing + 10 + lane * (last - z);
    for (;;) {
      const candidates = gridCandidates(seed, spacing, jitter, groupStart, maxR, clearings);
      const placed = placeGroup(candidates, zones, z, last, previousOuter, lane, positions, next);
      if (placed) {
        for (let k = z; k <= last; k++) {
          const ring = placed[k - z];
          if (!ring) continue;
          rings.push({ ...ring, wall: k === 1 ? clearing : (previousOuter + ring.inner) / 2 });
          next += zones[k]?.trees ?? 0;
          zoneStarts[k + 1] = next;
          if ((zones[k]?.trees ?? 0) > 0) previousOuter = ring.outer;
          else previousOuter = ring.inner;
        }
        break;
      }
      maxR = maxR * 1.1 + spacing;
    }
    z = last + 1;
  }

  const outerWall = previousOuter + lane / 2;
  const half = Math.ceil((outerWall + lane + chunkSize) / chunkSize) * chunkSize;
  const chunkGrid = Math.round((2 * half) / chunkSize);
  const { chunkOffsets, chunkTreeIds } = buildChunkIndex(positions, treeCount, -half, chunkSize, chunkGrid);
  return {
    seed,
    treeCount,
    zoneCount: zones.length,
    zoneStarts,
    positions,
    rings,
    outerWall,
    outposts,
    landmarks,
    chunkSize,
    chunkGrid,
    chunkOrigin: -half,
    chunkOffsets,
    chunkTreeIds,
  };
}

/**
 * Gives the zones `first … last` their trees from the sorted candidates, writing positions from id `firstId`.
 * Returns each zone's inner and outer radius, or `null` when the candidates run out (the caller widens the grid).
 */
function placeGroup(
  candidates: Candidates,
  zones: readonly LayoutZone[],
  first: number,
  last: number,
  previousOuter: number,
  lane: number,
  positions: Float32Array,
  firstId: number,
): { inner: number; outer: number }[] | null {
  const rings: { inner: number; outer: number }[] = [];
  let k = 0;
  let id = firstId;
  let outer = previousOuter;
  for (let zone = first; zone <= last; zone++) {
    const want = zones[zone]?.trees ?? 0;
    const minR = outer + lane;
    // Skip the lane: candidates closer than the previous zone's edge plus the lane.
    while (k < candidates.count && radiusOf(candidates, k) < minR) k++;
    if (k + want > candidates.count) return null;
    const inner = want > 0 ? radiusOf(candidates, k) : minR;
    for (let n = 0; n < want; n++, k++, id++) {
      const c = candidates.order[k] ?? 0;
      positions[id * 2] = candidates.x[c] ?? 0;
      positions[id * 2 + 1] = candidates.z[c] ?? 0;
    }
    outer = want > 0 ? radiusOf(candidates, k - 1) : minR;
    rings.push({ inner, outer });
  }
  return rings;
}

/** Distance to the origin of the `k`-th candidate in radial order. */
function radiusOf(candidates: Candidates, k: number): number {
  const c = candidates.order[k] ?? 0;
  return Math.hypot(candidates.x[c] ?? 0, candidates.z[c] ?? 0);
}

/** Counting sort of the trees into chunks (CSR). Ids stay ascending inside each chunk. */
function buildChunkIndex(
  positions: Float32Array,
  treeCount: number,
  origin: number,
  chunkSize: number,
  chunkGrid: number,
): { chunkOffsets: Uint32Array; chunkTreeIds: Uint32Array } {
  const chunkCount = chunkGrid * chunkGrid;
  const chunkOffsets = new Uint32Array(chunkCount + 1);
  const chunkOf = new Uint32Array(treeCount);
  for (let id = 0; id < treeCount; id++) {
    const c = chunkAt(positions[id * 2] ?? 0, positions[id * 2 + 1] ?? 0, origin, chunkSize, chunkGrid);
    chunkOf[id] = c;
    chunkOffsets[c + 1] = (chunkOffsets[c + 1] ?? 0) + 1;
  }
  for (let c = 0; c < chunkCount; c++) chunkOffsets[c + 1] = (chunkOffsets[c + 1] ?? 0) + (chunkOffsets[c] ?? 0);
  const fill = chunkOffsets.slice(0, chunkCount);
  const chunkTreeIds = new Uint32Array(treeCount);
  for (let id = 0; id < treeCount; id++) {
    const c = chunkOf[id] ?? 0;
    chunkTreeIds[fill[c] ?? 0] = id;
    fill[c] = (fill[c] ?? 0) + 1;
  }
  return { chunkOffsets, chunkTreeIds };
}

/** The chunk that holds a point, clamped to the grid. */
function chunkAt(x: number, z: number, origin: number, chunkSize: number, chunkGrid: number): number {
  const cx = Math.min(chunkGrid - 1, Math.max(0, Math.floor((x - origin) / chunkSize)));
  const cz = Math.min(chunkGrid - 1, Math.max(0, Math.floor((z - origin) / chunkSize)));
  return cz * chunkGrid + cx;
}

/** The chunk index of a world point in a layout (clamped to the grid). */
export function chunkOfPoint(layout: GroveLayout, x: number, z: number): number {
  return chunkAt(x, z, layout.chunkOrigin, layout.chunkSize, layout.chunkGrid);
}

/** The chunk index of a tree. */
export function chunkOfTree(layout: GroveLayout, id: number): number {
  return chunkOfPoint(layout, layout.positions[id * 2] ?? 0, layout.positions[id * 2 + 1] ?? 0);
}

/** Tree x coordinate. */
export function treeX(layout: GroveLayout, id: number): number {
  return layout.positions[id * 2] ?? 0;
}

/** Tree z coordinate. */
export function treeZ(layout: GroveLayout, id: number): number {
  return layout.positions[id * 2 + 1] ?? 0;
}

/** Zone of a tree id (binary search over the zone ranges). Throws for an unknown id. */
export function zoneOfTree(layout: GroveLayout, id: number): number {
  if (!Number.isInteger(id) || id < 0 || id >= layout.treeCount) throw new RangeError(`Unknown tree ${id}`);
  let lo = 0;
  let hi = layout.zoneCount - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((layout.zoneStarts[mid] ?? 0) <= id) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * The zone the point (`x`, `z`) is in: the zone between its inner wall and the next one, `null` in the base (inside
 * the first wall) and outside the grove (beyond the outer wall). This is the `playerZone` of `sim/tick.ts`.
 */
export function zoneAtPoint(layout: GroveLayout, x: number, z: number): number | null {
  const r = Math.hypot(x, z);
  if (r > layout.outerWall) return null;
  for (let k = layout.rings.length - 1; k >= 1; k--) {
    const wall = layout.rings[k]?.wall;
    if (wall !== null && wall !== undefined && r >= wall) return k;
  }
  return null;
}

/** Bytes held by the layout's typed arrays (for the memory report). */
export function layoutBytes(layout: GroveLayout): number {
  return (
    layout.positions.byteLength +
    layout.chunkOffsets.byteLength +
    layout.chunkTreeIds.byteLength +
    layout.zoneStarts.byteLength
  );
}

/** The typed-array buffers of a layout, to transfer it from the worker without copying. */
export function layoutTransferables(layout: GroveLayout): ArrayBuffer[] {
  return [layout.positions, layout.zoneStarts, layout.chunkOffsets, layout.chunkTreeIds].map(
    (array) => array.buffer as ArrayBuffer,
  );
}

/** Number of near-LOD variants of the grove trees (Z1–Z5). */
export const GROVE_VARIANTS = 8;

/** Number of Elder tree variants (Z6). */
export const ELDER_VARIANTS = 4;

/** First zone whose trees are Elder trees. */
export const ELDER_ZONE = 6;

/** Per-tree look, derived from the seed and the id (never stored). */
export interface TreeTraits {
  /** Elder tree (Z6) or grove tree. */
  elder: boolean;
  /** Variant within its family: `[0, GROVE_VARIANTS)` or `[0, ELDER_VARIANTS)`. */
  variant: number;
  /** Rotation around Y, radians. */
  angle: number;
  /** Uniform scale of the variant geometry. */
  scale: number;
}

/** Fills `out` with the traits of tree `id` in `zone`. Elder trees are 2.5–3× the size (docs/ART_DIRECTION.md § 4). */
export function treeTraits(seed: number, id: number, zone: number, out: TreeTraits): TreeTraits {
  const h1 = hash2(id, 11, seed);
  const h2 = hash2(id, 23, seed);
  const elder = zone >= ELDER_ZONE;
  out.elder = elder;
  out.angle = hashToUnit(h1) * Math.PI * 2;
  out.scale = elder ? 2.5 + hashToUnit(h2) * 0.5 : 0.9 + hashToUnit(h2) * 0.25;
  out.variant = (h1 >>> 7) % (elder ? ELDER_VARIANTS : GROVE_VARIANTS);
  return out;
}

/** A stable value in [0, 1) per tree, used to thin out distant trees (the same trees stay visible). */
export function treeThinningKey(seed: number, id: number): number {
  return hashToUnit(hash2(id, 37, seed));
}
