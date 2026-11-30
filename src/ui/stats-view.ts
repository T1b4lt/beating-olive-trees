/**
 * The statistics in words (docs/GAME_DESIGN.md § 8 and § 10): the lines of the statistics overlay (`Tab`) and of the
 * final statistics screen, with the fun conversions of docs/ECONOMY.md § 8, in the active language. Pure, so every
 * line is unit-tested; `stats-overlay.ts` and `ending.ts` put them on screen.
 */
import { TOOLS } from '../config/tools.ts';
import { ZONES, zoneOlives } from '../config/zones.ts';
import { formatDuration, formatNumber, numberStyle } from '../core/format.ts';
import { t, zoneLabel } from '../i18n/i18n.ts';
import { zoneProgress } from '../sim/progression.ts';
import type { GameState } from '../sim/state.ts';
import { perMinute, statisticsSummary } from '../sim/stats.ts';
import type { TreeStore } from '../world/tree-store.ts';

/** One line of a statistics list: a label and its value. */
export interface StatLine {
  readonly label: string;
  readonly value: string;
}

/** One zone's progress in the overlay. */
export interface ZoneLine {
  readonly label: string;
  /** Harvested fraction in [0, 1]; 0 for a zone that is not owned. */
  readonly progress: number;
  /** The percentage, or "Locked". */
  readonly value: string;
  readonly owned: boolean;
}

/** Everything the statistics overlay shows. */
export interface StatsView {
  readonly title: string;
  readonly lines: readonly StatLine[];
  readonly zonesTitle: string;
  readonly zones: readonly ZoneLine[];
  readonly hint: string;
}

/** A mass of olives: kilograms below a tonne, then tonnes (`≈ 24.8 M tonnes`). */
export function formatMass(kg: number): string {
  if (kg < 1_000) return t('stats.kg', { n: formatNumber(kg) });
  return t('stats.tonnes', { n: formatNumber(kg / 1_000) });
}

/** Litres of oil (`≈ 3.10 B litres`). */
export function formatLitres(litres: number): string {
  return t('stats.litres', { n: formatNumber(litres) });
}

/** A distance: metres below a kilometre, then kilometres with one decimal. */
export function formatDistance(metres: number): string {
  if (metres < 1_000) return t('stats.metres', { n: formatNumber(metres) });
  const tenths = Math.floor(metres / 100);
  return t('stats.km', { n: `${formatNumber(Math.floor(tenths / 10))}${numberStyle().decimal}${tenths % 10}` });
}

/** Whole-digit harvest count, as the remaining counter writes it (`6,207,705,060,500`). */
function fullNumber(n: number): string {
  return formatNumber(n, 'full');
}

/** The lifetime figures shared by the overlay and the final screen. */
function lifetimeLines(state: GameState): StatLine[] {
  const s = statisticsSummary(state);
  return [
    { label: t('stats.time'), value: formatDuration(s.timeS) },
    { label: t('stats.harvested'), value: fullNumber(s.harvested) },
    { label: t('stats.weight'), value: formatMass(s.kg) },
    { label: t('stats.oil'), value: formatLitres(s.litres) },
    { label: t('stats.earned'), value: t('units.coins', { n: formatNumber(s.earned) }) },
  ];
}

/** Each zone's harvested share; zones that are not owned show as locked. */
export function zoneLines(state: GameState, store: TreeStore): ZoneLine[] {
  return ZONES.map((zone, index) => {
    const owned = index <= state.owned.zones;
    const progress = owned ? Math.min(Math.max(zoneProgress(store, index, zoneOlives(zone)), 0), 1) : 0;
    return {
      label: zoneLabel(index),
      progress,
      value: owned ? `${Math.floor(progress * 100)}%` : t('stats.locked'),
      owned,
    };
  });
}

/** The statistics overlay (`Tab`). `incomePerS` is the estimated income in coins per second. */
export function statsView(state: GameState, store: TreeStore, incomePerS: number): StatsView {
  const s = statisticsSummary(state);
  return {
    title: t('stats.title'),
    lines: [
      ...lifetimeLines(state),
      { label: t('stats.income'), value: t('stats.perMinute', { n: formatNumber(perMinute(incomePerS)) }) },
      { label: t('stats.distance'), value: formatDistance(s.distanceM) },
      { label: t('stats.purchases'), value: formatNumber(s.purchases) },
    ],
    zonesTitle: t('stats.zones'),
    zones: zoneLines(state, store),
    hint: t('stats.hint'),
  };
}

/** The final statistics screen (docs/GAME_DESIGN.md § 10, step 3). */
export function finalStatsLines(state: GameState): StatLine[] {
  const s = statisticsSummary(state);
  return [
    ...lifetimeLines(state),
    { label: t('stats.tools'), value: `${formatNumber(s.toolsBought)} / ${formatNumber(TOOLS.length - 1)}` },
    { label: t('stats.workers'), value: formatNumber(s.workers) },
    { label: t('stats.purchases'), value: formatNumber(s.purchases) },
    { label: t('stats.distance'), value: formatDistance(s.distanceM) },
  ];
}
