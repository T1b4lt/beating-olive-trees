/**
 * Spatial queries on trees (docs/ARCHITECTURE.md § 5.3): a ray against the trees' aiming volumes, and trees in a
 * radius or a cone. {@link createGroveIndex} runs them on the layout's 64 m chunk index, so only the chunks that
 * overlap the shape are visited, and chunks without olives left can be skipped.
 *
 * A tree is aimed at through a canopy-shaped volume: a thin vertical cylinder for the trunk and a flat-bottomed
 * ellipsoid for the crown, so the bare ground under and around a tree is not a hit. Buildings (as 2D colliders with a height) and the
 * terrain block the ray.
 *
 * Pure math on plain objects: no three.js.
 */
import { rayColliderInterval, type Collider } from '../core/collision.ts';
import type { GroveLayout } from './layout.ts';

/** A point or direction in world space (metres, +Y up). */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A vertical cylinder centred on (`x`, `z`), from `baseY` up to `baseY + height`. */
export interface VerticalCylinder {
  readonly x: number;
  readonly z: number;
  readonly baseY: number;
  readonly height: number;
  readonly radius: number;
}

/** An ellipsoid with a vertical axis: horizontal `radius` and vertical semi-axis `halfHeight` around a centre. */
export interface VerticalEllipsoid {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly radius: number;
  readonly halfHeight: number;
}

/** The shape of a tree used for aiming. Heights are measured from `baseY`, the ground at the trunk. */
export interface TreeBounds {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Ground height at the trunk. */
  readonly baseY: number;
  /** Height of the tree top above `baseY`. */
  readonly height: number;
  /** Horizontal radius of the canopy. */
  readonly canopyRadius: number;
  /** Height above `baseY` where the canopy starts (its lowest leaves). */
  readonly canopyBottom: number;
  /** Radius of the trunk. */
  readonly trunkRadius: number;
}

/** Something that blocks the aim: a collider seen from above, standing from `bottom` to `top` (world Y). */
export interface Blocker {
  readonly collider: Collider;
  readonly bottom: number;
  readonly top: number;
}

/** What else is in the way of an aim ray. Both parts are optional. */
export interface Occlusion {
  /** Buildings and other solid shapes. */
  readonly blockers?: readonly Blocker[];
  /** Ground height, to stop the ray at the terrain. */
  readonly heightAt?: (x: number, z: number) => number;
}

/** The nearest tree hit by a ray. */
export interface TreeHit {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  /** Distance along the ray to the entry point, in metres (0 when the ray starts inside the tree's volume). */
  readonly distance: number;
}

/** Narrowest trunk the aim accepts, so thin trunks are not frustrating to hit. */
export const MIN_TRUNK_AIM_RADIUS_M = 0.3;

/**
 * How much taller than the leaf span the canopy ellipsoid is before it is cut flat, so the bottom of the canopy is
 * about three quarters of its full width (`sqrt(1 − 1 / 1.5²)` ≈ 0.75), like the lowest leaf blobs.
 */
export const CANOPY_STRETCH = 1.5;

/** Step of the terrain march, in metres. */
const TERRAIN_STEP_M = 0.25;

/** The entry distance of an interval `[tMin, tMax]` along a ray, or `null` when it is behind or beyond `max`. */
function entry(tMin: number, tMax: number, maxDistance: number): number | null {
  if (tMax < tMin || tMax < 0) return null;
  const t = Math.max(tMin, 0);
  return t <= maxDistance ? t : null;
}

/** Clips `[tMin, tMax]` to where the ray's height is within `[bottom, top]`; `null` when it never is. */
function clipToSlab(
  origin: Vec3,
  dir: Vec3,
  bottom: number,
  top: number,
  tMin: number,
  tMax: number,
): readonly [number, number] | null {
  if (Math.abs(dir.y) < 1e-12) return origin.y < bottom || origin.y > top ? null : [tMin, tMax];
  const t1 = (bottom - origin.y) / dir.y;
  const t2 = (top - origin.y) / dir.y;
  return [Math.max(tMin, Math.min(t1, t2)), Math.min(tMax, Math.max(t1, t2))];
}

