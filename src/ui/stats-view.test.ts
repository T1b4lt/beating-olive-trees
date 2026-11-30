import { afterEach, describe, expect, it } from 'vitest';
import { ZONES } from '../config/zones.ts';
import { setLanguage } from '../i18n/i18n.ts';
import { createInitialState } from '../sim/state.ts';
import { createAggregateTreeStore } from '../world/aggregate-tree-store.ts';
import { finalStatsLines, formatDistance, formatLitres, formatMass, statsView, zoneLines } from './stats-view.ts';

/** One virtual tree per real zone, so zone progress matches the config. */
const store = (): ReturnType<typeof createAggregateTreeStore> => createAggregateTreeStore(ZONES);

describe('statistics conversions in words', () => {
  afterEach(() => setLanguage('en'));

  it('writes masses, oil and distances', () => {
    expect(formatMass(4)).toBe('≈ 4 kg');
    expect(formatMass(24_830_820_242)).toBe('≈ 24.8 M tonnes');
    expect(formatLitres(3_103_852_530)).toBe('≈ 3.10 B litres');
    expect(formatDistance(640.7)).toBe('640 m');
    expect(formatDistance(5_460)).toBe('5.4 km');
  });

  it('follows the language', () => {
    setLanguage('es');
    expect(formatMass(24_830_820_242)).toBe('≈ 24,8 M toneladas');
    expect(formatLitres(3_103_852_530)).toBe('≈ 3,10 mil M litros');
    expect(formatDistance(5_460)).toBe('5,4 km');
  });
});

describe('statsView', () => {
  it('lists the lifetime figures, the income and each zone', () => {
    const state = createInitialState();
    state.timePlayedS = 125;
    state.stats.harvested = 1_000;
    state.stats.earned = 900;
    state.stats.distanceM = 300;
    state.stats.purchases = 3;
    state.owned.zones = 1;
    const trees = store();
    trees.take(0, 250);
    const view = statsView(state, trees, 2);
    expect(view.title).toBe('Statistics');
    expect(view.lines.map((l) => [l.label, l.value])).toEqual([
      ['Time played', '2m 05s'],
      ['Olives harvested', '1,000'],
      ['Weight', '≈ 4 kg'],
      ['Olive oil', '≈ 0 litres'],
      ['Coins earned', '900 coins'],
      ['Income', '≈ 120 coins/min'],
      ['Distance travelled', '300 m'],
      ['Purchases', '3'],
    ]);
    expect(view.zones).toHaveLength(ZONES.length);
    expect(view.zones[0]).toEqual({ label: "Z0 Grandpa's Tree", progress: 0.5, value: '50%', owned: true });
    expect(view.zones[1]?.value).toBe('0%');
    expect(view.zones[2]).toEqual({ label: 'Z2 The Village Groves', progress: 0, value: 'Locked', owned: false });
    expect(view.hint).toBe('Tab: close');
  });

  it('shows every zone done at the end', () => {
    const state = createInitialState();
    state.owned.zones = ZONES.length - 1;
    const trees = store();
    for (let id = 0; id < trees.treeCount; id++) trees.take(id, trees.remaining(id));
    expect(zoneLines(state, trees).every((z) => z.value === '100%')).toBe(true);
  });
});

describe('finalStatsLines', () => {
  it('sums up the whole game', () => {
    const state = createInitialState();
    state.timePlayedS = 6_000;
    state.completedAt = 5_421;
    state.stats.harvested = 6_207_705_060_500;
    state.stats.earned = 7e14;
    state.stats.distanceM = 41_250;
    state.stats.purchases = 343;
    state.owned.tool = 14;
    state.owned.workers = [60, 51, 48, 49, 37, 36, 15];
    expect(finalStatsLines(state).map((l) => [l.label, l.value])).toEqual([
      ['Time played', '1h 30m 21s'],
      ['Olives harvested', '6,207,705,060,500'],
      ['Weight', '≈ 24.8 M tonnes'],
      ['Olive oil', '≈ 3.10 B litres'],
      ['Coins earned', '700 T coins'],
      ['Tools bought', '14 / 14'],
      ['Workers hired', '296'],
      ['Purchases', '343'],
      ['Distance travelled', '41.2 km'],
    ]);
  });
});
