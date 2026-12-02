import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../config/settings.ts';
import { ZONES } from '../config/zones.ts';
import { createInitialState } from '../sim/state.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import type { ZoneSpec } from '../world/tree-store.ts';
import {
  base64ToBytes,
  bytesToBase64,
  compressTrees,
  createSaveRecord,
  decompressTrees,
  exportSave,
  importSave,
  migrateSave,
  parseSaveJson,
  parseSaveRecord,
  validateTreeData,
  type Migration,
  type SavedPlayer,
} from './save.ts';

/** Small 7-zone grove (same zone count as the real game, tiny tree counts for fast tests). */
const SMALL_ZONES: readonly ZoneSpec[] = ZONES.map((z, i) => ({
  trees: i === 0 ? 1 : 4 + i * 2,
  olivesPerTree: z.olivesPerTree,
}));

function makePopulatedSave() {
  const store = createMemoryTreeStore(SMALL_ZONES);
  store.take(0, 250);
  store.take(2, 1_500);
  store.take(10, 5_000);

  const state = createInitialState({
    seed: 123_456,
    settings: {
      sensitivity: 1.45,
      invertY: true,
      fov: 88,
      masterVolume: 0.6,
      sfxVolume: 0.9,
      musicVolume: 0.35,
      quality: 'high',
      shortNumbers: true,
    },
  });
  state.timePlayedS = 1_234.5;
  state.coins = 98_765.5;
  state.storage = 4_000;
  state.carried = 320;
  state.owned.zones = 4;
  state.owned.tool = 7;
  state.owned.equippedTool = 5;
  state.owned.net = 2;
  state.owned.carrying = 4;
  state.owned.movement = 3;
  state.owned.value = 3;
  state.owned.autoSell = true;
  state.owned.workers[0] = 6;
  state.owned.workers[2] = 2;
  state.accumulators = { active: 0.75, workers: 0.25 };
  state.timers = { autoDepositS: 0.5, autoSellS: 1.2 };
  state.workerFrontier = 12;
  state.zonesCompleted = [0, 1];
  state.milestones = ['first-olive', 'million'];
  state.stats = {
    harvested: 500_000,
    earned: 250_000,
    distanceM: 1_840.2,
    purchases: 19,
    workersSold: 1,
    refunded: 50,
  };

  const player: SavedPlayer = { x: 420.5, y: 12.75, z: -310.25, yaw: 1.23, pitch: -0.42 };
  const record = createSaveRecord(state, store, player, 1_700_000_000_000);
  return { store, state, player, record };
}