/**
 * Distance along a ray to where it enters a bounded vertical cylinder, or `null` when it misses within `maxDistance`.
 * `dir` must be normalised. A ray that starts inside the cylinder hits at distance 0.
 */
export function rayCylinderDistance(
  origin: Vec3,
  dir: Vec3,
  cylinder: VerticalCylinder,
  maxDistance: number,
): number | null {
  const around = rayColliderInterval(origin, dir, { kind: 'circle', ...cylinder });
  if (!around) return null;
  const slab = clipToSlab(origin, dir, cylinder.baseY, cylinder.baseY + cylinder.height, around.min, around.max);
  return slab ? entry(slab[0], slab[1], maxDistance) : null;
}

/**
 * Where a ray is inside a vertical ellipsoid, as an interval of the ray parameter (`dir` normalised), or `null` when
 * it misses it. Negative values are behind the origin.
 */
function rayEllipsoidInterval(origin: Vec3, dir: Vec3, ellipsoid: VerticalEllipsoid): readonly [number, number] | null {
  if (!(ellipsoid.radius > 0) || !(ellipsoid.halfHeight > 0)) return null;
  // Stretch Y so the ellipsoid becomes a sphere of `radius`; the ray parameter is unchanged.
  const k = ellipsoid.radius / ellipsoid.halfHeight;
  const ox = origin.x - ellipsoid.x;
  const oy = (origin.y - ellipsoid.y) * k;
  const oz = origin.z - ellipsoid.z;
  const dy = dir.y * k;
  const a = dir.x * dir.x + dy * dy + dir.z * dir.z;
  const b = ox * dir.x + oy * dy + oz * dir.z;
  const c = ox * ox + oy * oy + oz * oz - ellipsoid.radius * ellipsoid.radius;
  const disc = b * b - a * c;
  if (a < 1e-12 || disc < 0) return null;
  const root = Math.sqrt(disc);
  return [(-b - root) / a, (-b + root) / a];
}

/**
 * Distance along a ray to where it enters a vertical ellipsoid, or `null` when it misses within `maxDistance`.
 * `dir` must be normalised. A ray that starts inside hits at distance 0.
 */
export function rayEllipsoidDistance(
  origin: Vec3,
  dir: Vec3,
  ellipsoid: VerticalEllipsoid,
  maxDistance: number,
): number | null {
  const inside = rayEllipsoidInterval(origin, dir, ellipsoid);
  return inside ? entry(inside[0], inside[1], maxDistance) : null;
}

/** The trunk volume of a tree: from the ground into the middle of the canopy. */
export function trunkVolume(tree: TreeBounds): VerticalCylinder {
  return {
    x: tree.x,
    z: tree.z,
    baseY: tree.baseY,
    height: (tree.canopyBottom + tree.height) / 2,
    radius: Math.max(tree.trunkRadius, MIN_TRUNK_AIM_RADIUS_M),
  };
}

/** A tree's canopy for aiming: an ellipsoid cut flat at the lowest leaves and at the top (world Y). */
export interface CanopyVolume {
  readonly ellipsoid: VerticalEllipsoid;
  readonly bottom: number;
  readonly top: number;
}

/**
 * The canopy volume of a tree: an ellipsoid centred between the lowest leaves and the top, `CANOPY_STRETCH` times
 * taller than that span and cut flat at both ends. The result is a rounded barrel: about as wide as the canopy near
 * its bottom (where the lowest leaf blobs are), but never reaching the ground.
 */
export function canopyVolume(tree: TreeBounds): CanopyVolume {
  const bottom = tree.baseY + tree.canopyBottom;
  const top = tree.baseY + tree.height;
  return {
    ellipsoid: {
      x: tree.x,
      y: (bottom + top) / 2,
      z: tree.z,
      radius: tree.canopyRadius,
      halfHeight: ((top - bottom) / 2) * CANOPY_STRETCH,
    },
    bottom,
    top,
  };
}

