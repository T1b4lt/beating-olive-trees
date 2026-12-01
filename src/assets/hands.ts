/**
 * First-person hands and forearms (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)").
 *
 * Two geometries per arm, so the hand can bend at the wrist the way each tool needs:
 *
 * - {@link buildForearm}: the wrist and the whole forearm in a sleeve with a rolled cuff, running back to the elbow.
 *   It is long enough to always leave the screen, so the hand never looks like it floats.
 * - {@link buildHand}: the hand in one of a few {@link HandGrip} shapes: open and relaxed, a fist round a handle, a
 *   thumb-and-index pinch, a pointing finger, or an open cradle.
 *
 * Local space (right arm): the wrist is at the origin, the fingers point towards -Z (away from the camera), the palm
 * faces -X (towards the other hand), the thumb is on top (+Y) and the forearm runs back along +Z and down. The left
 * arm is the same geometry mirrored with a negative X scale (three.js flips the face culling for mirrored objects),
 * so the two palms face each other.
 *
 * The hands are on screen all the time and seen from very close, so they are a deliberate exception to the low-poly
 * budget: rounder (7–12-sided) shapes, still flat-shaded with per-face colours like the rest of the world. Units are
 * metres.
 */
import { SphereGeometry, Vector3, type BufferGeometry, type Color } from 'three';
import { mulberry32, randomRange, type Rng } from '../core/rng.ts';
import { jitterVertices, mergeParts, paintFaces, part, segment, shade } from './geometry.ts';
import { SUPPORT_COLORS } from './palette.ts';

/** The shapes a hand can take. */
export type HandGrip = 'relaxed' | 'power' | 'pinch' | 'point' | 'cradle';

/** Every hand shape, for tests. */
export const HAND_GRIPS: readonly HandGrip[] = ['relaxed', 'power', 'pinch', 'point', 'cradle'];

/** Length of the forearm from the wrist to the elbow, in metres. */
export const FOREARM_LENGTH_M = 0.55;

type Point = readonly [number, number, number];

/** Direction of the forearm from the wrist: back towards the camera and down. */
const FOREARM_DIR = new Vector3(0, -0.28, 1).normalize();

/** How far the handle of a fist leans forward from straight up (radians): the knuckles stagger along it. */
const FIST_LEAN = 0.45;

/** Radius of the circle the fingers wrap round in a fist (handle radius plus finger radius), in metres. */
const FIST_RADIUS = 0.029;

/** Where the fingers wrap from, as an angle round the fist (0 = towards the back of the hand, +X). */
const FIST_START = 0.25;

/** A finger: its height across the hand, length and radius. Index (top, thumb side) to little finger. */
interface FingerSpec {
  readonly y: number;
  readonly length: number;
  readonly radius: number;
}

const FINGERS: readonly FingerSpec[] = [
  { y: 0.027, length: 0.07, radius: 0.0105 },
  { y: 0.009, length: 0.076, radius: 0.011 },
  { y: -0.009, length: 0.072, radius: 0.0105 },
  { y: -0.026, length: 0.06, radius: 0.0095 },
];

/** Depth (z) of the knuckle line at the middle of the hand. */
const KNUCKLE_Z = -0.092;

/** The knuckle of a finger: the knuckle line leans forward towards the index, like a real hand's. */
function knuckle(finger: FingerSpec): Vector3 {
  return new Vector3(-0.002, finger.y, KNUCKLE_Z - Math.tan(FIST_LEAN) * finger.y);
}

/** The centre of the circle a finger wraps round in a fist. */
function fistCentre(finger: FingerSpec, radius: number): Vector3 {
  return knuckle(finger).sub(new Vector3(Math.cos(FIST_START), 0, -Math.sin(FIST_START)).multiplyScalar(radius));
}

/**
 * The fist's handle, for mounting tools: the point on its axis level with the middle of the hand, and the axis
 * direction (up and leaning forward, towards the thumb). A tool held in the fist runs along this axis.
 */
export const POWER_GRIP = {
  centre: fistCentre({ y: 0, length: 0, radius: 0 }, FIST_RADIUS),
  axis: new Vector3(0, Math.cos(FIST_LEAN), -Math.sin(FIST_LEAN)),
} as const;

