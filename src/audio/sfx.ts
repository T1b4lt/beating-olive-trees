/**
 * The procedural one-shot sound effects (docs/ROADMAP.md, Phase 10): each recipe layers a few enveloped oscillators,
 * noise bursts or plucked strings from `synth.ts`. Nothing is loaded from files.
 *
 * Every recipe takes `params`: `gain` scales it, `pitch` shifts it, and `amount` (0…1) sizes the sounds that depend
 * on a quantity (how much is poured, how many coins). Recipes return the time they end, which the caller uses to
 * count the voices still playing.
 */
import { midiToHz } from './music.ts';
import { noise, sample, tone, vary, type SynthKit } from './synth.ts';
import type { SfxName } from './tool-sounds.ts';

/** Options for one sound. */
export interface SfxParams {
  /** Loudness multiplier (default 1). */
  readonly gain?: number;
  /** Pitch multiplier (default 1). */
  readonly pitch?: number;
  /** Size of the event, 0…1 (default 0.5): pour length, number of coins. */
  readonly amount?: number;
}

type Recipe = (kit: SynthKit, out: AudioNode, at: number, gain: number, pitch: number, amount: number) => number;

/** A harvested olive coming off its stalk: a short falling blip with a tiny click. */
const olivePop: Recipe = (kit, out, at, gain, pitch) => {
  const f = vary(kit.rng, 820, 0.18) * pitch;
  const end = tone(kit, out, at, {
    frequency: f,
    frequencyEnd: f * 0.3,
    glideS: 0.06,
    decayS: 0.08,
    gain: 0.45 * gain,
  });
  noise(kit, out, at, { filter: 'highpass', frequency: 3_500, decayS: 0.015, gain: 0.12 * gain });
  return end;
};

/** Rake tines dragged through the twigs: a sweeping band of noise and a hiss of tines. */
const rakeScrape: Recipe = (kit, out, at, gain, pitch) => {
  const f = vary(kit.rng, 1_900, 0.15) * pitch;
  const end = noise(kit, out, at, {
    color: 'pink',
    filter: 'bandpass',
    frequency: f,
    frequencyEnd: f * 0.5,
    q: 2,
    attackS: 0.03,
    decayS: 0.22,
    gain: 0.6 * gain,
  });
  noise(kit, out, at + 0.02, { filter: 'highpass', frequency: 4_500, attackS: 0.02, decayS: 0.12, gain: 0.12 * gain });
  return end;
};

/** The pole striking the branches: a woody knock, a low thump and the leaves rustling after it. */
const poleThwack: Recipe = (kit, out, at, gain, pitch) => {
  noise(kit, out, at, {
    filter: 'lowpass',
    frequency: vary(kit.rng, 1_100, 0.2) * pitch,
    decayS: 0.09,
    gain: 0.9 * gain,
  });
  tone(kit, out, at, { frequency: 150 * pitch, frequencyEnd: 70 * pitch, decayS: 0.12, gain: 0.55 * gain });
  tone(kit, out, at, { type: 'triangle', frequency: vary(kit.rng, 420, 0.1) * pitch, decayS: 0.05, gain: 0.2 * gain });
  return noise(kit, out, at + 0.03, {
    color: 'pink',
    filter: 'bandpass',
    frequency: 3_200,
    q: 0.7,
    attackS: 0.03,
    decayS: 0.35,
    gain: 0.28 * gain,
  });
};

/** A shaker's clamp closing on the trunk: a metal clunk. */
const clamp: Recipe = (kit, out, at, gain, pitch) => {
  tone(kit, out, at, {
    type: 'square',
    frequency: 95 * pitch,
    frequencyEnd: 70 * pitch,
    decayS: 0.14,
    gain: 0.18 * gain,
  });
  noise(kit, out, at, { filter: 'bandpass', frequency: 2_600 * pitch, q: 8, decayS: 0.09, gain: 0.4 * gain });
  return tone(kit, out, at, { type: 'triangle', frequency: 640 * pitch, decayS: 0.3, gain: 0.1 * gain });
};

/** The resonant tuning fork: two pure partials beating slowly against a third. */
const forkRing: Recipe = (kit, out, at, gain, pitch) => {
  const f = 880 * pitch;
  noise(kit, out, at, { filter: 'highpass', frequency: 2_500, decayS: 0.02, gain: 0.15 * gain });
  tone(kit, out, at, { frequency: f, attackS: 0.006, decayS: 1.8, gain: 0.22 * gain });
  tone(kit, out, at, { frequency: f * 1.004, attackS: 0.006, decayS: 1.6, gain: 0.12 * gain });
  return tone(kit, out, at, { frequency: f * 2.01, attackS: 0.004, decayS: 0.6, gain: 0.05 * gain });
};

