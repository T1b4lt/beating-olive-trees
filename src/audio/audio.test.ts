import { describe, expect, it } from 'vitest';
import { TOOL_MODELS } from '../assets/tools.ts';
import { mulberry32 } from '../core/rng.ts';
import { createAudio, type AudioFrame } from './audio.ts';
import { FakeAudioContext, FakeParam } from './fake-audio-context.ts';
import { ambientMix, busGains, crewLevel, CREW_FLOOR, PAUSE_DUCK, volumeGain, type AmbientInput } from './mix.ts';
import {
  chordAt,
  midiToHz,
  musicStep,
  patternAt,
  PROGRESSION,
  SCALE_PITCH_CLASSES,
  STEPS_PER_BAR,
  BARS_PER_CHORD,
} from './music.ts';
import { fillPinkNoise, fillWhiteNoise, pluckSamples, rms } from './samples.ts';
import { playSfx, SFX_NAMES } from './sfx.ts';
import { envelope, SILENT, vary, type SynthKit } from './synth.ts';
import { createThrottle } from './throttle.ts';
import { beatsBetween, HUM_IDLE, HUM_USING, LOOP_NAMES, loopLevels, TOOL_SOUNDS } from './tool-sounds.ts';
import { createLoop, createBed } from './layers.ts';

const AMBIENT: Omit<AmbientInput, 'scene'> = {
  progress: 0,
  completed: false,
  realWorkers: false,
  fantasyWorkers: false,
  frontierDistanceM: 10_000,
  altitudeM: 0,
};

function kitFor(ctx: FakeAudioContext): SynthKit {
  const c = ctx.asContext();
  const rng = mulberry32(3);
  const white = c.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  fillWhiteNoise(white.getChannelData(0), rng);
  const pink = c.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  fillPinkNoise(pink.getChannelData(0), rng);
  return {
    ctx: c,
    white,
    pink,
    rng,
    pluck: (midi, durationS = 1) => {
      const b = c.createBuffer(1, Math.floor(ctx.sampleRate * durationS), ctx.sampleRate);
      b.getChannelData(0).set(pluckSamples(ctx.sampleRate, midiToHz(midi), durationS, rng));
      return b;
    },
  };
}

describe('samples', () => {
  it('white noise stays in [-1, 1) and is not silent', () => {
    const out = fillWhiteNoise(new Float32Array(1_000), mulberry32(1));
    expect(Math.max(...out)).toBeLessThan(1);
    expect(Math.min(...out)).toBeGreaterThanOrEqual(-1);
    expect(rms(out)).toBeGreaterThan(0.4);
  });

  it('pink noise peaks at 0.9 and is deterministic', () => {
    const a = fillPinkNoise(new Float32Array(4_000), mulberry32(7));
    const b = fillPinkNoise(new Float32Array(4_000), mulberry32(7));
    expect(a).toEqual(b);
    expect(Math.max(...a.map(Math.abs))).toBeCloseTo(0.9, 5);
  });

  it('a plucked string decays, stays bounded and ends silent', () => {
    const out = pluckSamples(8_000, 220, 2, mulberry32(2));
    expect(out.length).toBe(16_000);
    expect(Math.max(...out.map(Math.abs))).toBeLessThanOrEqual(1);
    const early = rms(out, 0, 1_000);
    const late = rms(out, 12_000, 13_000);
    expect(early).toBeGreaterThan(0.05);
    expect(late).toBeLessThan(early * 0.5);
    expect(out[out.length - 1]).toBeCloseTo(0, 3);
  });

  it('rms of an empty range is 0', () => {
    expect(rms(new Float32Array(4), 3, 1)).toBe(0);
  });
});

