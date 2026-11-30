/**
 * First-person tool models (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)", docs/UPGRADES.md § 1).
 *
 * Two kinds of models:
 *
 * - **Handheld** tools (T2–T7) ride in the right hand. Local space matches the hands: the grip is at the origin, the
 *   tool points towards -Z (away from the camera) and up is +Y. The pneumatic comb rig also puts a second comb in
 *   the left hand.
 * - **Cab** tools (T8–T10) are vehicles: the player sits in a cab drawn in camera space (the camera at the origin
 *   looking down -Z) and the hands are hidden. A cab has a static body plus the moving parts its use animation
 *   drives: the trunk shakers' clamp arm (its pivot at the origin of its geometry, extending along -Z) and the
 *   umbrella (opening around its centre).
 *
 * Fantasy and sci-fi tools (T11–T15, Phase 6) are handheld too: the brass tuning fork, the floating gravity harp,
 * the swarm conductor's baton, the orbital uplink's tablet and the chrono-vara. Their glowing parts (the fork's sound
 * rings, the harp's strings, the baton's tip, the tablet's screen, the chrono-vara's bands) are a separate geometry
 * ({@link buildToolGlow}), drawn with an unlit material so they read as light. Units are metres.
 */
import {
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
  type ColorRepresentation,
} from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { flipWinding, mergeParts, part, segment, shade } from './geometry.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';

/** Real tools held in the hand (T2–T7). */
export type RealHandheldModel = 'rake' | 'vara' | 'telescopic' | 'electric-rake' | 'pneumatic-comb' | 'branch-shaker';

/** Fantasy and sci-fi tools (T11–T15): held in the hand, with glowing parts. */
export type FantasyModel = 'tuning-fork' | 'gravity-harp' | 'swarm-baton' | 'orbital-uplink' | 'chrono-vara';

/** Tools held in the hand. */
export type HandheldModel = RealHandheldModel | FantasyModel;

/** Tools that are vehicles with a cab. */
export type CabModel = 'trunk-shaker' | 'umbrella-shaker' | 'straddle';

/** Which model a tool shows in first person. */
export type ToolModel = 'hands' | HandheldModel | CabModel;

/** The model of each tool index (T1 … T15). */
export const TOOL_MODELS: readonly ToolModel[] = [
  'hands',
  'rake',
  'vara',
  'telescopic',
  'electric-rake',
  'pneumatic-comb',
  'branch-shaker',
  'trunk-shaker',
  'umbrella-shaker',
  'straddle',
  'tuning-fork',
  'gravity-harp',
  'swarm-baton',
  'orbital-uplink',
  'chrono-vara',
];

/** Every real handheld model (pointing away from the camera like a pole), for builders and tests. */
export const HANDHELD_MODELS: readonly RealHandheldModel[] = [
  'rake',
  'vara',
  'telescopic',
  'electric-rake',
  'pneumatic-comb',
  'branch-shaker',
];

/** Every fantasy and sci-fi model. */
export const FANTASY_MODELS: readonly FantasyModel[] = [
  'tuning-fork',
  'gravity-harp',
  'swarm-baton',
  'orbital-uplink',
  'chrono-vara',
];

/** Every cab model. */
export const CAB_MODELS: readonly CabModel[] = ['trunk-shaker', 'umbrella-shaker', 'straddle'];

/** The model for a tool index (the hands below T2, the last model beyond T15). */
export function toolModelFor(toolIndex: number): ToolModel {
  if (toolIndex <= 0) return 'hands';
  return TOOL_MODELS[Math.min(toolIndex, TOOL_MODELS.length - 1)] ?? 'hands';
}

/** Whether a model is a fantasy or sci-fi tool (it has a glow geometry and works on an area). */
export function isFantasyModel(model: ToolModel): model is FantasyModel {
  return (FANTASY_MODELS as readonly string[]).includes(model);
}