/** Notes the gravity harp plucks: A harmonic minor, high. */
const HARP_NOTES = [69, 71, 72, 74, 76, 77, 80, 81];

/** The gravity harp: a plucked string and a softer one a few steps up. */
const harpPluck: Recipe = (kit, out, at, gain, pitch) => {
  const i = Math.floor(kit.rng() * (HARP_NOTES.length - 2));
  const first = HARP_NOTES[i] ?? 69;
  const second = HARP_NOTES[i + 2] ?? 72;
  sample(kit, out, at, kit.pluck(first, 2), 0.5 * gain, pitch);
  return sample(kit, out, at + 0.09, kit.pluck(second, 2), 0.3 * gain, pitch);
};

/** The orbital beam striking: a falling laser sweep and a deep boom. */
const beamZap: Recipe = (kit, out, at, gain, pitch) => {
  tone(kit, out, at, {
    type: 'sawtooth',
    frequency: 1_600 * pitch,
    frequencyEnd: 80 * pitch,
    glideS: 0.45,
    decayS: 0.5,
    gain: 0.12 * gain,
  });
  noise(kit, out, at + 0.05, {
    color: 'pink',
    filter: 'lowpass',
    frequency: 500,
    frequencyEnd: 90,
    attackS: 0.02,
    decayS: 0.9,
    gain: 0.9 * gain,
  });
  return tone(kit, out, at + 0.05, { frequency: 58 * pitch, frequencyEnd: 36, decayS: 1, gain: 0.6 * gain });
};

/** The chrono-vara: the pole's thwack and its echoes from other moments, each one higher and fainter. */
const chronoThwack: Recipe = (kit, out, at, gain, pitch) => {
  let end = poleThwack(kit, out, at, gain, pitch, 0.5);
  for (let k = 1; k <= 3; k++) {
    end = poleThwack(kit, out, at + k * 0.075, gain * 0.45 ** k, pitch * (1 + 0.12 * k), 0.5);
  }
  tone(kit, out, at, { frequency: 1_320 * pitch, frequencyEnd: 2_640 * pitch, decayS: 0.3, gain: 0.05 * gain });
  return end;
};

/** The load poured into the hopper: a rush with olives clicking against the metal, longer for a bigger load. */
const hopperPour: Recipe = (kit, out, at, gain, pitch, amount) => {
  const length = 0.35 + 0.9 * amount;
  let end = noise(kit, out, at, {
    color: 'pink',
    filter: 'lowpass',
    frequency: 1_400,
    attackS: 0.08,
    decayS: length,
    gain: 0.22 * gain,
  });
  const clicks = Math.round(10 + 30 * amount);
  for (let i = 0; i < clicks; i++) {
    const t = at + kit.rng() * length * 0.9;
    end = Math.max(
      end,
      noise(kit, out, t, {
        filter: 'bandpass',
        frequency: vary(kit.rng, 2_400, 0.4) * pitch,
        q: 6,
        decayS: 0.03,
        gain: 0.25 * gain,
      }),
    );
  }
  return end;
};

/** One coin's clink: two inharmonic partials. */
const clink = (kit: SynthKit, out: AudioNode, at: number, gain: number, pitch: number): number => {
  const f = vary(kit.rng, 2_300, 0.08) * pitch;
  tone(kit, out, at, { frequency: f, decayS: 0.28, gain: 0.16 * gain });
  tone(kit, out, at, { frequency: f * 1.52, decayS: 0.18, gain: 0.1 * gain });
  return tone(kit, out, at, { frequency: f * 2.71, decayS: 0.08, gain: 0.05 * gain });
};

/** Coins: one to seven clinks, more for a bigger sale. */
const coins: Recipe = (kit, out, at, gain, pitch, amount) => {
  const count = 1 + Math.round(6 * amount);
  let end = at;
  for (let i = 0; i < count; i++) end = clink(kit, out, at + i * vary(kit.rng, 0.055, 0.3), gain, pitch);
  return end;
};

/** A purchase: a rising major arpeggio ending in a clink and a sparkle. */
const purchase: Recipe = (kit, out, at, gain, pitch) => {
  const notes = [69, 73, 76, 81];
  notes.forEach((midi, i) => {
    tone(kit, out, at + i * 0.07, {
      type: 'triangle',
      frequency: midiToHz(midi) * pitch,
      decayS: 0.4,
      gain: 0.22 * gain,
    });
  });
  clink(kit, out, at + 0.28, gain, pitch);
  return noise(kit, out, at + 0.3, {
    filter: 'highpass',
    frequency: 6_000,
    attackS: 0.05,
    decayS: 0.4,
    gain: 0.06 * gain,
  });
};

