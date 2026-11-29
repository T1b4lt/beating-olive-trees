/**
 * Options read from the page URL at startup (docs/DEVELOPMENT.md § 7):
 *
 * - `?debug` opens the debug panel and exposes `window.__bot`.
 * - `?seed=1234` picks the world seed (default `DEFAULT_SEED`).
 * - `?quality=low|medium|high` picks the renderer preset (default medium).
 * - `?tod=0.5` sets the initial time of day (0 dawn … 1 golden hour).
 */
import { DEFAULT_SEED } from './config/constants.ts';
import { parseQuality, type QualityName } from './render/renderer.ts';

/** Parsed launch options. */
export interface LaunchOptions {
  readonly debug: boolean;
  readonly seed: number;
  readonly quality: QualityName;
  readonly timeOfDay: number;
}

/** Parses a URL query string (`location.search`). Invalid values fall back to the defaults. */
export function parseLaunchOptions(search: string): LaunchOptions {
  const params = new URLSearchParams(search);
  const debugValue = params.get('debug');
  const seedValue = Number.parseInt(params.get('seed') ?? '', 10);
  const todValue = Number.parseFloat(params.get('tod') ?? '');
  return {
    debug: debugValue !== null && debugValue !== '0' && debugValue !== 'false',
    seed: Number.isFinite(seedValue) ? seedValue >>> 0 : DEFAULT_SEED,
    quality: parseQuality(params.get('quality')),
    timeOfDay: Number.isFinite(todValue) ? Math.min(Math.max(todValue, 0), 1) : 0.25,
  };
}
