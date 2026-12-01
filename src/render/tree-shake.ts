/**
 * Shaking trees (docs/UPGRADES.md § 1: "a branch-shake reaction", "the whole tree shakes"): the trees being beaten
 * or shaken sway on the GPU. The tree material (`createTreeMaterial` in `trees.ts`) reads a few shake slots as
 * uniforms, and every instance standing on a slot's trunk position moves its vertices, more the higher they are,
 * so the canopy shakes and the trunk stays put. No instance data changes, so shaking costs nothing on the CPU.
 *
 * The player's targets have priority over the worker crews' trees ({@link SHAKE_PRIORITY}). The slot bookkeeping
 * ({@link pushShake}, {@link slotAmplitude}, {@link shakePhaseTime}) is pure and unit-tested.
 */
import { Vector4 } from 'three';
import type { ToolModel } from '../assets/tools.ts';

/** How many trees can shake at once (the uniform array's length). */
export const MAX_SHAKES = 6;

/** How long a shake fades out after its last refresh, in seconds. */
export const SHAKE_FADE_S = 0.35;

/** Time constant of a hit's kick (Phase 10 juice): the jolt on each strike dies away in about half a second. */
export const KICK_DECAY_S = 0.12;

/** How much stronger than the tool's steady sway a hit jolts the tree. */
export const KICK_FACTOR = 2.5;

/**
 * Who asked for a shake. The player's own targets come first: a crew shake never takes a slot from a player shake
 * (worker crews shake their trees every frame, and there are few slots).
 */
export const SHAKE_PRIORITY = { crew: 0, player: 1 } as const;

/**
 * The sway phase clock wraps at this many seconds. The shader's sway is `sin(t·41)` and `cos(t·33)`; both have a
 * whole number of periods in 2π, so wrapping at a multiple of 2π keeps the phase continuous. 64 · 2π ≈ 402 s keeps
 * `t·41` small enough for float32 precision on the GPU.
 */
export const SHAKE_TIME_WRAP_S = 2 * Math.PI * 64;

/** One shaking tree. */
export interface ShakeSlot {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  /** Sway per metre of height above the trunk base (in the tree's local units). */
  readonly amplitude: number;
  /** Time (seconds on the shake clock) when the shake has faded out completely. */
  readonly untilS: number;
  /** {@link SHAKE_PRIORITY}: a shake only ever replaces one of the same or a lower priority. */
  readonly priority: number;
  /** Extra sway of the last hit (a kick), decaying from `kickAtS`. */
  readonly kick?: number | undefined;
  /** Time (seconds on the shake clock) of the last hit. */
  readonly kickAtS?: number | undefined;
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
  // The area tools shake a handful of the trees they work on near the player (render/area-effects.ts).
  'tuning-fork': 0.015,
  'gravity-harp': 0.01,
  'swarm-baton': 0.012,
  'orbital-uplink': 0.03,
  'chrono-vara': 0.02,
};

/**
 * Adds or refreshes a shake. A tree already shaking keeps its slot (the stronger amplitude, the later end, the
 * higher priority); otherwise the new shake takes a free slot, or else replaces the lowest-priority shake (the one
 * closest to fading out among those), but never one of a higher priority than its own: then the new shake is dropped.
 * Returns the new slot list. Pure.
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
      priority: Math.max(old.priority, shake.priority),
      ...(shake.kick === undefined
        ? { kick: old.kick, kickAtS: old.kickAtS }
        : { kick: shake.kick, kickAtS: shake.kickAtS }),
    };
    return live;
  }
  if (live.length < max) return [...live, shake];
  let weakest = -1;
  live.forEach((s, i) => {
    if (s.priority > shake.priority) return;
    const best = live[weakest];
    if (!best || s.priority < best.priority || (s.priority === best.priority && s.untilS < best.untilS)) weakest = i;
  });
  if (weakest >= 0) live[weakest] = shake;
  return live;
}

/** The sway phase time for the shader at `nowS` (wrapped at {@link SHAKE_TIME_WRAP_S}). Pure. */
export function shakePhaseTime(nowS: number): number {
  return nowS % SHAKE_TIME_WRAP_S;
}

/**
 * A slot's amplitude at `nowS`: full until the fade starts, then down to 0 at `untilS`, plus the last hit's kick
 * decaying exponentially. Pure.
 */
export function slotAmplitude(slot: ShakeSlot, nowS: number): number {
  const left = slot.untilS - nowS;
  if (left <= 0) return 0;
  const steady = slot.amplitude * Math.min(1, left / SHAKE_FADE_S);
  const since = nowS - (slot.kickAtS ?? -Infinity);
  const kick = slot.kick && since >= 0 ? slot.kick * Math.exp(-since / KICK_DECAY_S) : 0;
  return steady + kick;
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
  /**
   * Shakes tree `id` at (`x`, `z`) with `amplitude` for `durationS` seconds (then it fades). `priority` defaults to
   * the player's ({@link SHAKE_PRIORITY}).
   */
  readonly shake: (id: number, x: number, z: number, amplitude: number, durationS: number, priority?: number) => void;
  /** A hit: tree `id` jolts by `amplitude` on top of its sway, the jolt dying away in about half a second. */
  readonly kick: (id: number, x: number, z: number, amplitude: number) => void;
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
    shake: (id, x, z, amplitude, durationS, priority = SHAKE_PRIORITY.player) => {
      if (!(amplitude > 0)) return;
      slots = pushShake(slots, { id, x, z, amplitude, untilS: nowS + durationS + SHAKE_FADE_S, priority }, nowS);
    },
    kick: (id, x, z, amplitude) => {
      if (!(amplitude > 0)) return;
      const shake = { id, x, z, amplitude: 0, untilS: nowS + 4 * KICK_DECAY_S, priority: SHAKE_PRIORITY.player };
      slots = pushShake(slots, { ...shake, kick: amplitude, kickAtS: nowS }, nowS);
    },
    update: (dtS) => {
      nowS += Math.max(dtS, 0);
      uniforms.treeTime.value = shakePhaseTime(nowS);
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
