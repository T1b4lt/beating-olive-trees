/** The bundle every simulation command works on: state, tree store and event bus. */
import type { TreeStore, WorkSites } from '../world/tree-store.ts';
import type { SimEventBus } from './events.ts';
import { createSimEventBus } from './events.ts';
import type { GameState } from './state.ts';
import { createInitialState } from './state.ts';

/** State, trees and events of one running game. */
export interface SimContext {
  /** The serialisable game state (mutated by commands). */
  readonly state: GameState;
  /** Remaining olives per tree. */
  readonly store: TreeStore;
  /** Where commands report what happened. */
  readonly events: SimEventBus;
  /**
   * Where the worker crews find their trees (the game's per-tree grove). Without it, as in the zone-level balance
   * simulator, workers simply sweep the frontier outward from the base (`sim/workers.ts`).
   */
  readonly sites?: WorkSites;
}

/** Creates a context for `store`, with a new game state and event bus unless given, and optional work sites. */
export function createSimContext(
  store: TreeStore,
  state: GameState = createInitialState(),
  events: SimEventBus = createSimEventBus(),
  sites?: WorkSites,
): SimContext {
  return sites ? { state, store, events, sites } : { state, store, events };
}
