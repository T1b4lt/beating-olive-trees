/**
 * Number and time formatting for the HUD, the shop and the simulator (see docs/ECONOMY.md § 7).
 *
 * Values are truncated, never rounded up, so the HUD never shows more coins than the player has.
 *
 * Separators and short-form suffixes follow the active {@link NumberStyle}. It is English by default; the i18n
 * module (`src/i18n/`) switches it with the game language, so callers never pass a locale around.
 */

/** `full`: every digit with thousands separators. `short`: 3 significant digits with a K/M/B/T/Qa suffix. */
export type NumberFormatMode = 'full' | 'short';

/** How numbers are written in one language. */
export interface NumberStyle {
  /** Thousands separator, for example `,` (English) or `.` (Spanish). */
  readonly group: string;
  /** Decimal separator, for example `.` (English) or `,` (Spanish). */
  readonly decimal: string;
  /** Short-form suffixes for powers of 1,000, starting at 10³ (five entries, up to 10¹⁵). */
  readonly suffixes: readonly string[];
}

/** English: `6,207,705,060,500`, `1.25 M`, `12.0 B`, `1.00 T`. The default. */
export const ENGLISH_NUMBER_STYLE: NumberStyle = { group: ',', decimal: '.', suffixes: ['K', 'M', 'B', 'T', 'Qa'] };

let activeStyle: NumberStyle = ENGLISH_NUMBER_STYLE;

/** Sets the style every formatter uses from now on (called by the i18n module when the language changes). */
export function setNumberStyle(style: NumberStyle): void {
  activeStyle = style;
}

/** The style the formatters use now. */
export function numberStyle(): NumberStyle {
  return activeStyle;
}

/** Below this value the short form still shows the plain integer. */
const SHORT_FORM_THRESHOLD = 10_000;

/** Guards against binary floating-point error when truncating (for example 1.15 × 100 = 114.999…). */
const EPSILON = 1e-9;

/** Adds thousands separators to a non-negative integer. */
function groupDigits(value: number): string {
  const digits = Number.isSafeInteger(value) ? String(value) : BigInt(value).toString();
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, activeStyle.group);
}

/** Replaces the `.` of a `toFixed` string with the active decimal separator. */
function localiseDecimal(fixed: string): string {
  return activeStyle.decimal === '.' ? fixed : fixed.replace('.', activeStyle.decimal);
}

/** Truncates `value` to `decimals` decimal places and prints exactly that many. */
function truncateFixed(value: number, decimals: number): string {
  const factor = 10 ** decimals;
  return localiseDecimal((Math.floor(value * factor + EPSILON) / factor).toFixed(decimals));
}

/**
 * Rounds `value` to `decimals` places with the active decimal separator, for settings and prices
 * (`1.25` → `1,25` in Spanish). No thousands separators.
 */
export function formatFixed(value: number, decimals: number): string {
  return localiseDecimal(value.toFixed(decimals));
}

/** Short form of a non-negative value ≥ 10,000. */
function shortForm(value: number): string {
  let tier = Math.floor(Math.log10(value) / 3);
  // log10 can be off by one ulp right at a power of 1,000.
  if (value / 1000 ** tier < 1) tier -= 1;
  else if (value / 1000 ** tier >= 1000) tier += 1;
  const suffix = activeStyle.suffixes[tier - 1];
  if (suffix === undefined) {
    const exponent = Math.floor(Math.log10(value));
    return `${truncateFixed(value / 10 ** exponent, 2)}e${exponent}`;
  }
  const scaled = value / 1000 ** tier;
  const decimals = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  return `${truncateFixed(scaled, decimals)} ${suffix}`;
}

/**
 * Formats a number for display.
 *
 * - `full`: `6,207,705,060,500`.
 * - `short`: `1.25 K`, `3.40 M`, `12.0 B`, `999 T`, `2.00 Qa`; plain integers below 10,000; scientific notation
 *   above 999 Qa.
 *
 * Fractions are truncated toward zero. `Infinity` shows as `∞` and `NaN` as `—`.
 */
export function formatNumber(value: number, mode: NumberFormatMode = 'short'): string {
  if (Number.isNaN(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs === Infinity) return `${sign}∞`;
  const whole = Math.floor(abs);
  if (mode === 'full' || whole < SHORT_FORM_THRESHOLD) return sign + groupDigits(whole);
  return sign + shortForm(whole);
}

/**
 * Formats a rate in olives (or coins) per second, for example `+1.25 M/s`. Rates below 10 keep one decimal so
 * that fractional worker or efficiency rates stay readable.
 */
export function formatRate(perSecond: number, mode: NumberFormatMode = 'short'): string {
  const sign = perSecond < 0 ? '-' : '+';
  const abs = Math.abs(perSecond);
  if (abs < 10 && !Number.isInteger(abs)) return `${sign}${truncateFixed(abs, 1)}/s`;
  return `${sign}${formatNumber(abs, mode)}/s`;
}

/** Formats a duration in seconds as `34s`, `5m 07s` or `1h 02m 03s` (truncated to whole seconds). */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds)) return '∞';
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${ss}s`;
  if (m > 0) return `${m}m ${ss}s`;
  return `${s}s`;
}