/** A milestone: a soft two-note chime. */
const milestone: Recipe = (kit, out, at, gain, pitch) => {
  tone(kit, out, at, { frequency: midiToHz(76) * pitch, attackS: 0.01, decayS: 0.9, gain: 0.2 * gain });
  return tone(kit, out, at + 0.16, { frequency: midiToHz(81) * pitch, attackS: 0.01, decayS: 1.2, gain: 0.2 * gain });
};

/** A completed zone: a strummed A major chord on the guitar and a rising bell line over it. */
const zoneFanfare: Recipe = (kit, out, at, gain, pitch) => {
  let end = at;
  [45, 52, 57, 61, 64, 69].forEach((midi, i) => {
    end = Math.max(end, sample(kit, out, at + i * 0.035, kit.pluck(midi, 3), 0.35 * gain, pitch));
  });
  [76, 81, 85, 88].forEach((midi, i) => {
    end = Math.max(
      end,
      tone(kit, out, at + 0.25 + i * 0.16, {
        frequency: midiToHz(midi) * pitch,
        attackS: 0.01,
        decayS: i === 3 ? 1.6 : 0.6,
        gain: 0.14 * gain,
      }),
    );
  });
  return end;
};

/** A menu button: a short soft tick. */
const uiClick: Recipe = (kit, out, at, gain, pitch) => {
  noise(kit, out, at, { filter: 'highpass', frequency: 5_000, decayS: 0.012, gain: 0.08 * gain });
  return tone(kit, out, at, { frequency: 1_300 * pitch, frequencyEnd: 900 * pitch, decayS: 0.035, gain: 0.16 * gain });
};

/** A tool swap: a quick swish and a click. */
const equip: Recipe = (kit, out, at, gain, pitch) => {
  noise(kit, out, at, {
    filter: 'bandpass',
    frequency: 900 * pitch,
    frequencyEnd: 2_600 * pitch,
    q: 1.5,
    attackS: 0.04,
    decayS: 0.1,
    gain: 0.3 * gain,
  });
  return uiClick(kit, out, at + 0.1, gain * 0.8, pitch, 0.5);
};

/** Something refused (the load is full, the tree belongs to land not bought yet): a dull double thunk. */
const blocked: Recipe = (kit, out, at, gain, pitch) => {
  tone(kit, out, at, {
    type: 'triangle',
    frequency: 190 * pitch,
    frequencyEnd: 150 * pitch,
    decayS: 0.09,
    gain: 0.3 * gain,
  });
  return tone(kit, out, at + 0.11, {
    type: 'triangle',
    frequency: 150 * pitch,
    frequencyEnd: 120 * pitch,
    decayS: 0.12,
    gain: 0.3 * gain,
  });
};

/** A blink beacon jump: a rising whoosh. */
const teleport: Recipe = (kit, out, at, gain, pitch) => {
  noise(kit, out, at, {
    filter: 'bandpass',
    frequency: 400,
    frequencyEnd: 6_000,
    q: 3,
    attackS: 0.15,
    decayS: 0.35,
    gain: 0.35 * gain,
  });
  return tone(kit, out, at, {
    frequency: 300 * pitch,
    frequencyEnd: 1_800 * pitch,
    attackS: 0.1,
    decayS: 0.4,
    gain: 0.12 * gain,
  });
};

/** The very last olive: the original pop, rounder, and a bell that rings on. */
const lastPop: Recipe = (kit, out, at, gain, pitch) => {
  olivePop(kit, out, at, gain * 1.6, pitch * 0.85, 0.5);
  tone(kit, out, at + 0.05, { frequency: midiToHz(81), attackS: 0.02, decayS: 2.5, gain: 0.12 * gain });
  return tone(kit, out, at + 0.12, { frequency: midiToHz(88), attackS: 0.02, decayS: 3, gain: 0.08 * gain });
};

const RECIPES: Readonly<Record<SfxName, Recipe>> = {
  'olive-pop': olivePop,
  'rake-scrape': rakeScrape,
  'pole-thwack': poleThwack,
  clamp,
  'fork-ring': forkRing,
  'harp-pluck': harpPluck,
  'beam-zap': beamZap,
  'chrono-thwack': chronoThwack,
  'hopper-pour': hopperPour,
  coins,
  purchase,
  milestone,
  'zone-fanfare': zoneFanfare,
  'ui-click': uiClick,
  equip,
  blocked,
  teleport,
  'last-pop': lastPop,
};

/** Every sound effect name. */
export const SFX_NAMES = Object.keys(RECIPES) as SfxName[];

/** Plays `name` into `out` at `at` seconds on the context clock. Returns the time it ends. */
export function playSfx(kit: SynthKit, out: AudioNode, name: SfxName, at: number, params: SfxParams = {}): number {
  const amount = Math.min(Math.max(params.amount ?? 0.5, 0), 1);
  return RECIPES[name](kit, out, at, params.gain ?? 1, params.pitch ?? 1, amount);
}
