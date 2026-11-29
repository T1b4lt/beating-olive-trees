/** Milestones that trigger a toast (see docs/GAME_DESIGN.md § 8). Zone completions are reported separately. */

/** A milestone reached when lifetime harvested olives pass `harvested`. */
export interface MilestoneConfig {
  /** Unique id, stored in the save once reached. */
  readonly id: string;
  /** Toast text. */
  readonly text: string;
  /** Lifetime harvested olives needed. */
  readonly harvested: number;
}

/** Harvest milestones, in increasing order. */
export const MILESTONES: readonly MilestoneConfig[] = [
  { id: 'harvested-1k', text: 'A thousand olives! Grandpa would be proud.', harvested: 1e3 },
  { id: 'harvested-1m', text: 'One million olives harvested.', harvested: 1e6 },
  { id: 'harvested-1b', text: 'One billion olives. The cooperative knows your name.', harvested: 1e9 },
  { id: 'harvested-1t', text: 'One trillion olives. The sea of olives is drying up.', harvested: 1e12 },
];
