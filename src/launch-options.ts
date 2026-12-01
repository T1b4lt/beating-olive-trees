/**
 * Options read from the page URL at startup (docs/DEVELOPMENT.md § 7):
 *
 * - `?debug` opens the debug panel and exposes `window.__bot`.
 * - `?seed=1234` picks the world seed (default `DEFAULT_SEED`).
 * - `?quality=low|medium|high` picks the renderer preset (default medium).
 * - `?tod=0.5` fixes the time of day (0 dawn … 1 golden hour). Without it, the sky follows the harvest progress.
 */
import { DEFAULT_SEED } from './config/constants.ts';
import { parseQuality, QUALITY_NAMES, type QualityName } from './render/renderer.ts';

/** Parsed launch options. */
export interface LaunchOptions {
  readonly debug: boolean;
  readonly seed: number;
  /** True when `?seed=...` was explicitly provided in the URL (overrides a saved seed). */
  readonly explicitSeed: boolean;
  readonly quality: QualityName;
  /** True when a valid `?quality=...` was provided in the URL (overrides saved settings). Invalid values are ignored. */
  readonly explicitQuality: boolean;
  /** A fixed time of day from `?tod=`, or `null` to follow the harvest progress (the default). */
  readonly timeOfDay: number | null;
}

/** Parses a URL query string (`location.search`). Invalid values fall back to the defaults. */
export function parseLaunchOptions(search: string): LaunchOptions {
  const params = new URLSearchParams(search);
  const debugValue = params.get('debug');
  const seedRaw = params.get('seed');
  const seedValue = Number.parseInt(seedRaw ?? '', 10);
  const explicitSeed = seedRaw !== null && Number.isFinite(seedValue);
  const qualityRaw = params.get('quality');
  const todValue = Number.parseFloat(params.get('tod') ?? '');
  return {
    debug: debugValue !== null && debugValue !== '0' && debugValue !== 'false',
    seed: explicitSeed ? seedValue >>> 0 : DEFAULT_SEED,
    explicitSeed,
    quality: parseQuality(qualityRaw),
    explicitQuality: QUALITY_NAMES.some((name) => name === qualityRaw?.toLowerCase()),
    timeOfDay: Number.isFinite(todValue) ? Math.min(Math.max(todValue, 0), 1) : null,
  };
}
