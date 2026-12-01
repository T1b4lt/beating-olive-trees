/**
 * Player settings schema, defaults, bounds and sanitisation (docs/GAME_DESIGN.md § 11).
 *
 * Lives in `config/` so `sim/`, `render/`, `persistence/` and `ui/` can all share the types without crossing module
 * boundaries.
 */

/** Graphics quality preset names. */
export type QualityName = 'low' | 'medium' | 'high';

/** All preset names, in order. */
export const QUALITY_NAMES: readonly QualityName[] = ['low', 'medium', 'high'];

/** Default graphics preset when none is requested. */
export const DEFAULT_QUALITY: QualityName = 'medium';

/** Reads a preset name, falling back to {@link DEFAULT_QUALITY} for missing or unknown values. */
export function parseQuality(value: string | null | undefined): QualityName {
  const lower = value?.toLowerCase();
  return QUALITY_NAMES.find((name) => name === lower) ?? DEFAULT_QUALITY;
}

/** Game languages (docs/ARCHITECTURE.md § 13). The texts live in `src/i18n/`. */
export type Language = 'en' | 'es';

/** All languages, in the order the settings menu lists them. */
export const LANGUAGES: readonly Language[] = ['en', 'es'];

/** Language used when nothing else is known. */
export const DEFAULT_LANGUAGE: Language = 'en';

/** Reads a language code, falling back to `fallback` for missing or unknown values. */
export function parseLanguage(value: unknown, fallback: Language = DEFAULT_LANGUAGE): Language {
  if (typeof value !== 'string') return fallback;
  const lower = value.toLowerCase();
  return LANGUAGES.find((language) => language === lower) ?? fallback;
}

/**
 * The first supported language among the browser's preferred ones (`navigator.languages`, for example
 * `['es-ES', 'en']` → `es`), or {@link DEFAULT_LANGUAGE}.
 */
export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const primary = tag.split('-')[0]?.toLowerCase();
    const match = LANGUAGES.find((language) => language === primary);
    if (match) return match;
  }
  return DEFAULT_LANGUAGE;
}

/** Player settings saved with the game and persisted across sessions. */
export interface Settings {
  /** Mouse look sensitivity multiplier (0.2–3.0, default 1). */
  sensitivity: number;
  /** Invert vertical mouse look. */
  invertY: boolean;
  /** Vertical field of view in degrees (60–100, default 70). */
  fov: number;
  /** Master volume (0–1, default 0.8). */
  masterVolume: number;
  /** Sound effects volume (0–1, default 0.8). */
  sfxVolume: number;
  /** Ambient and music volume (0–1, default 0.7). */
  musicVolume: number;
  /** Graphics quality preset (`low`, `medium`, `high`). */
  quality: QualityName;
  /** Show the main remaining counter in short form (`1.2 T`) instead of full digits. */
  shortNumbers: boolean;
  /** Language of every text in the game (`en`, `es`). */
  language: Language;
  /** Reduce motion: no screen shake, no camera bob, calmer pop-ups (accessibility). */
  reduceMotion: boolean;
}

/** Allowed numeric ranges for settings sliders and validation. */
export const SETTINGS_RANGES = {
  sensitivity: { min: 0.2, max: 3, step: 0.05 },
  fov: { min: 60, max: 100, step: 1 },
  volume: { min: 0, max: 1, step: 0.05 },
} as const;

/** Default settings for a fresh installation. */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  sensitivity: 1,
  invertY: false,
  fov: 70,
  masterVolume: 0.8,
  sfxVolume: 0.8,
  musicVolume: 0.7,
  quality: DEFAULT_QUALITY,
  shortNumbers: false,
  language: DEFAULT_LANGUAGE,
  reduceMotion: false,
};

function clampRange(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(value, min), max);
}

function parseBool(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

/**
 * Validates and clamps any untrusted object into a complete {@link Settings} object, filling missing or invalid fields
 * with defaults.
 */
export function sanitizeSettings(input: unknown): Settings {
  const raw = typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {};
  const qualityRaw = typeof raw.quality === 'string' ? raw.quality : undefined;
  return {
    sensitivity: clampRange(
      raw.sensitivity,
      SETTINGS_RANGES.sensitivity.min,
      SETTINGS_RANGES.sensitivity.max,
      DEFAULT_SETTINGS.sensitivity,
    ),
    invertY: parseBool(raw.invertY, DEFAULT_SETTINGS.invertY),
    fov: Math.round(clampRange(raw.fov, SETTINGS_RANGES.fov.min, SETTINGS_RANGES.fov.max, DEFAULT_SETTINGS.fov)),
    masterVolume: clampRange(
      raw.masterVolume,
      SETTINGS_RANGES.volume.min,
      SETTINGS_RANGES.volume.max,
      DEFAULT_SETTINGS.masterVolume,
    ),
    sfxVolume: clampRange(
      raw.sfxVolume,
      SETTINGS_RANGES.volume.min,
      SETTINGS_RANGES.volume.max,
      DEFAULT_SETTINGS.sfxVolume,
    ),
    musicVolume: clampRange(
      raw.musicVolume,
      SETTINGS_RANGES.volume.min,
      SETTINGS_RANGES.volume.max,
      DEFAULT_SETTINGS.musicVolume,
    ),
    quality: parseQuality(qualityRaw),
    shortNumbers: parseBool(raw.shortNumbers, DEFAULT_SETTINGS.shortNumbers),
    language: parseLanguage(raw.language),
    reduceMotion: parseBool(raw.reduceMotion, DEFAULT_SETTINGS.reduceMotion),
  };
}
