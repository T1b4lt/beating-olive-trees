/**
 * Seeded olive tree builder (docs/ART_DIRECTION.md § 4, "Olive tree (near)" and "(mid)").
 *
 * - **Near LOD**: a twisted, tapered, gnarled, solid (outward-facing, capped) trunk of 2–3 segments that splits into 2–3 limbs, under a wide canopy
 *   of 5–9 jittered, vertically squashed icosahedrons. About 300–600 triangles, one merged geometry.
 * - **Mid LOD**: one tapered four-sided trunk plus 2 canopy blobs, 48 triangles (up to 40,000 of them are drawn).
 *
 * Both LODs share the seeded proportions (height, canopy size), so the swap between them is not noticeable through
 * fog. The tree's origin is the centre of the trunk at ground level.
 */
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';
import { mulberry32, randomInt, randomRange, type Rng } from '../core/rng.ts';
import { jitterVertices, mergeParts, mix, paintFaces, part } from './geometry.ts';
import { PALETTE } from './palette.ts';

/** Level of detail of a tree. */
export type TreeLod = 'near' | 'mid';

/** Options for {@link buildOliveTree}. */
export interface OliveTreeOptions {
  readonly lod?: TreeLod;
  /** Uniform size multiplier (1 = a typical grove tree about 4 m tall). */
  readonly scale?: number;
  /** Extra silver in the canopy, 0–1 (harvested trees, the Elder Grove). */
  readonly silver?: number;
  /** Trunk width multiplier (Elder trees have wider, older trunks). Does not change the seeded proportions. */
  readonly trunkWidth?: number;
}

/** A built tree plus the numbers gameplay needs (collision, aiming). */
export interface OliveTreeAsset {
  readonly geometry: BufferGeometry;
  /** Trunk radius at chest height, for the collision circle. */
  readonly trunkRadius: number;
  /** Total height, in metres. */
  readonly height: number;
  /** Horizontal radius of the canopy, in metres. */
  readonly canopyRadius: number;
  /** Height of the lowest leaves, in metres: where the canopy starts (for aiming). */
  readonly canopyBottom: number;
}

/** Seeded proportions shared by both LODs. */
interface TreeShape {
  readonly trunkHeight: number;
  readonly trunkRadius: number;
  readonly segments: number;
  readonly lean: Vector3;
  readonly canopyRadius: number;
  readonly canopyHeight: number;
  readonly limbs: number;
  readonly silver: number;
}

/** Draws the shared proportions. The order of `rng` calls defines the variant, so do not reorder them. */
function drawShape(rng: Rng, silver: number): TreeShape {
  const angle = randomRange(rng, 0, Math.PI * 2);
  const leanAmount = randomRange(rng, 0.15, 0.45);
  return {
    trunkHeight: randomRange(rng, 1.35, 1.8),
    trunkRadius: randomRange(rng, 0.24, 0.34),
    segments: randomInt(rng, 2, 4),
    lean: new Vector3(Math.cos(angle) * leanAmount, 0, Math.sin(angle) * leanAmount),
    canopyRadius: randomRange(rng, 1.9, 2.5),
    canopyHeight: randomRange(rng, 1.4, 1.9),
    limbs: randomInt(rng, 2, 4),
    silver: Math.min(1, randomRange(rng, 0, 0.3) + silver),
  };
}

/**
 * A tube along `points` with `sides` sides, built directly as non-indexed triangles. Each ring is rotated by
 * `twist` radians more than the previous one, and every ring vertex gets a seeded radius jitter (`gnarl`), which
 * makes the bark look twisted. Faces wind counter-clockwise seen from outside, so they point outwards and survive
 * back-face culling. With `capEnd` the last ring is closed with a fan to its centre (trunk tops and limb tips, which
 * can be seen from below); the first ring is left open (buried in the ground or inside the trunk).
 */
