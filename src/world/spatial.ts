/**
 * Spatial queries on trees (docs/ARCHITECTURE.md § 5.3). Phase 3 only needs a ray against the bounding cylinders
 * of the few trees around the base; the chunked version for the whole grove arrives with the layout in Phase 4.
 *
 * Pure math on plain objects: no three.js.
 */

/** A point or direction in world space (metres, +Y up). */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** A vertical cylinder that bounds a tree: centred on (`x`, `z`), from `baseY` up to `baseY + height`. */
export interface TreeBounds {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Ground height at the trunk. */
  readonly baseY: number;
  /** Height of the cylinder (the tree's height). */
  readonly height: number;
  /** Radius of the cylinder (the canopy radius). */
  readonly radius: number;
}

/** The nearest tree hit by a ray. */
export interface TreeHit {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  /** Distance along the ray to the entry point, in metres (0 when the ray starts inside the cylinder). */
  readonly distance: number;
}

/**
 * Distance along a ray to where it enters a bounded vertical cylinder, or `null` when it misses within `maxDistance`.
 * `dir` must be normalised. A ray that starts inside the cylinder hits at distance 0.
 */
export function rayCylinderDistance(origin: Vec3, dir: Vec3, cylinder: TreeBounds, maxDistance: number): number | null {
  const top = cylinder.baseY + cylinder.height;
  const ox = origin.x - cylinder.x;
  const oz = origin.z - cylinder.z;
  const r2 = cylinder.radius * cylinder.radius;

  // Interval of t where the ray is within the infinite cylinder (horizontal part).
  let tMin: number;
  let tMax: number;
  const a = dir.x * dir.x + dir.z * dir.z;
  const c = ox * ox + oz * oz - r2;
  if (a < 1e-12) {
    if (c > 0) return null; // vertical ray outside the circle
    tMin = -Infinity;
    tMax = Infinity;
  } else {
    const b = ox * dir.x + oz * dir.z;
    const disc = b * b - a * c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    tMin = (-b - root) / a;
    tMax = (-b + root) / a;
  }

  // Intersect with the slab between the base and the top.
  if (Math.abs(dir.y) < 1e-12) {
    if (origin.y < cylinder.baseY || origin.y > top) return null;
  } else {
    const t1 = (cylinder.baseY - origin.y) / dir.y;
    const t2 = (top - origin.y) / dir.y;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  if (tMax < tMin || tMax < 0) return null;
  const t = Math.max(tMin, 0);
  return t <= maxDistance ? t : null;
}

/** The nearest tree whose bounding cylinder the ray enters within `maxDistance`, or `null`. */
export function raycastTrees(
  trees: readonly TreeBounds[],
  origin: Vec3,
  dir: Vec3,
  maxDistance: number,
): TreeHit | null {
  let best: TreeHit | null = null;
  for (const tree of trees) {
    const distance = rayCylinderDistance(origin, dir, tree, maxDistance);
    if (distance !== null && (best === null || distance < best.distance)) best = { id: tree.id, distance };
  }
  return best;
}
