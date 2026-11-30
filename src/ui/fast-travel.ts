/**
 * The fast-travel list of the blink beacons (M7): a small panel over the game listing the beacon pads. The keys and
 * rows come from the pure view model in `fast-travel-view.ts`; this module only draws them.
 */
import { el, setText } from './dom.ts';
import { travelRows } from './fast-travel-view.ts';

/** Handle returned by {@link createFastTravel}. */
export interface FastTravel {
  readonly element: HTMLElement;
  /** Shows the list of `names`, with the player on pad `here` (also the first selection). */
  readonly open: (names: readonly string[], here: number) => void;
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
  const title = el(doc, 'div', 'travel__title', 'Blink beacons');
  const list = el(doc, 'ol', 'travel__list');
  const hint = el(doc, 'div', 'travel__hint', '1–9: go · W/S or wheel: choose · E: go to the chosen beacon · Q: close');
  panel.append(title, list, hint);
  element.append(panel);
  root.append(element);

  let names: readonly string[] = [];
  let here = -1;
  let selected = 0;

  const render = (): void => {
    const rows = travelRows(names, here, selected);
    while (list.children.length > rows.length) list.lastElementChild?.remove();
    while (list.children.length < rows.length) list.append(el(doc, 'li', 'travel__row'));
    rows.forEach((row, i) => {
      const item = list.children[i] as HTMLElement;
      setText(item, `${row.key ? `${row.key}  ` : ''}${row.label}${row.here ? ' (you are here)' : ''}`);
      item.classList.toggle('travel__row--selected', row.selected);
      item.classList.toggle('travel__row--here', row.here);
    });
  };

  return {
    element,
    open: (padNames, at) => {
      names = [...padNames];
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
    dispose: () => element.remove(),
  };
}