/** Whether a model is a vehicle cab (the hands are hidden and the cab is drawn in camera space). */
export function isCabModel(model: ToolModel): model is CabModel {
  return (CAB_MODELS as readonly string[]).includes(model);
}

/** A cylinder lying along -Z from `z0` to `z1` (`z1 < z0`). */
function rod(radius: number, z0: number, z1: number, sides: number, color: ColorRepresentation, y = 0): BufferGeometry {
  return part(new CylinderGeometry(radius, radius, Math.abs(z0 - z1), sides), color, {
    position: [0, y, (z0 + z1) / 2],
    rotation: [Math.PI / 2, 0, 0],
  });
}

/** A hose through the given points (a low-poly tube). */
function hose(points: readonly [number, number, number][], radius: number, color: ColorRepresentation) {
  const curve = new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)));
  return part(new TubeGeometry(curve, 10, radius, 5, false), color);
}

/** A comb head: a bar across the end of a pole with `tines` fingers pointing forward and down. */
function combHead(width: number, tines: number, z: number, color: ColorRepresentation): BufferGeometry[] {
  const parts: BufferGeometry[] = [part(new BoxGeometry(width, 0.03, 0.04), color, { position: [0, 0, z] })];
  for (let i = 0; i < tines; i++) {
    const x = -width / 2 + (width * i) / Math.max(1, tines - 1);
    parts.push(
      part(new BoxGeometry(0.01, 0.01, 0.12), shade(color, 0.85), {
        position: [x, -0.025, z - 0.05],
        rotation: [0.5, 0, 0],
      }),
    );
  }
  return parts;
}

/** The hand rake (T2): a short wooden handle and a red plastic comb with seven tines pointing down and forward. */
export function buildHandRake(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const wood = shade(SUPPORT_COLORS.wood, randomRange(rng, 0.9, 1.1));
  const plastic = SUPPORT_COLORS.rakePlastic;
  const parts: BufferGeometry[] = [rod(0.014, 0.06, -0.34, 6, wood)];
  // The comb's back bar, across the end of the handle.
  parts.push(part(new BoxGeometry(0.2, 0.03, 0.035), plastic, { position: [0, -0.005, -0.35] }));
  const tines = 7;
  for (let i = 0; i < tines; i++) {
    const x = -0.09 + (0.18 * i) / (tines - 1);
    parts.push(
      part(new BoxGeometry(0.012, 0.012, 0.11), shade(plastic, 0.92), {
        position: [x, -0.03, -0.39],
        rotation: [0.6, 0, 0],
      }),
    );
  }
  return mergeParts(parts);
}

/** The vara (T3): a long olive-wood pole, slightly curved, tapering towards the tip, with a worn grip. */
export function buildVara(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const wood = shade(SUPPORT_COLORS.woodLight, randomRange(rng, 0.9, 1.05));
  const bend = randomRange(rng, 0.03, 0.06);
  // Three segments with a gentle upward bend.
  const points: [number, number, number][] = [
    [0, 0, 0.15],
    [0, bend * 0.4, -0.7],
    [0, bend, -1.5],
    [0, bend * 0.6, -2.3],
  ];
  const radii = [0.022, 0.019, 0.015, 0.011];
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (!a || !b) continue;
    parts.push(segment(a, b, radii[i] ?? 0.02, radii[i + 1] ?? 0.01, 6, shade(wood, 1 - i * 0.04)));
  }
  parts.push(rod(0.024, 0.05, -0.06, 6, shade(SUPPORT_COLORS.wood, 0.55)));
  return mergeParts(parts);
}

