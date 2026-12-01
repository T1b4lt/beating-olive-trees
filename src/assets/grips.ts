/**
 * How each tool is held (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): the shape of each hand, how far the
 * wrist bends, how much the forearm rolls, and where the tool sits in the right (and, for the pneumatic rig, the
 * left) hand.
 *
 * Mounts are in the hand's local space (see `hands.ts`): the wrist at the origin, fingers towards -Z, the palm
 * towards -X and the thumb up (+Y). Tools are built with their grip at the origin, pointing towards -Z with +Y up
 * (see `tools.ts`), so a pole held in a fist is turned to run along the fist's handle ({@link POWER_GRIP}).
 */
import { PINCH_POINT, POWER_GRIP, type HandGrip } from './hands.ts';
import type { ToolModel } from './tools.ts';
import type { RideModel } from './vehicles.ts';

type Triple = readonly [number, number, number];

/** One arm's pose for a tool. */
export interface ArmRig {
  readonly grip: HandGrip;
  /**
   * Bend of the wrist in the plane of the palm, in radians: negative tips the fingers down towards the little-finger
   * side (how a pole held out in front is aimed), positive tips them up towards the thumb.
   */
  readonly wrist: number;
  /** Roll of the forearm, in radians: positive turns the palm down (towards the floor). */
  readonly roll: number;
}

/** Where a tool sits in the hand: position and Euler rotation ('XYZ') in the hand's space. */
export interface ToolMount {
  readonly position: Triple;
  readonly rotation: Triple;
}

/** How a tool is held. */
export interface ToolGrip {
  readonly right: ArmRig;
  readonly left: ArmRig;
  /** Where the right-hand tool sits, or `null` for none (bare hands, cabs). */
  readonly tool: ToolMount | null;
  /** Where the left-hand tool sits (only the pneumatic rig's second comb), or `null`. */
  readonly leftTool: ToolMount | null;
}

const centre = (): Triple => [POWER_GRIP.centre.x, POWER_GRIP.centre.y, POWER_GRIP.centre.z];

/**
 * A tool held in a fist: turned from pointing ahead (-Z) to running along the fist's handle, then a little further
 * forward (the handle crosses the palm on a diagonal, as in a real hammer grip) and a little outwards, so a pair of
 * poles held in both hands do not cross.
 */
export const FIST_MOUNT: ToolMount = {
  position: centre(),
  rotation: [Math.PI / 2 - Math.atan2(-POWER_GRIP.axis.z, POWER_GRIP.axis.y) - 0.25, -0.22, 0],
};

/** Open hands at rest: palms facing each other, turned a little down, fingers loosely curled. */
const RELAXED: ArmRig = { grip: 'relaxed', wrist: 0, roll: 0.35 };

/** A pole or shaft held out in front in a fist, the wrist bent down to aim it at the canopy. */
const fist = (wrist: number): ArmRig => ({ grip: 'power', wrist, roll: 0.08 });

const GRIPS: Readonly<Record<ToolModel, ToolGrip>> = {
  hands: { right: RELAXED, left: RELAXED, tool: null, leftTool: null },
  rake: { right: fist(-0.6), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  vara: { right: fist(-0.72), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  telescopic: { right: fist(-0.72), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  'electric-rake': { right: fist(-0.66), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  'pneumatic-comb': { right: fist(-0.66), left: fist(-0.66), tool: FIST_MOUNT, leftTool: FIST_MOUNT },
  'branch-shaker': { right: fist(-0.6), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  'chrono-vara': { right: fist(-0.72), left: RELAXED, tool: FIST_MOUNT, leftTool: null },
  // The fork is built standing up and leaning forward, along the fist's handle already.
  'tuning-fork': {
    right: { grip: 'power', wrist: -0.1, roll: 0.05 },
    left: { grip: 'relaxed', wrist: 0.1, roll: 0.2 },
    tool: { position: centre(), rotation: [0, 0, 0] },
    leftTool: null,
  },
  // The harp floats just above the open right hand; the left plucks with a pointing finger.
  'gravity-harp': {
    right: { grip: 'cradle', wrist: 0, roll: 0.15 },
    left: { grip: 'point', wrist: 0.1, roll: 0.3 },
    tool: { position: [0.02, 0.05, 0.02], rotation: [0, 0, 0] },
    leftTool: null,
  },
  // A conductor's grip: the baton between the thumb and the index, pointing ahead; the left hand open to the swarm.
  'swarm-baton': {
    right: { grip: 'pinch', wrist: -0.1, roll: 0.55 },
    left: { grip: 'relaxed', wrist: 0.15, roll: 0.1 },
    tool: { position: [PINCH_POINT.x, PINCH_POINT.y, PINCH_POINT.z], rotation: [0.15, 0, 0] },
    leftTool: null,
  },
  // The tablet held by its right edge, the left index tapping the screen.
  'orbital-uplink': {
    right: { grip: 'cradle', wrist: 0.05, roll: 0 },
    left: { grip: 'point', wrist: 0, roll: 0.25 },
    tool: { position: [-0.03, -0.06, -0.02], rotation: [0, 0, 0] },
    leftTool: null,
  },
  // Cabs hide the hands.
  'trunk-shaker': { right: RELAXED, left: RELAXED, tool: null, leftTool: null },
  'umbrella-shaker': { right: RELAXED, left: RELAXED, tool: null, leftTool: null },
  straddle: { right: RELAXED, left: RELAXED, tool: null, leftTool: null },
};

/** How a tool model is held. */
export function toolGripFor(model: ToolModel): ToolGrip {
  return GRIPS[model];
}

/** Both hands on handlebars: fists turned palm-down round the bar, the wrists bent a little down. */
export const HANDLEBAR_ARM: ArmRig = { grip: 'power', wrist: -0.25, roll: Math.PI / 2 - 0.25 };

/**
 * The jetpack's throttles stand upright, so the fists stay thumb-up, the wrists bent back until the fist's handle
 * ({@link POWER_GRIP}, which leans forward) is vertical.
 */
export const THROTTLE_ARM: ArmRig = {
  grip: 'power',
  wrist: Math.atan2(-POWER_GRIP.axis.z, POWER_GRIP.axis.y),
  roll: 0.1,
};

/** How both arms hold a ride's handlebars or throttles. */
export function handlebarArmFor(ride: RideModel): ArmRig {
  return ride === 'jetpack' ? THROTTLE_ARM : HANDLEBAR_ARM;
}
