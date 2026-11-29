/**
 * Builds the grove layout at startup (docs/ARCHITECTURE.md § 5.1): in `world/layout.worker.ts` when workers are
 * available, so the page stays responsive behind the loading screen, or on the main thread as a fallback.
 */
import { buildLayout, type GroveLayout, type LayoutOptions } from './world/layout.ts';
import type { LayoutWorkerReply } from './world/layout.worker.ts';

/** A built layout and how it was built. */
export interface LoadedLayout {
  readonly layout: GroveLayout;
  /** Time spent building, in milliseconds (inside the worker when one was used). */
  readonly buildMs: number;
  /** Wall-clock time from the request to the result, transfer included. */
  readonly totalMs: number;
  readonly inWorker: boolean;
}

/** Builds the layout, in a worker when possible. */
export async function loadLayout(options: LayoutOptions): Promise<LoadedLayout> {
  const start = performance.now();
  try {
    const worker = new Worker(new URL('./world/layout.worker.ts', import.meta.url), { type: 'module' });
    const reply = await new Promise<LayoutWorkerReply>((resolve, reject) => {
      worker.onmessage = (event: MessageEvent<LayoutWorkerReply>) => resolve(event.data);
      worker.onerror = (event) => reject(new Error(event.message || 'layout worker failed'));
      worker.postMessage(options);
    }).finally(() => worker.terminate());
    if (!reply.ok) throw new Error(reply.error);
    return { layout: reply.layout, buildMs: reply.buildMs, totalMs: performance.now() - start, inWorker: true };
  } catch (error) {
    console.warn('Layout worker unavailable, building on the main thread:', error);
    const t0 = performance.now();
    const layout = buildLayout(options);
    const now = performance.now();
    return { layout, buildMs: now - t0, totalMs: now - start, inWorker: false };
  }
}
