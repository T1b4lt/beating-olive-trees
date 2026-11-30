/**
 * Pure formatting and data for the Title screen, Pause menu, Settings and Credits (docs/GAME_DESIGN.md § 11), in
 * the active language.
 */
import type { QualityName } from '../config/settings.ts';
import { ZONES } from '../config/zones.ts';
import { formatDuration, formatFixed, formatNumber } from '../core/format.ts';
import { t, zoneLabel, type MessageKey } from '../i18n/i18n.ts';
import type { SaveRecord } from '../persistence/save.ts';

/** One row of a two-column list: a fixed text (a key name) or a message key, and a message key. */
export interface MenuLine {
  /** Shown as is (key names such as `W A S D`), unless `termKey` is set. */
  readonly term?: string;
  readonly termKey?: MessageKey;
  /** Shown as is (proper names), unless `valueKey` is set. */
  readonly value?: string;
  readonly valueKey?: MessageKey;
}

/** Controls summary shown on the Title and Pause screens. */
export const MENU_CONTROLS: readonly MenuLine[] = [
  { termKey: 'controls.mouse', valueKey: 'controls.look' },
  { term: 'W A S D', valueKey: 'controls.move' },
  { term: 'Shift', valueKey: 'controls.sprint' },
  { term: 'Space / C', valueKey: 'controls.jump' },
  { termKey: 'controls.leftMouse', valueKey: 'controls.harvest' },
  { term: 'E', valueKey: 'controls.interact' },
  { termKey: 'controls.wheel', valueKey: 'controls.tools' },
  { term: 'M', valueKey: 'controls.map' },
  { term: 'Tab', valueKey: 'controls.stats' },
  { term: 'Esc', valueKey: 'controls.pause' },
];

/** Credits entries shown in the Credits screen. */
export const CREDITS_LINES: readonly MenuLine[] = [
  { termKey: 'credits.game', valueKey: 'game.title' },
  { termKey: 'credits.design', valueKey: 'credits.designValue' },
  { termKey: 'credits.setting', valueKey: 'credits.settingValue' },
  { termKey: 'credits.engine', value: 'TypeScript · three.js · Vite · Vitest' },
];

/** Message key of each quality preset label. */
export const QUALITY_KEYS: Readonly<Record<QualityName, MessageKey>> = {
  low: 'settings.qualities.low',
  medium: 'settings.qualities.medium',
  high: 'settings.qualities.high',
};

/** Human-readable quality preset label, in the active language. */
export function qualityLabel(quality: QualityName): string {
  return t(QUALITY_KEYS[quality]);
}

/** Formats mouse sensitivity multiplier, e.g. `1.00×` (`1,00×` in Spanish). */
export function formatSensitivity(value: number): string {
  return `${formatFixed(value, 2)}×`;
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
    return t('menu.completedIn', { time: formatDuration(state.completedAt) });
  }
  const zoneIndex = Math.min(Math.max(state.owned.zones, 0), ZONES.length - 1);
  const time = formatDuration(state.timePlayedS);
  const left = formatNumber(totalLeft, state.settings.shortNumbers ? 'short' : 'full');
  return t('menu.summary', { zone: zoneLabel(zoneIndex), time, left });
}

/** Builds a safe timestamped filename for `.bot-save` exports. */
export function exportFilename(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp =
    `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-` +
    `${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `beating-olive-trees-${stamp}.bot-save`;
}
