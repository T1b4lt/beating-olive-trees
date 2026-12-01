/**
 * Sustained sounds: the tool loops (the comb's buzz, the shaker's rumble, the swarm, the beam, the fantasy hum, the
 * jetpack) and the continuous ambient beds (wind, tractors, machines). Each layer is built once, runs forever, and
 * only its output gain moves: {@link LayerVoice.set} ramps it towards a level, so starting and stopping never click.
 */
import type { LoopName } from './tool-sounds.ts';
import type { SynthKit } from './synth.ts';

/** How quickly a layer follows its level, as a time constant in seconds. */
export const LAYER_SMOOTH_S = 0.08;

/** A running sustained sound. */
export interface LayerVoice {
  /** Moves the layer towards `level` (0…1) and, for the tool loops, `rate` (pitch and speed). */
  readonly set: (level: number, rate?: number) => void;
  /** Stops every node. */
  readonly stop: () => void;
}

/** The nodes a layer is made of, and how its rate is applied. */
interface LayerParts {
  readonly sources: readonly AudioScheduledSourceNode[];
  /** The node the layer's sound leaves through (its level gain follows it). */
  readonly output: AudioNode;
  /** Peak gain at level 1. */
  readonly peak: number;
  /** Applies a playback rate, or nothing for layers without one. */
  readonly applyRate?: (rate: number, at: number) => void;
}

/** Wraps a layer's parts with its level gain, connected into `out`. */
function voice(kit: SynthKit, out: AudioNode, parts: LayerParts, smoothS = LAYER_SMOOTH_S): LayerVoice {
  const { ctx } = kit;
  const level = ctx.createGain();
  level.gain.value = 0;
  parts.output.connect(level).connect(out);
  const start = ctx.currentTime;
  for (const source of parts.sources) source.start(start);
  let lastLevel = -1;
  let lastRate = -1;
  return {
    set: (value, rate = 1) => {
      const now = ctx.currentTime;
      const target = Math.min(Math.max(value, 0), 1) * parts.peak;
      if (Math.abs(target - lastLevel) > 1e-4) {
        level.gain.setTargetAtTime(target, now, smoothS);
        lastLevel = target;
      }
      if (parts.applyRate && Math.abs(rate - lastRate) > 1e-3) {
        parts.applyRate(rate, now);
        lastRate = rate;
      }
    },
    stop: () => {
      for (const source of parts.sources) source.stop();
      level.disconnect();
    },
  };
}

/** A looping noise source. */
function noiseLoop(kit: SynthKit, color: 'white' | 'pink'): AudioBufferSourceNode {
  const source = kit.ctx.createBufferSource();
  source.buffer = color === 'pink' ? kit.pink : kit.white;
  source.loop = true;
  return source;
}

/** A sine LFO driving `param` by ±`depth` at `hz`. Returns the oscillator (to start it). */
function lfo(kit: SynthKit, param: AudioParam, hz: number, depth: number): OscillatorNode {
  const osc = kit.ctx.createOscillator();
  osc.frequency.value = hz;
  const amount = kit.ctx.createGain();
  amount.gain.value = depth;
  osc.connect(amount).connect(param);
  return osc;
}

/** An oscillator at `frequency`. */
function oscillator(kit: SynthKit, type: OscillatorType, frequency: number): OscillatorNode {
  const osc = kit.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = frequency;
  return osc;
}

/** A filter. */
function filter(kit: SynthKit, type: BiquadFilterType, frequency: number, q = 0.8): BiquadFilterNode {
  const f = kit.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.Q.value = q;
  return f;
}

/** A gain node at `value`. */
function gain(kit: SynthKit, value: number): GainNode {
  const g = kit.ctx.createGain();
  g.gain.value = value;
  return g;
}

/** The electric rake and the pneumatic comb: a buzzing sawtooth, trembling as the tines beat. */
function combLoop(kit: SynthKit): LayerParts {
  const saw = oscillator(kit, 'sawtooth', 110);
  const band = filter(kit, 'bandpass', 900, 1);
  const trem = gain(kit, 0.6);
  const beat = lfo(kit, trem.gain, 18, 0.4);
  saw.connect(band).connect(trem);
  return {
    sources: [saw, beat],
    output: trem,
    peak: 0.16,
    applyRate: (rate, at) => {
      saw.frequency.setTargetAtTime(110 * rate, at, 0.05);
      beat.frequency.setTargetAtTime(18 * rate, at, 0.05);
    },
  };
}

/** The shakers and the straddle harvester: a deep, fast-trembling rumble of engine and wood. */
function shakerLoop(kit: SynthKit): LayerParts {
  const rumble = noiseLoop(kit, 'pink');
  const low = filter(kit, 'lowpass', 240, 2);
  const engine = oscillator(kit, 'triangle', 42);
  const engineGain = gain(kit, 0.5);
  const trem = gain(kit, 0.55);
  const shake = lfo(kit, trem.gain, 11, 0.45);
  rumble.connect(low).connect(trem);
  engine.connect(engineGain).connect(trem);
  return {
    sources: [rumble, engine, shake],
    output: trem,
    peak: 0.5,
    applyRate: (rate, at) => {
      engine.frequency.setTargetAtTime(42 * rate, at, 0.1);
      shake.frequency.setTargetAtTime(11 * rate, at, 0.1);
      low.frequency.setTargetAtTime(240 * rate, at, 0.1);
    },
  };
}

