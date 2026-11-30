/** The concentric zones of the grove (see docs/GAME_DESIGN.md § 5.1). Land prices are in `land.ts`. */

/** Static description of one zone. The zone names live in the language catalogues of `src/i18n/`. */
export interface ZoneConfig {
  /** Zone id, `Z0` … `Z6`. */
  readonly id: string;
  /** Position in the ring order; zone 0 is Grandpa's Tree in the base. */
  readonly index: number;
  /** Exact number of trees in the zone. */
  readonly trees: number;
  /** Olives on every tree of the zone when the game starts. */
  readonly olivesPerTree: number;
  /** Grid spacing between trees in metres (`null` for the hand-placed Z0 tree). */
  readonly spacingM: number | null;
}

/** All zones, in ring order from the base outward. */
export const ZONES: readonly ZoneConfig[] = [
  { id: 'Z0', index: 0, trees: 1, olivesPerTree: 500, spacingM: null },
  { id: 'Z1', index: 1, trees: 20, olivesPerTree: 3_000, spacingM: 7 },
  { id: 'Z2', index: 2, trees: 400, olivesPerTree: 12_500, spacingM: 7 },
  { id: 'Z3', index: 3, trees: 8_000, olivesPerTree: 25_000, spacingM: 7 },
  { id: 'Z4', index: 4, trees: 150_000, olivesPerTree: 50_000, spacingM: 7 },
  { id: 'Z5', index: 5, trees: 1_000_000, olivesPerTree: 200_000, spacingM: 7 },
  { id: 'Z6', index: 6, trees: 2_000_000, olivesPerTree: 3_000_000, spacingM: 10 },
];

/** Olives in a zone at the start of the game. */
export function zoneOlives(zone: Pick<ZoneConfig, 'trees' | 'olivesPerTree'>): number {
  return zone.trees * zone.olivesPerTree;
}

/** Total trees in the grove. */
export const TOTAL_TREES = ZONES.reduce((sum, zone) => sum + zone.trees, 0);

/** Total olives in the grove: the starting value of the "remaining" counter. */
export const TOTAL_OLIVES = ZONES.reduce((sum, zone) => sum + zoneOlives(zone), 0);
