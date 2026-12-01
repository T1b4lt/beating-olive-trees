/**
 * The generative guitar loop (docs/ROADMAP.md, Phase 10: "a simple generative guitar or pad loop").
 *
 * It plays the Andalusian cadence (A minor, G, F, E), the descending progression of flamenco and of the south of
 * Spain where the game is set, two bars per chord, as eighth-note arpeggios on a plucked string with a bass note on
 * each bar's downbeat and a soft pad under it. The notes are chosen by a seeded generator per bar, so the loop varies
 * but is the same every time for the same seed. Pure: `audio.ts` schedules what {@link musicStep} returns.
 */
import { hashInt, mulberry32 } from '../core/rng.ts';

/** Tempo of the loop, in beats (quarter notes) per minute. */
export const MUSIC_BPM = 72;

/** Arpeggio steps per bar: eighth notes in 4/4. */
export const STEPS_PER_BAR = 8;

/** Seconds per arpeggio step. */
export const STEP_S = 60 / MUSIC_BPM / 2;

/** Bars each chord lasts. */
export const BARS_PER_CHORD = 2;

/** One chord of the progression: its name, the bass note and the notes the arpeggio picks from (MIDI numbers). */
export interface Chord {
  readonly name: string;
  readonly bass: number;
  readonly tones: readonly number[];
}

/**
 * The Andalusian cadence in A minor, voiced in the guitar's open-position range. The E major chord keeps its G sharp
 * (the Phrygian dominant colour of flamenco).
 */
export const PROGRESSION: readonly Chord[] = [
  { name: 'Am', bass: 45, tones: [57, 60, 64, 69, 72] },
  { name: 'G', bass: 43, tones: [55, 59, 62, 67, 71] },
  { name: 'F', bass: 41, tones: [53, 57, 60, 65, 69] },
  { name: 'E', bass: 40, tones: [52, 56, 59, 64, 68] },
];

/** The scale the melody stays in: A harmonic minor's notes over the cadence (A B C D E F G G#), as pitch classes. */
export const SCALE_PITCH_CLASSES: readonly number[] = [9, 11, 0, 2, 4, 5, 7, 8];

/** Arpeggio shapes: indices into the chord's tones per eighth note (`-1` is a rest). */
export const PATTERNS: readonly (readonly number[])[] = [
  [0, 2, 1, 3, 2, 4, 3, 2],
  [0, 1, 2, 3, 4, 3, 2, 1],
  [0, 2, 4, 2, 3, 1, 2, -1],
  [0, -1, 2, 1, 3, -1, 2, 4],
  [1, 3, 2, 4, 3, 2, 1, -1],
];

/** One note to play. */
export interface MusicNote {
  /** MIDI note number. */
  readonly midi: number;
  /** Loudness, 0…1. */
  readonly velocity: number;
  /** `pluck` for the arpeggio, `bass` for the downbeat, `pad` for the sustained chord at the chord's start. */
  readonly kind: 'pluck' | 'bass' | 'pad';
}

/** The frequency of a MIDI note, in hertz (A4 = 69 = 440 Hz). */
export function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** The chord playing in bar `bar` (the progression loops forever). */
export function chordAt(bar: number): Chord {
  const index = Math.floor(Math.max(0, bar) / BARS_PER_CHORD) % PROGRESSION.length;
  return PROGRESSION[index] as Chord;
}

/** The arpeggio pattern of bar `bar` for `seed`. */
export function patternAt(bar: number, seed: number): readonly number[] {
  const rng = mulberry32(hashInt(seed ^ Math.imul(bar + 1, 0x9e3779b1)));
  return PATTERNS[Math.floor(rng() * PATTERNS.length)] as readonly number[];
}

/**
 * The notes of eighth-note step `step` (counted from the start of the loop) for `seed`: the bass and the pad on a
 * chord's first downbeat, the bass alone on the second bar's downbeat, and the arpeggio's note (or a rest). Accents
 * fall on the beats. Pure and deterministic.
 */
export function musicStep(step: number, seed: number): MusicNote[] {
  const s = Math.max(0, Math.floor(step));
  const bar = Math.floor(s / STEPS_PER_BAR);
  const inBar = s % STEPS_PER_BAR;
  const chord = chordAt(bar);
  const notes: MusicNote[] = [];
  if (inBar === 0) {
    notes.push({ midi: chord.bass, velocity: 0.7, kind: 'bass' });
    if (bar % BARS_PER_CHORD === 0) {
      for (const midi of chord.tones.slice(0, 3)) notes.push({ midi, velocity: 0.35, kind: 'pad' });
    }
  }
  const index = patternAt(bar, seed)[inBar] ?? -1;
  const midi = chord.tones[index];
  if (index >= 0 && midi !== undefined) {
    // A gentle accent on the beats, and the last bar of each chord a touch softer.
    const accent = inBar % 2 === 0 ? 0.62 : 0.45;
    notes.push({ midi, velocity: bar % BARS_PER_CHORD === 1 ? accent * 0.85 : accent, kind: 'pluck' });
  }
  return notes;
}
