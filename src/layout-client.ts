/**
 * Builds the grove layout at startup (docs/ARCHITECTURE.md § 5.1): in `world/layout.worker.ts` when workers are
 * available, so the page stays responsive behind the loading screen, or on the main thread as a fallback.
 *
 * The fallback is only for a worker that cannot be created or loaded. A worker that runs and reports a failed build
 * (`ok: false`) rejects the promise with that error: building the same layout again on the main thread would freeze
 * the page and fail the same way.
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

/** What a layout worker reports back to {@link LayoutWorkerHandle.request}. */
export interface LayoutWorkerListener {
  /** The worker answered (a built layout or a failed build). */
  readonly reply: (reply: LayoutWorkerReply) => void;
  /** The worker could not be loaded, or died without answering. */
  readonly fail: (reason: string) => void;
}

/** A started layout worker, as the client sees it (so tests can inject a fake one). */
export interface LayoutWorkerHandle {
  /** Sends the options; the listener hears back exactly once. */
  readonly request: (options: LayoutOptions, listener: LayoutWorkerListener) => void;
  readonly terminate: () => void;
}

/** Dependencies of {@link loadLayout}; the defaults are the real worker and builder. */
export interface LayoutClientDeps {
  /** Creates the layout worker. May throw when workers are not available. */
  readonly createWorker?: () => LayoutWorkerHandle;
  /** Builds the layout on the main thread (the fallback). */
  readonly buildOnMainThread?: (options: LayoutOptions) => GroveLayout;
}

/** The error of a layout build that failed inside a working worker. */
export class LayoutBuildError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LayoutBuildError';
  }
}

/** Creates the real module worker. Throws when workers are not available. */
function createModuleWorker(): LayoutWorkerHandle {
  const worker = new Worker(new URL('./world/layout.worker.ts', import.meta.url), { type: 'module' });
  return {
    request: (options, listener) => {
      worker.onmessage = (event: MessageEvent<LayoutWorkerReply>) => listener.reply(event.data);
      worker.onerror = (event) => listener.fail(event.message || 'layout worker failed to load');
      worker.postMessage(options);
    },
    terminate: () => worker.terminate(),
  };
}

/**
 * What came back from the worker: its reply, or `null` when it could not be created or loaded (or died before
 * answering), which means the main thread should build instead.
 */
async function askWorker(
  createWorker: () => LayoutWorkerHandle,
  options: LayoutOptions,
): Promise<LayoutWorkerReply | null> {
  let worker: LayoutWorkerHandle;
  try {
    worker = createWorker();
  } catch (error) {
    console.warn('Layout worker unavailable, building on the main thread:', error);
    return null;
  }
  try {
    return await new Promise<LayoutWorkerReply | null>((resolve) => {
      worker.request(options, {
        reply: resolve,
        fail: (reason) => {
          console.warn('Layout worker failed to load, building on the main thread:', reason);
          resolve(null);
        },
      });
    });
  } finally {
    worker.terminate();
  }
}

/**
 * Builds the layout, in a worker when possible. Rejects with a {@link LayoutBuildError} when the worker reports a
 * failed build.
 */
export async function loadLayout(options: LayoutOptions, deps: LayoutClientDeps = {}): Promise<LoadedLayout> {
  const { createWorker = createModuleWorker, buildOnMainThread = buildLayout } = deps;
  const start = performance.now();
  const reply = await askWorker(createWorker, options);
  if (reply) {
    if (!reply.ok) throw new LayoutBuildError(reply.error);
    return { layout: reply.layout, buildMs: reply.buildMs, totalMs: performance.now() - start, inWorker: true };
  }
  const t0 = performance.now();
  const layout = buildOnMainThread(options);
  const now = performance.now();
  return { layout, buildMs: now - t0, totalMs: now - start, inWorker: false };
}
