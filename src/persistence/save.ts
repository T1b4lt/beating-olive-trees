/**
 * Versioned save schema, migration chain, validation, gzip tree compression and `.bot-save` export/import
 * (docs/ARCHITECTURE.md § 7).
 *
 * Pure TypeScript + standard Web APIs (`CompressionStream`, `DecompressionStream`), so everything runs identically in
 * browsers and in Node tests.
 */
import { CARRYING } from '../config/carrying.ts';
import { SAVE_VERSION } from '../config/constants.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { sanitizeSettings } from '../config/settings.ts';
import { TOOLS } from '../config/tools.ts';
import { VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import { ZONES } from '../config/zones.ts';
import type { GameState, LifetimeStats, OwnedItems } from '../sim/state.ts';
import type { TreeStore, ZoneSpec } from '../world/tree-store.ts';

/** Saved player position and look angles, so reloading in any zone restores the exact spot. */
export interface SavedPlayer {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}

/** The small JSON record stored in `localStorage` (and embedded in `.bot-save` exports). */
export interface SaveRecord {
  readonly version: number;
  /** Wall-clock timestamp (`Date.now()`). */
  readonly savedAt: number;
  readonly state: GameState;
  readonly player: SavedPlayer | null;
  /** Saved per-zone remaining olive totals, verified against the tree array on load. */
  readonly zoneRemaining: readonly number[];
}

/** Single-file `.bot-save` export format (JSON + base64 gzipped tree array). */
export interface ExportedSave extends SaveRecord {
  readonly format: 'bot-save';
  readonly treesGzipBase64: string;
}

/** Discriminated result returned by every parser and validator. */
export type SaveResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: string };

/** One step in the schema migration chain: upgrades a raw save from version `v` to `v + 1`. */
export type Migration = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * Migration registry keyed by source version (`migrations[v]` upgrades `v` → `v + 1`).
 * Version 1 is the initial schema; future versions add entries here.
 */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/** Options for {@link parseSaveRecord} and {@link importSave}. */
export interface ParseSaveOptions {
  readonly migrations?: Readonly<Record<number, Migration>>;
  readonly targetVersion?: number;
  readonly zones?: readonly ZoneSpec[];
}

/** Builds a {@link SaveRecord} from the live simulation state, tree store and player pose. */
export function createSaveRecord(
  state: GameState,
  store: Pick<TreeStore, 'zoneCount' | 'zoneRemaining'>,
  player: SavedPlayer | null,
  nowMs = Date.now(),
): SaveRecord {
  const zoneRemaining: number[] = [];
  for (let z = 0; z < store.zoneCount; z++) zoneRemaining.push(store.zoneRemaining(z));
  return {
    version: SAVE_VERSION,
    savedAt: nowMs,
    state: structuredClone(state),
    player: player ? { x: player.x, y: player.y, z: player.z, yaw: player.yaw, pitch: player.pitch } : null,
    zoneRemaining,
  };
}

/** Runs the migration chain on a raw save object up to `targetVersion`. */
export function migrateSave(
  raw: Record<string, unknown>,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  targetVersion = SAVE_VERSION,
): SaveResult<Record<string, unknown>> {
  const startVersion = raw.version;
  if (typeof startVersion !== 'number' || !Number.isInteger(startVersion) || startVersion < 1) {
    return { ok: false, error: 'Missing or invalid save version.' };
  }
  if (startVersion > targetVersion) {
    return {
      ok: false,
      error: `Save version ${startVersion} is newer than this version of the game (v${targetVersion}).`,
    };
  }
  let current: Record<string, unknown> = raw;
  for (let v = startVersion; v < targetVersion; v++) {
    const step = migrations[v];
    if (!step) return { ok: false, error: `No migration path from save version ${v} to ${v + 1}.` };
    try {
      const next = step(current);
      if (!isRecord(next)) return { ok: false, error: `Migration from v${v} returned an invalid object.` };
      current = { ...next, version: v + 1 };
    } catch (error) {
      return { ok: false, error: `Migration from v${v} failed: ${errorMessage(error)}` };
    }
  }
  return { ok: true, value: current };
}

