/**
 * The game's audio (docs/ARCHITECTURE.md § 2, docs/ROADMAP.md Phase 10): one WebAudio graph, entirely procedural.
 *
 * ```
 *  sound effects ─► SFX bus ──┐
 *  tool loops ────► SFX bus   ├─► master ─► compressor ─► speakers
 *  ambient beds ──► music bus ┤
 *  birds, music ──► music bus ┘
 * ```
 *
 * The bus gains follow the volume settings (master, SFX, "music & ambient"), squared so the sliders feel even
 * (`mix.ts`). Browsers only let audio start after a user gesture, so the context is created by {@link GameAudio.unlock}
 * on the first click or key press; until then every call is a no-op. The audio reads the game through
 * {@link GameAudio.update} and plays one-shots on request; it never changes game state.
 */
import type { ToolModel } from '../assets/tools.ts';
import type { Settings } from '../config/settings.ts';
import { mulberry32, type Rng } from '../core/rng.ts';
import { createBed, createLoop, type BedName, type LayerVoice } from './layers.ts';
import { ambientMix, busGains, type AmbientInput, type AudioScene } from './mix.ts';
import { midiToHz, musicStep, STEP_S, STEPS_PER_BAR, BARS_PER_CHORD } from './music.ts';
import { fillPinkNoise, fillWhiteNoise, pluckSamples } from './samples.ts';
import { playSfx, type SfxParams } from './sfx.ts';
import { sample, tone, type SynthKit } from './synth.ts';
import { createThrottle } from './throttle.ts';
import { LOOP_NAMES, loopLevels, TOOL_SOUNDS, type LoopName, type SfxName } from './tool-sounds.ts';

/** At most this many one-shot voices sound at once; more are dropped. */
export const MAX_VOICES = 32;

/** How far ahead the music is scheduled, in seconds (the frame loop may stall for a moment). */
export const MUSIC_LOOKAHEAD_S = 0.3;

/** Sustained plays per second of the sounds that can fire in bursts. */
const SFX_RATES: Partial<Record<SfxName, number>> = {
  'olive-pop': 10,
  coins: 4,
  'hopper-pour': 1.5,
  'ui-click': 15,
  blocked: 1.2,
  milestone: 1,
  purchase: 3,
};

/** What the audio needs to know every frame. */
export interface AudioFrame {
  readonly dtS: number;
  readonly scene: AudioScene;
  readonly settings: Pick<Settings, 'masterVolume' | 'sfxVolume' | 'musicVolume'>;
  readonly ambient: Omit<AmbientInput, 'scene'>;
  /** The equipped tool's model. */
  readonly tool: ToolModel;
  /** Whether the tool is harvesting right now. */
  readonly using: boolean;
  /** The jetpack's thrust, 0…1. */
  readonly jet: number;
}

/** The audio system. */
export interface GameAudio {
  /** Creates (or resumes) the audio context. Call it from a user gesture: a click or a key press. */
  readonly unlock: () => void;
  /** Plays a one-shot sound effect (rate-limited per name). */
  readonly play: (name: SfxName, params?: SfxParams) => void;
  /** Follows the game: volumes, tool loops, ambient layers and the music. Call once per frame. */
  readonly update: (frame: AudioFrame) => void;
  /** Suspends the audio while the tab is hidden, and resumes it after. */
  readonly setHidden: (hidden: boolean) => void;
  /** Whether the context is running (for the debug panel and tests). */
  readonly running: () => boolean;
  /** Closes the context. */
  readonly dispose: () => void;
}

/** Options for {@link createAudio}. */
export interface AudioOptions {
  /** Seed of the music and the sound variations. */
  readonly seed?: number;
  /** Creates the context (tests pass a fake). Defaults to `new AudioContext()`. */
  readonly createContext?: () => AudioContext;
}

/** Everything built once the context exists. */
interface Graph {
  readonly ctx: AudioContext;
  readonly kit: SynthKit;
  readonly master: GainNode;
  readonly sfx: GainNode;
  readonly music: GainNode;
  /** The music's own level (under the music bus, which also carries the ambient beds). */
  readonly musicLevel: GainNode;
  readonly birds: GainNode;
  readonly loops: ReadonlyMap<LoopName, LayerVoice>;
  readonly beds: ReadonlyMap<BedName, LayerVoice>;
}

