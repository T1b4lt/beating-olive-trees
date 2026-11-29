/**
 * Simple 2D (top-down, XZ plane) collision for the first-person controller.
 *
 * The world only needs a handful of static colliders: circles for tree trunks and oriented boxes for buildings and
 * props. The player is a circle; overlaps are resolved by pushing it out along the shortest direction, which makes
 * it slide along walls. Pure math, no three.js.
 */

/** A vertical cylinder seen from above (tree trunks, posts, the silo). */
export interface CircleCollider {
  readonly kind: 'circle';
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** A box seen from above, rotated by `angle` radians around the vertical axis (three.js Y rotation). */
export interface BoxCollider {
  readonly kind: 'box';
  readonly x: number;
  readonly z: number;
  readonly halfX: number;
  readonly halfZ: number;
  readonly angle: number;
}

/** Any static collider. */
export type Collider = CircleCollider | BoxCollider;

/** A position on the XZ plane. */
export interface Point2 {
  readonly x: number;
  readonly z: number;
}

/** Creates a circle collider. */
export function circleCollider(x: number, z: number, radius: number): CircleCollider {
  return { kind: 'circle', x, z, radius };
}

/** Creates a box collider centred on (`x`, `z`), with full sizes `width` (local X) and `depth` (local Z). */
export function boxCollider(x: number, z: number, width: number, depth: number, angle = 0): BoxCollider {
  return { kind: 'box', x, z, halfX: width / 2, halfZ: depth / 2, angle };
}

/**
 * Moves a collider defined in an object's local space into world space, for an object placed at (`x`, `z`) and
 * rotated by `angle` around Y. The rotation matches three.js: local +Z maps to (sin a, cos a).
 */
export function transformCollider(collider: Collider, x: number, z: number, angle: number): Collider {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const wx = x + collider.x * cos + collider.z * sin;
  const wz = z - collider.x * sin + collider.z * cos;
  if (collider.kind === 'circle') return { ...collider, x: wx, z: wz };
  return { ...collider, x: wx, z: wz, angle: collider.angle + angle };
}

/**
 * Pushes a circle of `radius` at `point` out of one collider. Returns the corrected position, or `null` when there
 * is no overlap.
 */
export function pushOutOfCollider(point: Point2, radius: number, collider: Collider): Point2 | null {
  if (collider.kind === 'circle') {
    const dx = point.x - collider.x;
    const dz = point.z - collider.z;
    const minDist = radius + collider.radius;
    const distSq = dx * dx + dz * dz;
    if (distSq >= minDist * minDist) return null;
    const dist = Math.sqrt(distSq);
    // Exactly at the centre: push along +Z so the result is still deterministic.
    if (dist < 1e-9) return { x: collider.x, z: collider.z + minDist };
    const scale = minDist / dist;
    return { x: collider.x + dx * scale, z: collider.z + dz * scale };
  }

  // Into the box's local frame (inverse rotation).
  const cos = Math.cos(collider.angle);
  const sin = Math.sin(collider.angle);
  const dx = point.x - collider.x;
  const dz = point.z - collider.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;

  const cx = Math.min(Math.max(lx, -collider.halfX), collider.halfX);
  const cz = Math.min(Math.max(lz, -collider.halfZ), collider.halfZ);
  let ox = lx - cx;
  let oz = lz - cz;
  const distSq = ox * ox + oz * oz;

  let nx: number;
  let nz: number;
  if (distSq > 1e-18) {
    // Centre outside the box: push away from the closest point.
    if (distSq >= radius * radius) return null;
    const dist = Math.sqrt(distSq);
    const scale = radius / dist;
    nx = cx + ox * scale;
    nz = cz + oz * scale;
  } else {
    // Centre inside the box: leave through the nearest face.
    const penX = collider.halfX - Math.abs(lx);
    const penZ = collider.halfZ - Math.abs(lz);
    ox = lx >= 0 ? 1 : -1;
    oz = lz >= 0 ? 1 : -1;
    if (penX < penZ) {
      nx = ox * (collider.halfX + radius);
      nz = lz;
    } else {
      nx = lx;
      nz = oz * (collider.halfZ + radius);
    }
  }

  // Back to world space.
  return { x: collider.x + nx * cos + nz * sin, z: collider.z - nx * sin + nz * cos };
}

/**
 * Resolves a circle against every collider, repeating a few passes so corners between two colliders settle.
 * Returns the corrected position (the input when nothing overlaps).
 */
export function resolveCollisions(point: Point2, radius: number, colliders: readonly Collider[], passes = 3): Point2 {
  let current = point;
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (const collider of colliders) {
      const pushed = pushOutOfCollider(current, radius, collider);
      if (pushed) {
        current = pushed;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return current;
}

/** True when a circle at `point` overlaps any collider. */
export function overlapsAny(point: Point2, radius: number, colliders: readonly Collider[]): boolean {
  return colliders.some((collider) => pushOutOfCollider(point, radius, collider) !== null);
}

/** True when `point` is inside a collider (on the XZ plane; the boundary counts as inside). */
export function containsPoint(collider: Collider, point: Point2): boolean {
  const dx = point.x - collider.x;
  const dz = point.z - collider.z;
  if (collider.kind === 'circle') return dx * dx + dz * dz <= collider.radius * collider.radius;
  const cos = Math.cos(collider.angle);
  const sin = Math.sin(collider.angle);
  return Math.abs(dx * cos - dz * sin) <= collider.halfX && Math.abs(dx * sin + dz * cos) <= collider.halfZ;
}

/** A parameter interval `[min, max]` along a ray. */
export interface RayInterval {
  readonly min: number;
  readonly max: number;
}

/**
 * Where a ray `origin + t · dir` (only its X and Z are used; `dir` need not be normalised) is inside a collider seen
 * from above, as an interval of `t` (unbounded for a vertical ray inside the shape), or `null` when it never is.
 * Negative values are behind the origin; callers clip them.
 */
export function rayColliderInterval(
  origin: Point2,
  dir: { readonly x: number; readonly z: number },
  collider: Collider,
): RayInterval | null {
  const ox = origin.x - collider.x;
  const oz = origin.z - collider.z;
  if (collider.kind === 'circle') {
    const a = dir.x * dir.x + dir.z * dir.z;
    const c = ox * ox + oz * oz - collider.radius * collider.radius;
    if (a < 1e-12) return c <= 0 ? { min: -Infinity, max: Infinity } : null;
    const b = ox * dir.x + oz * dir.z;
    const disc = b * b - a * c;
    if (disc < 0) return null;
    const root = Math.sqrt(disc);
    return { min: (-b - root) / a, max: (-b + root) / a };
  }
  // Into the box's local frame (same inverse rotation as `pushOutOfCollider`), then a slab test per axis.
  const cos = Math.cos(collider.angle);
  const sin = Math.sin(collider.angle);
  let min = -Infinity;
  let max = Infinity;
  const axes: readonly (readonly [number, number, number])[] = [
    [ox * cos - oz * sin, dir.x * cos - dir.z * sin, collider.halfX],
    [ox * sin + oz * cos, dir.x * sin + dir.z * cos, collider.halfZ],
  ];
  for (const [o, d, half] of axes) {
    if (Math.abs(d) < 1e-12) {
      if (Math.abs(o) > half) return null;
      continue;
    }
    const t1 = (-half - o) / d;
    const t2 = (half - o) / d;
    min = Math.max(min, Math.min(t1, t2));
    max = Math.min(max, Math.max(t1, t2));
  }
  return max >= min ? { min, max } : null;
}
