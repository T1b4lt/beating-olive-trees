/**
 * Small WebAudio building blocks shared by the sound effects and the ambient layers: an enveloped oscillator, an
 * enveloped and filtered noise burst, and a played sample buffer. Each one builds its nodes, schedules them at `at`
 * (seconds on the context clock) and stops them when they are silent, so finished voices are garbage-collected.
 */
import type { Rng } from '../core/rng.ts';

/** The quietest gain an exponential ramp may reach (WebAudio's exponential ramps cannot reach 0). */
export const SILENT = 1e-4;

/** What every building block needs: the context, the shared noise buffers and the sample cache. */
export interface SynthKit {
  readonly ctx: BaseAudioContext;
  /** One second of white noise (looped or played from a random offset). */
  readonly white: AudioBuffer;
  /** Two seconds of pink noise. */
  readonly pink: AudioBuffer;
  /** A plucked string at a MIDI note, built once and cached. */
  readonly pluck: (midi: number, durationS?: number) => AudioBuffer;
  /** Variation for repeated sounds. */
  readonly rng: Rng;
}

/**
 * Shapes `param` into an attack–decay envelope: from silence up to `peak` in `attackS`, then an exponential decay to
 * silence over `decayS`. Returns the time the envelope ends.
 */
export function envelope(param: AudioParam, at: number, attackS: number, peak: number, decayS: number): number {
  const top = Math.max(peak, SILENT * 2);
  param.cancelScheduledValues(at);
  param.setValueAtTime(SILENT, at);
  param.linearRampToValueAtTime(top, at + Math.max(attackS, 0.001));
  const end = at + Math.max(attackS, 0.001) + Math.max(decayS, 0.005);
  param.exponentialRampToValueAtTime(SILENT, end);
  return end;
}

/** An enveloped oscillator. */
export interface ToneOptions {
  readonly type?: OscillatorType;
  readonly frequency: number;
  /** Frequency at the end of the sound (an exponential glide), or none. */
  readonly frequencyEnd?: number;
  /** Seconds of the glide (defaults to the whole sound). */
  readonly glideS?: number;
  readonly attackS?: number;
  readonly decayS: number;
  readonly gain: number;
  /** Detune in cents. */
  readonly detune?: number;
}

/** Plays an oscillator through an envelope into `out`. Returns the time it ends. */
export function tone(kit: SynthKit, out: AudioNode, at: number, options: ToneOptions): number {
  const { ctx } = kit;
  const osc = ctx.createOscillator();
  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(Math.max(options.frequency, 1), at);
  if (options.detune) osc.detune.setValueAtTime(options.detune, at);
  const attack = options.attackS ?? 0.004;
  if (options.frequencyEnd !== undefined) {
    const glide = options.glideS ?? attack + options.decayS;
    osc.frequency.exponentialRampToValueAtTime(Math.max(options.frequencyEnd, 1), at + glide);
  }
  const amp = ctx.createGain();
  const end = envelope(amp.gain, at, attack, options.gain, options.decayS);
  osc.connect(amp).connect(out);
  osc.start(at);
  osc.stop(end + 0.02);
  return end;
}

/** An enveloped, filtered noise burst. */
export interface NoiseOptions {
  /** `pink` for soft rushes and rumbles, `white` (default) for hiss and clicks. */
  readonly color?: 'white' | 'pink';
  readonly filter: BiquadFilterType;
  readonly frequency: number;
  /** Filter frequency at the end (an exponential sweep), or none. */
  readonly frequencyEnd?: number;
  readonly q?: number;
  readonly attackS?: number;
  readonly decayS: number;
  readonly gain: number;
  /** Playback rate of the noise buffer (lower is darker). */
  readonly rate?: number;
}

/** Plays a noise burst through a filter and an envelope into `out`. Returns the time it ends. */
export function noise(kit: SynthKit, out: AudioNode, at: number, options: NoiseOptions): number {
  const { ctx } = kit;
  const source = ctx.createBufferSource();
  const buffer = options.color === 'pink' ? kit.pink : kit.white;
  source.buffer = buffer;
  source.loop = true;
  if (options.rate) source.playbackRate.setValueAtTime(options.rate, at);
  const filter = ctx.createBiquadFilter();
  filter.type = options.filter;
  filter.frequency.setValueAtTime(options.frequency, at);
  filter.Q.setValueAtTime(options.q ?? 0.8, at);
  const attack = options.attackS ?? 0.003;
  if (options.frequencyEnd !== undefined) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(options.frequencyEnd, 20), at + attack + options.decayS);
  }
  const amp = ctx.createGain();
  const end = envelope(amp.gain, at, attack, options.gain, options.decayS);
  source.connect(filter).connect(amp).connect(out);
  // Start from a random point so repeated bursts never sound identical.
  source.start(at, kit.rng() * Math.max(buffer.duration - 0.1, 0));
  source.stop(end + 0.02);
  return end;
}

/** Plays a sample buffer at `gain` (and `rate`, which also shifts its pitch) into `out`. Returns the time it ends. */
export function sample(kit: SynthKit, out: AudioNode, at: number, buffer: AudioBuffer, gain: number, rate = 1): number {
  const { ctx } = kit;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.setValueAtTime(rate, at);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(gain, at);
  source.connect(amp).connect(out);
  source.start(at);
  const end = at + buffer.duration / Math.max(rate, 0.01);
  source.stop(end + 0.02);
  return end;
}

/** A value varied by up to ±`spread` (a fraction) with `rng`: repeated sounds never repeat exactly. */
export function vary(rng: Rng, value: number, spread: number): number {
  return value * (1 + (rng() * 2 - 1) * spread);
}