/** Distance along a ray to where it enters a canopy volume, or `null` within `maxDistance`. `dir` normalised. */
export function rayCanopyDistance(origin: Vec3, dir: Vec3, canopy: CanopyVolume, maxDistance: number): number | null {
  const inside = rayEllipsoidInterval(origin, dir, canopy.ellipsoid);
  if (!inside) return null;
  const slab = clipToSlab(origin, dir, canopy.bottom, canopy.top, inside[0], inside[1]);
  return slab ? entry(slab[0], slab[1], maxDistance) : null;
}

/** Distance along a ray to a tree's trunk or canopy, whichever comes first, or `null` within `maxDistance`. */
export function rayTreeDistance(origin: Vec3, dir: Vec3, tree: TreeBounds, maxDistance: number): number | null {
  const trunk = rayCylinderDistance(origin, dir, trunkVolume(tree), maxDistance);
  const canopy = rayCanopyDistance(origin, dir, canopyVolume(tree), maxDistance);
  if (trunk === null) return canopy;
  return canopy === null ? trunk : Math.min(trunk, canopy);
}

/** Distance along a ray to where it enters a blocker, or `null` within `maxDistance`. `dir` normalised. */
export function rayBlockerDistance(origin: Vec3, dir: Vec3, blocker: Blocker, maxDistance: number): number | null {
  const around = rayColliderInterval(origin, dir, blocker.collider);
  if (!around) return null;
  const slab = clipToSlab(origin, dir, blocker.bottom, blocker.top, around.min, around.max);
  return slab ? entry(slab[0], slab[1], maxDistance) : null;
}

/**
 * Distance along a ray to where it goes below the terrain, or `null` within `maxDistance`. Marches in small steps,
 * then refines by bisection, which is plenty for aiming over gentle hills. 0 when the origin is underground.
 */
