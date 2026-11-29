/**
 * Keeps the canopy progress map (`canopy-map.ts`) in step with the tree store, within a frame budget.
 *
 * Dirty chunks are grouped by **block** (a square of `CANOPY_BLOCK_TEXELS` texels). A queued block is one unit of
 * work: its dirty chunks are refreshed one by one, or, when that would scan more trees, the bounding rectangle of
 * their texels is recomputed in one pass. A block that is dirtied again while queued keeps its place, so the backlog
 * can never hold more work than one full rebuild of the map, however many chunks the workers empty per frame
 * (the old fixed cap of 256 chunks four times a second fell minutes behind a fast Zone 6 sweep).
 *
 * `step()` runs blocks in queue order until the time budget is spent (at least one per call, so it always makes
 * progress); `flush()` runs them all. Pure TypeScript (no three.js); the clock is injected for tests.
 */
import type { GroveLayout } from '../world/layout.ts';
import type { CanopyMap, TexelRect } from './canopy-map.ts';
import { merge } from './canopy-map.ts';

/** Side of a refresh block, in texels (64 × 9 m = 576 m, about 9 × 9 chunks). */
export const CANOPY_BLOCK_TEXELS = 64;

/** The part of the canopy map the refresher drives. */
export type RefreshableCanopy = Pick<CanopyMap, 'size' | 'chunkRect' | 'refreshRect'>;

/** One unit of work: a block's dirty chunks, either one by one or as one rectangle. */
export interface BlockPlan {
  /** Rectangles to recompute, in order. */
  readonly rects: readonly TexelRect[];
  /** Trees scanned (plus texels written) by the plan, the cost estimate. */
  readonly cost: number;
}

/** The refresher. */
export interface CanopyRefresher {
  /** Queues chunks whose trees changed (duplicates are fine). */
  readonly markChunks: (chunks: Iterable<number>) => void;
  /** Refreshes queued blocks until `budgetMs` has passed (at least one). Returns how many blocks it refreshed. */
  readonly step: (budgetMs: number) => number;
  /** Refreshes every queued block now. Returns how many it refreshed. */
  readonly flush: () => number;
  /** Blocks waiting for a refresh. */
  readonly pendingBlocks: () => number;
}

/** Options for {@link createCanopyRefresher}. */
export interface CanopyRefresherOptions {
  readonly canopy: RefreshableCanopy;
  /** The layout's chunk grid, for the cost estimate. */
  readonly layout: Pick<GroveLayout, 'chunkOffsets' | 'chunkGrid' | 'chunkSize' | 'chunkOrigin'>;
  /** Canopy map texel size and origin, to find the chunks a rectangle scans. */
  readonly texel: number;
  readonly origin: number;
  readonly blockTexels?: number;
  /** Milliseconds clock (defaults to `performance.now`). */
  readonly now?: () => number;
}

/**
 * Trees a recompute of `rect` scans (every tree of every chunk cell within one texel of it) plus its texel count.
 * Mirrors the loops of `canopy-map.ts`, so the estimate tracks the real work.
 */
export function rectCost(rect: TexelRect, options: Omit<CanopyRefresherOptions, 'canopy' | 'now'>): number {
  const { layout, texel, origin } = options;
  const { chunkOffsets, chunkGrid, chunkSize, chunkOrigin } = layout;
  const cell = (v: number): number => Math.min(chunkGrid - 1, Math.max(0, Math.floor((v - chunkOrigin) / chunkSize)));
  const cx0 = cell(origin + (rect.i0 - 0.5) * texel);
  const cx1 = cell(origin + (rect.i1 + 1.5) * texel);
  const cz0 = cell(origin + (rect.j0 - 0.5) * texel);
  const cz1 = cell(origin + (rect.j1 + 1.5) * texel);
  let trees = 0;
  for (let cz = cz0; cz <= cz1; cz++) {
    const row = cz * chunkGrid;
    trees += (chunkOffsets[row + cx1 + 1] ?? 0) - (chunkOffsets[row + cx0] ?? 0);
  }
  return trees + (rect.i1 - rect.i0 + 1) * (rect.j1 - rect.j0 + 1);
}

/** The cheaper way to refresh a block's dirty chunk rectangles: one by one, or their bounding rectangle at once. */
export function planBlock(
  chunkRects: readonly TexelRect[],
  options: Omit<CanopyRefresherOptions, 'canopy' | 'now'>,
): BlockPlan {
  if (chunkRects.length === 0) return { rects: [], cost: 0 };
  const separate = chunkRects.reduce((sum, rect) => sum + rectCost(rect, options), 0);
  if (chunkRects.length === 1) return { rects: chunkRects, cost: separate };
  const union = merge(chunkRects);
  const together = rectCost(union, options);
  return together < separate ? { rects: [union], cost: together } : { rects: chunkRects, cost: separate };
}

/** Creates a refresher for one canopy map. */
export function createCanopyRefresher(options: CanopyRefresherOptions): CanopyRefresher {
  const { canopy } = options;
  const blockTexels = options.blockTexels ?? CANOPY_BLOCK_TEXELS;
  const now = options.now ?? (() => performance.now());
  const blocksPerSide = Math.ceil(canopy.size / blockTexels);
  /** Dirty chunks per block, for blocks in the queue. */
  const pending = new Map<number, Set<number>>();
  /** Blocks in queue order (a block appears once: `pending` says whether it is queued). */
  let queue: number[] = [];
  let head = 0;

  const blockOf = (rect: TexelRect): number => {
    const bi = Math.floor((rect.i0 + rect.i1) / 2 / blockTexels);
    const bj = Math.floor((rect.j0 + rect.j1) / 2 / blockTexels);
    return bj * blocksPerSide + bi;
  };

  const runBlock = (block: number): void => {
    const chunks = pending.get(block);
    pending.delete(block);
    if (!chunks) return;
    const plan = planBlock(
      [...chunks].map((chunk) => canopy.chunkRect(chunk)),
      options,
    );
    for (const rect of plan.rects) canopy.refreshRect(rect);
  };

  /** The next queued block, or `undefined` when the queue is empty. */
  const takeNext = (): number | undefined => {
    if (head >= queue.length) {
      queue = [];
      head = 0;
      return undefined;
    }
    const block = queue[head++];
    // Compact the consumed prefix now and then, so the array does not grow without bound.
    if (head > 1024 && head * 2 > queue.length) {
      queue = queue.slice(head);
      head = 0;
    }
    return block;
  };

  return {
    markChunks: (chunks) => {
      for (const chunk of chunks) {
        const block = blockOf(canopy.chunkRect(chunk));
        let set = pending.get(block);
        if (!set) {
          set = new Set();
          pending.set(block, set);
          queue.push(block);
        }
        set.add(chunk);
      }
    },
    step: (budgetMs) => {
      const start = now();
      let done = 0;
      for (let block = takeNext(); block !== undefined; block = takeNext()) {
        runBlock(block);
        done++;
        if (now() - start >= budgetMs) break;
      }
      return done;
    },
    flush: () => {
      let done = 0;
      for (let block = takeNext(); block !== undefined; block = takeNext()) {
        runBlock(block);
        done++;
      }
      return done;
    },
    pendingBlocks: () => pending.size,
  };
}