/** The telescopic fibreglass pole (T4): yellow sections getting thinner, black grip tape and collars. */
export function buildTelescopicPole(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const glass = shade(SUPPORT_COLORS.fibreglass, randomRange(rng, 0.92, 1.05));
  const sections: [number, number, number][] = [
    [0.022, 0.18, -0.9],
    [0.017, -0.9, -1.9],
    [0.013, -1.9, -2.9],
  ];
  const parts: BufferGeometry[] = [];
  sections.forEach(([r, z0, z1], i) => {
    parts.push(rod(r, z0, z1, 6, shade(glass, 1 - i * 0.06)));
    // A collar where the next section slides out.
    parts.push(rod(r + 0.006, z1 + 0.04, z1 - 0.02, 6, SUPPORT_COLORS.rubber));
  });
  parts.push(rod(0.026, 0.1, -0.12, 6, SUPPORT_COLORS.rubber));
  // A small beating hook at the tip.
  parts.push(segment([0, 0, -2.9], [0, 0.08, -3.02], 0.01, 0.008, 4, SUPPORT_COLORS.rubber));
  return mergeParts(parts);
}

/** The electric vibrating rake (T5): a pole, a motor head with two buzzing combs, and a cable to the belt battery. */
export function buildElectricRake(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const pole = shade(SUPPORT_COLORS.steel, randomRange(rng, 0.95, 1.05));
  const parts: BufferGeometry[] = [rod(0.016, 0.12, -1.7, 6, pole)];
  parts.push(rod(0.024, 0.08, -0.16, 6, SUPPORT_COLORS.rubber));
  // Motor head and the two combs fanning out in a V.
  parts.push(part(new BoxGeometry(0.08, 0.07, 0.12), SUPPORT_COLORS.batteryBlue, { position: [0, 0, -1.74] }));
  for (const side of [-1, 1]) {
    const comb = combHead(0.16, 5, -1.86, SUPPORT_COLORS.rakePlastic);
    for (const p of comb) {
      p.rotateZ(side * 0.45);
      p.translate(side * 0.05, 0.02, 0);
    }
    parts.push(...comb);
  }
  // The switch box at the grip and the cable running down to the belt (out of view).
  parts.push(part(new BoxGeometry(0.05, 0.05, 0.08), SUPPORT_COLORS.batteryBlue, { position: [0, -0.04, -0.25] }));
  parts.push(
    hose(
      [
        [0, -0.06, -0.25],
        [0.02, -0.16, -0.12],
        [0.03, -0.3, 0.05],
      ],
      0.006,
      SUPPORT_COLORS.rubber,
    ),
  );
  return mergeParts(parts);
}

/** One pneumatic comb (T6): a short pole with a wide comb, and the air hose running back from the grip. */
export function buildPneumaticComb(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const pole = shade(SUPPORT_COLORS.steel, randomRange(rng, 0.9, 1.05));
  const parts: BufferGeometry[] = [rod(0.015, 0.1, -1.3, 6, pole)];
  parts.push(rod(0.023, 0.06, -0.12, 6, SUPPORT_COLORS.rubber));
  parts.push(part(new BoxGeometry(0.06, 0.06, 0.1), SUPPORT_COLORS.steelDark, { position: [0, 0, -1.34] }));
  parts.push(...combHead(0.24, 7, -1.42, SUPPORT_COLORS.rakePlastic));
  parts.push(
    hose(
      [
        [0, -0.02, 0.06],
        [0.02, -0.12, 0.12],
        [0.05, -0.3, 0.1],
        [0.1, -0.5, 0.05],
      ],
      0.012,
      SUPPORT_COLORS.rubber,
    ),
  );
  return mergeParts(parts);
}

/** The portable branch shaker (T7): a long shaft from the backpack motor, a grip handle and a hook at the tip. */
export function buildBranchShaker(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const shaft = shade(SUPPORT_COLORS.steel, randomRange(rng, 0.9, 1.05));
  const parts: BufferGeometry[] = [rod(0.02, 0.1, -2.2, 6, shaft)];
  // The gearbox and throttle at the grip, the motor's flexible drive running back over the shoulder.
  parts.push(part(new BoxGeometry(0.07, 0.08, 0.14), SUPPORT_COLORS.motorOrange, { position: [0, 0.01, -0.2] }));
  parts.push(part(new BoxGeometry(0.03, 0.06, 0.04), SUPPORT_COLORS.rubber, { position: [0, -0.06, -0.12] }));
  parts.push(
    hose(
      [
        [0, 0.03, -0.12],
        [-0.02, 0.1, 0.0],
        [-0.06, 0.12, 0.12],
      ],
      0.014,
      SUPPORT_COLORS.rubber,
    ),
  );
  // The hook: an open half ring at the end of the shaft.
  const hook = part(new TorusGeometry(0.07, 0.012, 4, 8, Math.PI * 1.25), SUPPORT_COLORS.steelDark, {
    position: [0, 0.07, -2.24],
    rotation: [0, Math.PI / 2, 0],
  });
  parts.push(hook);
  return mergeParts(parts);
}

