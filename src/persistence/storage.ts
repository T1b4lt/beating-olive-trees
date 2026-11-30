/**
 * Persistence adapters (`localStorage` + IndexedDB) and the debounced autosave scheduler (docs/ARCHITECTURE.md § 7).
 *
 * State JSON lives in `localStorage` under `bot.save.v{n}` (and standalone settings under `bot.settings.v1`). The
 * gzip-compressed per-tree `remaining` array lives in IndexedDB. Both adapters are injectable so every path is
 * unit-tested in Node.
 */
import { SAVE_VERSION } from '../config/constants.ts';
import { sanitizeSettings, type Settings } from '../config/settings.ts';
import { ZONES } from '../config/zones.ts';
import type { ZoneSpec } from '../world/tree-store.ts';
import {
  compressTrees,
  decompressTrees,
  parseSaveJson,
  validateTreeData,
  type ParseSaveOptions,
  type SaveRecord,
} from './save.ts';

/** Prefix for versioned state records in `localStorage`. */
export const SAVE_KEY_PREFIX = 'bot.save.v';

/** Standalone settings key in `localStorage` (persists across New Game and on the title screen). */
export const SETTINGS_KEY = 'bot.settings.v1';

/** IndexedDB database and store for the compressed tree blobs. */
export const IDB_NAME = 'beating-olive-trees';
export const IDB_STORE = 'blobs';

/**
 * Legacy single tree-blob key. Saves now write each tree blob under a fresh generation key (`trees.<id>`) that the
 * JSON record references, so a half-finished write can never pair new trees with an old record. Records without a
 * reference fall back to this key.
 */
export const TREE_BLOB_KEY = 'trees';

/** Prefix shared by every tree-blob key (legacy and generation keys). */
const TREE_BLOB_PREFIX = 'trees';

/** Field added to the stored JSON record that names its tree blob in IndexedDB. */
export const TREE_BLOB_REF_FIELD = 'treesKey';

/** Periodic autosave interval, in seconds (docs/GAME_DESIGN.md § 11). */
export const AUTOSAVE_INTERVAL_S = 15;

/** Debounce window for bursty triggers like rapid purchases, in milliseconds. */
export const AUTOSAVE_DEBOUNCE_MS = 500;

/** Key for a given save schema version. */
export function saveKey(version = SAVE_VERSION): string {
  return `${SAVE_KEY_PREFIX}${version}`;
}

/** Minimal synchronous key-value interface (`window.localStorage` satisfies it). */
export interface KeyValueStore {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
  readonly removeItem: (key: string) => void;
  readonly keys?: () => readonly string[];
}

/** Minimal async binary blob store (backed by IndexedDB in the browser). */
export interface BlobStore {
  readonly get: (key: string) => Promise<Uint8Array | null>;
  readonly set: (key: string, value: Uint8Array) => Promise<void>;
  readonly delete: (key: string) => Promise<void>;
  /** Lists every stored key (used to clean up orphaned tree blobs). */
  readonly keys?: () => Promise<readonly string[]>;
}

/** Synchronous inspection of the stored JSON record (for the title screen before loading the tree blob). */
export type PeekSaveResult =
  | { readonly status: 'empty' }
  | { readonly status: 'ok'; readonly record: SaveRecord }
  | { readonly status: 'corrupt'; readonly error: string; readonly raw: string };

/** Full save load result (JSON record + decompressed & verified tree array). */
export type LoadSaveResult =
  | { readonly status: 'empty' }
  | { readonly status: 'ok'; readonly record: SaveRecord; readonly trees: Uint32Array }
  | { readonly status: 'corrupt'; readonly error: string; readonly raw: string };

/** High-level save and settings persistence API. */
export interface SaveStorage {
  readonly peekSave: (options?: ParseSaveOptions) => PeekSaveResult;
  readonly loadSave: (options?: ParseSaveOptions) => Promise<LoadSaveResult>;
  readonly writeSave: (record: SaveRecord, trees: Uint32Array) => Promise<void>;
  readonly deleteSave: () => Promise<void>;
  readonly loadSettings: () => Settings | null;
  readonly saveSettings: (settings: Settings) => void;
}

