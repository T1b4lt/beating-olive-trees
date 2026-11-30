/**
 * The fast-travel list's view model (docs/UPGRADES.md § 4, M7): which pads are listed and what each key does. Pure,
 * so the key handling is unit-tested; `fast-travel.ts` draws it.
 *
 * Keys: `1`–`9` travel straight to a listed pad, the wheel, `W`/`S` or the arrow keys move the selection, and `E`,
 * `Enter` or `Space` travel to the selected pad. Choosing the pad the player stands on closes the list, as do `Q` and
 * `Backspace` (`Esc` pauses, as everywhere).
 */
import { t } from '../i18n/i18n.ts';
import type { BeaconSite } from '../world/beacons.ts';

/** The name of a beacon pad in the list: the base, or `Z3 north outpost` (in the active language). */
export function beaconLabel(site: Pick<BeaconSite, 'zone' | 'dir'>): string {
  if (site.zone === null || site.dir === null) return t('travel.base');
  return t('travel.outpost', { zone: `Z${site.zone}`, direction: t(`travel.directions.${site.dir}`) });
}

/** One row of the list. */
export interface TravelRow {
  readonly label: string;
  /** The number key that travels there ("" beyond 9). */
  readonly key: string;
  readonly here: boolean;
  readonly selected: boolean;
}

/** The rows for the pad names, the pad the player stands on and the selection. */
export function travelRows(names: readonly string[], here: number, selected: number): TravelRow[] {
  return names.map((label, i) => ({
    label,
    key: i < 9 ? String(i + 1) : '',
    here: i === here,
    selected: i === selected,
  }));
}

/** What a key does in the list. */
export type TravelAction =
  | { readonly type: 'select'; readonly index: number }
  | { readonly type: 'go'; readonly index: number }
  | { readonly type: 'close' };

/**
 * The action for a key (`KeyboardEvent.code`) with `count` pads, the player on pad `here` and `selected` chosen.
 * Travelling to `here` closes the list instead. `null` for keys the list ignores.
 */
export function travelKey(code: string, count: number, here: number, selected: number): TravelAction | null {
  if (count <= 0) return { type: 'close' };
  const go = (index: number): TravelAction => (index === here ? { type: 'close' } : { type: 'go', index });
  const digit = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (digit?.[1]) {
    const index = Number(digit[1]) - 1;
    return index < count ? go(index) : null;
  }
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      return { type: 'select', index: (selected - 1 + count) % count };
    case 'KeyS':
    case 'ArrowDown':
      return { type: 'select', index: (selected + 1) % count };
    case 'KeyE':
    case 'Enter':
    case 'Space':
      return go(selected);
    case 'KeyQ':
    case 'Backspace':
      return { type: 'close' };
    default:
      return null;
  }
}

/** The selection after a wheel step (+1 down, −1 up), wrapping round. */
export function travelWheel(selected: number, step: number, count: number): number {
  if (count <= 0 || step === 0) return selected;
  return (((selected + Math.sign(step)) % count) + count) % count;
}