/** How big the tuning fork is drawn: held close to the camera, a full-size fork would fill the view. */
const FORK_SCALE = 0.6;

/** Tilts a fantasy tool part forward (into the view) around the grip: `rx` radians around X, then scales it. */
function tilted(parts: BufferGeometry[], rx: number, scale = 1): BufferGeometry {
  const merged = mergeParts(parts);
  merged.rotateX(rx);
  merged.scale(scale, scale, scale);
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** The tuning fork's tines: two brass prongs rising from a U at the top of the stem. */
const FORK_TINE_X = 0.05;
const FORK_TINE_TOP = 0.55;

/** The resonance tuning fork (T11): a brass stem with a U-bend and two long tines, held upright, leaning forward. */
export function buildTuningFork(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const brass = shade(SUPPORT_COLORS.brass, randomRange(rng, 0.92, 1.05));
  const parts: BufferGeometry[] = [
    segment([0, -0.07, 0], [0, 0.1, 0], 0.016, 0.013, 6, shade(brass, 0.8)),
    // The U-bend: the lower half of a ring joining the tines.
    part(new TorusGeometry(FORK_TINE_X, 0.012, 4, 10, Math.PI), brass, {
      position: [0, 0.12, 0],
      rotation: [0, 0, Math.PI],
    }),
  ];
  for (const side of [-1, 1]) {
    parts.push(segment([side * FORK_TINE_X, 0.12, 0], [side * FORK_TINE_X, FORK_TINE_TOP, 0], 0.012, 0.01, 5, brass));
  }
  return tilted(parts, -0.45, FORK_SCALE);
}

/** The gravity harp's frame corners in its plane: the foot, the top of the pillar, and the tip of the neck. */
const HARP = { foot: [-0.12, 0.04], top: [-0.12, 0.5], tip: [0.18, 0.36] } as const;

/** Height of the harp's soundbox (bottom) and neck (top) at `x` across the frame. */
function harpSpan(x: number): { bottom: number; top: number } {
  const f = (x - HARP.foot[0]) / (HARP.tip[0] - HARP.foot[0]);
  return {
    bottom: HARP.foot[1] + f * (HARP.tip[1] - HARP.foot[1]),
    top: HARP.top[1] + f * (HARP.tip[1] - HARP.top[1]),
  };
}

/** How big the harp is drawn, for the same reason as {@link FORK_SCALE}. */
const HARP_SCALE = 0.6;

/** The x of each harp string. */
const HARP_STRINGS = [-0.08, -0.045, -0.01, 0.025, 0.06, 0.095, 0.13];

/** The gravity harp (T12): a small gilded triangular frame floating just above the hand, strings in its plane. */
export function buildGravityHarp(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const gold = shade(SUPPORT_COLORS.harpGold, randomRange(rng, 0.92, 1.05));
  const z = -0.22;
  const at = (p: readonly [number, number]): [number, number, number] => [p[0], p[1], z];
  return tilted(
    [
      segment(at(HARP.foot), at(HARP.top), 0.016, 0.013, 6, gold),
      segment(at(HARP.top), at(HARP.tip), 0.013, 0.011, 6, shade(gold, 0.92)),
      segment(at(HARP.foot), at(HARP.tip), 0.03, 0.018, 6, shade(SUPPORT_COLORS.wood, 0.9)),
      part(new IcosahedronGeometry(0.022, 0), gold, { position: at(HARP.top) }),
    ],
    0,
    HARP_SCALE,
  );
}

/** The swarm conductor's baton (T13): a slim white baton with a cork grip, pointing ahead. */
export function buildSwarmBaton(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const white = shade(SUPPORT_COLORS.batonWhite, randomRange(rng, 0.95, 1.02));
  return mergeParts([
    segment([0, 0, 0.06], [0, 0.03, -0.42], 0.008, 0.004, 5, white),
    part(new IcosahedronGeometry(0.02, 0), SUPPORT_COLORS.woodLight, { position: [0, 0, 0.02], scale: [1, 1, 1.8] }),
    // A small wrist uplink box under the grip.
    part(new BoxGeometry(0.04, 0.02, 0.05), SUPPORT_COLORS.tabletShell, { position: [0, -0.035, 0.07] }),
  ]);
}

/** Where the uplink tablet sits in the hand, and how far it leans back. */
const TABLET = { x: -0.1, y: 0.07, z: -0.1, lean: -0.55, width: 0.28, height: 0.18 } as const;

/** Places a tablet part: in the tablet's plane (facing the camera), leaned back, beside the grip. */
function onTablet(geometry: BufferGeometry): BufferGeometry {
  geometry.rotateX(TABLET.lean);
  geometry.translate(TABLET.x, TABLET.y, TABLET.z);
  return geometry;
}

/** The orbital shaker uplink (T14): a rugged tablet with orange corner bumpers, held up to look at. */
export function buildOrbitalUplink(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const shell = shade(SUPPORT_COLORS.tabletShell, randomRange(rng, 0.95, 1.08));
  const parts: BufferGeometry[] = [part(new BoxGeometry(TABLET.width, TABLET.height, 0.018), shell)];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      parts.push(
        part(new BoxGeometry(0.035, 0.035, 0.026), SUPPORT_COLORS.tabletBumper, {
          position: [(sx * TABLET.width) / 2, (sy * TABLET.height) / 2, 0],
        }),
      );
    }
  }
  // A stubby antenna on the top edge.
  parts.push(segment([0.1, TABLET.height / 2, 0], [0.1, TABLET.height / 2 + 0.06, 0], 0.006, 0.004, 4, '#222'));
  return mergeParts(parts.map(onTablet));
}

