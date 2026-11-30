/**
 * Pure formatting and data for the Title screen, Pause menu, Settings and Credits (docs/GAME_DESIGN.md § 11).
 */
import type { QualityName } from '../config/settings.ts';
import { ZONES } from '../config/zones.ts';
import { formatDuration, formatNumber } from '../core/format.ts';
import type { SaveRecord } from '../persistence/save.ts';

/** Controls summary shown on the Title and Pause screens. */
export const MENU_CONTROLS: readonly (readonly [string, string])[] = [
  ['Mouse', 'Look'],
  ['W A S D', 'Move'],
  ['Shift', 'Sprint'],
  ['Space / C', 'Jump (Jetpack: climb / descend)'],
  ['Left mouse', 'Harvest (hold)'],
  ['E', 'Deposit, open shop, use beacons'],
  ['1–9 / wheel', 'Switch tools'],
  ['M', 'Grove map (from Zone 3)'],
  ['Esc', 'Pause'],
];

/** Credits entries shown in the Credits screen. */
export const CREDITS_LINES: readonly (readonly [string, string])[] = [
  ['Game', 'Beating Olive Trees'],
  ['Concept & Design', 'Inspired by 50 Trillion Grains of Sand and Every Last Grain'],
  ['Setting', 'The winter olive harvest of Andalusia (Jaén & Córdoba)'],
  ['Engine & Tools', 'TypeScript · three.js · Vite · Vitest'],
];

/** Human-readable quality preset label. */
export function qualityLabel(quality: QualityName): string {
  switch (quality) {
    case 'low':
      return 'Low';
    case 'medium':
      return 'Medium';
    case 'high':
      return 'High';
  }
}

/** Formats mouse sensitivity multiplier, e.g. `1.00×`. */
export function formatSensitivity(value: number): string {
  return `${value.toFixed(2)}×`;
}

/** Formats vertical field of view in degrees, e.g. `70°`. */
export function formatFov(value: number): string {
  return `${Math.round(value)}°`;
}

/** Formats a 0–1 volume as a percentage, e.g. `80%`. */
export function formatVolume(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Short summary shown under "Continue" on the Title screen. */
export function formatSaveSummary(record: SaveRecord): string {
  const { state, zoneRemaining } = record;
  const totalLeft = zoneRemaining.reduce((sum, n) => sum + n, 0);
  if (state.completedAt !== null) {
    return `Completed in ${formatDuration(state.completedAt)}`;
  }
  const zoneIndex = Math.min(Math.max(state.owned.zones, 0), ZONES.length - 1);
  const zone = ZONES[zoneIndex];
  const zoneLabel = zone ? `${zone.id} ${zone.name}` : `Z${zoneIndex}`;
  const time = formatDuration(state.timePlayedS);
  const left = formatNumber(totalLeft, state.settings.shortNumbers ? 'short' : 'full');
  return `${zoneLabel} · ${time} · ${left} left`;
}

/** Builds a safe timestamped filename for `.bot-save` exports. */
export function exportFilename(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `beating-olive-trees-${stamp}.bot-save`;
}