/** Copies samples into a mono `AudioBuffer`. */
function toBuffer(ctx: BaseAudioContext, samples: Float32Array): AudioBuffer {
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  return buffer;
}

/** The synth kit for a context: the shared noise buffers and the plucked-string cache. */
function createKit(ctx: AudioContext, rng: Rng): SynthKit {
  const white = toBuffer(ctx, fillWhiteNoise(new Float32Array(ctx.sampleRate), rng));
  const pink = toBuffer(ctx, fillPinkNoise(new Float32Array(ctx.sampleRate * 2), rng));
  const plucks = new Map<string, AudioBuffer>();
  return {
    ctx,
    white,
    pink,
    rng,
    pluck: (midi, durationS = 2.5) => {
      const key = `${midi}:${durationS}`;
      let buffer = plucks.get(key);
      if (!buffer) {
        // Lower strings ring longer.
        const damping = midi < 50 ? 0.998 : 0.996;
        buffer = toBuffer(ctx, pluckSamples(ctx.sampleRate, midiToHz(midi), durationS, rng, damping));
        plucks.set(key, buffer);
      }
      return buffer;
    },
  };
}

/** Builds the buses, the loops and the beds. */
function createGraph(ctx: AudioContext, rng: Rng): Graph {
  const kit = createKit(ctx, rng);
  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.005;
  compressor.release.value = 0.2;
  compressor.connect(ctx.destination);
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(compressor);
  const sfx = ctx.createGain();
  const music = ctx.createGain();
  sfx.connect(master);
  music.connect(master);
  const musicLevel = ctx.createGain();
  musicLevel.gain.value = 0;
  musicLevel.connect(music);
  const birds = ctx.createGain();
  birds.gain.value = 0;
  birds.connect(music);
  const loops = new Map(LOOP_NAMES.map((name) => [name, createLoop(kit, sfx, name)] as const));
  const beds = new Map((['wind', 'tractors', 'machines'] as const).map((name) => [name, createBed(kit, music, name)]));
  return { ctx, kit, master, sfx, music, musicLevel, birds, loops, beds };
}

/** One bird call: a few quick whistled sweeps, panned somewhere in the trees. */
function chirp(graph: Graph, at: number): void {
  const { kit, ctx } = graph;
  let out: AudioNode = graph.birds;
  if (typeof ctx.createStereoPanner === 'function') {
    const pan = ctx.createStereoPanner();
    pan.pan.value = kit.rng() * 1.6 - 0.8;
    pan.connect(graph.birds);
    out = pan;
  }
  const notes = 2 + Math.floor(kit.rng() * 4);
  const base = 2_400 + kit.rng() * 1_800;
  for (let i = 0; i < notes; i++) {
    const f = base * (1 + (kit.rng() - 0.5) * 0.3);
    const up = kit.rng() < 0.5;
    tone(kit, out, at + i * (0.07 + kit.rng() * 0.05), {
      frequency: up ? f * 0.75 : f * 1.2,
      frequencyEnd: up ? f * 1.2 : f * 0.7,
      glideS: 0.06,
      attackS: 0.008,
      decayS: 0.06,
      gain: 0.05,
    });
  }
}

