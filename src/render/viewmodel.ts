/**
 * First-person viewmodel (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): the player's hands, tools, cabs and
 * rides, drawn in an overlay pass with their own scene, camera and lights after the world, with the depth buffer
 * cleared in between, so they never clip into walls or trees.
 *
 * What is shown (a "rig"):
 *
 * - the equipped **tool**: the hands, with a handheld tool in the right hand (and the pneumatic rig's second comb
 *   in the left), or a **cab** for the vehicle tools (T8–T10), with the hands hidden;
 * - the **ride** of the movement upgrade while the player moves and does not use the tool: bicycle, moped and quad
 *   handlebars held by both hands, or the pickup's cab. Vehicle tools keep their cab while driving.
 *
 * Each arm is a forearm plus a hand that bends at the wrist; the hand's shape, the wrist bend, the forearm roll and
 * where the tool sits come from the tool's grip (`assets/grips.ts`), so every tool is held the way it is used.
 *
 * Switching rigs (or tools) lowers the old one out of view and raises the new one ({@link swapStep}). The idle
 * breathing, walk bob, look sway, the tool-use loops and the cab shake are pure functions ({@link viewmodelPose},
 * {@link swayStep}, {@link actionPose}, {@link cabPose}, {@link ridePose}) so they can be unit tested; the
 * {@link Viewmodel} object just applies them.
 */
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { handlebarArmFor, toolGripFor, type ArmRig, type ToolMount } from '../assets/grips.ts';
import { buildForearm, buildHand, POWER_GRIP, type HandGrip } from '../assets/hands.ts';
import {
  buildCab,
  buildHandTool,
  buildLeftHandTool,
  buildToolGlow,
  CAB_ARM_PIVOT,
  CAB_UMBRELLA_CENTRE,
  isCabModel,
  STRADDLE_EYE_LIFT_M,
  toolModelFor,
  type CabModel,
  type CabParts,
  type HandheldModel,
  type ToolModel,
} from '../assets/tools.ts';
import { buildHandlebars, buildPickupCab, HANDLEBAR_GRIPS, rideModelFor, type RideModel } from '../assets/vehicles.ts';
import type { TimeOfDaySample } from './time-of-day.ts';

/** Inputs of the procedural pose. */
export interface PoseInput {
  /** Seconds since start (drives breathing). */
  readonly timeS: number;
  /** Walk cycle phase in radians (advances with distance walked). */
  readonly walkPhase: number;
  /** 0 standing still … 1 at full sprint. */
  readonly moveFactor: number;
  /** Smoothed look sway offsets, in metres (see {@link swayStep}). */
  readonly swayX: number;
  readonly swayY: number;
}

/** Offset of the hands from their rest position, in camera space. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Rotation around X (nod) and Z (roll), radians. */
  readonly rx: number;
  readonly rz: number;
}

/** Walk cycle radians per metre walked (two bobs per stride of about 1.4 m). */
export const WALK_PHASE_PER_M = Math.PI / 1.4;

/** Largest sway offset, in metres. */
const MAX_SWAY_M = 0.035;

/**
 * The hands' pose: slow breathing at rest, plus a figure-eight walk bob that grows with speed, plus look sway.
 * Bounded: |x|, |y| stay under 6 cm and the angles under 0.1 rad.
 */
export function viewmodelPose(input: PoseInput): Pose {
  const move = Math.min(Math.max(input.moveFactor, 0), 1);
  const breathe = Math.sin(input.timeS * 1.7);
  const phase = input.walkPhase;
  return {
    x: Math.sin(phase) * 0.012 * move + input.swayX,
    y: breathe * 0.004 + Math.sin(phase * 2) * 0.014 * move - 0.01 * move + input.swayY,
    z: Math.cos(phase * 2) * 0.004 * move,
    rx: breathe * 0.012 + Math.sin(phase * 2) * 0.02 * move,
    rz: Math.sin(phase) * 0.03 * move,
  };
}

/**
 * Advances the look sway: the hands lag behind fast mouse movement and settle back. `lookDx` / `lookDy` are the
 * mouse pixels this frame. Returns the new offsets.
 */