/** Wraps `window.localStorage` into a {@link KeyValueStore}. */
export function browserKeyValueStore(storage: Storage = window.localStorage): KeyValueStore {
  return {
    getItem: (key) => {
      try {
        return storage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      storage.setItem(key, value);
    },
    removeItem: (key) => {
      try {
        storage.removeItem(key);
      } catch {
        // Ignore storage errors on cleanup.
      }
    },
    keys: () => {
      try {
        const out: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k !== null) out.push(k);
        }
        return out;
      } catch {
        return [];
      }
    },
  };
}

/** Opens the IndexedDB database lazily and caches the promise. */
export function browserBlobStore(dbName = IDB_NAME, storeName = IDB_STORE): BlobStore {
  let dbPromise: Promise<IDBDatabase> | null = null;
  const openDb = (): Promise<IDBDatabase> => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available in this browser.'));
        return;
      }
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('Could not open IndexedDB.'));
      };
    });
    return dbPromise;
  };

  /**
   * Runs one request in its own transaction. It resolves only when the transaction completes (is committed), not when
   * the request succeeds, so callers can rely on the data being durable before writing anything that depends on it.
   */
  const run = async <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await openDb();
    return new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error('IndexedDB transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction was aborted.'));
    });
  };

  return {
    get: async (key) => {
      const result: unknown = await run('readonly', (store) => store.get(key));
      if (result instanceof Uint8Array) return result;
      if (result instanceof ArrayBuffer) return new Uint8Array(result);
      return null;
    },
    set: async (key, value) => {
      await run('readwrite', (store) => store.put(value, key));
    },
    delete: async (key) => {
      await run('readwrite', (store) => store.delete(key));
    },
    keys: async () => {
      const result = await run('readonly', (store) => store.getAllKeys());
      return result.filter((k): k is string => typeof k === 'string');
    },
  };
}

/** Reads the tree-blob reference from a raw stored record, falling back to the legacy key. */
function treeBlobKeyOf(raw: string): string {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null) {
      const ref = (parsed as Record<string, unknown>)[TREE_BLOB_REF_FIELD];
      if (typeof ref === 'string' && ref.startsWith(`${TREE_BLOB_PREFIX}.`)) return ref;
    }
  } catch {
    // The caller already reports unparsable JSON as corrupt.
  }
  return TREE_BLOB_KEY;
}

let generationCounter = 0;

/** A fresh, unique tree-blob key for one save write. */
function newTreeBlobKey(): string {
  generationCounter = (generationCounter + 1) % 1_000_000;
  const random = Math.floor(Math.random() * 0x100000000).toString(36);
  return `${TREE_BLOB_PREFIX}.${Date.now().toString(36)}.${generationCounter.toString(36)}.${random}`;
}

/** True for any key that holds a tree blob (legacy or generation key). */
function isTreeBlobKey(key: string): boolean {
  return key === TREE_BLOB_KEY || key.startsWith(`${TREE_BLOB_PREFIX}.`);
}

/** Finds the latest `bot.save.v<n>` key in `kv`, preferring the current version. */
function findRawSave(kv: KeyValueStore, targetVersion: number): { readonly key: string; readonly raw: string } | null {
  const currentKey = saveKey(targetVersion);
  const current = kv.getItem(currentKey);
  if (current !== null) return { key: currentKey, raw: current };

  const allKeys = kv.keys ? kv.keys() : [];
  let bestVersion = -1;
  let bestKey: string | null = null;
  for (const key of allKeys) {
    if (!key.startsWith(SAVE_KEY_PREFIX)) continue;
    const v = Number.parseInt(key.slice(SAVE_KEY_PREFIX.length), 10);
    if (Number.isInteger(v) && v > bestVersion) {
      bestVersion = v;
      bestKey = key;
    }
  }
  if (bestKey === null) return null;
  const raw = kv.getItem(bestKey);
  return raw !== null ? { key: bestKey, raw } : null;
}

/** Options for {@link createSaveStorage}. */
export interface SaveStorageOptions {
  readonly kv?: KeyValueStore;
  readonly blobs?: BlobStore;
}

