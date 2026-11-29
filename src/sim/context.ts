/** The bundle every simulation command works on: state, tree store and event bus. */
import type { TreeStore } from '../world/tree-store.ts';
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
}

/** Creates a context for `store`, with a new game state and event bus unless given. */
export function createSimContext(
  store: TreeStore,
  state: GameState = createInitialState(),
  events: SimEventBus = createSimEventBus(),
): SimContext {
  return { state, store, events };
}