export function swayStep(
  current: { readonly x: number; readonly y: number },
  lookDx: number,
  lookDy: number,
  dtS: number,
): { x: number; y: number } {
  const clamp = (v: number): number => Math.min(Math.max(v, -MAX_SWAY_M), MAX_SWAY_M);
  const targetX = clamp(-lookDx * 0.0006);
  const targetY = clamp(lookDy * 0.0006);
  const blend = 1 - Math.exp(-10 * Math.max(dtS, 0));
  return { x: current.x + (targetX - current.x) * blend, y: current.y + (targetY - current.y) * blend };
}

/** Offsets of both hands for the tool-use loop. */
export interface ActionPose {
  readonly right: Pose;
  readonly left: Pose;
}

/** Tool-use loops per second, per model. */
export const ACTION_RATE_HZ: Readonly<Record<ToolModel, number>> = {
  hands: 1.6,
  rake: 2.2,
  vara: 1.1,
  telescopic: 0.9,
  'electric-rake': 0.8,
  'pneumatic-comb': 0.9,
  'branch-shaker': 0.5,
  'trunk-shaker': 0.25, // one clamp and four seconds of shaking
  'umbrella-shaker': 0.25,
  straddle: 0.6,
  'tuning-fork': 0.7, // strike, then let it ring
  'gravity-harp': 1.2,
  'swarm-baton': 0.9,
  'orbital-uplink': 0.5,
  'chrono-vara': 2.2, // the same beat as the vara, ten thousand times over
};

const ZERO_POSE: Pose = { x: 0, y: 0, z: 0, rx: 0, rz: 0 };

/** Scales every component of a pose. */
function scalePose(pose: Pose, k: number): Pose {
  return { x: pose.x * k, y: pose.y * k, z: pose.z * k, rx: pose.rx * k, rz: pose.rz * k };
}

/**
 * The hands' offsets while the tool is in use, at loop `phase` (radians) and blend `amount` (0 at rest … 1 fully
 * in use, eased by the caller so starting and stopping do not snap). Cab tools hide the hands and return no offset.
 * Bounded: |x|, |y|, |z| under 0.15 m and the angles under 1.2 rad.
 */