/** Validates and migrates an unknown value into a clean {@link SaveRecord}. */
export function parseSaveRecord(raw: unknown, options: ParseSaveOptions = {}): SaveResult<SaveRecord> {
  if (!isRecord(raw)) return { ok: false, error: 'Save data is not an object.' };
  const targetVersion = options.targetVersion ?? SAVE_VERSION;
  const migrated = migrateSave(raw, options.migrations ?? MIGRATIONS, targetVersion);
  if (!migrated.ok) return migrated;
  const data = migrated.value;

  const zones = options.zones ?? ZONES;
  const savedAt = asNonNegFinite(data.savedAt);
  if (savedAt === null) return { ok: false, error: 'Invalid savedAt timestamp.' };

  const stateRes = parseGameState(data.state, targetVersion, zones.length);
  if (!stateRes.ok) return stateRes;

  const playerRes = parsePlayer(data.player);
  if (!playerRes.ok) return playerRes;

  const zoneRemainingRes = parseZoneRemaining(data.zoneRemaining, zones.length);
  if (!zoneRemainingRes.ok) return zoneRemainingRes;

  return {
    ok: true,
    value: {
      version: targetVersion,
      savedAt,
      state: stateRes.value,
      player: playerRes.value,
      zoneRemaining: zoneRemainingRes.value,
    },
  };
}

/** Parses a JSON string into a validated {@link SaveRecord}. */
export function parseSaveJson(json: string, options: ParseSaveOptions = {}): SaveResult<SaveRecord> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    return { ok: false, error: `Invalid JSON: ${errorMessage(error)}` };
  }
  return parseSaveRecord(parsed, options);
}

/**
 * Validates a restored per-tree `Uint32Array`: checks its length, checks no tree exceeds its zone's initial count,
 * recomputes per-zone aggregates, and compares them against `expectedZoneRemaining` when provided.
 */
export function validateTreeData(
  remaining: Uint32Array,
  zones: readonly ZoneSpec[] = ZONES,
  expectedZoneRemaining?: readonly number[],
): SaveResult<{ readonly zoneRemaining: number[]; readonly totalRemaining: number }> {
  const expectedTrees = zones.reduce((sum, z) => sum + z.trees, 0);
  if (remaining.length !== expectedTrees) {
    return { ok: false, error: `Tree count mismatch: expected ${expectedTrees}, got ${remaining.length}.` };
  }
  if (expectedZoneRemaining && expectedZoneRemaining.length !== zones.length) {
    return {
      ok: false,
      error: `Zone totals length mismatch: expected ${zones.length}, got ${expectedZoneRemaining.length}.`,
    };
  }
  const zoneRemaining: number[] = [];
  let totalRemaining = 0;
  let offset = 0;
  for (let z = 0; z < zones.length; z++) {
    const spec = zones[z];
    if (!spec) continue;
    let sum = 0;
    const end = offset + spec.trees;
    for (let id = offset; id < end; id++) {
      const value = remaining[id] ?? 0;
      if (value > spec.olivesPerTree) {
        return {
          ok: false,
          error: `Tree ${id} in zone ${z} has ${value} olives (max ${spec.olivesPerTree}).`,
        };
      }
      sum += value;
    }
    if (expectedZoneRemaining && expectedZoneRemaining[z] !== sum) {
      return {
        ok: false,
        error: `Zone ${z} total mismatch: saved ${expectedZoneRemaining[z]}, recomputed ${sum}.`,
      };
    }
    zoneRemaining.push(sum);
    totalRemaining += sum;
    offset = end;
  }
  return { ok: true, value: { zoneRemaining, totalRemaining } };
}

/** True on little-endian platforms (every modern desktop browser and Node host). */
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/** Converts a `Uint32Array` to little-endian bytes for portable compression. */
function uint32ToLittleEndianBytes(values: Uint32Array): Uint8Array<ArrayBuffer> {
  if (IS_LITTLE_ENDIAN) {
    const copy = new Uint8Array(values.byteLength);
    copy.set(new Uint8Array(values.buffer, values.byteOffset, values.byteLength));
    return copy;
  }
  const buffer = new ArrayBuffer(values.byteLength);
  const view = new DataView(buffer);
  for (let i = 0; i < values.length; i++) view.setUint32(i * 4, values[i] ?? 0, true);
  return new Uint8Array(buffer);
}

