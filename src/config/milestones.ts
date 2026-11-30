/**
 * Milestones that trigger a toast (see docs/GAME_DESIGN.md § 8). Zone completions are reported separately. The toast
 * texts live in the language catalogues of `src/i18n/`, keyed by the milestone id.
 */
import { TOTAL_OLIVES } from './zones.ts';

/** A milestone reached when lifetime harvested olives pass `harvested`. */
export interface MilestoneConfig {
  /** Unique id, stored in the save once reached. */
  readonly id: string;
  /** Lifetime harvested olives needed. */
  readonly harvested: number;
}

/** Harvest milestones, in increasing order: every power of ten from a thousand, and half the grove. */
export const MILESTONES: readonly MilestoneConfig[] = [
  { id: 'harvested-1k', harvested: 1e3 },
  { id: 'harvested-10k', harvested: 1e4 },
  { id: 'harvested-100k', harvested: 1e5 },
  { id: 'harvested-1m', harvested: 1e6 },
  { id: 'harvested-10m', harvested: 1e7 },
  { id: 'harvested-100m', harvested: 1e8 },
  { id: 'harvested-1b', harvested: 1e9 },
  { id: 'harvested-10b', harvested: 1e10 },
  { id: 'harvested-100b', harvested: 1e11 },
  { id: 'harvested-1t', harvested: 1e12 },
  { id: 'harvested-half', harvested: Math.ceil(TOTAL_OLIVES / 2) },
];
