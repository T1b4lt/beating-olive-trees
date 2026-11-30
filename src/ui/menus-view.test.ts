import { afterEach, describe, expect, it } from 'vitest';
import { ZONES } from '../config/zones.ts';
import { setLanguage } from '../i18n/i18n.ts';
import { createSaveRecord } from '../persistence/save.ts';
import { createInitialState } from '../sim/state.ts';
import { createMemoryTreeStore } from '../world/memory-tree-store.ts';
import {
  exportFilename,
  formatFov,
  formatSaveSummary,
  formatSensitivity,
  formatVolume,
  qualityLabel,
} from './menus-view.ts';

describe('menus-view', () => {
  afterEach(() => setLanguage('en'));

  it('follows the active language', () => {
    setLanguage('es');
    expect(formatSensitivity(0.75)).toBe('0,75×');
    expect(qualityLabel('high')).toBe('Alta');
    const store = createMemoryTreeStore(ZONES.map((z) => ({ trees: 1, olivesPerTree: z.olivesPerTree })));
    const state = createInitialState();
    state.owned.zones = 1;
    expect(formatSaveSummary(createSaveRecord(state, store, null, 0))).toMatch(/^Z1 El Huerto de Atrás · 0s · quedan /);
  });

  it('formats settings values cleanly', () => {
    expect(formatSensitivity(1)).toBe('1.00×');
    expect(formatSensitivity(0.75)).toBe('0.75×');
    expect(formatFov(70)).toBe('70°');
    expect(formatVolume(0.8)).toBe('80%');
    expect(qualityLabel('low')).toBe('Low');
    expect(qualityLabel('medium')).toBe('Medium');
    expect(qualityLabel('high')).toBe('High');
  });

  it('formats save summaries for in-progress and completed saves', () => {
    const store = createMemoryTreeStore(ZONES.map((z) => ({ trees: 1, olivesPerTree: z.olivesPerTree })));
    const state = createInitialState();
    state.owned.zones = 2;
    state.timePlayedS = 125;
    const record = createSaveRecord(state, store, null, 0);
    expect(formatSaveSummary(record)).toContain('Z2 The Village Groves');
    expect(formatSaveSummary(record)).toContain('2m 05s');

    state.completedAt = 3_720;
    const done = createSaveRecord(state, store, null, 0);
    expect(formatSaveSummary(done)).toBe('Completed in 1h 02m 00s');
  });

  it('creates a timestamped .bot-save filename', () => {
    const name = exportFilename(new Date(2026, 10, 30, 9, 5));
    expect(name).toBe('beating-olive-trees-20261130-0905.bot-save');
  });
});
