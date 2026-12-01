/**
 * First-person hands and forearms (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): a medium-poly right hand with
 * a rounded palm, four separate two-jointed fingers curled into a loose grip, a thumb, the wrist and a whole forearm
 * in a sleeve that runs back to the elbow. The forearm is long enough to always leave the screen, so the hand never
 * looks like it floats. The left hand is the same geometry mirrored with a negative X scale on its mesh (three.js
 * flips the face culling for mirrored objects automatically).
 *
 * The hands are on screen all the time and seen from very close, so they are a deliberate exception to the low-poly
 * budget: rounder (8–12-sided) shapes, still flat-shaded with per-face colours like the rest of the world.
 *
 * Local space: the wrist is at the origin, the fingers point towards -Z (away from the camera), the palm faces down
 * (-Y) and the forearm runs back along +Z, slightly downwards. Units are metres.
 */
import { SphereGeometry, Vector3, type BufferGeometry, type Color } from 'three';
import { mulberry32, randomRange, type Rng } from '../core/rng.ts';
import { jitterVertices, mergeParts, paintFaces, part, segment, shade } from './geometry.ts';
import { SUPPORT_COLORS } from './palette.ts';

/** Length of the forearm from the wrist to the elbow, in metres. */
export const FOREARM_LENGTH_M = 0.55;

/** Direction of the forearm from the wrist (back towards the camera and a little down). */
const FOREARM_DIR = new Vector3(0, -0.22, 1).normalize();

type Point = readonly [number, number, number];

/** A point `distance` metres along the forearm from the wrist. */
function alongForearm(distance: number): Point {
  return [FOREARM_DIR.x * distance, FOREARM_DIR.y * distance, FOREARM_DIR.z * distance];
}

/** A small rounded knob (knuckle, fingertip), as a low-resolution sphere. */
function knob(center: Point, radius: number, color: Color): BufferGeometry {
  return part(new SphereGeometry(radius, 7, 4), color, { position: [...center] });
}

/** Adds `offset` to `point`. */
function add(point: Point, offset: Point): Point {
  return [point[0] + offset[0], point[1] + offset[1], point[2] + offset[2]];
}

/** A direction curled `angle` radians from straight ahead (-Z) down towards the palm (-Y), times `length`. */
function curled(angle: number, length: number, splay = 0): Point {
  return [Math.sin(splay) * length, -Math.sin(angle) * length, -Math.cos(angle) * Math.cos(splay) * length];
}

/** One finger: two tapered segments curled into a grip, with a rounded knuckle and tip. */
function finger(base: Point, length: number, radius: number, splay: number, color: Color, rng: Rng): BufferGeometry[] {
  const proximalCurl = randomRange(rng, 0.45, 0.6);
  const distalCurl = proximalCurl + randomRange(rng, 0.9, 1.1);
  const joint = add(base, curled(proximalCurl, length * 0.55, splay));
  const tip = add(joint, curled(distalCurl, length * 0.45, splay));
  return [
    knob(base, radius * 1.05, shade(color, 1.02)),
    segment(base, joint, radius, radius * 0.92, 8, color),
    knob(joint, radius * 0.92, color),
    segment(joint, tip, radius * 0.92, radius * 0.8, 8, shade(color, 0.97)),
    knob(tip, radius * 0.8, shade(color, 0.97)),
  ];
}

/** The palm: a flattened, slightly irregular ellipsoid. */
function palm(color: Color, seed: number): BufferGeometry {
  const geometry = part(new SphereGeometry(1, 12, 8), color, {
    position: [0, 0, -0.05],
    scale: [0.046, 0.019, 0.052],
  });
  return jitterVertices(geometry, 0.0015, seed);
}

/** The sleeve over the forearm, from just behind the wrist to the elbow, with a rolled cuff and fabric folds. */
function sleeve(rng: Rng, seed: number): BufferGeometry[] {
  const cloth = SUPPORT_COLORS.sleeve;
  const body = jitterVertices(
    segment(alongForearm(0.075), alongForearm(FOREARM_LENGTH_M), 0.046, 0.058, 12, cloth, 6),
    0.003,
    seed + 7,
  );
  // Fold shading: each face a little lighter or darker, darker underneath.
  const base = shade(cloth, 1);
  const tint = base.clone();
  paintFaces(body, (_face, _centroid, normal) =>
    tint.copy(base).multiplyScalar((normal.y < -0.3 ? 0.82 : 1) * randomRange(rng, 0.88, 1.08)),
  );
  const cuff = segment(alongForearm(0.06), alongForearm(0.1), 0.05, 0.051, 12, shade(cloth, 0.82));
  return [body, cuff];
}

/** Builds the right hand with its forearm and sleeve as one merged geometry. */
export function buildHand(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const skin = shade(SUPPORT_COLORS.skin, randomRange(rng, 0.95, 1.05));
  const parts: BufferGeometry[] = [palm(skin, seed)];

  // Four fingers along the front of the palm: index (inner, -X) to little finger (outer, +X).
  const fingers = [
    { x: -0.03, length: 0.075, radius: 0.0098, splay: -0.06 },
    { x: -0.01, length: 0.082, radius: 0.0102, splay: -0.02 },
    { x: 0.01, length: 0.078, radius: 0.0098, splay: 0.02 },
    { x: 0.029, length: 0.064, radius: 0.0088, splay: 0.08 },
  ];
  for (const f of fingers) {
    const length = f.length * randomRange(rng, 0.96, 1.04);
    parts.push(...finger([f.x, -0.003, -0.094], length, f.radius, f.splay, shade(skin, 0.98), rng));
  }

  // Thumb on the inner (-X) side: from the heel of the palm, forwards and under, towards the fingers.
  const thumbBase: Point = [-0.036, -0.008, -0.03];
  const thumbJoint: Point = [-0.054, -0.02, -0.062];
  const thumbTip: Point = [-0.044, -0.03, -0.09];
  parts.push(
    segment(thumbBase, thumbJoint, 0.014, 0.0115, 8, shade(skin, 0.95)),
    knob(thumbJoint, 0.0115, shade(skin, 0.95)),
    segment(thumbJoint, thumbTip, 0.0115, 0.0098, 8, shade(skin, 0.93)),
    knob(thumbTip, 0.0098, shade(skin, 0.93)),
  );

  // Wrist and the bit of forearm before the cuff.
  parts.push(segment([0, 0, -0.03], alongForearm(0.08), 0.03, 0.036, 12, skin));
  parts.push(...sleeve(rng, seed));
  return mergeParts(parts);
}
