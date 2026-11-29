/**
 * Where the representative olives hang on a tree (docs/GAME_DESIGN.md § 7.1, docs/ART_DIRECTION.md § 4): seeded
 * points on the outside of the canopy, sampled from the tree's own leaf triangles so they sit on the foliage.
 */
import { Vector3, type BufferGeometry } from 'three';
import { mulberry32 } from '../core/rng.ts';

/** A point on the canopy surface and the outward direction there (local space of the tree geometry). */
export interface OliveSlot {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Outward unit normal of the leaf face (used to make popped olives jump away from the tree). */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

/** How far an olive sits outside its leaf face, in metres (about half the displayed olive radius). */
const SURFACE_OFFSET_M = 0.02;

/** Candidates tried per slot before accepting one that another canopy blob covers. */
const MAX_ATTEMPTS = 12;

/**
 * Whether the ray from `origin` along `dir` crosses any of the triangles (flat array, 9 numbers per triangle).
 * Möller–Trumbore, both faces counted.
 */
export function rayHitsAny(origin: Vector3, dir: Vector3, triangles: Float32Array): boolean {
  for (let i = 0; i < triangles.length; i += 9) {
    const ax = triangles[i] ?? 0;
    const ay = triangles[i + 1] ?? 0;
    const az = triangles[i + 2] ?? 0;
    const e1x = (triangles[i + 3] ?? 0) - ax;
    const e1y = (triangles[i + 4] ?? 0) - ay;
    const e1z = (triangles[i + 5] ?? 0) - az;
    const e2x = (triangles[i + 6] ?? 0) - ax;
    const e2y = (triangles[i + 7] ?? 0) - ay;
    const e2z = (triangles[i + 8] ?? 0) - az;
    const px = dir.y * e2z - dir.z * e2y;
    const py = dir.z * e2x - dir.x * e2z;
    const pz = dir.x * e2y - dir.y * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = origin.x - ax;
    const ty = origin.y - ay;
    const tz = origin.z - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v = (dir.x * qx + dir.y * qy + dir.z * qz) * inv;
    if (v < 0 || u + v > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) * inv > 0) return true;
  }
  return false;
}

/**
 * Picks `count` seeded points on the leaf faces of a tree geometry (vertex colour greener than red, as painted by
 * `buildOliveTree`), preferring faces that point outwards or up so the olives are visible. Faces are chosen with a
 * probability proportional to their area, and a point is re-drawn (a few times) when the ray out along its normal
 * crosses another leaf face, which means it is buried inside an overlapping canopy blob. Returns fewer points only
 * when the geometry has no leaf faces.
 */
export function canopyOliveSlots(geometry: BufferGeometry, count: number, seed: number): OliveSlot[] {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  if (count <= 0 || position.count < 3) return [];
  geometry.computeBoundingBox();
  const center = new Vector3();
  geometry.boundingBox?.getCenter(center);

  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const ab = new Vector3();
  const ac = new Vector3();
  const normal = new Vector3();
  const centroid = new Vector3();
  const faces: number[] = [];
  const cumulative: number[] = [];
  const leafTriangles: number[] = [];
  let total = 0;
  for (let face = 0; face < position.count / 3; face++) {
    const i = face * 3;
    if (color && color.getY(i) <= color.getX(i)) continue; // bark is redder than it is green
    for (let v = 0; v < 3; v++) leafTriangles.push(position.getX(i + v), position.getY(i + v), position.getZ(i + v));
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a));
    const area = normal.length() / 2;
    if (area <= 1e-9) continue;
    normal.normalize();
    centroid.copy(a).add(b).add(c).divideScalar(3);
    const outward = (centroid.x - center.x) * normal.x + (centroid.z - center.z) * normal.z;
    if (normal.y < -0.2 || (outward < 0 && normal.y < 0.5)) continue;
    total += area;
    faces.push(face);
    cumulative.push(total);
  }
  if (faces.length === 0) return [];

  const occluders = new Float32Array(leafTriangles);
  const rng = mulberry32(seed);
  const slots: OliveSlot[] = [];
  const point = new Vector3();
  const probe = new Vector3();
  for (let n = 0; n < count; n++) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const slot = drawSlot();
      point.set(slot.x, slot.y, slot.z);
      probe.copy(point).addScaledVector(normal.set(slot.nx, slot.ny, slot.nz), 0.03);
      if (attempt === MAX_ATTEMPTS - 1 || !rayHitsAny(probe, normal, occluders)) {
        slots.push(slot);
        break;
      }
    }
  }
  return slots;

  /** Draws one candidate point on a leaf face. */
  function drawSlot(): OliveSlot {
    const target = rng() * total;
    let lo = 0;
    let hi = cumulative.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((cumulative[mid] ?? 0) < target) lo = mid + 1;
      else hi = mid;
    }
    const i = (faces[lo] ?? 0) * 3;
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    normal.crossVectors(ab.subVectors(b, a), ac.subVectors(c, a)).normalize();
    // Uniform point in the triangle.
    let u = rng();
    let v = rng();
    if (u + v > 1) {
      u = 1 - u;
      v = 1 - v;
    }
    const x = a.x + ab.x * u + ac.x * v + normal.x * SURFACE_OFFSET_M;
    const y = a.y + ab.y * u + ac.y * v + normal.y * SURFACE_OFFSET_M;
    const z = a.z + ab.z * u + ac.z * v + normal.z * SURFACE_OFFSET_M;
    return { x, y, z, nx: normal.x, ny: normal.y, nz: normal.z };
  }
}

/** Slots already placed, per geometry, then per `count:seed`. Weak, so disposed geometries are forgotten. */
const slotCache = new WeakMap<BufferGeometry, Map<string, readonly OliveSlot[]>>();

/**
 * {@link canopyOliveSlots}, computed once per geometry, count and seed and then reused. Trees that share a geometry
 * (the Zone 1 variants) pass the same seed, so the ray tests against the leaf triangles run once per geometry
 * instead of once per tree. The returned array is shared: do not change it.
 */
export function cachedCanopyOliveSlots(geometry: BufferGeometry, count: number, seed: number): readonly OliveSlot[] {
  let byKey = slotCache.get(geometry);
  if (!byKey) {
    byKey = new Map();
    slotCache.set(geometry, byKey);
  }
  const key = `${count}:${seed}`;
  let slots = byKey.get(key);
  if (!slots) {
    slots = canopyOliveSlots(geometry, count, seed);
    byKey.set(key, slots);
  }
  return slots;
}