export function actionPose(model: ToolModel, phase: number, amount: number): ActionPose {
  const k = Math.min(Math.max(amount, 0), 1);
  if (k === 0 || isCabModel(model)) return { right: ZERO_POSE, left: ZERO_POSE };
  const s = Math.sin(phase);
  const reach = 0.5 - 0.5 * Math.cos(phase); // 0 … 1 … 0 over one loop
  switch (model) {
    case 'hands': {
      // Right: reach up and forward into the canopy, pluck, come back. Left: dip to the apron half a loop later.
      const dip = 0.5 - 0.5 * Math.cos(phase + Math.PI);
      return {
        right: scalePose({ x: -0.02 * reach, y: 0.09 * reach, z: -0.12 * reach, rx: 0.5 * reach, rz: 0.1 * s }, k),
        left: scalePose({ x: 0.02 * dip, y: -0.06 * dip, z: 0.02 * dip, rx: -0.3 * dip, rz: 0 }, k),
      };
    }
    case 'rake':
      // Lift the comb into the branch, then pull it down and towards the body.
      return {
        right: scalePose({ x: 0.01 * s, y: 0.07 * s, z: -0.05 * reach, rx: 0.45 * s, rz: 0.05 * s }, k),
        left: scalePose({ x: 0, y: -0.02 * reach, z: 0, rx: 0, rz: 0 }, k),
      };
    case 'vara':
    case 'telescopic': {
      // An overhead beat: wind up, then strike down. The longer pole swings a little wider and slower.
      const wide = model === 'telescopic' ? 1.15 : 1;
      return {
        right: scalePose(
          { x: -0.03 * reach, y: 0.11 * reach * wide, z: 0.02 * s, rx: 0.9 * reach * wide, rz: -0.1 * reach },
          k,
        ),
        left: scalePose({ x: 0.02 * reach, y: 0.08 * reach, z: -0.04 * reach, rx: 0.4 * reach, rz: 0 }, k),
      };
    }
    case 'electric-rake': {
      // A slow sweep up and down the branch with a fast buzz on top.
      const buzz = Math.sin(phase * 20) * 0.004;
      return {
        right: scalePose({ x: buzz, y: 0.05 * s + buzz, z: -0.03 * reach, rx: 0.35 * s, rz: buzz * 4 }, k),
        left: scalePose({ x: 0, y: -0.02 * reach, z: 0, rx: 0, rz: 0 }, k),
      };
    }
    case 'pneumatic-comb': {
      // Two combs working alternately, each with the rig's rattle.
      const rattle = Math.sin(phase * 16) * 0.003;
      const other = Math.sin(phase + Math.PI);
      return {
        right: scalePose({ x: rattle, y: 0.06 * s, z: -0.03 * reach, rx: 0.4 * s, rz: rattle * 5 }, k),
        left: scalePose({ x: rattle, y: 0.06 * other, z: -0.03 * (1 - reach), rx: 0.4 * other, rz: rattle * 5 }, k),
      };
    }
    case 'branch-shaker': {
      // Raise the hook into the limb in the first half, then shake it hard.
      const hooked = phase % (Math.PI * 2) > Math.PI ? 1 : reach * 2;
      const shake = Math.sin(phase * 24) * 0.012 * (hooked >= 1 ? 1 : 0);
      return {
        right: scalePose(
          { x: shake, y: 0.08 * Math.min(hooked, 1) + shake, z: -0.02, rx: 0.5 * Math.min(hooked, 1), rz: 0 },
          k,
        ),
        left: scalePose({ x: 0.01, y: 0.05 * Math.min(hooked, 1), z: -0.03, rx: 0.3 * Math.min(hooked, 1), rz: 0 }, k),
      };
    }
    case 'tuning-fork': {
      // Lift the fork and strike it against the left palm at the start of each loop, then hold it up ringing.
      const strike = Math.max(0, Math.sin(phase * 2)) * (phase % (Math.PI * 2) < Math.PI ? 1 : 0);
      const ring = Math.sin(phase * 40) * 0.003;
      return {
        right: scalePose({ x: -0.04 * strike + ring, y: 0.06 + ring, z: -0.04, rx: 0.2 - 0.3 * strike, rz: 0 }, k),
        left: scalePose({ x: -0.05 * strike, y: 0.05 * strike, z: -0.04 * strike, rx: 0.2 * strike, rz: 0 }, k),
      };
    }
    case 'gravity-harp': {
      // The right hand holds the floating harp up; the left hand sweeps across the strings.
      const sweep = Math.sin(phase);
      return {
        right: scalePose({ x: -0.02, y: 0.05 + 0.01 * Math.sin(phase * 0.5), z: -0.02, rx: 0.1, rz: 0 }, k),
        left: scalePose({ x: -0.09 + 0.05 * sweep, y: 0.05 + 0.03 * sweep, z: -0.1, rx: 0.3, rz: 0.2 * sweep }, k),
      };
    }
    case 'swarm-baton': {
      // Conducting: a figure-of-eight with the baton, the left hand raised to the swarm.
      return {
        right: scalePose(
          { x: 0.06 * s, y: 0.05 * Math.sin(phase * 2) + 0.04, z: -0.03, rx: 0.3 + 0.2 * s, rz: 0.15 * s },
          k,
        ),
        left: scalePose({ x: 0.02, y: 0.06 + 0.02 * reach, z: -0.04, rx: 0.4, rz: -0.1 }, k),
      };
    }
    case 'orbital-uplink': {
      // Hold the tablet up to read it; the left hand taps the screen twice a loop.
      const tap = Math.max(0, Math.sin(phase * 4)) ** 4;
      return {
        right: scalePose({ x: -0.03, y: 0.07, z: -0.03, rx: 0.2, rz: 0 }, k),
        left: scalePose({ x: -0.11, y: 0.1 - 0.02 * tap, z: -0.1 + 0.02 * tap, rx: 0.6, rz: 0.1 }, k),
      };
    }
    case 'chrono-vara':
      // The vara's overhead beat, faster, with the pole trembling between moments.
      return {
        right: scalePose(
          { x: -0.03 * reach, y: 0.1 * reach, z: 0.02 * s, rx: 0.85 * reach, rz: Math.sin(phase * 9) * 0.04 },
          k,
        ),
        left: scalePose({ x: 0.02 * reach, y: 0.08 * reach, z: -0.04 * reach, rx: 0.4 * reach, rz: 0 }, k),
      };
  }
  return { right: ZERO_POSE, left: ZERO_POSE };
}

