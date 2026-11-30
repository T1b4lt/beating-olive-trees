/**
 * Internationalisation (docs/ARCHITECTURE.md § 13): the active language, typed message lookup with `{param}`
 * placeholders, and the names of items, zones and milestones.
 *
 * There is one active language for the whole page. `setLanguage()` also switches the number style of
 * `core/format.ts` (separators and short suffixes), and tells the listeners so the UI can redraw its static labels.
 */
import { DEFAULT_LANGUAGE, type Language } from '../config/settings.ts';
import { ENGLISH_NUMBER_STYLE, setNumberStyle, type NumberStyle } from '../core/format.ts';
import { EN, type Messages } from './messages.en.ts';
import { ES } from './messages.es.ts';

/** Every catalogue, by language. */
export const CATALOGUES: Readonly<Record<Language, Messages>> = { en: EN, es: ES };

/** Spanish numbers: `6.207.705.060.500`, `1,25 M`, `12,0 mil M`, `1,00 B` (a Spanish billón is 10¹²). */
export const SPANISH_NUMBER_STYLE: NumberStyle = {
  group: '.',
  decimal: ',',
  suffixes: ['mil', 'M', 'mil M', 'B', 'mil B'],
};

/** Number style of each language. */
export const NUMBER_STYLES: Readonly<Record<Language, NumberStyle>> = {
  en: ENGLISH_NUMBER_STYLE,
  es: SPANISH_NUMBER_STYLE,
};

/** The name of each language, written in that language (for the settings menu). */
export const LANGUAGE_NAMES: Readonly<Record<Language, string>> = { en: 'English', es: 'Español' };

/** Dotted paths of the string leaves of `T` (`'menu.continue'`, `'shop.tabs.sell'`…). */
type LeafKeys<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : LeafKeys<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** The catalogue sections that are looked up by id (with `itemName()`, `zoneName()`…), not with `t()`. */
type IdSections = 'items' | 'zones' | 'milestones';

/** A message key for {@link t}. */
export type MessageKey = LeafKeys<Omit<Messages, IdSections>>;

/** Values for `{name}` placeholders. */
export type MessageParams = Readonly<Record<string, string | number>>;

let active: Language = DEFAULT_LANGUAGE;
const listeners = new Set<(language: Language) => void>();

/** The active language. */
export function getLanguage(): Language {
  return active;
}

/** The active catalogue. */
export function messages(): Messages {
  return CATALOGUES[active];
}

/** Switches the language (and the number style) and notifies the listeners when it changed. */
export function setLanguage(language: Language): void {
  setNumberStyle(NUMBER_STYLES[language]);
  if (language === active) return;
  active = language;
  for (const listener of listeners) listener(language);
}

/** Calls `listener` after every language change. Returns a function that removes it. */
export function onLanguageChange(listener: (language: Language) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Replaces every `{name}` in `template` with `params.name` (unknown placeholders are left as they are). */
export function interpolate(template: string, params?: MessageParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}

/** Looks up a dotted key in a catalogue; the key's type guarantees it exists. */
function lookup(catalogue: Messages, key: string): string {
  let node: unknown = catalogue;
  for (const part of key.split('.')) node = (node as Record<string, unknown>)[part];
  return typeof node === 'string' ? node : key;
}

/** The text of `key` in the active language, with its placeholders filled. */
export function t(key: MessageKey, params?: MessageParams): string {
  return interpolate(lookup(CATALOGUES[active], key), params);
}

/** The text of `key` in a given language (for tests and fixed-language tools). */
export function tIn(language: Language, key: MessageKey, params?: MessageParams): string {
  return interpolate(lookup(CATALOGUES[language], key), params);
}

/** Name and flavour line of a shop item, by id (`T3`, `Z4`…). Unknown ids show the id itself. */
export function itemText(id: string): { readonly name: string; readonly description: string } {
  const items: Readonly<Record<string, { name: string; description: string }>> = messages().items;
  return items[id] ?? { name: id, description: '' };
}

/** Display name of a shop item. */
export function itemName(id: string): string {
  return itemText(id).name;
}

/** Display name of the zone with this index (`Z3` → `The Farmhouse Estate`). */
export function zoneName(index: number): string {
  const zones: Readonly<Record<string, string>> = messages().zones;
  return zones[`Z${index}`] ?? `Z${index}`;
}

/** A zone with its id, as the HUD and the shop write it: `Z3 The Farmhouse Estate`. */
export function zoneLabel(index: number): string {
  return `Z${index} ${zoneName(index)}`;
}

/** Toast text of a milestone, or `null` for an unknown id. */
export function milestoneText(id: string): string | null {
  const milestones: Readonly<Record<string, string>> = messages().milestones;
  return milestones[id] ?? null;
}