/** Converts little-endian bytes back into a `Uint32Array`. */
function littleEndianBytesToUint32(bytes: Uint8Array): Uint32Array {
  const count = bytes.byteLength / 4;
  if (IS_LITTLE_ENDIAN && bytes.byteOffset % 4 === 0) {
    return new Uint32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  }
  const out = new Uint32Array(count);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < count; i++) out[i] = view.getUint32(i * 4, true);
  return out;
}

/** Collects all chunks from a `ReadableStream<Uint8Array>` into one contiguous `Uint8Array`. */
async function readAllBytes(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Gzip-compresses the per-tree `remaining` array using `CompressionStream('gzip')`. */
export async function compressTrees(remaining: Uint32Array): Promise<Uint8Array> {
  const bytes = uint32ToLittleEndianBytes(remaining);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  return readAllBytes(stream);
}

/** Decompresses a gzipped tree blob and verifies its length matches `expectedTreeCount`. */
export async function decompressTrees(
  compressed: Uint8Array,
  expectedTreeCount: number,
): Promise<SaveResult<Uint32Array>> {
  try {
    const copy = new Uint8Array(compressed.byteLength);
    copy.set(compressed);
    const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes = await readAllBytes(stream);
    const expectedBytes = expectedTreeCount * 4;
    if (bytes.byteLength !== expectedBytes) {
      return {
        ok: false,
        error: `Tree blob size mismatch: expected ${expectedBytes} bytes, got ${bytes.byteLength}.`,
      };
    }
    return { ok: true, value: littleEndianBytesToUint32(bytes) };
  } catch (error) {
    return { ok: false, error: `Could not decompress tree data: ${errorMessage(error)}` };
  }
}

/** Encodes a `Uint8Array` as standard base64 in chunks so large buffers never overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK, bytes.length));
    let part = '';
    for (let j = 0; j < slice.length; j++) part += String.fromCharCode(slice[j] ?? 0);
    binary += part;
  }
  return btoa(binary);
}

/** Decodes a base64 string into a `Uint8Array`. */
export function base64ToBytes(base64: string): SaveResult<Uint8Array> {
  if (typeof base64 !== 'string' || base64.length === 0) {
    return { ok: false, error: 'Missing tree data in export file.' };
  }
  try {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return { ok: true, value: out };
  } catch (error) {
    return { ok: false, error: `Invalid base64 tree data: ${errorMessage(error)}` };
  }
}

/** Serialises a save record and its already-compressed tree blob into `.bot-save` JSON text. */
export function serializeExport(record: SaveRecord, compressedTrees: Uint8Array): string {
  const payload: ExportedSave = {
    format: 'bot-save',
    version: record.version,
    savedAt: record.savedAt,
    state: record.state,
    player: record.player,
    zoneRemaining: record.zoneRemaining,
    treesGzipBase64: bytesToBase64(compressedTrees),
  };
  return JSON.stringify(payload);
}

/** Compresses `trees` and serialises the full `.bot-save` export file. */
export async function exportSave(record: SaveRecord, trees: Uint32Array): Promise<string> {
  const compressed = await compressTrees(trees);
  return serializeExport(record, compressed);
}

/** Parses, migrates, decompresses and validates a `.bot-save` file. */
export async function importSave(
  text: string,
  options: ParseSaveOptions = {},
): Promise<SaveResult<{ readonly record: SaveRecord; readonly trees: Uint32Array }>> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Invalid save file JSON: ${errorMessage(error)}` };
  }
  if (!isRecord(raw) || raw.format !== 'bot-save') {
    return { ok: false, error: 'Not a valid .bot-save file.' };
  }
  const recordRes = parseSaveRecord(raw, options);
  if (!recordRes.ok) return recordRes;

  const b64 = raw.treesGzipBase64;
  if (typeof b64 !== 'string') return { ok: false, error: 'Missing compressed tree data.' };
  const bytesRes = base64ToBytes(b64);
  if (!bytesRes.ok) return bytesRes;

  const zones = options.zones ?? ZONES;
  const expectedTrees = zones.reduce((sum, z) => sum + z.trees, 0);
  const treesRes = await decompressTrees(bytesRes.value, expectedTrees);
  if (!treesRes.ok) return treesRes;

  const validRes = validateTreeData(treesRes.value, zones, recordRes.value.zoneRemaining);
  if (!validRes.ok) return validRes;

  return { ok: true, value: { record: recordRes.value, trees: treesRes.value } };
}

// --- Internal validation helpers ---

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Human-readable message for any thrown value. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function asFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asNonNegFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function asIntInRange(value: unknown, min: number, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function parsePlayer(raw: unknown): SaveResult<SavedPlayer | null> {
  if (raw === null || raw === undefined) return { ok: true, value: null };
  if (!isRecord(raw)) return { ok: false, error: 'Invalid player position.' };
  const x = asFinite(raw.x);
  const y = asFinite(raw.y);
  const z = asFinite(raw.z);
  const yaw = asFinite(raw.yaw);
  const pitch = asFinite(raw.pitch);
  if (x === null || y === null || z === null || yaw === null || pitch === null) {
    return { ok: false, error: 'Invalid player coordinates.' };
  }
  return { ok: true, value: { x, y, z, yaw, pitch } };
}

function parseZoneRemaining(raw: unknown, zoneCount: number): SaveResult<number[]> {
  if (!Array.isArray(raw) || raw.length !== zoneCount) {
    return { ok: false, error: `Invalid zoneRemaining array (expected ${zoneCount} entries).` };
  }
  const out: number[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'number' || !Number.isInteger(entry) || entry < 0) {
      return { ok: false, error: 'zoneRemaining contains a non-integer or negative value.' };
    }
    out.push(entry);
  }
  return { ok: true, value: out };
}

function parseOwned(raw: unknown, zoneCount: number): SaveResult<OwnedItems> {
  if (!isRecord(raw)) return { ok: false, error: 'Missing owned items.' };
  const zones = asIntInRange(raw.zones, 0, Math.max(0, zoneCount - 1));
  const tool = asIntInRange(raw.tool, 0, TOOLS.length - 1);
  const equippedTool = tool !== null ? asIntInRange(raw.equippedTool, 0, tool) : null;
  const net = asIntInRange(raw.net, 0, NETS.length);
  const carrying = asIntInRange(raw.carrying, 0, CARRYING.length - 1);
  const movement = asIntInRange(raw.movement, 0, MOVEMENT.length - 1);
  const value = asIntInRange(raw.value, 0, VALUES.length);
  if (
    zones === null ||
    tool === null ||
    equippedTool === null ||
    net === null ||
    carrying === null ||
    movement === null ||
    value === null ||
    typeof raw.autoSell !== 'boolean'
  ) {
    return { ok: false, error: 'Invalid owned upgrade indices.' };
  }
  if (!Array.isArray(raw.workers) || raw.workers.length !== WORKERS.length) {
    return { ok: false, error: 'Invalid owned workers array.' };
  }
  const workers: number[] = [];
  for (const count of raw.workers) {
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      return { ok: false, error: 'Invalid worker unit count.' };
    }
    workers.push(count);
  }
  return {
    ok: true,
    value: { zones, tool, equippedTool, net, carrying, movement, value, autoSell: raw.autoSell, workers },
  };
}

function parseStats(raw: unknown): SaveResult<LifetimeStats> {
  if (!isRecord(raw)) return { ok: false, error: 'Missing lifetime stats.' };
  const harvested = asNonNegFinite(raw.harvested);
  const earned = asNonNegFinite(raw.earned);
  const distanceM = asNonNegFinite(raw.distanceM);
  const purchases = asIntInRange(raw.purchases, 0, Number.MAX_SAFE_INTEGER);
  const workersSold = raw.workersSold === undefined ? 0 : asIntInRange(raw.workersSold, 0, Number.MAX_SAFE_INTEGER);
  const refunded = raw.refunded === undefined ? 0 : asNonNegFinite(raw.refunded);
  if (
    harvested === null ||
    earned === null ||
    distanceM === null ||
    purchases === null ||
    workersSold === null ||
    refunded === null
  ) {
    return { ok: false, error: 'Invalid lifetime stats.' };
  }
  return { ok: true, value: { harvested, earned, distanceM, purchases, workersSold, refunded } };
}

/**
 * The crews' trees: one list of whole numbers ≥ −1 per worker type. Anything else (including the one-crew-per-type
 * list of the first crew saves) reads as no sites, and the crews pick new trees.
 */
function parseWorkerSites(raw: unknown): number[][] {
  if (!Array.isArray(raw)) return [];
  const sites: number[][] = [];
  for (const list of raw) {
    if (!Array.isArray(list)) return [];
    const crews: number[] = [];
    for (const site of list) {
      const id = asIntInRange(site, -1, Number.MAX_SAFE_INTEGER);
      if (id === null) return [];
      crews.push(id);
    }
    sites.push(crews);
  }
  return sites;
}

function parseGameState(raw: unknown, targetVersion: number, zoneCount: number): SaveResult<GameState> {
  if (!isRecord(raw)) return { ok: false, error: 'Missing game state.' };
  const seed = asIntInRange(raw.seed, 0, 0xffff_ffff);
  const timePlayedS = asNonNegFinite(raw.timePlayedS);
  const coins = asNonNegFinite(raw.coins);
  const storage = asIntInRange(raw.storage, 0, Number.MAX_SAFE_INTEGER);
  const carried = asIntInRange(raw.carried, 0, Number.MAX_SAFE_INTEGER);
  const workerFrontier = asIntInRange(raw.workerFrontier, 0, Number.MAX_SAFE_INTEGER);
  if (
    seed === null ||
    timePlayedS === null ||
    coins === null ||
    storage === null ||
    carried === null ||
    workerFrontier === null
  ) {
    return { ok: false, error: 'Invalid core numeric fields in game state.' };
  }

  const ownedRes = parseOwned(raw.owned, zoneCount);
  if (!ownedRes.ok) return ownedRes;

  if (!isRecord(raw.accumulators)) return { ok: false, error: 'Missing accumulators.' };
  const accActive = asNonNegFinite(raw.accumulators.active);
  const accWorkers = asNonNegFinite(raw.accumulators.workers);
  if (accActive === null || accWorkers === null) return { ok: false, error: 'Invalid accumulators.' };

  if (!isRecord(raw.timers)) return { ok: false, error: 'Missing timers.' };
  const autoDepositS = asNonNegFinite(raw.timers.autoDepositS);
  const autoSellS = asNonNegFinite(raw.timers.autoSellS);
  if (autoDepositS === null || autoSellS === null) return { ok: false, error: 'Invalid timers.' };

  if (!Array.isArray(raw.zonesCompleted)) return { ok: false, error: 'Invalid zonesCompleted.' };
  const zonesCompleted: number[] = [];
  for (const z of raw.zonesCompleted) {
    const zi = asIntInRange(z, 0, Math.max(0, zoneCount - 1));
    if (zi === null) return { ok: false, error: 'Invalid zone index in zonesCompleted.' };
    if (!zonesCompleted.includes(zi)) zonesCompleted.push(zi);
  }

  if (!Array.isArray(raw.milestones) || !raw.milestones.every((m) => typeof m === 'string')) {
    return { ok: false, error: 'Invalid milestones.' };
  }

  const statsRes = parseStats(raw.stats);
  if (!statsRes.ok) return statsRes;

  const completedAt = raw.completedAt === null ? null : asNonNegFinite(raw.completedAt);
  if (raw.completedAt !== null && completedAt === null) {
    return { ok: false, error: 'Invalid completedAt.' };
  }
  // Added in Phase 9: older saves have no flag, and the last olive then waits on Grandpa's Tree.
  if (raw.lastOlivePicked !== undefined && typeof raw.lastOlivePicked !== 'boolean') {
    return { ok: false, error: 'Invalid lastOlivePicked.' };
  }
  const lastOlivePicked = completedAt !== null && raw.lastOlivePicked === true;
  // Added with the independent crews: a missing or invalid list is dropped and the crews pick new sites.
  const workerSites = parseWorkerSites(raw.workerSites);

  return {
    ok: true,
    value: {
      version: targetVersion,
      seed,
      timePlayedS,
      coins,
      storage,
      carried,
      owned: ownedRes.value,
      accumulators: { active: accActive, workers: accWorkers },
      timers: { autoDepositS, autoSellS },
      workerFrontier,
      workerSites,
      zonesCompleted,
      milestones: [...raw.milestones],
      stats: statsRes.value,
      completedAt,
      lastOlivePicked,
      settings: sanitizeSettings(raw.settings),
    },
  };
}
