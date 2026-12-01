/**
 * Aiming and interaction (docs/ARCHITECTURE.md § 6): turns the camera into a look ray, finds the tree under the
 * crosshair within the tool's reach, finds the hopper or shop counter the player stands at, and decides which
 * contextual prompt the HUD shows. Pure functions on plain data; the harvest rules themselves stay in `sim/`.
 */
import type { HarvestBlock } from '../sim/harvest.ts';
import type { Vec3 } from '../world/spatial.ts';

/** Something the player can use with `E` (outposts are hoppers too; beacon pads open the fast-travel list). */
export type InteractableKind = 'hopper' | 'shop' | 'beacon';

/** A spot on the ground where `E` does something, usable within `radius` metres (horizontal distance). */
export interface InteractionPoint {
  readonly kind: InteractableKind;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

/** Unit vector the camera looks along, for the controller's `yaw` / `pitch` (three.js 'YXZ' order). */
export function lookDirection(yaw: number, pitch: number): Vec3 {
  const cos = Math.cos(pitch);
  return { x: -Math.sin(yaw) * cos, y: Math.sin(pitch), z: -Math.cos(yaw) * cos };
}

/** Maximum height above the ground at which ground interaction points can be used, in metres. */
export const MAX_INTERACT_ALTITUDE_M = 2;

/** The closest interaction point within its radius of (`x`, `z`), or `null` (also `null` above {@link MAX_INTERACT_ALTITUDE_M}). */
export function nearestInteractable(
  points: readonly InteractionPoint[],
  x: number,
  z: number,
  altitude = 0,
): InteractableKind | null {
  if (altitude > MAX_INTERACT_ALTITUDE_M) return null;
  let best: InteractableKind | null = null;
  let bestDistance = Infinity;
  for (const point of points) {
    const distance = Math.hypot(point.x - x, point.z - z);
    if (distance <= point.radius && distance < bestDistance) {
      best = point.kind;
      bestDistance = distance;
    }
  }
  return best;
}

/** Which contextual prompt to show above the crosshair (the HUD turns it into text). */
export type PromptKind =
  | 'deposit'
  | 'hopper-empty'
  | 'shop'
  | 'beacon'
  | 'full'
  | 'full-pipeline'
  | 'gate'
  | 'locked'
  | 'bare'
  | 'harvest'
  /** The ending: the last olive on Grandpa's Tree is under the crosshair. */
  | 'last-olive';

/** What {@link promptFor} decides from. */
export interface PromptInput {
  /** The hopper or shop the player stands at. */
  readonly interactable: InteractableKind | null;
  /** Whether a tree is under the crosshair within reach. */
  readonly aimingAtTree: boolean;
  /** `harvestBlock()` for the aimed tree (`null` when it can be harvested). Ignored without a tree. */
  readonly aimBlock: HarvestBlock | null;
  readonly carried: number;
  readonly capacity: number;
  /** Whether the player stands at a closed gate (its zone is not owned yet). */
  readonly closedGate?: boolean;
  /** Whether the last olive of the ending is under the crosshair, within reach. */
  readonly aimingAtLastOlive?: boolean;
}

/**
 * The prompt to show, in priority order: the last olive of the ending, what `E` does here, then a full load (the
 * most important hint while harvesting), a closed gate, then the aimed tree: locked zone, bare tree, or how to
 * harvest it.
 */
export function promptFor(input: PromptInput): PromptKind | null {
  if (input.aimingAtLastOlive === true) return 'last-olive';
  if (input.interactable === 'hopper') return input.carried > 0 ? 'deposit' : 'hopper-empty';
  if (input.interactable === 'shop') return 'shop';
  if (input.interactable === 'beacon') return 'beacon';
  if (input.carried >= input.capacity) return 'full';
  if (input.closedGate === true) return 'gate';
  if (!input.aimingAtTree) return null;
  switch (input.aimBlock) {
    case 'locked':
      return 'locked';
    case 'empty':
      return 'bare';
    case 'full':
      return 'full';
    default:
      return 'harvest';
  }
}

/**
 * With the pneumatic pipeline (C10) a full load does not need a walk to a hopper: the pipeline takes it in the
 * owned zones from Z3 outward, so the "full" prompt says so. `pipelineZone` is the pipeline's lowest zone, or `null`
 * without a zone-bound auto-deposit (no pipeline, or the pocket-dimension sack, which is never full). Pure.
 */
export function withPipeline(kind: PromptKind | null, pipelineZone: number | null): PromptKind | null {
  return kind === 'full' && pipelineZone !== null ? 'full-pipeline' : kind;
}