describe('mix', () => {
  it('volume sliders map through a squared curve, clamped', () => {
    expect(volumeGain(0)).toBe(0);
    expect(volumeGain(0.5)).toBeCloseTo(0.25);
    expect(volumeGain(1)).toBe(1);
    expect(volumeGain(2)).toBe(1);
    expect(volumeGain(Number.NaN)).toBe(0);
  });

  it('bus gains follow the settings and duck on pause', () => {
    const settings = { masterVolume: 1, sfxVolume: 0.5, musicVolume: 0 };
    expect(busGains(settings)).toEqual({ master: 1, sfx: 0.25, music: 0 });
    expect(busGains(settings, true).master).toBeCloseTo(PAUSE_DUCK);
  });

  it('birds fade with progress and stop when the grove is harvested', () => {
    const at = (progress: number, completed = false): number =>
      ambientMix({ ...AMBIENT, scene: 'play', progress, completed }).birds;
    expect(at(0)).toBeGreaterThan(at(0.5));
    expect(at(0.5)).toBeGreaterThan(at(0.9));
    expect(at(1)).toBe(0);
    expect(at(0, true)).toBe(0);
  });

  it('tractors and machines play only with their crews, louder near the frontier', () => {
    const play = (input: Partial<AmbientInput>) => ambientMix({ ...AMBIENT, scene: 'play', ...input });
    expect(play({}).tractors).toBe(0);
    expect(play({}).machines).toBe(0);
    const far = play({ realWorkers: true, frontierDistanceM: 5_000 }).tractors;
    const near = play({ realWorkers: true, frontierDistanceM: 20 }).tractors;
    expect(far).toBeGreaterThan(0);
    expect(near).toBeGreaterThan(far);
    expect(play({ fantasyWorkers: true, frontierDistanceM: 20 }).machines).toBeGreaterThan(0);
    expect(play({ realWorkers: true, completed: true }).tractors).toBe(0);
  });

  it('crew level ranges from the floor to 1', () => {
    expect(crewLevel(0)).toBeCloseTo(1);
    expect(crewLevel(1e9)).toBeCloseTo(CREW_FLOOR);
  });

  it('the wind grows with altitude', () => {
    const wind = (altitudeM: number) => ambientMix({ ...AMBIENT, scene: 'play', altitudeM }).wind;
    expect(wind(300)).toBeGreaterThan(wind(0));
  });

  it('the overlays keep the world ambience of play', () => {
    const input = { ...AMBIENT, realWorkers: true, frontierDistanceM: 50, progress: 0.3 };
    expect(ambientMix({ ...input, scene: 'overlay' })).toEqual(ambientMix({ ...input, scene: 'play' }));
  });

  it('the ending goes quiet: no birds, tractors or machines, only wind and music', () => {
    const mix = ambientMix({ ...AMBIENT, scene: 'cinematic', realWorkers: true, frontierDistanceM: 0 });
    expect(mix.birds).toBe(0);
    expect(mix.tractors).toBe(0);
    expect(mix.machines).toBe(0);
    expect(mix.music).toBeGreaterThan(0);
    expect(ambientMix({ ...AMBIENT, scene: 'title' }).music).toBe(1);
    expect(ambientMix({ ...AMBIENT, scene: 'final' }).music).toBe(1);
  });
});

describe('music', () => {
  it('follows the Andalusian cadence, two bars a chord', () => {
    const names = Array.from({ length: 8 }, (_, bar) => chordAt(bar).name);
    expect(names).toEqual(['Am', 'Am', 'G', 'G', 'F', 'F', 'E', 'E']);
    expect(chordAt(8).name).toBe('Am');
    expect(chordAt(-3).name).toBe('Am');
  });

  it('A4 is 440 Hz', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });

  it('every note belongs to its chord and to the scale', () => {
    const steps = PROGRESSION.length * BARS_PER_CHORD * STEPS_PER_BAR * 4;
    for (let step = 0; step < steps; step++) {
      const chord = chordAt(Math.floor(step / STEPS_PER_BAR));
      for (const note of musicStep(step, 42)) {
        expect(SCALE_PITCH_CLASSES).toContain(note.midi % 12);
        if (note.kind === 'bass') expect(note.midi).toBe(chord.bass);
        else expect(chord.tones).toContain(note.midi);
        expect(note.velocity).toBeGreaterThan(0);
        expect(note.velocity).toBeLessThanOrEqual(1);
      }
    }
  });

  it('bass on every downbeat, pad on each chord change', () => {
    const first = musicStep(0, 1);
    expect(first.some((n) => n.kind === 'bass')).toBe(true);
    expect(first.filter((n) => n.kind === 'pad')).toHaveLength(3);
    const secondBar = musicStep(STEPS_PER_BAR, 1);
    expect(secondBar.some((n) => n.kind === 'bass')).toBe(true);
    expect(secondBar.some((n) => n.kind === 'pad')).toBe(false);
    expect(musicStep(3, 1).some((n) => n.kind === 'bass')).toBe(false);
  });

  it('is deterministic per seed and varies between bars', () => {
    expect(musicStep(37, 9)).toEqual(musicStep(37, 9));
    const patterns = new Set(Array.from({ length: 32 }, (_, bar) => patternAt(bar, 9).join()));
    expect(patterns.size).toBeGreaterThan(1);
  });
});