/** The cab's motion for a vehicle tool. */
export interface CabPose {
  /** Shake of the whole cab, in metres (x, y) and radians (roll). */
  readonly x: number;
  readonly y: number;
  readonly rz: number;
  /** How far the clamp arm is out, 0 (stowed) … 1 (clamped on the trunk). */
  readonly arm: number;
  /** How far the umbrella is open, 0 … 1. */
  readonly umbrella: number;
}

const CAB_REST: CabPose = { x: 0, y: 0, rz: 0, arm: 0, umbrella: 0 };

/**
 * The cab's motion at loop `phase` and blend `amount`. The trunk shakers reach out and clamp in the first fifth of a
 * loop, then shake the cab hard for the rest (the "four seconds"); the umbrella opens with the clamp. The straddle
 * harvester rumbles steadily. Bounded: shake under 3 cm and 0.03 rad; `arm` and `umbrella` in [0, 1].
 */
export function cabPose(model: ToolModel, phase: number, amount: number): CabPose {
  const k = Math.min(Math.max(amount, 0), 1);
  if (k === 0 || !isCabModel(model)) return CAB_REST;
  const loop = (((phase / (Math.PI * 2)) % 1) + 1) % 1;
  if (model === 'straddle') {
    const rumble = Math.sin(phase * 30) * 0.006 + Math.sin(phase * 11) * 0.004;
    return { x: rumble * 0.5 * k, y: rumble * k, rz: rumble * 0.6 * k, arm: 0, umbrella: 0 };
  }
  const clamp = Math.min(loop / 0.2, 1);
  const shaking = loop > 0.2 && loop < 0.95 ? 1 : 0;
  const shake = Math.sin(phase * 60) * 0.02 * shaking;
  const eased = clamp * clamp * (3 - 2 * clamp);
  return {
    x: shake * 0.6 * k,
    y: shake * k,
    rz: shake * 0.8 * k,
    arm: eased * k,
    umbrella: model === 'umbrella-shaker' ? eased * k : 0,
  };
}

/** The ride's bounce: bumps that grow with speed, plus a steering lean from the look sway. */
export function ridePose(timeS: number, speedFactor: number, swayX: number): Pose {
  const v = Math.min(Math.max(speedFactor, 0), 1);
  const bump = (Math.sin(timeS * 13) * 0.6 + Math.sin(timeS * 7.3) * 0.4) * 0.008 * v;
  return { x: swayX * 0.5, y: bump, z: 0, rx: bump * 0.8, rz: -swayX * 3 };
}

/**
 * Brightness of the fantasy tools' glowing parts: a slow breathing at rest, brighter and quicker while the tool
 * works (`amount` 0 … 1). Always in [0.55, 1].
 */
export function glowLevel(timeS: number, amount: number): number {
  const k = Math.min(Math.max(amount, 0), 1);
  const pulse = 0.5 + 0.5 * Math.sin(timeS * (2 + 8 * k));
  return 0.55 + 0.2 * k + (0.1 + 0.15 * k) * pulse;
}

/** The rig swap: what is shown, and how far it is lowered out of view (0 shown … 1 hidden). */
export interface SwapState {
  readonly shown: string;
  readonly lower: number;
}

/** Seconds to lower a rig out of view (and the same to raise the next one). */
export const SWAP_S = 0.16;

/**
 * Advances the rig swap towards `desired`: lower the shown rig, switch at the bottom, raise the new one. Pure.
 */
