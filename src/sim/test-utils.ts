/** Shared helpers for the simulation tests. Not part of the public `sim` API. */
import type { TreeStore, ZoneSpec } from '../world/tree-store.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import type { SimContext } from './context.ts';
import { createSimContext } from './context.ts';
import type { SimEvents } from './events.ts';

/** A small grove with the real zone count: few trees per zone so tests stay fast and readable. */
export const SMALL_ZONES: readonly ZoneSpec[] = [
  { trees: 1, olivesPerTree: 500 },
  { trees: 3, olivesPerTree: 100 },
  { trees: 3, olivesPerTree: 1_000 },
  { trees: 3, olivesPerTree: 1_000 },
  { trees: 3, olivesPerTree: 1_000 },
  { trees: 3, olivesPerTree: 1_000 },
  { trees: 3, olivesPerTree: 1_000 },
];

/** Creates a context on a small per-tree grove (or the given store). */
export function createTestContext(store: TreeStore = createMemoryTreeStore(SMALL_ZONES)): SimContext {
  return createSimContext(store);
}

/** Records every event of the given types sent on the context's bus. */
export function recordEvents<K extends keyof SimEvents>(
  ctx: SimContext,
  ...types: K[]
): { type: K; payload: SimEvents[K] }[] {
  const log: { type: K; payload: SimEvents[K] }[] = [];
  for (const type of types) ctx.events.on(type, (payload) => log.push({ type, payload }));
  return log;
}
