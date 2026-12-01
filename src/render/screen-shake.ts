/**
 * Screen shake for the heavy tools (docs/ROADMAP.md Phase 10, "juice"). A trauma model: every heavy hit adds
 * trauma (0…1), trauma decays steadily, and the camera is offset by trauma² times smooth noise, so small hits
 * barely register and big ones jolt. The camera only rotates (a few tenths of a degree), never moves, so the aim and
 * the collisions are untouched. "Reduce motion" turns it off. Pure apart from {@link createScreenShake}'s state.
 */
import type { ToolModel } from '../assets/tools.ts';

/** Trauma lost per second. */
export const TRAUMA_DECAY_PER_S = 1.6;

/** The largest rotation, in radians, at full trauma (about 2°). */
export const MAX_SHAKE_RAD = 0.035;

/** Trauma added by each use loop of a tool (its beat), and held while the tool works (its rumble). */
export interface ToolShake {
  readonly perBeat: number;
  readonly sustained: number;
}

const none: ToolShake = { perBeat: 0, sustained: 0 };

/** How much each tool shakes the screen. Light tools do not shake it at all. */
export const SCREEN_SHAKE: Readonly<Record<ToolModel, ToolShake>> = {
  hands: none,
  rake: none,
  vara: { perBeat: 0.12, sustained: 0 },
  telescopic: { perBeat: 0.1, sustained: 0 },
  'electric-rake': { perBeat: 0, sustained: 0.12 },
  'pneumatic-comb': { perBeat: 0, sustained: 0.15 },
  'branch-shaker': { perBeat: 0, sustained: 0.3 },
  'trunk-shaker': { perBeat: 0.45, sustained: 0.4 },
  'umbrella-shaker': { perBeat: 0.45, sustained: 0.42 },
  straddle: { perBeat: 0, sustained: 0.35 },
  'tuning-fork': { perBeat: 0.15, sustained: 0 },
  'gravity-harp': none,
  'swarm-baton': { perBeat: 0, sustained: 0.1 },
  'orbital-uplink': { perBeat: 0.8, sustained: 0.2 },
  'chrono-vara': { perBeat: 0.2, sustained: 0.1 },
};

/** Adds `amount` of trauma, capped at 1. */
export function addTrauma(trauma: number, amount: number): number {
  return Math.min(1, Math.max(0, trauma) + Math.max(0, amount));
}

/** Decays trauma over `dtS`, but never below `floor` (the sustained rumble of a working tool). */
export function decayTrauma(trauma: number, dtS: number, floor = 0): number {
  return Math.max(Math.min(floor, 1), trauma - TRAUMA_DECAY_PER_S * Math.max(dtS, 0));
}

/** Smooth noise in [−1, 1]: three sines at unrelated frequencies. */
function wobble(t: number, seed: number): number {
  return (
    (Math.sin(t * 37.1 + seed) + Math.sin(t * 23.3 + seed * 2.1) * 0.6 + Math.sin(t * 57.7 + seed * 3.7) * 0.3) / 1.9
  );
}

/** The camera's extra pitch, yaw and roll for `trauma` at `timeS`. Bounded by {@link MAX_SHAKE_RAD}. */
export function shakeOffset(trauma: number, timeS: number): { pitch: number; yaw: number; roll: number } {
  const k = Math.min(Math.max(trauma, 0), 1) ** 2 * MAX_SHAKE_RAD;
  return { pitch: k * wobble(timeS, 1), yaw: k * wobble(timeS, 2) * 0.8, roll: k * wobble(timeS, 3) * 0.6 };
}

/** The screen shake state. */
export interface ScreenShake {
  /** Adds trauma (a heavy hit). */
  readonly kick: (amount: number) => void;
  /** Advances time; `floor` is the trauma held by a working tool, `enabled` false (reduce motion) clears it. */
  readonly update: (dtS: number, floor: number, enabled: boolean) => void;
  /** The rotation to add to the camera this frame. */
  readonly offset: () => { pitch: number; yaw: number; roll: number };
  readonly trauma: () => number;
}

/** Creates the screen shake. */
export function createScreenShake(): ScreenShake {
  let trauma = 0;
  let timeS = 0;
  let on = true;
  return {
    kick: (amount) => {
      if (on) trauma = addTrauma(trauma, amount);
    },
    update: (dtS, floor, enabled) => {
      on = enabled;
      timeS += Math.max(dtS, 0);
      trauma = enabled ? decayTrauma(trauma, dtS, floor) : 0;
    },
    offset: () => shakeOffset(trauma, timeS),
    trauma: () => trauma,
  };
}