export function swapStep(state: SwapState, desired: string, dtS: number): SwapState {
  const step = Math.max(dtS, 0) / SWAP_S;
  if (state.shown !== desired) {
    const lower = Math.min(1, state.lower + step);
    return lower >= 1 ? { shown: desired, lower: 1 } : { shown: state.shown, lower };
  }
  return { shown: state.shown, lower: Math.max(0, state.lower - step) };
}

/** What the game feeds the viewmodel each frame. */
export interface ViewmodelFrame {
  readonly dtS: number;
  /** Horizontal speed of the player, m/s. */
  readonly speed: number;
  /** Speed that counts as full bob (sprint speed). */
  readonly maxSpeed: number;
  readonly grounded: boolean;
  readonly lookDx: number;
  readonly lookDy: number;
  /** Whether the tool is harvesting right now (plays the use loop). */
  readonly using: boolean;
  /**
   * How much the hands bob and sway with walking, looking and riding: 1 normally, 0 with "Reduce motion" (the
   * tool-use loops still play: they show what the tool does).
   */
  readonly motion?: number;
}

/** The overlay pass. */
export interface Viewmodel {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly update: (frame: ViewmodelFrame) => void;
  /** Shows the model for a tool index (see `toolModelFor`). */
  readonly setTool: (toolIndex: number) => void;
  /** Sets the ride for a movement index (see `rideModelFor`). */
  readonly setRide: (movementIndex: number) => void;
  /** The tool model equipped right now. */
  readonly tool: () => ToolModel;
  /**
   * Use loops played so far, as a running count (2.5 is halfway through the third swing). It drops back to 0 when the
   * tool rests. The game plays a tool's beat (its sound, its hit) each time it crosses a whole number.
   */
  readonly actionLoops: () => number;
  /** The rig on screen right now (`tool:<model>` or `ride:<model>`). */
  readonly shown: () => string;
  /** How far the camera is lifted above the eyes (the straddle harvester's high cab), eased, in metres. */
  readonly eyeLift: () => number;
  /** Matches the hands' lighting to the world's time of day. */
  readonly applyLighting: (sample: TimeOfDaySample) => void;
  readonly setAspect: (aspect: number) => void;
  readonly dispose: () => void;
}

/** Rest position of the right hand in camera space (the left one mirrors X). */
const REST = { x: 0.22, y: -0.21, z: -0.6 } as const;

/** Speed above which the ride shows, and how long it stays after the player stops (no flicker on short stops). */
const RIDE_MIN_SPEED = 1;
const RIDE_HOLD_S = 0.6;

/** How far a lowered rig drops, in metres. */
const SWAP_DROP_M = 0.6;