/** Creates the {@link SaveStorage} backed by `localStorage` and IndexedDB (or injected test stores). */
export function createSaveStorage(options: SaveStorageOptions = {}): SaveStorage {
  const kv = options.kv ?? browserKeyValueStore();
  const blobs = options.blobs ?? browserBlobStore();

  const peekSave = (parseOptions: ParseSaveOptions = {}): PeekSaveResult => {
    const found = findRawSave(kv, parseOptions.targetVersion ?? SAVE_VERSION);
    if (!found) return { status: 'empty' };
    const parsed = parseSaveJson(found.raw, parseOptions);
    if (!parsed.ok) return { status: 'corrupt', error: parsed.error, raw: found.raw };
    return { status: 'ok', record: parsed.value };
  };

  const loadSave = async (parseOptions: ParseSaveOptions = {}): Promise<LoadSaveResult> => {
    const found = findRawSave(kv, parseOptions.targetVersion ?? SAVE_VERSION);
    if (!found) return { status: 'empty' };
    const parsed = parseSaveJson(found.raw, parseOptions);
    if (!parsed.ok) return { status: 'corrupt', error: parsed.error, raw: found.raw };

    const zones: readonly ZoneSpec[] = parseOptions.zones ?? ZONES;
    const expectedTrees = zones.reduce((sum, z) => sum + z.trees, 0);

    let compressed: Uint8Array | null;
    try {
      compressed = await blobs.get(treeBlobKeyOf(found.raw));
    } catch (error) {
      return {
        status: 'corrupt',
        error: `Could not read tree data: ${error instanceof Error ? error.message : String(error)}`,
        raw: found.raw,
      };
    }
    if (!compressed) {
      return { status: 'corrupt', error: 'Tree data is missing from IndexedDB.', raw: found.raw };
    }

    const decompressed = await decompressTrees(compressed, expectedTrees);
    if (!decompressed.ok) return { status: 'corrupt', error: decompressed.error, raw: found.raw };

    const validated = validateTreeData(decompressed.value, zones, parsed.value.zoneRemaining);
    if (!validated.ok) return { status: 'corrupt', error: validated.error, raw: found.raw };

    return { status: 'ok', record: parsed.value, trees: decompressed.value };
  };

  /** The tree-blob key the currently stored record references, if any record is stored. */
  const currentTreeBlobKey = (): string | null => {
    const found = findRawSave(kv, SAVE_VERSION);
    return found ? treeBlobKeyOf(found.raw) : null;
  };

  /**
   * Deletes every tree blob except `keep` (best effort: leftovers are harmless and retried on the next save). Stores
   * that cannot list their keys only clean up the `known` keys and the legacy key.
   */
  const deleteTreeBlobs = async (keep: string | null, known: readonly (string | null)[]): Promise<void> => {
    try {
      const listed = blobs.keys ? await blobs.keys() : [];
      const keys = new Set<string>([...listed, TREE_BLOB_KEY]);
      for (const key of known) if (key !== null) keys.add(key);
      for (const key of keys) {
        if (key !== keep && isTreeBlobKey(key)) await blobs.delete(key);
      }
    } catch {
      // Ignore IndexedDB cleanup errors (for example when the database was never created).
    }
  };

  /**
   * Writes a save as a two-phase commit. The tree blob goes to a fresh IndexedDB key first, then the JSON record that
   * references it is committed to `localStorage`, and only then are older blobs removed. If the page dies or a write
   * fails part-way, the previous record still points at its own, untouched blob, so the last good save stays loadable.
   */
  const writeSave = async (record: SaveRecord, trees: Uint32Array): Promise<void> => {
    const compressed = await compressTrees(trees);
    const previousKey = currentTreeBlobKey();
    const blobKey = newTreeBlobKey();
    await blobs.set(blobKey, compressed);
    try {
      kv.setItem(saveKey(record.version), JSON.stringify({ ...record, [TREE_BLOB_REF_FIELD]: blobKey }));
    } catch (error) {
      try {
        await blobs.delete(blobKey);
      } catch {
        // The orphaned blob is removed by the next successful save.
      }
      throw error;
    }
    await deleteTreeBlobs(blobKey, [previousKey]);
  };

  const deleteSave = async (): Promise<void> => {
    const previousKey = currentTreeBlobKey();
    const keys = kv.keys ? kv.keys().filter((k) => k.startsWith(SAVE_KEY_PREFIX)) : [saveKey(SAVE_VERSION)];
    for (const key of keys) kv.removeItem(key);
    await deleteTreeBlobs(null, [previousKey]);
  };

  const loadSettings = (): Settings | null => {
    const raw = kv.getItem(SETTINGS_KEY);
    if (raw === null) return null;
    try {
      return sanitizeSettings(JSON.parse(raw));
    } catch {
      return null;
    }
  };

  const saveSettings = (settings: Settings): void => {
    try {
      kv.setItem(SETTINGS_KEY, JSON.stringify(sanitizeSettings(settings)));
    } catch {
      // Ignore quota / private-mode errors for settings.
    }
  };

  return { peekSave, loadSave, writeSave, deleteSave, loadSettings, saveSettings };
}