/** The chrono-vara (T15): a pale, slightly bent pole like the vara, longer, with silver collars between its bands. */
export function buildChronoVara(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const wood = shade(SUPPORT_COLORS.batonWhite, randomRange(rng, 0.8, 0.9));
  const parts: BufferGeometry[] = [
    segment([0, 0, 0.15], [0, 0.03, -1.2], 0.022, 0.018, 6, wood),
    segment([0, 0.03, -1.2], [0, 0.05, -2.5], 0.018, 0.012, 6, shade(wood, 0.95)),
    rod(0.025, 0.05, -0.06, 6, SUPPORT_COLORS.steelDark),
  ];
  return mergeParts(parts);
}

/** The positions of the chrono-vara's glowing bands along the pole (z), with their height on the bend. */
const CHRONO_BANDS = [-0.4, -0.75, -1.1, -1.45, -1.8, -2.15];

/**
 * The glowing parts of a fantasy tool, in the same space as its body ({@link buildHandTool}): the fork's three sound
 * rings, the harp's strings, the baton's tip, the tablet's screen (a map with a target), the chrono-vara's spiral
 * bands and tip. `null` for the real tools.
 */
export function buildToolGlow(model: ToolModel, seed: number): BufferGeometry | null {
  const rng = mulberry32(seed);
  switch (model) {
    case 'tuning-fork': {
      const parts = [0.25, 0.36, 0.47].map((y, i) =>
        part(new TorusGeometry(0.085 + i * 0.022, 0.004, 3, 16), SUPPORT_COLORS.glowWarm, {
          position: [0, y, 0],
          rotation: [Math.PI / 2, 0, 0],
        }),
      );
      return tilted(parts, -0.45, FORK_SCALE);
    }
    case 'gravity-harp':
      return tilted(
        HARP_STRINGS.map((x) => {
          const { bottom, top } = harpSpan(x);
          return part(new BoxGeometry(0.004, top - bottom, 0.004), SUPPORT_COLORS.glowWarm, {
            position: [x, (top + bottom) / 2, -0.22],
          });
        }),
        0,
        HARP_SCALE,
      );
    case 'swarm-baton':
      return mergeParts([
        part(new IcosahedronGeometry(0.014, 0), SUPPORT_COLORS.glowCyan, { position: [0, 0.03, -0.43] }),
        part(new BoxGeometry(0.02, 0.004, 0.02), SUPPORT_COLORS.glowCyan, { position: [0, -0.024, 0.07] }),
      ]);
    case 'orbital-uplink': {
      const parts: BufferGeometry[] = [
        part(new BoxGeometry(TABLET.width - 0.03, TABLET.height - 0.03, 0.002), '#173447', {
          position: [0, 0, 0.0105],
        }),
      ];
      // A map of the grove: rings of green patches, and the red target in the middle.
      for (let i = 0; i < 18; i++) {
        const a = rng() * Math.PI * 2;
        const r = randomRange(rng, 0.02, 0.07);
        parts.push(
          part(new BoxGeometry(0.018, 0.012, 0.002), i % 3 === 0 ? '#9AAA7E' : '#4F8F4A', {
            position: [Math.cos(a) * r * 1.5, Math.sin(a) * r, 0.012],
          }),
        );
      }
      parts.push(part(new TorusGeometry(0.018, 0.003, 3, 12), '#FF5A4A', { position: [0, 0, 0.0135] }));
      return mergeParts(parts.map(onTablet));
    }
    case 'chrono-vara': {
      const parts = CHRONO_BANDS.map((z, i) =>
        part(new TorusGeometry(0.03, 0.006, 3, 10), SUPPORT_COLORS.glowCyan, {
          position: [0, 0.03 + (z < -1.2 ? 0.02 * ((-1.2 - z) / 1.3) : 0), z],
          // Tilted bands, alternating, read as a spiral along the pole.
          rotation: [0.5 * (i % 2 === 0 ? 1 : -1), 0.3, 0],
        }),
      );
      parts.push(part(new IcosahedronGeometry(0.03, 0), SUPPORT_COLORS.glowCyan, { position: [0, 0.05, -2.52] }));
      return mergeParts(parts);
    }
    default:
      return null;
  }
}