/** Creates the viewmodel overlay with the shared world material. The caller owns the material. */
export function createViewmodel(seed: number, material: Material): Viewmodel {
  const scene = new Scene();
  scene.name = 'viewmodel';
  const camera = new PerspectiveCamera(60, 1, 0.01, 12);

  const hemisphere = new HemisphereLight(0xffffff, 0x8a6142, 1);
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(0.6, 1, 0.4);
  scene.add(hemisphere, key);

  /** Everything that lowers together on a swap. */
  const root = new Group();
  scene.add(root);
  const geometries: BufferGeometry[] = [];
  const mesh = (geometry: BufferGeometry): Mesh => {
    const m = new Mesh(geometry, material);
    m.frustumCulled = false;
    return m;
  };

  // Each arm is a group (the forearm frame) holding the forearm and, at the wrist, the hand, which bends there.
  const handGeometries = new Map<HandGrip, BufferGeometry>();
  const handFor = (grip: HandGrip): BufferGeometry => {
    let geometry = handGeometries.get(grip);
    if (!geometry) {
      geometry = buildHand(seed, grip);
      geometries.push(geometry);
      handGeometries.set(grip, geometry);
    }
    return geometry;
  };
  const handGeometry = handFor('relaxed');
  const forearmGeometry = buildForearm(seed);
  geometries.push(forearmGeometry);
  const arm = (): { readonly arm: Group; readonly hand: Mesh } => {
    const group = new Group();
    const hand = mesh(handGeometry);
    group.add(mesh(forearmGeometry), hand);
    return { arm: group, hand };
  };
  const { arm: right, hand: rightHand } = arm();
  const { arm: left, hand: leftHand } = arm();
  left.scale.x = -1;
  root.add(right, left);

  // Handheld tools ride in the hands; their geometries are built the first time they are needed.
  const rightTool = mesh(handGeometry);
  const leftTool = mesh(handGeometry);
  rightTool.visible = false;
  leftTool.visible = false;
  rightHand.add(rightTool);
  leftHand.add(leftTool);
  const mount = (tool: Mesh, at: ToolMount): void => {
    tool.position.set(...at.position);
    tool.rotation.set(...at.rotation);
  };
  /** Shapes an arm for a rig: its hand's grip and the bend of its wrist (the forearm roll is applied per frame). */
  const shapeArm = (hand: Mesh, rig: ArmRig): void => {
    hand.geometry = handFor(rig.grip);
    hand.rotation.set(rig.wrist, 0, 0);
  };
  let rightRoll = 0;
  let leftRoll = 0;
  // The glowing parts of the fantasy tools: unlit, so they read as light; pulsing while the tool works.
  const glowMaterial = new MeshBasicMaterial({ vertexColors: true });
  const rightGlow = new Mesh(handGeometry, glowMaterial);
  rightGlow.frustumCulled = false;
  rightGlow.visible = false;
  rightTool.add(rightGlow);
  interface HandToolGeometries {
    readonly right: BufferGeometry;
    readonly left: BufferGeometry | null;
    readonly glow: BufferGeometry | null;
  }
  const handTools = new Map<HandheldModel, HandToolGeometries>();
  const handToolFor = (model: HandheldModel): HandToolGeometries => {
    let entry = handTools.get(model);
    if (!entry) {
      entry = {
        right: buildHandTool(model, seed + 2),
        left: buildLeftHandTool(model, seed + 3),
        glow: buildToolGlow(model, seed + 4),
      };
      for (const g of [entry.right, entry.left, entry.glow]) if (g) geometries.push(g);
      handTools.set(model, entry);
    }
    return entry;
  };

  // Cabs (tools) and rides, in camera space.
  const cabGroup = new Group();
  const cabBody = mesh(handGeometry);
  const cabArm = mesh(handGeometry);
  const cabUmbrella = mesh(handGeometry);
  cabArm.position.set(...CAB_ARM_PIVOT);
  cabUmbrella.position.set(...CAB_UMBRELLA_CENTRE);
  cabGroup.add(cabBody, cabArm, cabUmbrella);
  cabGroup.visible = false;
  const rideMesh = mesh(handGeometry);
  rideMesh.visible = false;
  root.add(cabGroup, rideMesh);
  const cabs = new Map<CabModel, CabParts>();
  const cabFor = (model: CabModel): CabParts => {
    let parts = cabs.get(model);
    if (!parts) {
      parts = buildCab(model, seed + 11);
      geometries.push(parts.body);
      if (parts.arm) geometries.push(parts.arm);
      if (parts.umbrella) geometries.push(parts.umbrella);
      cabs.set(model, parts);
    }
    return parts;
  };
  const rides = new Map<RideModel, BufferGeometry>();
  const rideFor = (model: RideModel): BufferGeometry => {
    let geometry = rides.get(model);
    if (!geometry) {
      geometry = model === 'pickup' ? buildPickupCab(seed + 21) : buildHandlebars(model, seed + 22);
      geometries.push(geometry);
      rides.set(model, geometry);
    }
    return geometry;
  };

  let model: ToolModel = 'hands';
  let ride: RideModel | null = null;
  let swap: SwapState = { shown: 'tool:hands', lower: 0 };
  let actionPhase = 0;
  let actionAmount = 0;
  let timeS = 0;
  let walkPhase = 0;
  let sway = { x: 0, y: 0 };
  let bob = 0;
  let rideHoldS = 0;
  let lift = 0;
  let cabHasUmbrella = false;

  /** Moves an arm so the centre of its fist is at (x, y, z) in camera space, keeping its rotation. */
  const fistPoint = new Vector3();
  const placeFist = (armGroup: Group, hand: Mesh, x: number, y: number, z: number): void => {
    fistPoint.copy(POWER_GRIP.centre).applyEuler(hand.rotation).multiply(armGroup.scale).applyEuler(armGroup.rotation);
    armGroup.position.set(x - fistPoint.x, y - fistPoint.y, z - fistPoint.z);
  };

  /** Makes the meshes match the rig key (`tool:<model>` or `ride:<model>`). */
  const showRig = (rig: string): void => {
    const [kind, name] = rig.split(':') as [string, string];
    const rideModel = kind === 'ride' ? (name as RideModel) : null;
    const toolModel = kind === 'tool' ? (name as ToolModel) : null;
    const cab = toolModel !== null && isCabModel(toolModel) ? toolModel : null;
    const handsVisible = cab === null && rideModel !== 'pickup';
    right.visible = handsVisible;
    left.visible = handsVisible;
    rightTool.visible = false;
    leftTool.visible = false;
    const grip = toolGripFor(toolModel ?? 'hands');
    const rightRig = rideModel ? handlebarArmFor(rideModel) : grip.right;
    const leftRig = rideModel ? handlebarArmFor(rideModel) : grip.left;
    shapeArm(rightHand, rightRig);
    shapeArm(leftHand, leftRig);
    rightRoll = rightRig.roll;
    leftRoll = leftRig.roll;
    if (toolModel && toolModel !== 'hands' && !cab) {
      const tools = handToolFor(toolModel as HandheldModel);
      rightTool.geometry = tools.right;
      rightTool.visible = true;
      if (grip.tool) mount(rightTool, grip.tool);
      rightGlow.visible = tools.glow !== null;
      if (tools.glow) rightGlow.geometry = tools.glow;
      if (tools.left) {
        leftTool.geometry = tools.left;
        leftTool.visible = true;
        if (grip.leftTool) mount(leftTool, grip.leftTool);
      }
    }
    cabGroup.visible = cab !== null;
    if (cab) {
      const parts = cabFor(cab);
      cabBody.geometry = parts.body;
      cabArm.visible = parts.arm !== null;
      if (parts.arm) cabArm.geometry = parts.arm;
      cabHasUmbrella = parts.umbrella !== null;
      cabUmbrella.visible = cabHasUmbrella;
      if (parts.umbrella) cabUmbrella.geometry = parts.umbrella;
    }
    rideMesh.visible = rideModel !== null;
    if (rideModel) rideMesh.geometry = rideFor(rideModel);
  };
  showRig(swap.shown);

  return {
    scene,
    camera,
    update: (frame) => {
      const dt = Math.max(frame.dtS, 0);
      timeS += dt;
      walkPhase += frame.speed * dt * WALK_PHASE_PER_M;
      // Ease the bob amplitude in and out so stopping does not snap the hands.
      const motion = Math.min(Math.max(frame.motion ?? 1, 0), 1);
      const speedFactor = Math.min(frame.speed / Math.max(frame.maxSpeed, 1e-6), 1) * motion;
      const targetBob = frame.grounded ? speedFactor : 0;
      bob += (targetBob - bob) * (1 - Math.exp(-8 * dt));
      sway = swayStep(sway, frame.lookDx * motion, frame.lookDy * motion, dt);
      // Ease the use loop in and out; keep the phase running so a short pause does not restart it.
      actionAmount += ((frame.using ? 1 : 0) - actionAmount) * (1 - Math.exp(-10 * dt));
      if (actionAmount > 0.01) actionPhase += dt * ACTION_RATE_HZ[model] * Math.PI * 2;
      else actionPhase = 0;
      glowMaterial.color.setScalar(glowLevel(timeS, actionAmount));

      // Which rig: the ride while moving (and not using the tool), unless the tool is itself a vehicle.
      if (frame.using) rideHoldS = 0;
      else rideHoldS = frame.speed > RIDE_MIN_SPEED ? RIDE_HOLD_S : Math.max(0, rideHoldS - dt);
      const riding = ride !== null && !isCabModel(model) && rideHoldS > 0;
      const desired = riding ? `ride:${ride ?? ''}` : `tool:${model}`;
      const before = swap.shown;
      swap = swapStep(swap, desired, dt);
      if (swap.shown !== before) showRig(swap.shown);
      const drop = SWAP_DROP_M * swap.lower * swap.lower;
      root.position.set(0, -drop, 0);
      lift += ((swap.shown === 'tool:straddle' ? STRADDLE_EYE_LIFT_M : 0) - lift) * (1 - Math.exp(-4 * dt));

      const shownRide = swap.shown.startsWith('ride:') ? (swap.shown.slice(5) as RideModel) : null;
      if (shownRide) {
        const p = ridePose(timeS, speedFactor, sway.x);
        rideMesh.position.set(p.x, p.y, 0);
        rideMesh.rotation.set(p.rx, 0, p.rz);
        if (shownRide !== 'pickup') {
          // Both fists round the grips, following the bars.
          const grip = HANDLEBAR_GRIPS[shownRide];
          right.rotation.set(0.05 + p.rx, 0.35, rightRoll + p.rz);
          left.rotation.set(0.05 + p.rx, -0.35, -leftRoll + p.rz);
          placeFist(right, rightHand, grip.x + p.x, grip.y + p.y, grip.z);
          placeFist(left, leftHand, -grip.x + p.x, grip.y + p.y, grip.z);
        }
        return;
      }

      // Pose the rig on screen (during a swap it may still be the previous tool).
      const shownTool = swap.shown.slice(5) as ToolModel;
      if (isCabModel(shownTool)) {
        const c = cabPose(shownTool, actionPhase, actionAmount);
        const p = viewmodelPose({ timeS, walkPhase, moveFactor: bob * 0.4, swayX: sway.x * 0.3, swayY: 0 });
        cabGroup.position.set(c.x + p.x * 0.3, c.y + p.y * 0.3, 0);
        cabGroup.rotation.set(0, 0, c.rz);
        cabArm.position.set(CAB_ARM_PIVOT[0], CAB_ARM_PIVOT[1], CAB_ARM_PIVOT[2] - c.arm * 1.4);
        cabUmbrella.scale.setScalar(0.25 + 0.75 * c.umbrella);
        cabUmbrella.visible = cabHasUmbrella && c.umbrella > 0.05;
        return;
      }

      const pose = viewmodelPose({
        timeS,
        walkPhase,
        moveFactor: bob * (1 - actionAmount * 0.6),
        swayX: sway.x,
        swayY: sway.y,
      });
      const action = actionPose(shownTool, actionPhase, actionAmount);
      const r = action.right;
      const l = action.left;
      right.position.set(REST.x + pose.x + r.x, REST.y + pose.y + r.y, REST.z + pose.z + r.z);
      right.rotation.set(0.12 + pose.rx + r.rx, 0.22, rightRoll + pose.rz + r.rz);
      // The left hand moves in counter-phase.
      left.position.set(-REST.x + pose.x - l.x, REST.y - pose.y * 0.6 + l.y, REST.z - pose.z + l.z);
      left.rotation.set(0.12 - pose.rx * 0.6 + l.rx, -0.22, -leftRoll + pose.rz - l.rz);
    },
    setTool: (toolIndex) => {
      model = toolModelFor(toolIndex);
    },
    setRide: (movementIndex) => {
      ride = rideModelFor(movementIndex);
    },
    tool: () => model,
    actionLoops: () => actionPhase / (Math.PI * 2),
    shown: () => swap.shown,
    eyeLift: () => lift,
    applyLighting: (sample) => {
      key.color.setRGB(...sample.sunColor, SRGBColorSpace);
      key.intensity = sample.sunIntensity * 0.8;
      hemisphere.color.setRGB(...sample.hemiSky, SRGBColorSpace);
      hemisphere.groundColor.setRGB(...sample.hemiGround, SRGBColorSpace);
      hemisphere.intensity = sample.hemiIntensity;
    },
    setAspect: (aspect) => {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    },
    dispose: () => {
      for (const geometry of geometries) geometry.dispose();
      glowMaterial.dispose();
      key.dispose();
      hemisphere.dispose();
      scene.clear();
    },
  };
}