/** Creates the audio system. Nothing sounds until {@link GameAudio.unlock} runs in a user gesture. */
export function createAudio(options: AudioOptions = {}): GameAudio {
  const seed = options.seed ?? 1;
  const rng = mulberry32(seed ^ 0xa0d10);
  const makeContext = options.createContext ?? ((): AudioContext => new AudioContext());
  const throttle = createThrottle<SfxName>(SFX_RATES, 8);
  let graph: Graph | null = null;
  let failed = false;
  let hidden = false;
  /** End times of the one-shot voices still playing. */
  let voiceEnds: number[] = [];
  /** The next music step to schedule, and when it plays. */
  let musicStepIndex = 0;
  let nextStepAt = 0;
  let lastGains = '';

  const isRunning = (): boolean => graph !== null && graph.ctx.state === 'running';

  /** Schedules the music steps that start within the lookahead window. */
  const scheduleMusic = (g: Graph): void => {
    const now = g.ctx.currentTime;
    // After a stall (a hidden tab, a long frame) restart the beat from now instead of playing the backlog.
    if (nextStepAt < now - 0.1) nextStepAt = now + 0.05;
    while (nextStepAt < now + MUSIC_LOOKAHEAD_S) {
      for (const note of musicStep(musicStepIndex, seed)) {
        if (note.kind === 'pad') {
          // A soft chord swelling in and fading over the chord's two bars.
          tone(g.kit, g.musicLevel, nextStepAt, {
            type: 'triangle',
            frequency: midiToHz(note.midi),
            attackS: 1.2,
            decayS: STEP_S * STEPS_PER_BAR * BARS_PER_CHORD,
            gain: 0.05 * note.velocity,
          });
        } else {
          const duration = note.kind === 'bass' ? 3.5 : 2.5;
          sample(g.kit, g.musicLevel, nextStepAt, g.kit.pluck(note.midi, duration), 0.32 * note.velocity);
        }
      }
      musicStepIndex++;
      nextStepAt += STEP_S;
    }
  };

  return {
    unlock: () => {
      if (failed) return;
      if (!graph) {
        try {
          const ctx = makeContext();
          graph = createGraph(ctx, rng);
          // A new graph starts silent: apply the volumes on the next update.
          lastGains = '';
          nextStepAt = ctx.currentTime + 0.1;
        } catch (error) {
          // No WebAudio (or it refused): the game plays on in silence.
          failed = true;
          console.warn('Audio unavailable:', error);
          return;
        }
      }
      if (graph.ctx.state === 'suspended' && !hidden) void graph.ctx.resume();
    },
    play: (name, params) => {
      const g = graph;
      if (!g || !isRunning()) return;
      const now = g.ctx.currentTime;
      if (!throttle.allow(name, now)) return;
      voiceEnds = voiceEnds.filter((end) => end > now);
      if (voiceEnds.length >= MAX_VOICES) return;
      voiceEnds.push(playSfx(g.kit, g.sfx, name, now + 0.005, params));
    },
    update: (frame) => {
      const g = graph;
      if (!g || !isRunning()) return;
      const now = g.ctx.currentTime;
      // Volumes: only touch the params when a slider (or the pause duck) changed.
      const gains = busGains(frame.settings, frame.scene === 'paused');
      const key = `${gains.master}:${gains.sfx}:${gains.music}`;
      if (key !== lastGains) {
        lastGains = key;
        g.master.gain.setTargetAtTime(gains.master, now, 0.05);
        g.sfx.gain.setTargetAtTime(gains.sfx, now, 0.05);
        g.music.gain.setTargetAtTime(gains.music, now, 0.05);
      }
      // Tool loops: only while playing (the overlays, the pause and the ending freeze the hands and the jetpack).
      const playing = frame.scene === 'play';
      const levels = loopLevels(frame.tool, playing && frame.using, playing ? frame.jet : 0);
      const rate = TOOL_SOUNDS[frame.tool].loopRate;
      for (const [name, loop] of g.loops) loop.set(playing ? levels[name] : 0, rate);
      // Ambient beds, birds and music.
      const mix = ambientMix({ ...frame.ambient, scene: frame.scene });
      g.beds.get('wind')?.set(mix.wind);
      g.beds.get('tractors')?.set(mix.tractors);
      g.beds.get('machines')?.set(mix.machines);
      g.birds.gain.setTargetAtTime(mix.birds, now, 1);
      g.musicLevel.gain.setTargetAtTime(mix.music * 0.9, now, 1.5);
      if (mix.birds > 0.02 && rng() < mix.birds * 0.9 * Math.min(frame.dtS, 0.1)) chirp(g, now + 0.02);
      scheduleMusic(g);
    },
    setHidden: (value) => {
      hidden = value;
      const g = graph;
      if (!g) return;
      if (value && g.ctx.state === 'running') void g.ctx.suspend();
      else if (!value && g.ctx.state === 'suspended') void g.ctx.resume();
    },
    running: isRunning,
    dispose: () => {
      const g = graph;
      graph = null;
      lastGains = '';
      if (!g) return;
      for (const voice of [...g.loops.values(), ...g.beds.values()]) voice.stop();
      void g.ctx.close();
    },
  };
}
