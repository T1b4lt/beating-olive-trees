import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARRYING } from '../config/carrying.ts';
import { LAND } from '../config/land.ts';
import { MILESTONES } from '../config/milestones.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { LANGUAGES } from '../config/settings.ts';
import { TOOLS } from '../config/tools.ts';
import { AUTO_SELL, VALUES } from '../config/value.ts';
import { WORKERS } from '../config/workers.ts';
import { ZONES } from '../config/zones.ts';
import { formatNumber } from '../core/format.ts';
import {
  CATALOGUES,
  getLanguage,
  interpolate,
  itemName,
  itemText,
  milestoneText,
  onLanguageChange,
  setLanguage,
  t,
  tIn,
  zoneLabel,
  zoneName,
} from './i18n.ts';

const ITEMS = [...TOOLS, ...NETS, ...CARRYING, ...MOVEMENT, ...WORKERS, ...VALUES, AUTO_SELL, ...LAND];

/** Every string leaf of a catalogue with its dotted path. */
function leaves(node: unknown, prefix = ''): [string, string][] {
  if (typeof node === 'string') return [[prefix, node]];
  return Object.entries(node as Record<string, unknown>).flatMap(([key, value]) =>
    leaves(value, prefix ? `${prefix}.${key}` : key),
  );
}

afterEach(() => setLanguage('en'));

describe('catalogues', () => {
  it.each(LANGUAGES)('%s names every shop item with a flavour line', (language) => {
    const items: Record<string, { name: string; description: string } | undefined> = CATALOGUES[language].items;
    expect(Object.keys(items).sort()).toEqual(ITEMS.map((item) => item.id).sort());
    for (const item of ITEMS) {
      const text = items[item.id];
      expect(text?.name.trim(), item.id).not.toBe('');
      expect(text?.description, item.id).toMatch(/[.!?]$/);
    }
  });

  it.each(LANGUAGES)('%s names every zone and milestone', (language) => {
    const { zones, milestones } = CATALOGUES[language];
    expect(Object.keys(zones)).toEqual(ZONES.map((zone) => zone.id));
    expect(Object.keys(milestones)).toEqual(MILESTONES.map((m) => m.id));
  });

  it.each(LANGUAGES)('%s gives land the name of its zone', (language) => {
    const catalogue: { items: Record<string, { name: string }>; zones: Record<string, string> } = CATALOGUES[language];
    for (const land of LAND) expect(catalogue.items[land.id]?.name).toBe(catalogue.zones[`Z${land.zone}`]);
  });

  it('has no empty text and the same placeholders in every language', () => {
    const english = new Map(leaves(CATALOGUES.en));
    for (const language of LANGUAGES) {
      const entries = leaves(CATALOGUES[language]);
      expect(entries.map(([key]) => key)).toEqual([...english.keys()]);
      for (const [key, text] of entries) {
        expect(text.trim(), `${language} ${key}`).not.toBe('');
        const placeholders = (s: string): string[] => (s.match(/\{\w+\}/g) ?? []).sort();
        expect(placeholders(text), `${language} ${key}`).toEqual(placeholders(english.get(key) ?? ''));
      }
    }
  });

  it('keeps the game title in English in every language (it is the brand)', () => {
    for (const language of LANGUAGES) expect(CATALOGUES[language].game.title).toBe('Beating Olive Trees');
  });

  it('keeps names in one language: no translations in brackets', () => {
    const englishNames = Object.values(CATALOGUES.en.items).map((item) => item.name);
    for (const name of englishNames) expect(name).not.toMatch(/\((?!24 h)[^)]*\)/);
    const spanishNames = Object.values(CATALOGUES.es.items).map((item) => item.name);
    for (const name of spanishNames) expect(name).not.toMatch(/\((?!entrega)[^)]*\)/);
  });
});

describe('t', () => {
  it('looks up keys in the active language and fills placeholders', () => {
    expect(t('menu.continue')).toBe('Continue');
    expect(t('units.coins', { n: 40 })).toBe('40 coins');
    setLanguage('es');
    expect(t('menu.continue')).toBe('Continuar');
    expect(t('units.coins', { n: 40 })).toBe('40 monedas');
  });

  it('reads a given language without switching', () => {
    expect(tIn('es', 'settings.title')).toBe('Ajustes');
    expect(getLanguage()).toBe('en');
  });

  it('leaves unknown placeholders as they are', () => {
    expect(interpolate('{a} and {b}', { a: 1 })).toBe('1 and {b}');
    expect(interpolate('plain')).toBe('plain');
  });
});

describe('names by id', () => {
  it('names items, zones and milestones in the active language', () => {
    expect(itemName('A1')).toBe('Day labourer');
    expect(zoneName(3)).toBe('The Farmhouse Estate');
    expect(zoneLabel(1)).toBe('Z1 The Backyard Orchard');
    expect(milestoneText('harvested-1k')).toContain('A thousand olives');
    setLanguage('es');
    expect(itemName('A1')).toBe('Jornalero');
    expect(itemText('N1')).toMatchObject({ name: 'Mantos de arpillera' });
    expect(zoneLabel(0)).toBe('Z0 El Olivo del Abuelo');
    expect(milestoneText('harvested-1k')).toContain('Mil aceitunas');
  });

  it('falls back to the id for unknown ids', () => {
    expect(itemText('X9')).toEqual({ name: 'X9', description: '' });
    expect(zoneName(42)).toBe('Z42');
    expect(milestoneText('nope')).toBeNull();
  });
});

describe('setLanguage', () => {
  it('switches the number style with the language', () => {
    setLanguage('es');
    expect(formatNumber(6_207_705_060_500, 'full')).toBe('6.207.705.060.500');
    expect(formatNumber(1_250_000)).toBe('1,25 M');
    expect(formatNumber(12e9)).toBe('12,0 mil M');
    expect(formatNumber(1e12)).toBe('1,00 B');
    expect(formatNumber(2e15)).toBe('2,00 mil B');
    setLanguage('en');
    expect(formatNumber(1_250_000)).toBe('1.25 M');
    expect(formatNumber(1e12)).toBe('1.00 T');
  });

  it('notifies listeners only when the language changes, until removed', () => {
    const listener = vi.fn();
    const stop = onLanguageChange(listener);
    setLanguage('en');
    expect(listener).not.toHaveBeenCalled();
    setLanguage('es');
    expect(listener).toHaveBeenCalledWith('es');
    stop();
    setLanguage('en');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
