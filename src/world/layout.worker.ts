/**
 * Builds the grove layout off the main thread (docs/ARCHITECTURE.md § 5.1). The page posts the
 * {@link LayoutOptions}; the worker answers with the {@link GroveLayout}, transferring its typed arrays (no copy).
 *
 * Only worker globals are used here (`self.onmessage`, `self.postMessage`). Import it only as a type: loading the
 * module installs the message handler.
 */
import { buildLayout, layoutTransferables, type GroveLayout, type LayoutOptions } from './layout.ts';

/** What the worker sends back. */
export type LayoutWorkerReply =
  | { readonly ok: true; readonly layout: GroveLayout; readonly buildMs: number }
  | { readonly ok: false; readonly error: string };

/** The worker scope, typed without the DOM `Window` (whose `postMessage` has another signature). */
interface WorkerScope {
  onmessage: ((event: { readonly data: LayoutOptions }) => void) | null;
  postMessage: (message: LayoutWorkerReply, transfer?: ArrayBuffer[]) => void;
}

const scope = self as unknown as WorkerScope;

scope.onmessage = (event) => {
  try {
    const start = performance.now();
    const layout = buildLayout(event.data);
    scope.postMessage({ ok: true, layout, buildMs: performance.now() - start }, layoutTransferables(layout));
  } catch (error) {
    scope.postMessage({ ok: false, error: error instanceof Error ? error.message : String(error) });
  }
};
