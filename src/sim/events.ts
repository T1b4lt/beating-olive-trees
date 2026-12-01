/** Events sent by the simulation. Render, UI and audio listen to them; the simulation never calls those layers. */
import type { EventBus } from '../core/events.ts';
import { createEventBus } from '../core/events.ts';

/** Olives taken from one tree in a harvest step. */
export interface TreeHarvest {
  /** Tree id in the `TreeStore`. */
  readonly treeId: number;
  /** Whole olives taken. */
  readonly amount: number;
}

/** Event name → payload for every simulation event. */
export type SimEvents = {
  /** The player harvested olives into the carried load. */
  harvested: { readonly amount: number; readonly trees: readonly TreeHarvest[] };
  /** Workers delivered olives straight to storage. `frontier` is the new worker frontier tree id. */
  workersHarvested: { readonly amount: number; readonly frontier: number };
  /** The carried load moved to storage (`auto` for the pipeline or the pocket sack). */
  deposited: { readonly amount: number; readonly auto: boolean };
  /** Storage was sold (`auto` for the weighbridge contract). */
  sold: { readonly amount: number; readonly coins: number; readonly auto: boolean };
  /** An item was bought. */
  purchase: { readonly itemId: string; readonly price: number };
  /** One worker unit was sold back for `refund` coins; `owned` units of that type are left. */
  workerSold: {
    readonly itemId: string;
    readonly workerIndex: number;
    readonly refund: number;
    readonly owned: number;
  };
  /** The equipped tool changed. */
  equipped: { readonly toolIndex: number };
  /** Every tree in a zone is empty. */
  zoneCompleted: { readonly zone: number };
  /** A milestone from `config/milestones.ts` was reached. */
  milestone: { readonly id: string };
  /** The last olive was delivered: remaining = 0 and carried = 0. */
  gameCompleted: { readonly timeS: number };
  /** The player picked the last olive left on Grandpa's Tree: the final action of the game. */
  lastOlivePicked: { readonly timeS: number };
};

/** The simulation's event bus. */
export type SimEventBus = EventBus<SimEvents>;

/** Creates an empty simulation event bus. */
export function createSimEventBus(): SimEventBus {
  return createEventBus<SimEvents>();
}
