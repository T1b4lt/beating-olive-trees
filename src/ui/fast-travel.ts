/**
 * The fast-travel list of the blink beacons (M7): a small panel over the game listing the beacon pads. The keys and
 * rows come from the pure view model in `fast-travel-view.ts`; this module only draws them.
 */
import { onLanguageChange, t } from '../i18n/i18n.ts';
import type { BeaconSite } from '../world/beacons.ts';
import { el, setText } from './dom.ts';
import { beaconLabel, travelRows } from './fast-travel-view.ts';
import { applyTranslations, translated } from './i18n-dom.ts';

/** Handle returned by {@link createFastTravel}. */
export interface FastTravel {
  readonly element: HTMLElement;
  /** Shows the list of beacon `sites`, with the player on pad `here` (also the first selection). */
  readonly open: (sites: readonly BeaconSite[], here: number) => void;
  readonly close: () => void;
  readonly isOpen: () => boolean;
  /** Moves the selection. */
  readonly select: (index: number) => void;
  readonly selected: () => number;
  readonly dispose: () => void;
}

/** Creates the (hidden) list inside `root`. */
export function createFastTravel(root: HTMLElement): FastTravel {
  const doc = root.ownerDocument;
  const element = el(doc, 'div', 'travel');
  element.hidden = true;
  const panel = el(doc, 'div', 'travel__panel');
  const title = translated(el(doc, 'div', 'travel__title'), { text: 'travel.title' });
  const list = el(doc, 'ol', 'travel__list');
  const hint = translated(el(doc, 'div', 'travel__hint'), { text: 'travel.hint' });
  panel.append(title, list, hint);
  element.append(panel);
  root.append(element);

  let sites: readonly BeaconSite[] = [];
  let here = -1;
  const stopRelabel = onLanguageChange(() => {
    applyTranslations(element);
    render();
  });
  let selected = 0;

  const render = (): void => {
    const rows = travelRows(sites.map(beaconLabel), here, selected);
    while (list.children.length > rows.length) list.lastElementChild?.remove();
    while (list.children.length < rows.length) list.append(el(doc, 'li', 'travel__row'));
    rows.forEach((row, i) => {
      const item = list.children[i] as HTMLElement;
      setText(item, `${row.key ? `${row.key}  ` : ''}${row.label}${row.here ? t('travel.here') : ''}`);
      item.classList.toggle('travel__row--selected', row.selected);
      item.classList.toggle('travel__row--here', row.here);
    });
  };

  return {
    element,
    open: (padSites, at) => {
      sites = [...padSites];
      here = at;
      selected = Math.max(0, at);
      render();
      element.hidden = false;
    },
    close: () => {
      element.hidden = true;
    },
    isOpen: () => !element.hidden,
    select: (index) => {
      selected = index;
      render();
    },
    selected: () => selected,
    dispose: () => {
      stopRelabel();
      element.remove();
    },
  };
}
