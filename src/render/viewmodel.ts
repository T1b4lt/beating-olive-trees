/**
 * First-person viewmodel (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): the player's hands, drawn in an overlay
 * pass with their own scene, camera and lights after the world, with the depth buffer cleared in between, so they
 * never clip into walls or trees.
 *
 * The idle breathing, walk bob, look sway and the tool-use loop are pure functions ({@link viewmodelPose},
 * {@link swayStep}, {@link actionPose}) so they can be unit tested; the {@link Viewmodel} object just applies them.
 *
 * Phase 3 tools: bare hands pick (the right hand reaches into the canopy, the left drops the olive in the apron),
 * the hand rake strokes down a branch, and every later tool shows a generic wooden pole with an overhead swing until
 * its own model arrives in Phase 5.
 */
import {
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  type Material,
} from 'three';
import { buildHand } from '../assets/hands.ts';
import { buildHandRake, buildToolPole, toolModelFor, type ToolModel } from '../assets/tools.ts';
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
export const ACTION_RATE_HZ: Readonly<Record<ToolModel, number>> = { hands: 1.6, rake: 2.2, pole: 1.1 };

const ZERO_POSE: Pose = { x: 0, y: 0, z: 0, rx: 0, rz: 0 };

/** Scales every component of a pose. */
function scalePose(pose: Pose, k: number): Pose {
  return { x: pose.x * k, y: pose.y * k, z: pose.z * k, rx: pose.rx * k, rz: pose.rz * k };
}

/**
 * The hands' offsets while the tool is in use, at loop `phase` (radians) and blend `amount` (0 at rest … 1 fully
 * in use, eased by the caller so starting and stopping do not snap). Bounded: |x|, |y|, |z| under 0.15 m and the
 * angles under 1.2 rad.
 */
export function actionPose(model: ToolModel, phase: number, amount: number): ActionPose {
  const k = Math.min(Math.max(amount, 0), 1);
  if (k === 0) return { right: ZERO_POSE, left: ZERO_POSE };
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
    case 'pole':
      // An overhead beat: wind up, then strike down.
      return {
        right: scalePose({ x: -0.03 * reach, y: 0.12 * reach, z: 0.02 * s, rx: 1.1 * reach, rz: -0.1 * reach }, k),
        left: scalePose({ x: 0.02 * reach, y: 0.08 * reach, z: -0.04 * reach, rx: 0.4 * reach, rz: 0 }, k),
      };
  }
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
}

/** The overlay pass. */
export interface Viewmodel {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly update: (frame: ViewmodelFrame) => void;
  /** Shows the model for a tool index (see `toolModelFor`). */
  readonly setTool: (toolIndex: number) => void;
  /** The model shown right now. */
  readonly tool: () => ToolModel;
  /** Matches the hands' lighting to the world's time of day. */
  readonly applyLighting: (sample: TimeOfDaySample) => void;
  readonly setAspect: (aspect: number) => void;
  readonly dispose: () => void;
}

/** Rest position of the right hand in camera space (the left one mirrors X). */
const REST = { x: 0.22, y: -0.21, z: -0.6 } as const;

/** Creates the hands overlay with the shared world material. The caller owns the material. */
export function createViewmodel(seed: number, material: Material): Viewmodel {
  const scene = new Scene();
  scene.name = 'viewmodel';
  const camera = new PerspectiveCamera(60, 1, 0.01, 10);

  const hemisphere = new HemisphereLight(0xffffff, 0x8a6142, 1);
  const key = new DirectionalLight(0xffffff, 2);
  key.position.set(0.6, 1, 0.4);
  scene.add(hemisphere, key);

  const geometry = buildHand(seed);
  const right = new Mesh(geometry, material);
  const left = new Mesh(geometry, material);
  left.scale.x = -1;
  for (const hand of [right, left]) {
    hand.frustumCulled = false;
    scene.add(hand);
  }

  // Tools ride in the right hand's palm.
  const toolGeometries = { rake: buildHandRake(seed + 1), pole: buildToolPole(seed + 2) } as const;
  const toolMeshes = {
    rake: new Mesh(toolGeometries.rake, material),
    pole: new Mesh(toolGeometries.pole, material),
  } as const;
  for (const mesh of Object.values(toolMeshes)) {
    mesh.frustumCulled = false;
    mesh.position.set(-0.005, -0.012, -0.075);
    // Tilted up and in, so the tool points into the canopy ahead rather than across the view.
    mesh.rotation.set(0.15, -0.15, 0);
    mesh.visible = false;
    right.add(mesh);
  }
  let model: ToolModel = 'hands';
  let actionPhase = 0;
  let actionAmount = 0;

  let timeS = 0;
  let walkPhase = 0;
  let sway = { x: 0, y: 0 };
  let bob = 0;

  return {
    scene,
    camera,
    update: (frame) => {
      timeS += frame.dtS;
      walkPhase += frame.speed * frame.dtS * WALK_PHASE_PER_M;
      // Ease the bob amplitude in and out so stopping does not snap the hands.
      const targetBob = frame.grounded ? Math.min(frame.speed / Math.max(frame.maxSpeed, 1e-6), 1) : 0;
      bob += (targetBob - bob) * (1 - Math.exp(-8 * frame.dtS));
      sway = swayStep(sway, frame.lookDx, frame.lookDy, frame.dtS);
      // Ease the use loop in and out; keep the phase running so a short pause does not restart it.
      actionAmount += ((frame.using ? 1 : 0) - actionAmount) * (1 - Math.exp(-10 * frame.dtS));
      if (actionAmount > 0.01) actionPhase += frame.dtS * ACTION_RATE_HZ[model] * Math.PI * 2;
      else actionPhase = 0;
      const pose = viewmodelPose({
        timeS,
        walkPhase,
        moveFactor: bob * (1 - actionAmount * 0.6),
        swayX: sway.x,
        swayY: sway.y,
      });
      const action = actionPose(model, actionPhase, actionAmount);
      const r = action.right;
      const l = action.left;
      right.position.set(REST.x + pose.x + r.x, REST.y + pose.y + r.y, REST.z + pose.z + r.z);
      right.rotation.set(0.12 + pose.rx + r.rx, 0.22, -0.08 + pose.rz + r.rz);
      // The left hand moves in counter-phase.
      left.position.set(-REST.x + pose.x - l.x, REST.y - pose.y * 0.6 + l.y, REST.z - pose.z + l.z);
      left.rotation.set(0.12 - pose.rx * 0.6 + l.rx, -0.22, 0.08 + pose.rz - l.rz);
    },
    setTool: (toolIndex) => {
      model = toolModelFor(toolIndex);
      toolMeshes.rake.visible = model === 'rake';
      toolMeshes.pole.visible = model === 'pole';
    },
    tool: () => model,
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
      geometry.dispose();
      toolGeometries.rake.dispose();
      toolGeometries.pole.dispose();
      key.dispose();
      hemisphere.dispose();
      scene.clear();
    },
  };
}