/** The swarm baton's forty drones: three detuned buzzes, slowly wavering. */
function swarmLoop(kit: SynthKit): LayerParts {
  const low = filter(kit, 'lowpass', 1_400);
  const sources: AudioScheduledSourceNode[] = [];
  for (const f of [220, 223.5, 331]) {
    const osc = oscillator(kit, 'sawtooth', f);
    osc.connect(low);
    sources.push(osc, lfo(kit, osc.detune, 0.7 + f / 1_000, 18));
  }
  return { sources, output: low, peak: 0.05 };
}

/** The orbital beam's steady roar: two low sines and dark noise, pulsing. */
function beamLoop(kit: SynthKit): LayerParts {
  const out = gain(kit, 0.6);
  const a = oscillator(kit, 'sine', 55);
  const b = oscillator(kit, 'sine', 110.6);
  const hiss = noiseLoop(kit, 'pink');
  const dark = filter(kit, 'lowpass', 320);
  a.connect(out);
  b.connect(gain(kit, 0.5)).connect(out);
  hiss.connect(dark).connect(out);
  const pulse = lfo(kit, out.gain, 6, 0.3);
  return { sources: [a, b, hiss, pulse], output: out, peak: 0.35 };
}

/** The fantasy tools' hum: an open fifth, softly breathing. */
function fantasyHum(kit: SynthKit): LayerParts {
  const out = gain(kit, 0.7);
  const g = oscillator(kit, 'sine', 196);
  const d = oscillator(kit, 'sine', 293.7);
  const shimmer = oscillator(kit, 'triangle', 587.3);
  g.connect(out);
  d.connect(out);
  shimmer.connect(gain(kit, 0.15)).connect(out);
  const breathe = lfo(kit, out.gain, 0.3, 0.3);
  const waver = lfo(kit, d.detune, 0.2, 6);
  return { sources: [g, d, shimmer, breathe, waver], output: out, peak: 0.08 };
}

/** The jetpack: a roaring hiss. */
function jetLoop(kit: SynthKit): LayerParts {
  const hiss = noiseLoop(kit, 'white');
  const band = filter(kit, 'bandpass', 1_100, 0.6);
  const body = filter(kit, 'lowpass', 2_400);
  hiss.connect(band).connect(body);
  return { sources: [hiss], output: body, peak: 0.3 };
}

const LOOP_BUILDERS: Readonly<Record<LoopName, (kit: SynthKit) => LayerParts>> = {
  comb: combLoop,
  shaker: shakerLoop,
  swarm: swarmLoop,
  beam: beamLoop,
  'fantasy-hum': fantasyHum,
  jet: jetLoop,
};

/** Builds the tool loop `name`, silent, into `out`. */
export function createLoop(kit: SynthKit, out: AudioNode, name: LoopName): LayerVoice {
  return voice(kit, out, LOOP_BUILDERS[name](kit));
}

/** Ambient beds. */
export type BedName = 'wind' | 'tractors' | 'machines';

/** Wind in the olive leaves: pink noise through a band that slowly wanders, with gusts. */
function windBed(kit: SynthKit): LayerParts {
  const air = noiseLoop(kit, 'pink');
  const band = filter(kit, 'bandpass', 520, 0.9);
  const leaves = filter(kit, 'highshelf', 2_500);
  leaves.gain.value = 4;
  const gust = gain(kit, 0.7);
  air.connect(band).connect(leaves).connect(gust);
  const wander = lfo(kit, band.frequency, 0.07, 260);
  const gusts = lfo(kit, gust.gain, 0.11, 0.3);
  return { sources: [air, wander, gusts], output: gust, peak: 0.45 };
}

/** Distant tractors and machines in the rows: a low putter. */
function tractorBed(kit: SynthKit): LayerParts {
  const low = filter(kit, 'lowpass', 190, 1.2);
  const putter = gain(kit, 0.55);
  const a = oscillator(kit, 'sawtooth', 46);
  const b = oscillator(kit, 'sawtooth', 69.5);
  a.connect(low);
  b.connect(gain(kit, 0.6)).connect(low);
  low.connect(putter);
  const beat = lfo(kit, putter.gain, 4.2, 0.35);
  return { sources: [a, b, beat], output: putter, peak: 0.22 };
}

/** The robots, drone hives and nanites: a soft electric hum with a slow pulse. */
function machineBed(kit: SynthKit): LayerParts {
  const out = gain(kit, 0.6);
  const a = oscillator(kit, 'sine', 140);
  const b = oscillator(kit, 'sawtooth', 280.4);
  const soft = filter(kit, 'lowpass', 700);
  a.connect(out);
  b.connect(soft).connect(gain(kit, 0.25)).connect(out);
  const pulse = lfo(kit, out.gain, 0.5, 0.3);
  return { sources: [a, b, pulse], output: out, peak: 0.1 };
}

const BED_BUILDERS: Readonly<Record<BedName, (kit: SynthKit) => LayerParts>> = {
  wind: windBed,
  tractors: tractorBed,
  machines: machineBed,
};

/** Builds the ambient bed `name`, silent, into `out`. Beds follow their levels slowly (a second). */
export function createBed(kit: SynthKit, out: AudioNode, name: BedName): LayerVoice {
  return voice(kit, out, BED_BUILDERS[name](kit), 1);
}