/** The geometry a handheld model puts in the right hand. */
export function buildHandTool(model: HandheldModel, seed: number): BufferGeometry {
  switch (model) {
    case 'tuning-fork':
      return buildTuningFork(seed);
    case 'gravity-harp':
      return buildGravityHarp(seed);
    case 'swarm-baton':
      return buildSwarmBaton(seed);
    case 'orbital-uplink':
      return buildOrbitalUplink(seed);
    case 'chrono-vara':
      return buildChronoVara(seed);
    case 'rake':
      return buildHandRake(seed);
    case 'vara':
      return buildVara(seed);
    case 'telescopic':
      return buildTelescopicPole(seed);
    case 'electric-rake':
      return buildElectricRake(seed);
    case 'pneumatic-comb':
      return buildPneumaticComb(seed);
    case 'branch-shaker':
      return buildBranchShaker(seed);
  }
}

/** The geometry a handheld model puts in the left hand (only the pneumatic rig's second comb), or `null`. */
export function buildLeftHandTool(model: HandheldModel, seed: number): BufferGeometry | null {
  return model === 'pneumatic-comb' ? buildPneumaticComb(seed + 7) : null;
}

/** The parts of a cab: the static body, and the parts the use animation moves (`null` when the cab has none). */
export interface CabParts {
  readonly body: BufferGeometry;
  /** The clamp arm: pivot at the origin, extending along -Z (placed at {@link CAB_ARM_PIVOT}). */
  readonly arm: BufferGeometry | null;
  /** The inverted umbrella, centred on the origin (placed at {@link CAB_UMBRELLA_CENTRE}). */
  readonly umbrella: BufferGeometry | null;
}

