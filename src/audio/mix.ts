/**
 * The mix: bus gains from the volume settings, and the ambient layers' levels from the game's situation. Pure, so the
 * rules ("birds fade with progress", "tractors only with workers", "the world goes quiet at the end") are tested
 * without WebAudio. `audio.ts` ramps the real gains towards these values.
 */
import type { Settings } from '../config/settings.ts';

/**
 * The gain of a volume slider value (0…1). Loudness is perceived roughly logarithmically, so a squared curve makes
 * the slider's middle sound like the middle: 0.5 → 0.25 (−12 dB).
 */
export function volumeGain(volume: number): number {
  const v = Number.isFinite(volume) ? Math.min(Math.max(volume, 0), 1) : 0;
  return v * v;
}

/** The three bus gains. */
export interface BusGains {
  readonly master: number;
  readonly sfx: number;
  readonly music: number;
}

/** How much the pause screen ducks everything (the game is frozen behind the menu). */
export const PAUSE_DUCK = 0.35;

/** The bus gains for `settings`, ducked to {@link PAUSE_DUCK} when `paused`. */
export function busGains(
  settings: Pick<Settings, 'masterVolume' | 'sfxVolume' | 'musicVolume'>,
  paused = false,
): BusGains {
  return {
    master: volumeGain(settings.masterVolume) * (paused ? PAUSE_DUCK : 1),
    sfx: volumeGain(settings.sfxVolume),
    music: volumeGain(settings.musicVolume),
  };
}

/**
 * Which screen the audio plays under. `overlay` is the shop, the map, the fast-travel list and the statistics: the
 * world (and its ambience) goes on, but the hands and the jetpack are still, so the tool loops are silent.
 */
export type AudioScene = 'title' | 'play' | 'overlay' | 'paused' | 'cinematic' | 'final';

/** What the ambient mix depends on. */
export interface AmbientInput {
  readonly scene: AudioScene;
  /** Harvest progress as the sky shows it, 0 (dawn) … 1 (golden sunset). */
  readonly progress: number;
  /** Whether the whole grove is harvested. */
  readonly completed: boolean;
  /** Whether any real worker crew (A1–A4) is owned. */
  readonly realWorkers: boolean;
  /** Whether any fantasy or sci-fi crew (A5–A7) is owned. */
  readonly fantasyWorkers: boolean;
  /** Distance from the player to the worker frontier, in metres. */
  readonly frontierDistanceM: number;
  /** Height of the camera above the ground, in metres (the jetpack's wind). */
  readonly altitudeM: number;
}

/** The level (0…1) of each ambient layer and of the music. */
export interface AmbientMix {
  readonly wind: number;
  readonly birds: number;
  readonly tractors: number;
  /** The hum of the robots, the drone hives and the nanites. */
  readonly machines: number;
  readonly music: number;
}

/** Beyond this distance the crews sound as far away as they get. */
export const CREW_HEARING_M = 600;

/** The quietest a crew gets while it works somewhere in the grove ("distant tractors"). */
export const CREW_FLOOR = 0.12;

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(Math.max(v, 0), 1) : 0);

/** How loud the crews are at `distanceM`: full beside them, down to {@link CREW_FLOOR} far away. */
export function crewLevel(distanceM: number): number {
  const near = 1 - clamp01(distanceM / CREW_HEARING_M);
  return CREW_FLOOR + (1 - CREW_FLOOR) * near * near;
}

/**
 * The ambient mix. In play: the wind always (stronger up in the air), the birds fading out as the day goes on and
 * gone once the grove is harvested, the tractors and the machines only while those crews work (louder near the
 * frontier), and the music softly under it all. The title screen and the final screen are mostly music; the ending's
 * camera flight is the world gone quiet: only the high wind and the music.
 */
export function ambientMix(input: AmbientInput): AmbientMix {
  const progress = clamp01(input.progress);
  const birds = input.completed ? 0 : 0.85 * (1 - progress) ** 1.5;
  const wind = 0.35 + 0.5 * clamp01(input.altitudeM / 300);
  const working = !input.completed;
  const crew = crewLevel(input.frontierDistanceM);
  switch (input.scene) {
    case 'title':
      return { wind: 0.3, birds: 0.4, tractors: 0, machines: 0, music: 1 };
    case 'cinematic':
      return { wind: 0.55, birds: 0, tractors: 0, machines: 0, music: 0.9 };
    case 'final':
      return { wind: 0.15, birds: 0, tractors: 0, machines: 0, music: 1 };
    case 'play':
    case 'overlay':
    case 'paused':
      return {
        wind,
        birds,
        tractors: working && input.realWorkers ? crew * 0.8 : 0,
        machines: working && input.fantasyWorkers ? crew * 0.7 : 0,
        music: 0.55,
      };
  }
}
