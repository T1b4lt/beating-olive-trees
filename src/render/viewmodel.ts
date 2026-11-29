/**
 * First-person viewmodel (docs/ART_DIRECTION.md § 4 "Tools (viewmodels)"): the player's hands, drawn in an overlay
 * pass with their own scene, camera and lights after the world, with the depth buffer cleared in between, so they
 * never clip into walls or trees.
 *
 * The idle breathing, walk bob and look sway are pure functions ({@link viewmodelPose}, {@link swayStep}) so they
 * can be unit tested; the {@link Viewmodel} object just applies them.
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
}

/** The overlay pass. */
export interface Viewmodel {
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly update: (frame: ViewmodelFrame) => void;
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
      const pose = viewmodelPose({ timeS, walkPhase, moveFactor: bob, swayX: sway.x, swayY: sway.y });
      right.position.set(REST.x + pose.x, REST.y + pose.y, REST.z + pose.z);
      right.rotation.set(0.12 + pose.rx, 0.22, -0.08 + pose.rz);
      // The left hand moves in counter-phase.
      left.position.set(-REST.x + pose.x, REST.y - pose.y * 0.6, REST.z - pose.z);
      left.rotation.set(0.12 - pose.rx * 0.6, -0.22, 0.08 + pose.rz);
    },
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
      key.dispose();
      hemisphere.dispose();
      scene.clear();
    },
  };
}