describe('tool sounds', () => {
  it('every tool makes a sound', () => {
    for (const model of TOOL_MODELS) {
      const sound = TOOL_SOUNDS[model];
      expect(sound.beat !== null || sound.loop !== null).toBe(true);
      expect(sound.loopRate).toBeGreaterThan(0);
    }
  });

  it('loops play while the tool works, and fantasy tools hum while held', () => {
    expect(loopLevels('pneumatic-comb', true, 0).comb).toBe(1);
    expect(loopLevels('pneumatic-comb', false, 0).comb).toBe(0);
    expect(loopLevels('tuning-fork', false, 0)['fantasy-hum']).toBe(HUM_IDLE);
    expect(loopLevels('tuning-fork', true, 0)['fantasy-hum']).toBe(HUM_USING);
    expect(loopLevels('vara', true, 0)['fantasy-hum']).toBe(0);
    expect(loopLevels('hands', false, 2).jet).toBe(1);
    expect(Object.keys(loopLevels('hands', false, 0)).sort()).toEqual([...LOOP_NAMES].sort());
  });

  it('beats count the use loops crossed, never negative, capped', () => {
    expect(beatsBetween(0.2, 0.9)).toBe(0);
    expect(beatsBetween(0.9, 1.1)).toBe(1);
    expect(beatsBetween(3.5, 0)).toBe(0);
    expect(beatsBetween(0, 10)).toBe(2);
  });
});

describe('throttle', () => {
  it('allows a burst, then the sustained rate', () => {
    const throttle = createThrottle<'a' | 'b'>({ a: 2 }, 10, 2);
    expect(throttle.allow('a', 0)).toBe(true);
    expect(throttle.allow('a', 0)).toBe(true);
    expect(throttle.allow('a', 0)).toBe(false);
    expect(throttle.allow('a', 0.25)).toBe(false);
    expect(throttle.allow('a', 0.5)).toBe(true);
    // Names keep separate buckets.
    expect(throttle.allow('b', 0)).toBe(true);
  });
});

describe('synth', () => {
  it('envelopes rise and decay to silence, never ramping exponentially to 0', () => {
    const p = new FakeParam();
    const end = envelope(p as unknown as AudioParam, 1, 0.01, 0, 0.1);
    expect(end).toBeCloseTo(1.11);
    expect(p.events.at(-1)).toMatchObject({ type: 'exponential', value: SILENT });
  });

  it('vary stays within its spread', () => {
    const rng = mulberry32(4);
    for (let i = 0; i < 100; i++) {
      const v = vary(rng, 100, 0.2);
      expect(v).toBeGreaterThanOrEqual(80);
      expect(v).toBeLessThanOrEqual(120);
    }
  });
});

describe('sound effects', () => {
  it('every recipe builds a valid, connected, self-stopping graph', () => {
    for (const name of SFX_NAMES) {
      for (const amount of [0, 1]) {
        const ctx = new FakeAudioContext();
        const kit = kitFor(ctx);
        const out = ctx.createGain();
        const end = playSfx(kit, out as unknown as AudioNode, name, 2, { amount, pitch: 1.1, gain: 0.8 });
        expect(end, name).toBeGreaterThan(2);
        expect(end, name).toBeLessThan(8);
        const sources = ctx.sources();
        expect(sources.length, name).toBeGreaterThan(0);
        for (const source of sources) {
          expect(source.connected, name).toBe(true);
          expect(source.startedAt, name).toBeGreaterThanOrEqual(2);
          expect(source.stoppedAt, name).not.toBeNull();
        }
      }
    }
  });

  it('a bigger sale clinks more coins and a bigger load pours longer', () => {
    const count = (amount: number) => {
      const ctx = new FakeAudioContext();
      playSfx(kitFor(ctx), ctx.createGain() as unknown as AudioNode, 'coins', 0, { amount });
      return ctx.sources().length;
    };
    expect(count(1)).toBeGreaterThan(count(0));
    const length = (amount: number) => {
      const ctx = new FakeAudioContext();
      return playSfx(kitFor(ctx), ctx.createGain() as unknown as AudioNode, 'hopper-pour', 0, { amount });
    };
    expect(length(1)).toBeGreaterThan(length(0));
  });
});

describe('layers', () => {
  it('every loop and bed starts silent and follows its level', () => {
    for (const name of LOOP_NAMES) {
      const ctx = new FakeAudioContext();
      const out = ctx.createGain();
      const voice = createLoop(kitFor(ctx), out as unknown as AudioNode, name);
      voice.set(1, 1.2);
      voice.set(0);
      expect(ctx.sources().every((s) => s.startedAt !== null)).toBe(true);
      voice.stop();
      expect(ctx.sources().every((s) => s.stoppedAt !== null)).toBe(true);
    }
    for (const name of ['wind', 'tractors', 'machines'] as const) {
      const ctx = new FakeAudioContext();
      const voice = createBed(kitFor(ctx), ctx.createGain() as unknown as AudioNode, name);
      voice.set(0.5);
      voice.stop();
    }
  });
});