/** Where the clamp arm's pivot sits in camera space. */
export const CAB_ARM_PIVOT = [0.7, -0.95, -1.4] as const;

/** Where the umbrella's centre sits in camera space (around the clamped trunk ahead). */
export const CAB_UMBRELLA_CENTRE = [0.4, -1.25, -4.2] as const;

/** How far up the straddle harvester's cab lifts the camera, in metres. */
export const STRADDLE_EYE_LIFT_M = 2.2;

/** Window pillars, roof edge, dashboard and steering wheel shared by the tractor cabs. */
function tractorCab(paint: ColorRepresentation, rng: () => number): BufferGeometry[] {
  const frame = shade(SUPPORT_COLORS.rubber, randomRange(rng, 0.9, 1.2));
  const parts: BufferGeometry[] = [];
  // A-pillars leaning back, and the roof edge across the top.
  for (const side of [-1, 1]) {
    parts.push(segment([side * 0.8, -0.6, -0.95], [side * 0.72, 0.5, -0.9], 0.035, 0.035, 4, frame));
    parts.push(segment([side * 0.95, -0.6, 0.1], [side * 0.9, 0.55, 0.05], 0.035, 0.035, 4, frame));
  }
  parts.push(segment([-0.74, 0.49, -0.9], [0.74, 0.49, -0.9], 0.04, 0.04, 4, frame));
  parts.push(part(new BoxGeometry(1.9, 0.06, 1.0), shade(paint, 0.9), { position: [0, 0.56, -0.4] }));
  // Dashboard, steering column and wheel.
  parts.push(part(new BoxGeometry(1.4, 0.16, 0.3), SUPPORT_COLORS.rubber, { position: [0, -0.44, -0.85] }));
  parts.push(segment([0, -0.5, -0.8], [0, -0.32, -0.64], 0.025, 0.025, 5, SUPPORT_COLORS.steelDark));
  parts.push(
    part(new TorusGeometry(0.17, 0.018, 4, 12), SUPPORT_COLORS.rubber, {
      position: [0, -0.3, -0.62],
      rotation: [-0.9, 0, 0],
    }),
  );
  // The hood ahead, with the exhaust pipe on the right.
  parts.push(part(new BoxGeometry(0.8, 0.45, 1.6), paint, { position: [0, -0.9, -1.75] }));
  parts.push(part(new BoxGeometry(0.84, 0.08, 1.64), shade(paint, 0.8), { position: [0, -0.66, -1.75] }));
  parts.push(segment([0.3, -0.65, -1.2], [0.3, 0.1, -1.2], 0.035, 0.03, 5, SUPPORT_COLORS.steelDark));
  // Mudguards over the big rear wheels at the sides.
  for (const side of [-1, 1]) {
    parts.push(part(new BoxGeometry(0.4, 0.06, 1.1), paint, { position: [side * 1.0, -0.62, 0.05] }));
  }
  return parts;
}

/** The clamp arm of a trunk shaker: a boom along -Z with a shaker head and two padded jaws at its end. */
function clampArm(): BufferGeometry {
  const parts: BufferGeometry[] = [
    segment([0, 0, 0], [-0.1, 0.1, -1.6], 0.07, 0.06, 6, SUPPORT_COLORS.harvesterYellow),
    part(new BoxGeometry(0.34, 0.3, 0.4), SUPPORT_COLORS.harvesterYellow, { position: [-0.12, 0.12, -1.8] }),
  ];
  for (const side of [-1, 1]) {
    parts.push(segment([-0.12 + side * 0.12, 0.1, -1.95], [-0.12 + side * 0.24, 0.1, -2.3], 0.04, 0.04, 5, '#333'));
    parts.push(
      part(new BoxGeometry(0.07, 0.22, 0.18), SUPPORT_COLORS.rubber, {
        position: [-0.12 + side * 0.22, 0.1, -2.38],
      }),
    );
  }
  return mergeParts(parts);
}