/** Status reported by {@link Autosaver} for the HUD save indicator. */
export type SaveStatus = 'saving' | 'saved' | 'error';

/** Options for {@link createAutosaver}. */
export interface AutosaverOptions {
  /** Performs one save write. */
  readonly save: () => Promise<void>;
  /** Called whenever the save state changes (drives the HUD indicator). */
  readonly onStatus?: (status: SaveStatus) => void;
  /** Periodic autosave interval in seconds (default {@link AUTOSAVE_INTERVAL_S}). */
  readonly intervalS?: number;
  /** Debounce delay in milliseconds (default {@link AUTOSAVE_DEBOUNCE_MS}). */
  readonly debounceMs?: number;
}

/** Debounced, serialised autosave controller. */
export interface Autosaver {
  /** Schedules a debounced save (e.g. after a purchase). */
  readonly schedule: () => void;
  /** Runs a save immediately (e.g. on hide, manual save, quit to title). Resolves to `true` on success. */
  readonly flush: () => Promise<boolean>;
  /** Advances the periodic 15 s timer while `active` is true (simulation running). */
  readonly tick: (dtS: number, active: boolean) => void;
  /** Resets the periodic timer (for example after loading or starting a new game). */
  readonly resetTimer: () => void;
  /**
   * Stops new saves (flushes resolve to `false`, schedules and ticks are ignored) and resolves once any in-flight
   * write has finished. Use it before writing storage directly (import) or reloading the page.
   */
  readonly suspend: () => Promise<void>;
  /** Re-enables saves after {@link Autosaver.suspend}. */
  readonly resume: () => void;
  /** Cancels any pending debounced save. */
  readonly dispose: () => void;
}

/** Creates an autosaver that serialises in-flight writes and coalesces rapid triggers. */
export function createAutosaver(options: AutosaverOptions): Autosaver {
  const intervalS = options.intervalS ?? AUTOSAVE_INTERVAL_S;
  const debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
  let elapsedS = 0;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<boolean> | null = null;
  let dirty = false;
  let disposed = false;
  let suspended = false;
  const blocked = (): boolean => disposed || suspended;

  const clearDebounce = (): void => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const runSave = (): Promise<boolean> => {
    clearDebounce();
    elapsedS = 0;
    if (inFlight) {
      dirty = true;
      return inFlight;
    }
    const execute = async (): Promise<boolean> => {
      let ok = true;
      do {
        dirty = false;
        if (blocked()) return ok;
        options.onStatus?.('saving');
        try {
          await options.save();
          ok = true;
          if (!disposed) options.onStatus?.('saved');
        } catch {
          ok = false;
          if (!disposed) options.onStatus?.('error');
        }
      } while (dirty && !blocked());
      return ok;
    };
    const promise = execute().finally(() => {
      if (inFlight === promise) inFlight = null;
    });
    inFlight = promise;
    return promise;
  };

  const schedule = (): void => {
    if (blocked()) return;
    clearDebounce();
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (!blocked()) void runSave();
    }, debounceMs);
  };

  return {
    schedule,
    flush: () => (blocked() ? Promise.resolve(false) : runSave()),
    tick: (dtS, active) => {
      if (blocked() || !active) return;
      elapsedS += dtS;
      if (elapsedS >= intervalS) {
        elapsedS = 0;
        void runSave();
      }
    },
    resetTimer: () => {
      elapsedS = 0;
      clearDebounce();
    },
    suspend: async () => {
      suspended = true;
      dirty = false;
      clearDebounce();
      if (inFlight) await inFlight;
    },
    resume: () => {
      suspended = false;
      elapsedS = 0;
    },
    dispose: () => {
      disposed = true;
      dirty = false;
      clearDebounce();
    },
  };
}
