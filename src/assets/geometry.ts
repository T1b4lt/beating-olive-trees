/**
 * Shared helpers for the procedural asset builders.
 *
 * Every builder produces non-indexed geometry with exactly `position`, `normal` and `color` attributes, so any parts
 * can be merged with `mergeGeometries` into one draw call. Colours are per triangle (each face gets one colour),
 * which together with `flatShading` gives the faceted low-poly look. Nothing here touches the DOM or WebGL.
 */
import {
  BufferAttribute,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type ColorRepresentation,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hashInt, hashToUnit } from '../core/rng.ts';

/** Placement of a part: position, Euler rotation (radians, 'XYZ' order) and scale. */
export interface PartTransform {
  readonly position?: readonly [number, number, number];
  readonly rotation?: readonly [number, number, number];
  readonly scale?: readonly [number, number, number];
}

/** Builds the matrix for a {@link PartTransform}. */
export function transformMatrix(transform: PartTransform): Matrix4 {
  const [px, py, pz] = transform.position ?? [0, 0, 0];
  const [rx, ry, rz] = transform.rotation ?? [0, 0, 0];
  const [sx, sy, sz] = transform.scale ?? [1, 1, 1];
  const rotation = new Quaternion().setFromEuler(new Euler(rx, ry, rz));
  return new Matrix4().compose(new Vector3(px, py, pz), rotation, new Vector3(sx, sy, sz));
}

/**
 * Turns any three.js geometry into a mergeable part: non-indexed, only `position` / `normal` / `color`, optionally
 * transformed, and painted in one colour. The input geometry is consumed (disposed if a copy was made).
 */
export function part(
  geometry: BufferGeometry,
  color: ColorRepresentation,
  transform: PartTransform = {},
): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  for (const name of Object.keys(flat.attributes)) {
    if (name !== 'position') flat.deleteAttribute(name);
  }
  flat.clearGroups();
  flat.applyMatrix4(transformMatrix(transform));
  flat.computeVertexNormals();
  paint(flat, color);
  return flat;
}

/** Paints every vertex of a geometry in one colour (creating the `color` attribute if needed). */
export function paint(geometry: BufferGeometry, color: ColorRepresentation): BufferGeometry {
  const c = new Color(color);
  return paintFaces(geometry, () => c);
}

/**
 * Paints each triangle with the colour returned by `pick(faceIndex, centroid, normal)`. The geometry must be
 * non-indexed. Returning the same `Color` instance for many faces is fine.
 */
export function paintFaces(
  geometry: BufferGeometry,
  pick: (face: number, centroid: Vector3, normal: Vector3) => Color,
): BufferGeometry {
  const position = geometry.getAttribute('position');
  const count = position.count;
  const colors = new Float32Array(count * 3);
  const a = new Vector3();
  const b = new Vector3();
  const c = new Vector3();
  const centroid = new Vector3();
  const normal = new Vector3();
  for (let face = 0; face < count / 3; face++) {
    const i = face * 3;
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    centroid.copy(a).add(b).add(c).divideScalar(3);
    normal.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const color = pick(face, centroid, normal);
    for (let v = 0; v < 3; v++) {
      colors[(i + v) * 3] = color.r;
      colors[(i + v) * 3 + 1] = color.g;
      colors[(i + v) * 3 + 2] = color.b;
    }
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  return geometry;
}

/**
 * Moves every vertex by a random offset of up to `amount` metres per axis. The offset is hashed from the vertex's
 * original position, so vertices shared by neighbouring triangles move together and the surface never cracks.
 */
export function jitterVertices(geometry: BufferGeometry, amount: number, seed: number): BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    // Quantise to 0.1 mm so floating-point noise between duplicates does not change the hash.
    const key = hashInt(
      seed ^ hashInt(Math.round(x * 1e4) ^ hashInt(Math.round(y * 1e4) ^ hashInt(Math.round(z * 1e4)))),
    );
    const offset = (salt: number): number => (hashToUnit(hashInt(key + salt)) * 2 - 1) * amount;
    position.setXYZ(i, x + offset(1), y + offset(2), z + offset(3));
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * A cylinder (a part) from point `a` to point `b` with radii `radiusA` at `a` and `radiusB` at `b`. Handy for poles,
 * legs, pillars and booms that do not run along an axis. `heightSegments` splits it lengthwise (for limbs and
 * sleeves that are jittered or shaded in bands).
 */
export function segment(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  radiusA: number,
  radiusB: number,
  sides: number,
  color: ColorRepresentation,
  heightSegments = 1,
): BufferGeometry {
  const from = new Vector3(...a);
  const to = new Vector3(...b);
  const axis = to.clone().sub(from);
  const length = Math.max(axis.length(), 1e-6);
  // CylinderGeometry's top is at +Y: radiusB goes on top, so the cylinder points from `a` to `b`.
  const geometry = new CylinderGeometry(radiusB, radiusA, length, sides, heightSegments);
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize());
  const euler = new Euler().setFromQuaternion(rotation);
  const mid = from.add(to).multiplyScalar(0.5);
  return part(geometry, color, { position: [mid.x, mid.y, mid.z], rotation: [euler.x, euler.y, euler.z] });
}

/** Merges parts into one geometry and disposes the inputs. Throws if the parts are not compatible. */
export function mergeParts(parts: readonly BufferGeometry[]): BufferGeometry {
  if (parts.length === 0) throw new Error('mergeParts: no parts');
  // mergeGeometries returns null (with a console error) when attributes differ; fail loudly instead.
  const merged: BufferGeometry | null = mergeGeometries([...parts], false);
  if (!merged) throw new Error('mergeParts: parts have incompatible attributes');
  for (const p of parts) p.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Number of triangles in a geometry (indexed or not). */
export function triangleCount(geometry: BufferGeometry): number {
  return geometry.index ? geometry.index.count / 3 : geometry.getAttribute('position').count / 3;
}

/** True when any position component is NaN or infinite. Used by the builder smoke tests. */
export function hasInvalidPositions(geometry: BufferGeometry): boolean {
  const array = geometry.getAttribute('position').array;
  for (const value of array) {
    if (!Number.isFinite(value)) return true;
  }
  return false;
}

/** Multiplies a colour's brightness by `factor` (a new `Color`). */
export function shade(color: ColorRepresentation, factor: number): Color {
  return new Color(color).multiplyScalar(factor);
}

/** Mixes two colours: `t` = 0 gives `a`, 1 gives `b` (a new `Color`). */
export function mix(a: ColorRepresentation, b: ColorRepresentation, t: number): Color {
  return new Color(a).lerp(new Color(b), t);
}

/** Reverses the winding of every triangle (non-indexed), so the faces point the other way. */
export function flipWinding(geometry: BufferGeometry): BufferGeometry {
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(name);
    const size = attribute.itemSize;
    const array = attribute.array;
    for (let i = 0; i < attribute.count; i += 3) {
      for (let k = 0; k < size; k++) {
        const a = (i + 1) * size + k;
        const b = (i + 2) * size + k;
        const tmp = array[a] as number;
        array[a] = array[b] as number;
        array[b] = tmp;
      }
    }
    attribute.needsUpdate = true;
  }
  geometry.computeVertexNormals();
  return geometry;
}