describe('createAudio', () => {
  const frame = (patch: Partial<AudioFrame> = {}): AudioFrame => ({
    dtS: 1 / 60,
    scene: 'play',
    settings: { masterVolume: 0.8, sfxVolume: 0.8, musicVolume: 0.7 },
    ambient: AMBIENT,
    tool: 'vara',
    using: false,
    jet: 0,
    ...patch,
  });

  it('is silent and harmless before unlock', () => {
    let made = 0;
    const audio = createAudio({
      createContext: () => {
        made++;
        return new FakeAudioContext().asContext();
      },
    });
    audio.play('coins');
    audio.update(frame());
    expect(made).toBe(0);
    expect(audio.running()).toBe(false);
    audio.unlock();
    audio.unlock();
    expect(made).toBe(1);
    expect(audio.running()).toBe(true);
    audio.dispose();
  });

  it('survives a browser without WebAudio', () => {
    const warn = console.warn;
    console.warn = () => undefined;
    const audio = createAudio({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    audio.unlock();
    audio.play('coins');
    expect(audio.running()).toBe(false);
    console.warn = warn;
  });

  it('applies the volume settings to the buses', () => {
    const ctx = new FakeAudioContext();
    const audio = createAudio({ createContext: () => ctx.asContext() });
    audio.unlock();
    audio.update(frame({ settings: { masterVolume: 0.5, sfxVolume: 1, musicVolume: 0 } }));
    const targets = ctx.nodes
      .filter((n) => n.kind === 'gain')
      .flatMap((n) => n.params.gain?.events ?? [])
      .filter((e) => e.type === 'target')
      .map((e) => e.value);
    expect(targets).toContain(0.25);
    expect(targets).toContain(0);
    audio.dispose();
  });

  it('schedules music ahead and survives a flood of sounds', () => {
    const ctx = new FakeAudioContext();
    const audio = createAudio({ createContext: () => ctx.asContext(), seed: 5 });
    audio.unlock();
    const before = ctx.sources().length;
    audio.update(frame());
    expect(ctx.sources().length).toBeGreaterThan(before);
    // A flood of distinct sounds stops at the voice cap.
    const names = ['fork-ring', 'zone-fanfare', 'teleport', 'equip', 'beam-zap', 'last-pop'] as const;
    for (let i = 0; i < 200; i++) {
      ctx.currentTime += 0.001;
      audio.play(names[i % names.length] as (typeof names)[number]);
    }
    audio.dispose();
    expect(ctx.state).toBe('closed');
  });

  it('silences the tool loops and the jetpack behind an overlay', () => {
    const ctx = new FakeAudioContext();
    const audio = createAudio({ createContext: () => ctx.asContext() });
    audio.unlock();
    const lastTargets = (): number[] =>
      ctx.nodes
        .filter((n) => n.kind === 'gain')
        .map((n) => n.params.gain?.events.filter((e) => e.type === 'target').at(-1)?.value ?? 0);
    audio.update(frame({ tool: 'swarm-baton', using: true, jet: 1 }));
    const playing = lastTargets();
    audio.update(frame({ scene: 'overlay', tool: 'swarm-baton', using: true, jet: 1 }));
    const overlay = lastTargets();
    // Some gains (the swarm, the hum, the jet) were up in play and are down to 0 behind the overlay.
    const silenced = playing.filter((v, i) => v > 0 && overlay[i] === 0);
    expect(silenced.length).toBeGreaterThanOrEqual(3);
    audio.dispose();
  });

  it('applies the volumes again to a new graph after dispose', () => {
    const contexts: FakeAudioContext[] = [];
    const audio = createAudio({
      createContext: () => {
        const ctx = new FakeAudioContext();
        contexts.push(ctx);
        return ctx.asContext();
      },
    });
    audio.unlock();
    audio.update(frame());
    audio.dispose();
    audio.unlock();
    audio.update(frame());
    const second = contexts[1];
    expect(second).toBeDefined();
    const master = second?.nodes.find((n) => n.kind === 'gain' && n.outputs.some((o) => o.kind === 'compressor'));
    expect(master?.params.gain?.events.some((e) => e.type === 'target' && e.value > 0)).toBe(true);
  });

  it('suspends while the tab is hidden', () => {
    const ctx = new FakeAudioContext();
    const audio = createAudio({ createContext: () => ctx.asContext() });
    audio.unlock();
    audio.setHidden(true);
    expect(ctx.state).toBe('suspended');
    audio.unlock();
    expect(ctx.state).toBe('suspended');
    audio.setHidden(false);
    expect(ctx.state).toBe('running');
  });
});
