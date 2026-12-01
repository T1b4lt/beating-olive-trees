/**
 * A minimal stand-in for `AudioContext`, for tests only (Node has no WebAudio). It records every node and checks the
 * rules real browsers enforce: exponential ramps never reach 0 or below, sources start once, and a stop never comes
 * before the start. Only the parts of the API the game uses are implemented.
 */

/** A recorded `AudioParam`. */
export class FakeParam {
  value: number;
  readonly events: { readonly type: string; readonly value: number; readonly time: number }[] = [];
  constructor(value = 0) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): this {
    this.check(value, time);
    this.events.push({ type: 'set', value, time });
    return this;
  }
  linearRampToValueAtTime(value: number, time: number): this {
    this.check(value, time);
    this.events.push({ type: 'linear', value, time });
    return this;
  }
  exponentialRampToValueAtTime(value: number, time: number): this {
    this.check(value, time);
    if (!(value > 0)) throw new RangeError(`exponential ramp to ${value}`);
    this.events.push({ type: 'exponential', value, time });
    return this;
  }
  setTargetAtTime(value: number, time: number, constant: number): this {
    this.check(value, time);
    if (!(constant > 0)) throw new RangeError(`time constant ${constant}`);
    this.events.push({ type: 'target', value, time });
    return this;
  }
  cancelScheduledValues(time: number): this {
    this.check(0, time);
    return this;
  }
  private check(value: number, time: number): void {
    if (!Number.isFinite(value) || !Number.isFinite(time) || time < 0) {
      throw new RangeError(`bad automation ${value} at ${time}`);
    }
  }
}

/** A recorded node. */
export class FakeNode {
  readonly outputs: FakeNode[] = [];
  readonly params: Record<string, FakeParam> = {};
  connected = false;
  readonly kind: string;
  readonly context: FakeAudioContext;
  constructor(kind: string, context: FakeAudioContext) {
    this.kind = kind;
    this.context = context;
    context.nodes.push(this);
  }
  connect<T>(destination: T): T {
    if (destination instanceof FakeNode) {
      this.outputs.push(destination);
    } else if (destination instanceof FakeParam) {
      // modulating a parameter
    } else {
      throw new TypeError('connect to a non-node');
    }
    this.connected = true;
    return destination;
  }
  disconnect(): void {
    this.outputs.length = 0;
  }
  protected param(name: string, value: number): FakeParam {
    const p = new FakeParam(value);
    this.params[name] = p;
    return p;
  }
}

/** A recorded scheduled source (oscillator or buffer source). */
export class FakeSource extends FakeNode {
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  start(time = 0): void {
    if (this.startedAt !== null) throw new Error('started twice');
    this.startedAt = time;
  }
  stop(time = this.context.currentTime): void {
    if (this.startedAt === null) throw new Error('stopped before starting');
    this.stoppedAt = Math.max(time, this.startedAt);
  }
}

class FakeOscillator extends FakeSource {
  type = 'sine';
  readonly frequency = this.param('frequency', 440);
  readonly detune = this.param('detune', 0);
}

class FakeBufferSource extends FakeSource {
  buffer: FakeBuffer | null = null;
  loop = false;
  readonly playbackRate = this.param('playbackRate', 1);
}

class FakeGain extends FakeNode {
  readonly gain = this.param('gain', 1);
}

class FakeFilter extends FakeNode {
  type = 'lowpass';
  readonly frequency = this.param('frequency', 350);
  readonly Q = this.param('Q', 1);
  readonly gain = this.param('gain', 0);
}

class FakePanner extends FakeNode {
  readonly pan = this.param('pan', 0);
}

class FakeCompressor extends FakeNode {
  readonly threshold = this.param('threshold', -24);
  readonly knee = this.param('knee', 30);
  readonly ratio = this.param('ratio', 12);
  readonly attack = this.param('attack', 0.003);
  readonly release = this.param('release', 0.25);
}

/** A recorded audio buffer. */
export class FakeBuffer {
  private readonly channels: Float32Array[];
  readonly length: number;
  readonly sampleRate: number;
  constructor(channels: number, length: number, sampleRate: number) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: channels }, () => new Float32Array(length));
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(channel: number): Float32Array {
    const data = this.channels[channel];
    if (!data) throw new RangeError(`no channel ${channel}`);
    return data;
  }
}

/** The fake context. Advance `currentTime` by hand. */
export class FakeAudioContext {
  readonly nodes: FakeNode[] = [];
  currentTime = 0;
  state: 'suspended' | 'running' | 'closed' = 'running';
  readonly destination: FakeNode;
  readonly sampleRate: number;
  constructor(sampleRate = 8_000) {
    this.sampleRate = sampleRate;
    this.destination = new FakeNode('destination', this);
  }
  createOscillator(): FakeOscillator {
    return new FakeOscillator('oscillator', this);
  }
  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource('buffer-source', this);
  }
  createGain(): FakeGain {
    return new FakeGain('gain', this);
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter('filter', this);
  }
  createStereoPanner(): FakePanner {
    return new FakePanner('panner', this);
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor('compressor', this);
  }
  createBuffer(channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(channels, length, sampleRate);
  }
  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.state = 'closed';
    return Promise.resolve();
  }
  /** The sources started so far. */
  sources(): FakeSource[] {
    return this.nodes.filter((n): n is FakeSource => n instanceof FakeSource);
  }
  /** Casts to the DOM type for code under test. */
  asContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}
