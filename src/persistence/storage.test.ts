import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZONES } from '../config/zones.ts';
import { createInitialState } from '../sim/state.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import type { ZoneSpec } from '../world/tree-store.ts';
import { createSaveRecord, type Migration } from './save.ts';
import {
  AUTOSAVE_DEBOUNCE_MS,
  AUTOSAVE_INTERVAL_S,
  createAutosaver,
  createSaveStorage,
  saveKey,
  TREE_BLOB_KEY,
  type BlobStore,
  type KeyValueStore,
  type SaveStatus,
} from './storage.ts';

const SMALL_ZONES: readonly ZoneSpec[] = ZONES.map((z, i) => ({
  trees: i === 0 ? 1 : 4 + i,
  olivesPerTree: z.olivesPerTree,
}));

function memoryStores(): {
  kv: KeyValueStore;
  blobs: BlobStore;
  kvMap: Map<string, string>;
  blobMap: Map<string, Uint8Array>;
} {
  const kvMap = new Map<string, string>();
  const blobMap = new Map<string, Uint8Array>();
  const kv: KeyValueStore = {
    getItem: (key) => kvMap.get(key) ?? null,
    setItem: (key, value) => void kvMap.set(key, value),
    removeItem: (key) => void kvMap.delete(key),
    keys: () => [...kvMap.keys()],
  };
  const blobs: BlobStore = {
    get: (key) => Promise.resolve(blobMap.get(key) ?? null),
    set: (key, value) => {
      blobMap.set(key, value);
      return Promise.resolve();
    },
    delete: (key) => {
      blobMap.delete(key);
      return Promise.resolve();
    },
  };
  return { kv, blobs, kvMap, blobMap };
}

describe('persistence/storage', () => {
  it('writes, peeks, loads and deletes a save cleanly', async () => {
    const { kv, blobs } = memoryStores();
    const storage = createSaveStorage({ kv, blobs });
    expect(storage.peekSave({ zones: SMALL_ZONES })).toEqual({ status: 'empty' });
    expect(await storage.loadSave({ zones: SMALL_ZONES })).toEqual({ status: 'empty' });

    const store = createMemoryTreeStore(SMALL_ZONES);
    store.take(0, 123);
    const state = createInitialState({ seed: 42 });
    state.coins = 500;
    const record = createSaveRecord(state, store, { x: 10, y: 2, z: -5, yaw: 0.5, pitch: 0.1 }, 1_700_000_000_000);

    await storage.writeSave(record, store.exportRemaining());

    const peek = storage.peekSave({ zones: SMALL_ZONES });
    expect(peek.status).toBe('ok');
    if (peek.status === 'ok') expect(peek.record).toEqual(record);

    const loaded = await storage.loadSave({ zones: SMALL_ZONES });
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.record).toEqual(record);
      expect(Array.from(loaded.trees)).toEqual(Array.from(store.exportRemaining()));
    }

    await storage.deleteSave();
    expect(storage.peekSave({ zones: SMALL_ZONES })).toEqual({ status: 'empty' });
    expect(await storage.loadSave({ zones: SMALL_ZONES })).toEqual({ status: 'empty' });
  });

  it('reports corrupt saves with the raw JSON preserved for download', async () => {
    const { kv, blobs, kvMap, blobMap } = memoryStores();
    const storage = createSaveStorage({ kv, blobs });

    // Corrupt JSON in localStorage.
    kvMap.set(saveKey(1), '{"broken": true');
    const badJson = await storage.loadSave({ zones: SMALL_ZONES });
    expect(badJson.status).toBe('corrupt');
    if (badJson.status === 'corrupt') expect(badJson.raw).toBe('{"broken": true');

    // Valid JSON but missing tree blob in IndexedDB.
    const store = createMemoryTreeStore(SMALL_ZONES);
    const record = createSaveRecord(createInitialState(), store, null, 1_700_000_000_000);
    await storage.writeSave(record, store.exportRemaining());
    blobMap.delete(TREE_BLOB_KEY);
    const missingBlob = await storage.loadSave({ zones: SMALL_ZONES });
    expect(missingBlob.status).toBe('corrupt');
    if (missingBlob.status === 'corrupt') expect(missingBlob.raw).toBe(JSON.stringify(record));
  });

  it('discovers and migrates an older versioned key', async () => {
    const { kv, blobs } = memoryStores();
    const storage = createSaveStorage({ kv, blobs });
    const store = createMemoryTreeStore(SMALL_ZONES);
    const record = createSaveRecord(createInitialState(), store, null, 1_700_000_000_000);
    await storage.writeSave(record, store.exportRemaining());

    const migrations: Record<number, Migration> = {
      1: (old) => ({ ...old, state: { ...(old.state as Record<string, unknown>), coins: 777 } }),
    };
    const loaded = await storage.loadSave({ zones: SMALL_ZONES, migrations, targetVersion: 2 });
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.record.version).toBe(2);
      expect(loaded.record.state.coins).toBe(777);
    }
  });

  it('persists standalone settings and tolerates corrupt settings JSON', () => {
    const { kv, blobs, kvMap } = memoryStores();
    const storage = createSaveStorage({ kv, blobs });
    expect(storage.loadSettings()).toBeNull();

    const state = createInitialState({ settings: { fov: 92, invertY: true, quality: 'low' } });
    storage.saveSettings(state.settings);
    expect(storage.loadSettings()).toEqual(state.settings);

    kvMap.set('bot.settings.v1', '{bad');
    expect(storage.loadSettings()).toBeNull();
  });
});

describe('createAutosaver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid scheduled saves with debounce and saves on the 15 s interval when active', async () => {
    const statuses: SaveStatus[] = [];
    const save = vi.fn(() => Promise.resolve());
    const autosaver = createAutosaver({ save, onStatus: (s) => statuses.push(s) });

    // Burst of 5 purchases → 1 write after debounce.
    for (let i = 0; i < 5; i++) autosaver.schedule();
    expect(save).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DEBOUNCE_MS);
    expect(save).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['saving', 'saved']);

    // Inactive ticks do not trigger autosave.
    autosaver.tick(AUTOSAVE_INTERVAL_S * 2, false);
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(1);

    // Active tick reaching interval triggers autosave.
    autosaver.tick(AUTOSAVE_INTERVAL_S, true);
    await Promise.resolve();
    expect(save).toHaveBeenCalledTimes(2);

    autosaver.dispose();
  });

  it('serialises overlapping flushes and reports errors', async () => {
    let releaseFirst: (() => void) | null = null;
    let calls = 0;
    const save = vi.fn(() => {
      calls++;
      if (calls === 1) {
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return Promise.reject(new Error('disk full'));
    });
    const statuses: SaveStatus[] = [];
    const autosaver = createAutosaver({ save, onStatus: (s) => statuses.push(s) });

    const first = autosaver.flush();
    const second = autosaver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    releaseFirst!();
    const ok = await Promise.all([first, second]);
    expect(save).toHaveBeenCalledTimes(2);
    expect(ok[0]).toBe(false);
    expect(statuses).toEqual(['saving', 'saved', 'saving', 'error']);
    autosaver.dispose();
  });
});
