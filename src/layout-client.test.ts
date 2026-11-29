import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildLayout, type GroveLayout, type LayoutOptions } from './world/layout.ts';
import type { LayoutWorkerReply } from './world/layout.worker.ts';
import { LayoutBuildError, loadLayout, type LayoutWorkerHandle, type LayoutWorkerListener } from './layout-client.ts';

const OPTIONS: LayoutOptions = {
  seed: 5,
  zones: [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
  ],
};
const LAYOUT: GroveLayout = buildLayout(OPTIONS);

/** A fake worker that answers with `answer` once asked. */
function fakeWorker(answer: (listener: LayoutWorkerListener) => void): LayoutWorkerHandle & { terminated: boolean } {
  const handle = {
    terminated: false,
    request: (_options: LayoutOptions, listener: LayoutWorkerListener) => answer(listener),
    terminate: () => {
      handle.terminated = true;
    },
  };
  return handle;
}

describe('loadLayout', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the layout built in the worker', async () => {
    const worker = fakeWorker((l) => l.reply({ ok: true, layout: LAYOUT, buildMs: 12 }));
    const buildOnMainThread = vi.fn(buildLayout);
    const loaded = await loadLayout(OPTIONS, { createWorker: () => worker, buildOnMainThread });
    expect(loaded.inWorker).toBe(true);
    expect(loaded.layout).toBe(LAYOUT);
    expect(loaded.buildMs).toBe(12);
    expect(buildOnMainThread).not.toHaveBeenCalled();
    expect(worker.terminated).toBe(true);
  });

  it('passes a failed build in a working worker to the caller, without a main-thread retry', async () => {
    const reply: LayoutWorkerReply = { ok: false, error: 'zones overlap' };
    const worker = fakeWorker((l) => l.reply(reply));
    const buildOnMainThread = vi.fn(buildLayout);
    const loading = loadLayout(OPTIONS, { createWorker: () => worker, buildOnMainThread });
    await expect(loading).rejects.toBeInstanceOf(LayoutBuildError);
    await expect(loading).rejects.toThrow('zones overlap');
    expect(buildOnMainThread).not.toHaveBeenCalled();
    expect(worker.terminated).toBe(true);
  });

  it('builds on the main thread when the worker cannot be created', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const loaded = await loadLayout(OPTIONS, {
      createWorker: () => {
        throw new Error('Worker is not defined');
      },
    });
    expect(loaded.inWorker).toBe(false);
    expect(loaded.layout.treeCount).toBe(LAYOUT.treeCount);
  });

  it('builds on the main thread when the worker fails to load', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const worker = fakeWorker((l) => l.fail('404 layout.worker.js'));
    const buildOnMainThread = vi.fn(buildLayout);
    const loaded = await loadLayout(OPTIONS, { createWorker: () => worker, buildOnMainThread });
    expect(loaded.inWorker).toBe(false);
    expect(buildOnMainThread).toHaveBeenCalledOnce();
    expect(worker.terminated).toBe(true);
  });
});
