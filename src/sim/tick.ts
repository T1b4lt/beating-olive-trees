/** One fixed simulation step, in the order of docs/ARCHITECTURE.md § 3. */
import type { SimContext } from './context.ts';
import { harvestStep } from './harvest.ts';
import { inventoryStep } from './inventory.ts';
import { progressionStep } from './progression.ts';
import { workersStep } from './workers.ts';

/** What the player is doing during a step. */
export interface TickInput {
  /** Tree ids hit by the equipped tool this step (empty when the tool is not in use). */
  readonly targets: readonly number[];
  /** Zone the player stands in, or `null` outside every zone (the base). Used by the pipeline auto-deposit. */
  readonly playerZone: number | null;
}

/** Advances the simulation by `dtS` seconds. Does nothing once the game is completed (the world goes quiet). */
export function simTick(ctx: SimContext, input: TickInput, dtS: number): void {
  if (ctx.state.completedAt !== null) return;
  ctx.state.timePlayedS += dtS;
  // A step without targets means the tool is not in use: drop any leftover fraction so it is not paid out later.
  if (input.targets.length > 0) harvestStep(ctx, input.targets, dtS);
  else ctx.state.accumulators.active = 0;
  workersStep(ctx, dtS);
  inventoryStep(ctx, dtS, input.playerZone);
  progressionStep(ctx);
}