export function rayTerrainDistance(
  origin: Vec3,
  dir: Vec3,
  heightAt: (x: number, z: number) => number,
  maxDistance: number,
): number | null {
  const below = (t: number): boolean => origin.y + dir.y * t < heightAt(origin.x + dir.x * t, origin.z + dir.z * t);
  if (below(0)) return 0;
  let previous = 0;
  for (let t = Math.min(TERRAIN_STEP_M, maxDistance); ; t = Math.min(t + TERRAIN_STEP_M, maxDistance)) {
    if (below(t)) {
      let lo = previous;
      let hi = t;
      for (let i = 0; i < 6; i++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    if (t >= maxDistance) return null;
    previous = t;
  }
}

/** How far a ray travels before something in `occlusion` stops it (`maxDistance` when nothing does). */
export function clearDistance(origin: Vec3, dir: Vec3, maxDistance: number, occlusion: Occlusion = {}): number {
  let clear = maxDistance;
  for (const blocker of occlusion.blockers ?? []) {
    const d = rayBlockerDistance(origin, dir, blocker, clear);
    if (d !== null) clear = d;
  }
  if (occlusion.heightAt) {
    const d = rayTerrainDistance(origin, dir, occlusion.heightAt, clear);
    if (d !== null) clear = d;
  }
  return clear;
}

/**
 * The nearest tree whose trunk or canopy the ray enters within `maxDistance`, or `null`. Buildings and the terrain
 * in `occlusion` stop the ray first, so trees behind a wall are not hit.
 */
export function raycastTrees(
  trees: readonly TreeBounds[],
  origin: Vec3,
  dir: Vec3,
  maxDistance: number,
  occlusion: Occlusion = {},
): TreeHit | null {
  const reach = clearDistance(origin, dir, maxDistance, occlusion);
  let best: TreeHit | null = null;
  for (const tree of trees) {
    const distance = rayTreeDistance(origin, dir, tree, best ? best.distance : reach);
    if (distance !== null && (best === null || distance < best.distance)) best = { id: tree.id, distance };
  }
  return best;
}

/**
 * Whether a point lies within a cone around a horizontal axis, without dividing by its distance: `along` is the
 * point's projection on the unit axis, `d2` its squared distance from the apex (> 0) and `cosLimit` the cosine of the
 * half-angle. Narrow cones (half-angle up to π/2) reject everything behind the apex; wider ones accept everything in
 * front of it and the points behind it within the half-angle. Pure.
 */
export function insideCone(along: number, d2: number, cosLimit: number): boolean {
  const limit2 = cosLimit * cosLimit * d2;
  if (cosLimit >= 0) return along > 0 && along * along >= limit2;
  return along >= 0 || along * along <= limit2;
}

/** Options for {@link createGroveIndex}. */
export interface GroveIndexOptions {
  readonly layout: GroveLayout;
  /** The aiming shape of a tree (position, ground height and canopy size). Called only for trees near a ray. */
  readonly boundsOf: (id: number) => TreeBounds;
  /** The widest canopy of any tree, in metres: how far from a ray a tree may be and still be hit. */
  readonly maxCanopyRadius: number;
  /** What blocks the aim ray (buildings, terrain). */
  readonly occlusion?: Occlusion;
  /** Which trees still have olives (from the store). Needed by `withOlives` queries. */
  readonly olives?: OliveLookup;
}

/** Where the index reads which trees still have olives, for `withOlives` queries. */
export interface OliveLookup {
  /** Whether a tree has olives left. */
  readonly hasOlives: (id: number) => boolean;
  /**
   * Trees with olives left in a chunk, so queries skip empty chunks and copy full ones without testing each tree.
   * Optional: without it every tree is tested with `hasOlives`.
   */
  readonly chunkLiveTrees?: (chunk: number) => number;
}

/** Filters for the radius and cone queries. */
export interface AreaQueryOptions {
  /**
   * Only trees that still have olives. Needs {@link GroveIndexOptions.olives}: a query with it set on an index built
   * without one throws, rather than silently returning every tree.
   */
  readonly withOlives?: boolean;
}

/**
 * Queries on the whole grove. The id lists returned by the area queries are views into a buffer the index reuses:
 * read (or copy) them before the next query.
 */
export interface GroveIndex {
  readonly layout: GroveLayout;
  /** The aiming shape of a tree. */
  readonly byId: (id: number) => TreeBounds;
  /** The nearest tree hit by a ray within `maxDistance` (`dir` normalised), stopped by buildings and terrain. */
  readonly raycast: (origin: Vec3, dir: Vec3, maxDistance: number) => TreeHit | null;
  /** Ids of the trees whose trunk is within `radius` of (`x`, `z`) on the ground plane, in chunk order. */
  readonly treesInRadius: (x: number, z: number, radius: number, options?: AreaQueryOptions) => Uint32Array;
  /**
   * Ids of the trees within `range` of `origin` on the ground plane and within `halfAngle` of the horizontal part of
   * `dir`. A direction pointing almost straight up or down counts as every direction.
   */
  readonly treesInCone: (
    origin: Vec3,
    dir: Vec3,
    halfAngle: number,
    range: number,
    options?: AreaQueryOptions,
  ) => Uint32Array;
  /** The `count` trees nearest to (`x`, `z`), nearest first, searching at most `maxRadius` away. */
  readonly nearestTrees: (x: number, z: number, count: number, maxRadius: number) => Uint32Array;
}

/** Creates the grove index. Pure: it only reads the layout and the injected callbacks. */
export function createGroveIndex(options: GroveIndexOptions): GroveIndex {
  const { layout, boundsOf, maxCanopyRadius } = options;
  const { positions, chunkOffsets, chunkTreeIds, chunkGrid, chunkSize, chunkOrigin } = layout;
  const olives = options.olives;
  const chunkLive = olives?.chunkLiveTrees;
  let buffer = new Uint32Array(4096);

  const push = (count: number, id: number): number => {
    if (count >= buffer.length) {
      const bigger = new Uint32Array(buffer.length * 2);
      bigger.set(buffer);
      buffer = bigger;
    }
    buffer[count] = id;
    return count + 1;
  };

  const cellRange = (min: number, max: number): readonly [number, number] => [
    Math.max(0, Math.floor((min - chunkOrigin) / chunkSize)),
    Math.min(chunkGrid - 1, Math.floor((max - chunkOrigin) / chunkSize)),
  ];

  /**
   * Visits the trees of the chunks within `radius` of (`x`, `z`). `accept` decides per tree; chunks entirely inside
   * the circle pass `inside = true` so the caller can skip the distance test.
   */
  const forChunksInCircle = (
    x: number,
    z: number,
    radius: number,
    withOlives: boolean,
    visit: (chunk: number, inside: boolean) => void,
  ): void => {
    const [cx0, cx1] = cellRange(x - radius, x + radius);
    const [cz0, cz1] = cellRange(z - radius, z + radius);
    const r2 = radius * radius;
    for (let cz = cz0; cz <= cz1; cz++) {
      const minZ = chunkOrigin + cz * chunkSize;
      const dz = Math.max(minZ - z, 0, z - (minZ + chunkSize));
      const farZ = Math.max(Math.abs(z - minZ), Math.abs(z - minZ - chunkSize));
      for (let cx = cx0; cx <= cx1; cx++) {
        const chunk = cz * chunkGrid + cx;
        if ((chunkOffsets[chunk + 1] ?? 0) === (chunkOffsets[chunk] ?? 0)) continue;
        if (withOlives && chunkLive && chunkLive(chunk) === 0) continue;
        const minX = chunkOrigin + cx * chunkSize;
        const dx = Math.max(minX - x, 0, x - (minX + chunkSize));
        if (dx * dx + dz * dz > r2) continue;
        const farX = Math.max(Math.abs(x - minX), Math.abs(x - minX - chunkSize));
        visit(chunk, farX * farX + farZ * farZ <= r2);
      }
    }
  };

  /** The `withOlives` filter of a query, or `null` when the query does not filter. Throws without a lookup. */
  const oliveFilter = (query: AreaQueryOptions): ((id: number) => boolean) | null => {
    if (query.withOlives !== true) return null;
    if (!olives) throw new Error('A withOlives query needs createGroveIndex({ olives })');
    return olives.hasOlives;
  };

  const treesInRadius = (x: number, z: number, radius: number, query: AreaQueryOptions = {}): Uint32Array => {
    const hasOlives = oliveFilter(query);
    const withOlives = hasOlives !== null;
    const r2 = radius * radius;
    let count = 0;
    forChunksInCircle(x, z, radius, withOlives, (chunk, inside) => {
      const start = chunkOffsets[chunk] ?? 0;
      const end = chunkOffsets[chunk + 1] ?? 0;
      // A chunk fully inside whose trees all have olives is copied as it is.
      const allLive = !withOlives || (chunkLive !== undefined && chunkLive(chunk) === end - start);
      for (let k = start; k < end; k++) {
        const id = chunkTreeIds[k] ?? 0;
        if (!inside) {
          const dx = (positions[id * 2] ?? 0) - x;
          const dz = (positions[id * 2 + 1] ?? 0) - z;
          if (dx * dx + dz * dz > r2) continue;
        }
        if (!allLive && hasOlives && !hasOlives(id)) continue;
        count = push(count, id);
      }
    });
    return buffer.subarray(0, count);
  };

  const treesInCone = (
    origin: Vec3,
    dir: Vec3,
    halfAngle: number,
    range: number,
    query: AreaQueryOptions = {},
  ): Uint32Array => {
    const flat = Math.hypot(dir.x, dir.z);
    if (flat < 1e-3 || halfAngle >= Math.PI) return treesInRadius(origin.x, origin.z, range, query);
    const ux = dir.x / flat;
    const uz = dir.z / flat;
    const cosLimit = Math.cos(Math.max(0, halfAngle));
    const hasOlives = oliveFilter(query);
    const withOlives = hasOlives !== null;
    const r2 = range * range;
    let count = 0;
    forChunksInCircle(origin.x, origin.z, range, withOlives, (chunk) => {
      for (let k = chunkOffsets[chunk] ?? 0, end = chunkOffsets[chunk + 1] ?? 0; k < end; k++) {
        const id = chunkTreeIds[k] ?? 0;
        const dx = (positions[id * 2] ?? 0) - origin.x;
        const dz = (positions[id * 2 + 1] ?? 0) - origin.z;
        const d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;
        if (d2 > 1e-12 && !insideCone(dx * ux + dz * uz, d2, cosLimit)) continue;
        if (hasOlives && !hasOlives(id)) continue;
        count = push(count, id);
      }
    });
    return buffer.subarray(0, count);
  };

  const raycast = (origin: Vec3, dir: Vec3, maxDistance: number): TreeHit | null => {
    const reach = clearDistance(origin, dir, maxDistance, options.occlusion);
    const endX = origin.x + dir.x * reach;
    const endZ = origin.z + dir.z * reach;
    const margin = maxCanopyRadius + MIN_TRUNK_AIM_RADIUS_M;
    const [cx0, cx1] = cellRange(Math.min(origin.x, endX) - margin, Math.max(origin.x, endX) + margin);
    const [cz0, cz1] = cellRange(Math.min(origin.z, endZ) - margin, Math.max(origin.z, endZ) + margin);
    const segX = endX - origin.x;
    const segZ = endZ - origin.z;
    const segLength2 = segX * segX + segZ * segZ;
    let best: TreeHit | null = null;
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const chunk = cz * chunkGrid + cx;
        for (let k = chunkOffsets[chunk] ?? 0, end = chunkOffsets[chunk + 1] ?? 0; k < end; k++) {
          const id = chunkTreeIds[k] ?? 0;
          // Broad phase on the ground plane: distance from the trunk to the ray's footprint.
          const px = (positions[id * 2] ?? 0) - origin.x;
          const pz = (positions[id * 2 + 1] ?? 0) - origin.z;
          const t = segLength2 > 1e-12 ? Math.min(1, Math.max(0, (px * segX + pz * segZ) / segLength2)) : 0;
          const ox = px - segX * t;
          const oz = pz - segZ * t;
          if (ox * ox + oz * oz > margin * margin) continue;
          const distance = rayTreeDistance(origin, dir, boundsOf(id), best ? best.distance : reach);
          if (distance !== null && (best === null || distance < best.distance)) best = { id, distance };
        }
      }
    }
    return best;
  };

  const nearestTrees = (x: number, z: number, count: number, maxRadius: number): Uint32Array => {
    if (count <= 0) return buffer.subarray(0, 0);
    // Grow the search circle until it holds enough trees (about four times the area each step).
    let radius = Math.min(maxRadius, Math.max(chunkSize / 2, Math.sqrt(count) * 4));
    let found = treesInRadius(x, z, radius);
    while (found.length < count && radius < maxRadius) {
      radius = Math.min(maxRadius, radius * 2);
      found = treesInRadius(x, z, radius);
    }
    const ids = Array.from(found);
    const d2 = new Map<number, number>();
    for (const id of ids) d2.set(id, ((positions[id * 2] ?? 0) - x) ** 2 + ((positions[id * 2 + 1] ?? 0) - z) ** 2);
    ids.sort((a, b) => (d2.get(a) ?? 0) - (d2.get(b) ?? 0) || a - b);
    const n = Math.min(count, ids.length);
    for (let i = 0; i < n; i++) buffer[i] = ids[i] ?? 0;
    return buffer.subarray(0, n);
  };

  return { layout, byId: boundsOf, raycast, treesInRadius, treesInCone, nearestTrees };
}