/** An inverted umbrella: a shallow cone of fabric panels on steel ribs, open side up, centred on the origin. */
export function buildUmbrella(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const fabric = shade(PALETTE.net, randomRange(rng, 0.85, 1));
  const radius = 2.6;
  const depth = 0.9;
  // A cone pointing down (apex at the trunk), seen from above: flip it so the inside faces up.
  const cone = part(new ConeGeometry(radius, depth, 10, 1, true), fabric, {
    position: [0, depth / 2, 0],
    rotation: [Math.PI, 0, 0],
  });
  const inside = flipWinding(cone.clone());
  const parts: BufferGeometry[] = [cone, inside];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    parts.push(
      segment([0, 0, 0], [Math.cos(a) * radius, depth, Math.sin(a) * radius], 0.025, 0.02, 3, SUPPORT_COLORS.steel),
    );
  }
  return mergeParts(parts);
}

/** The straddle harvester's high cab: a big windscreen frame, the yellow body and the legs going down each side. */
function straddleCab(rng: () => number): BufferGeometry[] {
  const yellow = shade(SUPPORT_COLORS.harvesterYellow, randomRange(rng, 0.92, 1.05));
  const frame = SUPPORT_COLORS.rubber;
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(segment([side * 0.85, -0.7, -1.0], [side * 0.78, 0.52, -0.95], 0.04, 0.04, 4, frame));
    // The machine's front legs, straddling the row, going down to the ground ahead.
    parts.push(segment([side * 1.4, -0.95, -2.3], [side * 1.55, -2.6, -2.6], 0.14, 0.12, 6, yellow));
    parts.push(part(new BoxGeometry(0.5, 0.45, 1.8), yellow, { position: [side * 1.35, -0.95, -1.4] }));
  }
  parts.push(segment([-0.8, 0.5, -0.96], [0.8, 0.5, -0.96], 0.045, 0.045, 4, frame));
  parts.push(part(new BoxGeometry(2.2, 0.08, 1.4), yellow, { position: [0, 0.58, -0.4] }));
  // The low window frame (the view down to the hedgerow) and the dashboard with a joystick.
  parts.push(segment([-0.8, -0.46, -1.0], [0.8, -0.46, -1.0], 0.04, 0.04, 4, frame));
  parts.push(part(new BoxGeometry(1.2, 0.12, 0.3), SUPPORT_COLORS.rubber, { position: [0, -0.46, -0.8] }));
  parts.push(segment([0.42, -0.42, -0.72], [0.42, -0.3, -0.68], 0.012, 0.012, 4, SUPPORT_COLORS.steelDark));
  parts.push(part(new BoxGeometry(0.05, 0.05, 0.05), SUPPORT_COLORS.tractorRed, { position: [0.42, -0.28, -0.68] }));
  // The front beam that crosses over the row below the cab.
  parts.push(part(new BoxGeometry(3.2, 0.3, 0.35), yellow, { position: [0, -1.0, -2.35] }));
  return parts;
}

/** Builds a cab model's parts in camera space. */
export function buildCab(model: CabModel, seed: number): CabParts {
  const rng = mulberry32(seed);
  if (model === 'straddle') return { body: mergeParts(straddleCab(rng)), arm: null, umbrella: null };
  const paint = shade(SUPPORT_COLORS.tractorRed, randomRange(rng, 0.92, 1.05));
  return {
    body: mergeParts(tractorCab(paint, rng)),
    arm: clampArm(),
    umbrella: model === 'umbrella-shaker' ? buildUmbrella(seed + 3) : null,
  };
}
