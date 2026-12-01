/**
 * What each tool sounds like (docs/UPGRADES.md § 1). A tool has a **beat**, a one-shot played once per loop of its
 * use animation (the pole's swing, the rake's pull, the fork's strike), and/or a **loop**, a sustained sound held
 * while the tool works (the comb's buzz, the shaker's rumble, the swarm's hum). Pure data plus small helpers.
 */
import type { ToolModel } from '../assets/tools.ts';

/** One-shot sound effects. */
export type SfxName =
  | 'olive-pop'
  | 'rake-scrape'
  | 'pole-thwack'
  | 'clamp'
  | 'fork-ring'
  | 'harp-pluck'
  | 'beam-zap'
  | 'chrono-thwack'
  | 'hopper-pour'
  | 'coins'
  | 'purchase'
  | 'milestone'
  | 'zone-fanfare'
  | 'ui-click'
  | 'equip'
  | 'blocked'
  | 'teleport'
  | 'last-pop';

/** Sustained sounds whose level follows the game every frame. */
export type LoopName = 'comb' | 'shaker' | 'swarm' | 'beam' | 'fantasy-hum' | 'jet';

/** Every loop, in a fixed order (the audio graph builds one voice per loop). */
export const LOOP_NAMES: readonly LoopName[] = ['comb', 'shaker', 'swarm', 'beam', 'fantasy-hum', 'jet'];

/** How a tool sounds. */
export interface ToolSound {
  /** Played once per use loop, or `null`. */
  readonly beat: SfxName | null;
  /** Held while the tool works, or `null`. */
  readonly loop: LoopName | null;
  /** Playback rate of the loop (pitch and speed): the pneumatic comb buzzes higher than the electric rake. */
  readonly loopRate: number;
  /** Whether the tool hums softly while it is only held (the fantasy and sci-fi tools). */
  readonly hums: boolean;
}

const sound = (beat: SfxName | null, loop: LoopName | null = null, loopRate = 1, hums = false): ToolSound => ({
  beat,
  loop,
  loopRate,
  hums,
});

/** The sound of every tool model. */
export const TOOL_SOUNDS: Readonly<Record<ToolModel, ToolSound>> = {
  hands: sound('olive-pop'),
  rake: sound('rake-scrape'),
  vara: sound('pole-thwack'),
  telescopic: sound('pole-thwack'),
  'electric-rake': sound(null, 'comb', 0.8),
  'pneumatic-comb': sound(null, 'comb', 1.25),
  'branch-shaker': sound(null, 'shaker', 1.4),
  'trunk-shaker': sound('clamp', 'shaker', 1),
  'umbrella-shaker': sound('clamp', 'shaker', 0.85),
  straddle: sound(null, 'shaker', 0.7),
  'tuning-fork': sound('fork-ring', null, 1, true),
  'gravity-harp': sound('harp-pluck', null, 1, true),
  'swarm-baton': sound(null, 'swarm', 1, true),
  'orbital-uplink': sound('beam-zap', 'beam', 1, true),
  'chrono-vara': sound('chrono-thwack', null, 1, true),
};

/** The level of every loop this frame. */
export type LoopLevels = Record<LoopName, number>;

/** All loops silent. */
export function silentLoops(): LoopLevels {
  return { comb: 0, shaker: 0, swarm: 0, beam: 0, 'fantasy-hum': 0, jet: 0 };
}

/** The idle hum of a fantasy tool held but not used, and its level while it works. */
export const HUM_IDLE = 0.25;
export const HUM_USING = 0.6;

/**
 * The loop levels for the tool `model`: its loop at full level while `using`, the fantasy hum (idle or working), and
 * the jetpack's hiss at `jet` (0…1). Pure.
 */
export function loopLevels(model: ToolModel, using: boolean, jet: number): LoopLevels {
  const levels = silentLoops();
  const tool = TOOL_SOUNDS[model];
  if (tool.loop && using) levels[tool.loop] = 1;
  if (tool.hums) levels['fantasy-hum'] = using ? HUM_USING : HUM_IDLE;
  levels.jet = Math.min(Math.max(jet, 0), 1);
  return levels;
}

/**
 * Counts how many use loops started between two readings of a loop counter: the beats to play this frame. A counter
 * that went backwards (the tool stopped and its phase reset) gives none. Capped so a long frame never plays a burst.
 */
export function beatsBetween(previousLoops: number, loops: number, max = 2): number {
  const crossed = Math.floor(loops) - Math.floor(previousLoops);
  return Math.min(Math.max(crossed, 0), max);
}
