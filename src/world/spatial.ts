/**
 * Spatial queries on trees (docs/ARCHITECTURE.md § 5.3). Phase 3 only needs a ray against the few trees around the
 * base; the chunked version for the whole grove arrives with the layout in Phase 4.
 *
 * A tree is aimed at through a canopy-shaped volume: a thin vertical cylinder for the trunk and a flat-bottomed
 * ellipsoid for the crown, so the bare ground under and around a tree is not a hit. Buildings (as 2D colliders with a height) and the
 * terrain block the ray.
 *
 * Pure math on plain objects: no three.js.
 */
import { rayColliderInterval, type Collider } from '../core/collision.ts';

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
