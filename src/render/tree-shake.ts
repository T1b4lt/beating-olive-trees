/**
 * Shaking trees (docs/UPGRADES.md § 1: "a branch-shake reaction", "the whole tree shakes"): the trees being beaten
 * or shaken sway on the GPU. The tree material (`createTreeMaterial` in `trees.ts`) reads a few shake slots as
 * uniforms, and every instance standing on a slot's trunk position moves its vertices, more the higher they are,
 * so the canopy shakes and the trunk stays put. No instance data changes, so shaking costs nothing on the CPU.
 *
 * The slot bookkeeping ({@link pushShake}, {@link slotAmplitude}) is pure and unit-tested.
 */
import { Vector4 } from 'three';
import type { ToolModel } from '../assets/tools.ts';

/** How many trees can shake at once (the uniform array's length). */
export const MAX_SHAKES = 6;

/** How long a shake fades out after its last refresh, in seconds. */
export const SHAKE_FADE_S = 0.35;

/** One shaking tree. */
export interface ShakeSlot {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Sway per metre of height above the trunk base (in the tree's local units). */
  readonly amplitude: number;
  /** Time (seconds on the shake clock) when the shake has faded out completely. */
  readonly untilS: number;
}

/** How hard each tool shakes the tree it works on (sway per metre of height). Hand picking barely moves it. */
export const TOOL_SHAKE: Readonly<Record<ToolModel, number>> = {
  hands: 0.002,
  rake: 0.004,
  vara: 0.012,
  telescopic: 0.012,
  'electric-rake': 0.01,
  'pneumatic-comb': 0.012,
  'branch-shaker': 0.02,
  'trunk-shaker': 0.035,
  'umbrella-shaker': 0.035,
  straddle: 0.025,
};

/**
 * Adds or refreshes a shake. A tree already shaking keeps its slot (the stronger amplitude, the later end);
 * otherwise the new shake takes a free slot, or the one closest to fading out. Returns the new slot list. Pure.
 */
export function pushShake(
  slots: readonly ShakeSlot[],
  shake: ShakeSlot,
  nowS: number,
  max: number = MAX_SHAKES,
): ShakeSlot[] {
  const live = slots.filter((s) => s.untilS > nowS);
  const existing = live.findIndex((s) => s.id === shake.id);
  if (existing >= 0) {
    const old = live[existing] as ShakeSlot;
    live[existing] = {
      ...shake,
      amplitude: Math.max(old.amplitude, shake.amplitude),
      untilS: Math.max(old.untilS, shake.untilS),
    };
    return live;
  }
  if (live.length < max) return [...live, shake];
  let weakest = 0;
  live.forEach((s, i) => {
    if (s.untilS < (live[weakest]?.untilS ?? Infinity)) weakest = i;
  });
  live[weakest] = shake;
  return live;
}

/** A slot's amplitude at `nowS`: full until the fade starts, then down to 0 at `untilS`. Pure. */
export function slotAmplitude(slot: ShakeSlot, nowS: number): number {
  const left = slot.untilS - nowS;
  if (left <= 0) return 0;
  return slot.amplitude * Math.min(1, left / SHAKE_FADE_S);
}

/** The uniforms the tree material reads. */
export interface TreeShakeUniforms {
  /** Per slot: trunk x, trunk z, amplitude, unused. */
  readonly treeShakes: { value: Vector4[] };
  /** Seconds, for the sway's phase. */
  readonly treeTime: { value: number };
}

/** The shake controller: owns the uniforms the tree material reads. */
export interface TreeShakes {
  readonly uniforms: TreeShakeUniforms;
  /** Shakes tree `id` at (`x`, `z`) with `amplitude` for `durationS` seconds (then it fades). */
  readonly shake: (id: number, x: number, z: number, amplitude: number, durationS: number) => void;
  /** Advances the clock and rewrites the uniforms. */
  readonly update: (dtS: number) => void;
  /** Trees shaking right now. */
  readonly active: () => number;
}

/** Creates the shake controller. */
export function createTreeShakes(): TreeShakes {
  const uniforms: TreeShakeUniforms = {
    treeShakes: { value: Array.from({ length: MAX_SHAKES }, () => new Vector4(0, 0, 0, 0)) },
    treeTime: { value: 0 },
  };
  let nowS = 0;
  let slots: ShakeSlot[] = [];
  return {
    uniforms,
    shake: (id, x, z, amplitude, durationS) => {
      if (!(amplitude > 0)) return;
      slots = pushShake(slots, { id, x, z, amplitude, untilS: nowS + durationS + SHAKE_FADE_S }, nowS);
    },
    update: (dtS) => {
      nowS += Math.max(dtS, 0);
      uniforms.treeTime.value = nowS % 1000;
      slots = slots.filter((s) => s.untilS > nowS);
      uniforms.treeShakes.value.forEach((v, i) => {
        const slot = slots[i];
        if (slot) v.set(slot.x, slot.z, slotAmplitude(slot, nowS), 0);
        else v.set(0, 0, 0, 0);
      });
    },
    active: () => slots.length,
  };
}