/** A point on a circle of `radius` round `centre`, at `angle` from the back of the hand (+X) towards the front. */
function onCircle(centre: Vector3, radius: number, angle: number): Vector3 {
  return centre.clone().add(new Vector3(Math.cos(angle), 0, -Math.sin(angle)).multiplyScalar(radius));
}

/** The joint and tip of a finger wrapped round a circle of `radius` (a fist round a handle, or an empty fist). */
function wrapped(finger: FingerSpec, radius: number): [Vector3, Vector3] {
  const base = knuckle(finger);
  const centre = fistCentre(finger, radius);
  const step = (length: number): number => 2 * Math.asin(Math.min(1, length / (2 * radius)));
  const jointAngle = FIST_START + step(finger.length * 0.55);
  const joint = onCircle(centre, radius, jointAngle);
  const tip = onCircle(centre, radius, jointAngle + step(finger.length * 0.45));
  // Keep the finger's height: the circle lies in the finger's own plane.
  joint.y = base.y;
  tip.y = base.y;
  return [joint, tip];
}

/** The joint and tip of a finger bent `first` radians at the knuckle and `second` more at the middle joint. */
function bent(finger: FingerSpec, first: number, second: number, spread = 0): [Vector3, Vector3] {
  const base = knuckle(finger);
  const direction = (angle: number): Vector3 => new Vector3(-Math.sin(angle), spread, -Math.cos(angle)).normalize();
  const joint = base.clone().addScaledVector(direction(first), finger.length * 0.55);
  const tip = joint.clone().addScaledVector(direction(first + second), finger.length * 0.45);
  return [joint, tip];
}

/** Index of the index finger in {@link FINGERS}. */
const INDEX = 0;

/** The joints and tips of the four fingers for a grip. */
function fingerPoses(grip: HandGrip): [Vector3, Vector3][] {
  return FINGERS.map((finger, i) => {
    const spread = (finger.y - 0.001) * 0.6;
    switch (grip) {
      case 'power':
        return wrapped(finger, FIST_RADIUS);
      case 'pinch':
        // The index curls to meet the thumb; the others fold loosely under it.
        return i === INDEX ? bent(finger, 0.85, 0.95) : wrapped(finger, 0.021 + i * 0.002);
      case 'point':
        return i === INDEX ? bent(finger, 0.12, 0.12, spread * 0.3) : wrapped(finger, 0.02);
      case 'cradle':
        return bent(finger, 0.45, 0.55, spread * 0.5);
      case 'relaxed':
        return bent(finger, 0.25 + i * 0.07, 0.4 + i * 0.08);
    }
  });
}

/** Root of the thumb, on the palm's thumb side near the wrist. */
const THUMB_ROOT: Point = [-0.014, 0.034, -0.026];

/** The joint and tip of the thumb for a grip. */
function thumbPose(grip: HandGrip, fingers: readonly [Vector3, Vector3][]): [Point, Point] {
  switch (grip) {
    case 'power': {
      // Wrapped round the handle, lying over the index's middle bone.
      const indexJoint = (fingers[INDEX] as [Vector3, Vector3])[0];
      return [
        [-0.038, 0.042, -0.06],
        [indexJoint.x - 0.012, indexJoint.y + 0.004, indexJoint.z + 0.016],
      ];
    }
    case 'pinch': {
      // Tip to tip with the index.
      const indexTip = (fingers[INDEX] as [Vector3, Vector3])[1];
      return [
        [-0.03, 0.045, -0.062],
        [indexTip.x - 0.004, indexTip.y + 0.012, indexTip.z + 0.004],
      ];
    }
    case 'point':
      return [
        [-0.034, 0.036, -0.062],
        [-0.04, 0.012, -0.086],
      ];
    case 'cradle':
      // Spread up and forward, opposite the fingers.
      return [
        [-0.024, 0.058, -0.056],
        [-0.03, 0.07, -0.088],
      ];
    case 'relaxed':
      return [
        [-0.03, 0.046, -0.058],
        [-0.04, 0.042, -0.086],
      ];
  }
}

/** The pinch point of the `pinch` grip (between the thumb and index tips), for mounting a baton. */
export const PINCH_POINT: Vector3 = (() => {
  const tip = (fingerPoses('pinch')[INDEX] as [Vector3, Vector3])[1];
  return tip.clone().add(new Vector3(-0.004, 0.008, 0));
})();

