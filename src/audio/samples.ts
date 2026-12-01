/**
 * Raw sample generators for the procedural sounds: white and pink noise, and plucked strings (Karplus-Strong).
 *
 * Everything here is pure and works on plain `Float32Array`s, so it is unit-tested without WebAudio. `audio.ts`
 * copies the samples into `AudioBuffer`s once and reuses them.
 */
import type { Rng } from '../core/rng.ts';

/** Fills `out` with white noise in [−1, 1). Returns `out`. */
export function fillWhiteNoise(out: Float32Array, rng: Rng): Float32Array {
  for (let i = 0; i < out.length; i++) out[i] = rng() * 2 - 1;
  return out;
}

/**
 * Fills `out` with pink noise (−3 dB per octave), Paul Kellett's economy filter over white noise, normalised to a
 * peak of 0.9. Pink noise sounds softer than white: wind, rustling leaves and distant rumbles start from it.
 */
export function fillPinkNoise(out: Float32Array, rng: Rng): Float32Array {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let peak = 1e-9;
  for (let i = 0; i < out.length; i++) {
    const white = rng() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const value = b0 + b1 + b2 + white * 0.1848;
    out[i] = value;
    peak = Math.max(peak, Math.abs(value));
  }
  const scale = 0.9 / peak;
  for (let i = 0; i < out.length; i++) out[i] = (out[i] ?? 0) * scale;
  return out;
}

/**
 * A plucked string (Karplus-Strong): a burst of noise circulating in a delay line one period long, averaged on every
 * pass so the bright attack mellows into a round guitar-like tone. `damping` (0…1) is how much of the signal
 * survives each pass; `brightness` (0…1) mixes in the unfiltered sample for a sharper pluck. The result fades out
 * linearly over its last 5 % so it never ends in a click.
 */
export function pluckSamples(
  sampleRate: number,
  frequency: number,
  durationS: number,
  rng: Rng,
  damping = 0.996,
  brightness = 0.25,
): Float32Array {
  const length = Math.max(1, Math.floor(sampleRate * durationS));
  const out = new Float32Array(length);
  const period = Math.max(2, Math.round(sampleRate / Math.max(frequency, 1)));
  const line = new Float32Array(period);
  fillWhiteNoise(line, rng);
  // A softer excitation: smooth the initial burst once so the attack is a pluck, not a hiss.
  for (let i = 1; i < period; i++) line[i] = ((line[i] ?? 0) + (line[i - 1] ?? 0)) * 0.5;
  let index = 0;
  for (let i = 0; i < length; i++) {
    const current = line[index] ?? 0;
    const next = line[(index + 1) % period] ?? 0;
    const averaged = (current + next) * 0.5;
    line[index] = (averaged * (1 - brightness) + current * brightness) * damping;
    out[i] = current;
    index = (index + 1) % period;
  }
  const fadeStart = Math.floor(length * 0.95);
  for (let i = fadeStart; i < length; i++) out[i] = (out[i] ?? 0) * ((length - i) / (length - fadeStart));
  return out;
}

/** Root-mean-square level of a slice of samples (for tests and level checks). */
export function rms(samples: Float32Array, start = 0, end = samples.length): number {
  let sum = 0;
  const from = Math.max(0, start);
  const to = Math.min(samples.length, end);
  for (let i = from; i < to; i++) sum += (samples[i] ?? 0) ** 2;
  return to > from ? Math.sqrt(sum / (to - from)) : 0;
}