function twistedTube(
  points: readonly Vector3[],
  radii: readonly number[],
  sides: number,
  twist: number,
  gnarl: number,
  rng: Rng,
  capEnd = false,
): BufferGeometry {
  const rings: Vector3[][] = [];
  const reference = new Vector3();
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Vector3;
    const next = points[Math.min(i + 1, points.length - 1)] as Vector3;
    const prev = points[Math.max(i - 1, 0)] as Vector3;
    const tangent = new Vector3().subVectors(next, prev).normalize();
    reference.set(1, 0, 0);
    if (Math.abs(tangent.dot(reference)) > 0.9) reference.set(0, 0, 1);
    const u = new Vector3().crossVectors(tangent, reference).normalize();
    const v = new Vector3().crossVectors(tangent, u).normalize();
    const radius = radii[i] ?? 0.1;
    const ring: Vector3[] = [];
    for (let j = 0; j < sides; j++) {
      const theta = (j / sides) * Math.PI * 2 + twist * i;
      const r = radius * (1 + randomRange(rng, -gnarl, gnarl));
      ring.push(
        p
          .clone()
          .addScaledVector(u, Math.cos(theta) * r)
          .addScaledVector(v, Math.sin(theta) * r),
      );
    }
    rings.push(ring);
  }

  const positions: number[] = [];
  const pushTri = (a: Vector3, b: Vector3, c: Vector3): void => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    const lower = rings[i] as Vector3[];
    const upper = rings[i + 1] as Vector3[];
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides;
      const a = lower[j] as Vector3;
      const b = lower[k] as Vector3;
      const c = upper[k] as Vector3;
      const d = upper[j] as Vector3;
      pushTri(a, b, c);
      pushTri(a, c, d);
    }
  }
  if (capEnd) {
    const last = rings[rings.length - 1] as Vector3[];
    const centre = (points[points.length - 1] as Vector3).clone();
    for (let j = 0; j < sides; j++) pushTri(centre, last[j] as Vector3, last[(j + 1) % sides] as Vector3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Bark colour with a slight per-face variation. */
function paintBark(geometry: BufferGeometry, rng: Rng): BufferGeometry {
  const base = new Color(PALETTE.trunk);
  const color = new Color();
  return paintFaces(geometry, () => color.copy(base).multiplyScalar(randomRange(rng, 0.85, 1.1)));
}

/** Leaf colour: palette green mixed towards silver, darker underneath, lighter on top, per-face variation. */
function paintLeaves(geometry: BufferGeometry, rng: Rng, silver: number): BufferGeometry {
  const color = new Color();
  return paintFaces(geometry, (_face, _centroid, normal) => {
    const t = Math.min(1, silver + randomRange(rng, 0, 0.25));
    color.copy(mix(PALETTE.leaf, PALETTE.leafSilver, t));
    const light = normal.y < -0.25 ? 0.62 : normal.y > 0.5 ? 1.08 : 0.92;
    return color.multiplyScalar(light * randomRange(rng, 0.92, 1.06));
  });
}

/** One canopy blob: an icosahedron squashed vertically, jittered and painted. */
function canopyBlob(
  center: Vector3,
  radius: number,
  squash: number,
  detail: 0 | 1,
  seed: number,
  rng: Rng,
  silver: number,
): BufferGeometry {
  const blob = part(new IcosahedronGeometry(radius, detail), '#FFFFFF', {
    position: [center.x, center.y, center.z],
    scale: [1, squash, 1],
    rotation: [0, randomRange(rng, 0, Math.PI), 0],
  });
  jitterVertices(blob, radius * (detail === 1 ? 0.12 : 0.08), seed);
  return paintLeaves(blob, rng, silver);
}

/** The trunk's central path: a leaning, wobbling polyline from the ground to the crown. */
function trunkPath(shape: TreeShape, scale: number, segments: number, rng: Rng): Vector3[] {
  const points: Vector3[] = [new Vector3(0, -0.15 * scale, 0)];
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const wobble = new Vector3(randomRange(rng, -0.12, 0.12), 0, randomRange(rng, -0.12, 0.12)).multiplyScalar(scale);
    points.push(
      new Vector3(0, shape.trunkHeight * t * scale, 0).addScaledVector(shape.lean, t * t * scale).add(wobble),
    );
  }
  return points;
}

/** Near LOD: twisted trunk, limbs and 5–9 canopy blobs. */
function buildNear(seed: number, shape: TreeShape, scale: number, rng: Rng): BufferGeometry {
  const parts: BufferGeometry[] = [];

  // Trunk: flared at the base, tapering up.
  const path = trunkPath(shape, scale, shape.segments, rng);
  const radii = path.map((_, i) => {
    const t = i / (path.length - 1);
    return shape.trunkRadius * scale * (i === 0 ? 1.35 : 1 - 0.4 * t);
  });
  parts.push(paintBark(twistedTube(path, radii, 6, randomRange(rng, 0.35, 0.7), 0.18, rng, true), rng));

  // Limbs spreading out of the crown.
  const crown = path[path.length - 1] as Vector3;
  const limbTips: Vector3[] = [];
  const limbOffset = randomRange(rng, 0, Math.PI * 2);
  for (let i = 0; i < shape.limbs; i++) {
    const angle = limbOffset + (i / shape.limbs) * Math.PI * 2 + randomRange(rng, -0.4, 0.4);
    const tilt = randomRange(rng, 0.5, 0.85); // radians from vertical
    const length = randomRange(rng, 0.8, 1.15) * scale;
    const dir = new Vector3(Math.cos(angle) * Math.sin(tilt), Math.cos(tilt), Math.sin(angle) * Math.sin(tilt));
    const mid = crown
      .clone()
      .addScaledVector(dir, length * 0.5)
      .add(new Vector3(0, 0.1 * scale, 0));
    const tip = crown
      .clone()
      .addScaledVector(dir, length)
      .add(new Vector3(0, 0.25 * scale, 0));
    limbTips.push(tip);
    const r = shape.trunkRadius * scale * 0.55;
    parts.push(paintBark(twistedTube([crown.clone(), mid, tip], [r, r * 0.7, r * 0.4], 5, 0.4, 0.15, rng, true), rng));
  }

  // Canopy: the first four (largest) blobs at detail 1, the rest at detail 0, to stay within the budget.
  const blobCount = randomInt(rng, 5, 10);
  const canopyBase = crown.y + 0.25 * scale;
  for (let i = 0; i < blobCount; i++) {
    let center: Vector3;
    let radius: number;
    if (i === 0) {
      center = new Vector3(crown.x, canopyBase + shape.canopyHeight * 0.55 * scale, crown.z);
      radius = shape.canopyRadius * 0.7 * scale;
    } else if (i <= limbTips.length) {
      const tip = limbTips[i - 1] as Vector3;
      center = tip.clone().add(new Vector3(0, 0.35 * scale, 0));
      radius = shape.canopyRadius * randomRange(rng, 0.48, 0.6) * scale;
    } else {
      const angle = randomRange(rng, 0, Math.PI * 2);
      const dist = shape.canopyRadius * randomRange(rng, 0.35, 0.7) * scale;
      center = new Vector3(
        crown.x + Math.cos(angle) * dist,
        canopyBase + randomRange(rng, 0.1, shape.canopyHeight) * scale,
        crown.z + Math.sin(angle) * dist,
      );
      radius = shape.canopyRadius * randomRange(rng, 0.36, 0.5) * scale;
    }
    const detail = i < 4 ? 1 : 0;
    const squash = randomRange(rng, 0.68, 0.85);
    parts.push(canopyBlob(center, radius, squash, detail, seed + i * 7919, rng, shape.silver));
  }
  return mergeParts(parts);
}

/** Mid LOD: a single tapered four-sided trunk segment and two wide canopy blobs. */
function buildMid(seed: number, shape: TreeShape, scale: number, rng: Rng): BufferGeometry {
  const top = new Vector3(0, shape.trunkHeight * scale, 0).addScaledVector(shape.lean, scale);
  const trunk = twistedTube(
    [new Vector3(0, -0.15 * scale, 0), top],
    [shape.trunkRadius * scale * 1.2, shape.trunkRadius * scale * 0.6],
    4,
    0.3,
    0.1,
    rng,
  );
  const parts: BufferGeometry[] = [paintBark(trunk, rng)];
  const blobs = 2;
  const offset = randomRange(rng, 0, Math.PI * 2);
  for (let i = 0; i < blobs; i++) {
    const angle = offset + (i / blobs) * Math.PI * 2;
    const dist = shape.canopyRadius * 0.4 * scale;
    const center = new Vector3(
      top.x + Math.cos(angle) * dist,
      top.y + (0.5 + 0.35 * shape.canopyHeight) * scale,
      top.z + Math.sin(angle) * dist,
    );
    parts.push(canopyBlob(center, shape.canopyRadius * 0.78 * scale, 0.78, 0, seed + i * 7919, rng, shape.silver));
  }
  return mergeParts(parts);
}

/** Builds one olive tree. The same `seed` and options always give the same geometry. */
export function buildOliveTree(seed: number, options: OliveTreeOptions = {}): OliveTreeAsset {
  const lod = options.lod ?? 'near';
  const scale = options.scale ?? 1;
  const rng = mulberry32(seed);
  const drawn = drawShape(rng, options.silver ?? 0);
  const shape = { ...drawn, trunkRadius: drawn.trunkRadius * (options.trunkWidth ?? 1) };
  const geometry = lod === 'near' ? buildNear(seed, shape, scale, rng) : buildMid(seed, shape, scale, rng);
  const box = geometry.boundingBox;
  return {
    geometry,
    trunkRadius: shape.trunkRadius * scale,
    height: box ? box.max.y : (shape.trunkHeight + shape.canopyHeight) * scale,
    canopyRadius: shape.canopyRadius * scale,
    canopyBottom: lowestLeaf(geometry) ?? shape.trunkHeight * scale,
  };
}

/** The height of the lowest leaf vertex (leaves are painted greener than they are red, bark the other way). */
function lowestLeaf(geometry: BufferGeometry): number | null {
  const position = geometry.getAttribute('position');
  const color = geometry.getAttribute('color');
  let lowest = Infinity;
  for (let i = 0; i < position.count; i++) {
    if (color.getY(i) > color.getX(i)) lowest = Math.min(lowest, position.getY(i));
  }
  return Number.isFinite(lowest) ? lowest : null;
}