/** A small rounded knob (knuckle, joint, fingertip), as a low-resolution sphere. */
function knob(center: Point, radius: number, color: Color): BufferGeometry {
  return part(new SphereGeometry(radius, 7, 4), color, { position: [...center] });
}

const toPoint = (v: Vector3): Point => [v.x, v.y, v.z];

/** One finger: two tapered segments with a rounded knuckle, joint and tip. */
function finger(base: Vector3, joint: Vector3, tip: Vector3, radius: number, color: Color): BufferGeometry[] {
  return [
    knob(toPoint(base), radius * 1.05, shade(color, 1.02)),
    segment(toPoint(base), toPoint(joint), radius, radius * 0.92, 8, color),
    knob(toPoint(joint), radius * 0.92, color),
    segment(toPoint(joint), toPoint(tip), radius * 0.92, radius * 0.8, 8, shade(color, 0.97)),
    knob(toPoint(tip), radius * 0.8, shade(color, 0.97)),
  ];
}

/** Skin colour of an arm, varied per seed. */
function skinFor(rng: Rng): Color {
  return shade(SUPPORT_COLORS.skin, randomRange(rng, 0.95, 1.05));
}

/** Builds the right hand in a grip shape, wrist at the origin, as one merged geometry. */
export function buildHand(seed: number, grip: HandGrip = 'relaxed'): BufferGeometry {
  const rng = mulberry32(seed);
  const skin = skinFor(rng);
  // The palm: a flattened, slightly irregular ellipsoid, thin across X (palm to back of the hand).
  const palm = jitterVertices(
    part(new SphereGeometry(1, 12, 8), skin, { position: [0, 0, -0.05], scale: [0.019, 0.045, 0.052] }),
    0.0015,
    seed,
  );
  const parts: BufferGeometry[] = [palm];
  // A fist bulges at the heel of the hand where the little finger's side closes.
  if (grip === 'power' || grip === 'point') {
    parts.push(knob([-0.006, -0.02, -0.04], 0.018, shade(skin, 0.97)));
  }
  const poses = fingerPoses(grip);
  FINGERS.forEach((spec, i) => {
    const [joint, tip] = poses[i] as [Vector3, Vector3];
    parts.push(...finger(knuckle(spec), joint, tip, spec.radius, shade(skin, 0.98)));
  });
  const [thumbJoint, thumbTip] = thumbPose(grip, poses);
  parts.push(
    segment(THUMB_ROOT, thumbJoint, 0.014, 0.0115, 8, shade(skin, 0.95)),
    knob(thumbJoint, 0.0115, shade(skin, 0.95)),
    segment(thumbJoint, thumbTip, 0.0115, 0.0098, 8, shade(skin, 0.93)),
    knob(thumbTip, 0.0098, shade(skin, 0.93)),
  );
  return mergeParts(parts);
}

/** A point `distance` metres along the forearm from the wrist. */
function alongForearm(distance: number): Point {
  return [FOREARM_DIR.x * distance, FOREARM_DIR.y * distance, FOREARM_DIR.z * distance];
}

/** Builds the right forearm: the wrist, then a sleeve with a rolled cuff and fabric folds up to the elbow. */
export function buildForearm(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const skin = skinFor(rng);
  const cloth = SUPPORT_COLORS.sleeve;
  const wrist = segment([0, 0, -0.012], alongForearm(0.08), 0.029, 0.035, 12, skin);
  const sleeve = jitterVertices(
    segment(alongForearm(0.075), alongForearm(FOREARM_LENGTH_M), 0.046, 0.058, 12, cloth, 6),
    0.003,
    seed + 7,
  );
  // Fold shading: each face a little lighter or darker, darker underneath.
  const base = shade(cloth, 1);
  const tint = base.clone();
  paintFaces(sleeve, (_face, _centroid, normal) =>
    tint.copy(base).multiplyScalar((normal.y < -0.3 ? 0.82 : 1) * randomRange(rng, 0.88, 1.08)),
  );
  const cuff = segment(alongForearm(0.06), alongForearm(0.1), 0.05, 0.051, 12, shade(cloth, 0.82));
  return mergeParts([wrist, sleeve, cuff]);
}