describe('persistence/save', () => {
  it('round-trips a populated SaveRecord through JSON unchanged', () => {
    const { record } = makePopulatedSave();
    const json = JSON.stringify(record);
    const parsed = parseSaveJson(json, { zones: SMALL_ZONES });
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value).toEqual(record);
  });

  it('round-trips tree arrays through gzip compression and base64', async () => {
    const { store } = makePopulatedSave();
    const raw = store.exportRemaining();
    const compressed = await compressTrees(raw);
    const b64 = bytesToBase64(compressed);
    const decoded = base64ToBytes(b64);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const restored = await decompressTrees(decoded.value, raw.length);
    expect(restored.ok).toBe(true);
    if (!restored.ok) return;
    expect(Array.from(restored.value)).toEqual(Array.from(raw));
  });

  it('round-trips a full .bot-save export and import', async () => {
    const { store, record } = makePopulatedSave();
    const exported = await exportSave(record, store.exportRemaining());
    const imported = await importSave(exported, { zones: SMALL_ZONES });
    expect(imported.ok).toBe(true);
    if (!imported.ok) return;
    expect(imported.value.record).toEqual(record);
    expect(Array.from(imported.value.trees)).toEqual(Array.from(store.exportRemaining()));
  });

  it('runs a multi-step migration chain cleanly', () => {
    const { record } = makePopulatedSave();
    const migrations: Record<number, Migration> = {
      1: (old) => ({
        ...old,
        state: { ...(old.state as Record<string, unknown>), coins: ((old.state as { coins: number }).coins ?? 0) + 10 },
      }),
      2: (old) => ({
        ...old,
        state: { ...(old.state as Record<string, unknown>), storage: 99 },
      }),
    };
    const migrated = parseSaveRecord(record, { migrations, targetVersion: 3, zones: SMALL_ZONES });
    expect(migrated.ok).toBe(true);
    if (!migrated.ok) return;
    expect(migrated.value.version).toBe(3);
    expect(migrated.value.state.version).toBe(3);
    expect(migrated.value.state.coins).toBe(record.state.coins + 10);
    expect(migrated.value.state.storage).toBe(99);
  });

  it('rejects unknown future versions, missing migrations and failing migrations', () => {
    const { record } = makePopulatedSave();
    expect(migrateSave({ ...record, version: 99 }, {}, 1).ok).toBe(false);
    expect(migrateSave({ ...record, version: 0 }, {}, 1).ok).toBe(false);
    expect(migrateSave({ ...record, version: 1 }, {}, 2).ok).toBe(false);
    const broken: Record<number, Migration> = {
      1: () => {
        throw new Error('boom');
      },
    };
    const res = migrateSave({ ...record, version: 1 }, broken, 2);
    expect(res.ok).toBe(false);
  });

  it('keeps the completion and the picked last olive (Phase 9), and reads older saves without the flag', () => {
    const { record } = makePopulatedSave();
    const done = structuredClone(record);
    done.state.completedAt = 4_000;
    done.state.lastOlivePicked = true;
    const parsed = parseSaveRecord(done, { zones: SMALL_ZONES });
    expect(parsed.ok && parsed.value.state.lastOlivePicked).toBe(true);

    // A save from before Phase 9: the last olive still waits on Grandpa's Tree.
    const older = structuredClone(done) as unknown as { state: Record<string, unknown> };
    delete older.state.lastOlivePicked;
    const olderParsed = parseSaveRecord(older, { zones: SMALL_ZONES });
    expect(olderParsed.ok && olderParsed.value.state.lastOlivePicked).toBe(false);

    // The flag means nothing before the end of the game.
    const early = structuredClone(record);
    early.state.lastOlivePicked = true;
    const earlyParsed = parseSaveRecord(early, { zones: SMALL_ZONES });
    expect(earlyParsed.ok && earlyParsed.value.state.lastOlivePicked).toBe(false);

    const bad = structuredClone(done) as unknown as { state: Record<string, unknown> };
    bad.state.lastOlivePicked = 'yes';
    expect(parseSaveRecord(bad, { zones: SMALL_ZONES }).ok).toBe(false);
  });

  it('keeps the crews’ sites, and drops a missing or invalid list', () => {
    const { record } = makePopulatedSave();
    const working = structuredClone(record);
    working.state.workerSites = [[3, -1], [7], []];
    const parsed = parseSaveRecord(working, { zones: SMALL_ZONES });
    expect(parsed.ok && parsed.value.state.workerSites).toEqual([[3, -1], [7], []]);

    // The one-crew-per-type list of the first crew saves, and broken lists, are dropped.
    for (const sites of [undefined, 'here', [3, -1, 7], [[1, -2]], [[0.5]]]) {
      const raw = structuredClone(record) as unknown as { state: Record<string, unknown> };
      raw.state.workerSites = sites;
      const res = parseSaveRecord(raw, { zones: SMALL_ZONES });
      expect(res.ok && res.value.state.workerSites).toEqual([]);
    }
  });

  it('rejects corrupt JSON and invalid save fields', () => {
    expect(parseSaveJson('{not json').ok).toBe(false);
    expect(parseSaveRecord(null).ok).toBe(false);
    expect(parseSaveRecord([]).ok).toBe(false);

    const { record } = makePopulatedSave();
    // equippedTool > tool
    const badTool = structuredClone(record);
    badTool.state.owned.equippedTool = badTool.state.owned.tool + 1;
    expect(parseSaveRecord(badTool, { zones: SMALL_ZONES }).ok).toBe(false);

    // negative coins
    const badCoins = structuredClone(record);
    badCoins.state.coins = -5;
    expect(parseSaveRecord(badCoins, { zones: SMALL_ZONES }).ok).toBe(false);

    // NaN player coordinate
    const badPlayer = { ...record, player: { x: Number.NaN, y: 0, z: 0, yaw: 0, pitch: 0 } };
    expect(parseSaveRecord(badPlayer, { zones: SMALL_ZONES }).ok).toBe(false);

    // wrong zoneRemaining length
    const badZones = { ...record, zoneRemaining: [1, 2] };
    expect(parseSaveRecord(badZones, { zones: SMALL_ZONES }).ok).toBe(false);
  });

  it('detects tree aggregate mismatches and out-of-range tree counts', async () => {
    const { store, record } = makePopulatedSave();
    const trees = store.exportRemaining();

    // Validated against matching zoneRemaining passes.
    expect(validateTreeData(trees, SMALL_ZONES, record.zoneRemaining).ok).toBe(true);

    // Tamper with one tree so total disagrees with saved zoneRemaining.
    const tampered = trees.slice();
    tampered[0] = (tampered[0] ?? 0) + 1;
    const mismatch = validateTreeData(tampered, SMALL_ZONES, record.zoneRemaining);
    expect(mismatch.ok).toBe(false);

    // Exceed max olives per tree in zone 0.
    const overflow = trees.slice();
    overflow[0] = (SMALL_ZONES[0]?.olivesPerTree ?? 500) + 1;
    expect(validateTreeData(overflow, SMALL_ZONES).ok).toBe(false);

    // Corrupt gzip inside export file.
    const exported = JSON.parse(await exportSave(record, trees)) as Record<string, unknown>;
    exported.treesGzipBase64 = bytesToBase64(new Uint8Array([1, 2, 3, 4]));
    const imported = await importSave(JSON.stringify(exported), { zones: SMALL_ZONES });
    expect(imported.ok).toBe(false);

    // Wrong format tag.
    const wrongFormat = { ...exported, format: 'something-else' };
    expect((await importSave(JSON.stringify(wrongFormat), { zones: SMALL_ZONES })).ok).toBe(false);
  });

  it('sanitises missing or out-of-bounds settings to safe defaults', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        sensitivity: 99,
        invertY: 'yes',
        fov: 10,
        masterVolume: -1,
        sfxVolume: 5,
        musicVolume: Number.NaN,
        quality: 'ultra',
        shortNumbers: true,
        language: 'klingon',
        reduceMotion: 'please',
      }),
    ).toEqual({
      sensitivity: 3,
      invertY: false,
      fov: 60,
      masterVolume: 0,
      sfxVolume: 1,
      musicVolume: DEFAULT_SETTINGS.musicVolume,
      quality: 'medium',
      shortNumbers: true,
      language: 'en',
      reduceMotion: false,
    });
    expect(sanitizeSettings({ language: 'ES' }).language).toBe('es');
    expect(sanitizeSettings({ reduceMotion: true }).reduceMotion).toBe(true);
  });
});
