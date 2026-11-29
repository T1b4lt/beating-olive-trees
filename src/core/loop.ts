/**
 * Fixed-timestep simulation clock (see docs/ARCHITECTURE.md § 3).
 *
 * Rendering runs at display rate, but the simulation always advances in equal steps (20 Hz by default), which keeps
 * it deterministic and testable. Frame time is accumulated and consumed in whole steps; the leftover fraction is
 * exposed as `alpha` for interpolation.
 */

/** Tolerance for floating-point drift when comparing accumulated time with the step length. */
const STEP_EPSILON_S = 1e-9;

/** Options for {@link FixedStepClock}. */
export interface FixedStepClockOptions {
  /** Simulation steps per second. */
  hz: number;
  /** Longest real frame (seconds) taken into account, so a hitch or a breakpoint does not cause a burst of steps. */
  maxFrameS?: number;
  /** Upper bound of steps per `advance()` call; extra accumulated time is dropped ("spiral of death" guard). */
  maxStepsPerAdvance?: number;
}

/** Accumulates frame time and runs a callback once per fixed step. */
export class FixedStepClock {
  /** Length of one simulation step in seconds. */
  readonly stepS: number;
  /** Debug time scale (×1 … ×100) applied to frame time before it is accumulated. 0 pauses the simulation. */
  timeScale = 1;
  private readonly maxFrameS: number;
  private readonly maxStepsPerAdvance: number;
  private accumulatorS = 0;

  /** Creates a clock that runs `options.hz` steps per simulated second. */
  constructor(options: FixedStepClockOptions) {
    if (!(options.hz > 0)) throw new RangeError('FixedStepClock: hz must be positive');
    this.stepS = 1 / options.hz;
    this.maxFrameS = options.maxFrameS ?? 0.25;
    this.maxStepsPerAdvance = options.maxStepsPerAdvance ?? 2_000;
  }

  /**
   * Adds a real frame of `frameS` seconds (scaled by `timeScale`) and calls `step(stepS)` for every whole step that
   * is now due. Returns the number of steps run.
   */
  advance(frameS: number, step: (dtS: number) => void): number {
    if (!(frameS > 0) || !(this.timeScale > 0)) return 0;
    this.accumulatorS += Math.min(frameS, this.maxFrameS) * this.timeScale;
    let steps = 0;
    while (this.accumulatorS + STEP_EPSILON_S >= this.stepS && steps < this.maxStepsPerAdvance) {
      step(this.stepS);
      this.accumulatorS -= this.stepS;
      steps++;
    }
    if (steps === this.maxStepsPerAdvance) this.accumulatorS = Math.min(this.accumulatorS, this.stepS);
    return steps;
  }

  /** Fraction of the next step already accumulated, in [0, 1). Used to interpolate rendering between steps. */
  get alpha(): number {
    return Math.min(Math.max(this.accumulatorS / this.stepS, 0), 1);
  }

  /** Drops any accumulated time (for example after unpausing). */
  reset(): void {
    this.accumulatorS = 0;
  }
}

/**
 * Turns `requestAnimationFrame` timestamps into clamped frame deltas in seconds. The first tick (and the first one
 * after {@link FrameTimer.reset}) returns 0, and long gaps (a hidden tab, a breakpoint) are clamped to `maxFrameS`
 * so per-frame movement never jumps.
 */
export class FrameTimer {
  private lastMs: number | null = null;
  private readonly maxFrameS: number;

  /** Creates a timer whose deltas never exceed `maxFrameS` seconds. */
  constructor(maxFrameS = 0.1) {
    this.maxFrameS = maxFrameS;
  }

  /** Returns the seconds since the previous tick (clamped), and remembers `nowMs`. */
  tick(nowMs: number): number {
    const last = this.lastMs;
    this.lastMs = nowMs;
    if (last === null) return 0;
    const dtS = (nowMs - last) / 1000;
    if (!(dtS > 0)) return 0;
    return Math.min(dtS, this.maxFrameS);
  }

  /** Forgets the previous timestamp, so the next tick returns 0. */
  reset(): void {
    this.lastMs = null;
  }
}
