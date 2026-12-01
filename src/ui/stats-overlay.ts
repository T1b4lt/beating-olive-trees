/**
 * The statistics overlay (`Tab`, docs/GAME_DESIGN.md § 8): lifetime figures with the fun conversions, and each
 * zone's progress. It only writes a {@link StatsView} into the DOM; `game.ts` refreshes it while it is open.
 */
import { el, setText } from './dom.ts';
import type { StatsView } from './stats-view.ts';

/** Handle returned by {@link createStatsOverlay}. */
export interface StatsOverlay {
  readonly element: HTMLElement;
  readonly open: (view: StatsView) => void;
  readonly close: () => void;
  readonly isOpen: () => boolean;
  /** Rewrites the open overlay (does nothing while it is closed). */
  readonly update: (view: StatsView) => void;
  readonly dispose: () => void;
}

/** Creates the (hidden) statistics overlay inside `root`. */
export function createStatsOverlay(root: HTMLElement): StatsOverlay {
  const doc = root.ownerDocument;
  const element = el(doc, 'div', 'stats');
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  const panel = el(doc, 'div', 'stats__panel');
  const title = el(doc, 'h2', 'stats__title');
  const lines = el(doc, 'dl', 'stats__lines');
  const zonesTitle = el(doc, 'h3', 'stats__subtitle');
  const zones = el(doc, 'div', 'stats__zones');
  const hint = el(doc, 'p', 'stats__hint');
  panel.append(title, lines, zonesTitle, zones, hint);
  element.append(panel);
  root.append(element);

  /** The line elements, reused while the number of lines stays the same. */
  let lineCells: { term: HTMLElement; value: HTMLElement }[] = [];
  let zoneCells: { row: HTMLElement; label: HTMLElement; fill: HTMLElement; value: HTMLElement }[] = [];

  const render = (view: StatsView): void => {
    setText(title, view.title);
    setText(zonesTitle, view.zonesTitle);
    setText(hint, view.hint);
    if (lineCells.length !== view.lines.length) {
      lines.replaceChildren();
      lineCells = view.lines.map(() => {
        const term = el(doc, 'dt', '');
        const value = el(doc, 'dd', '');
        lines.append(term, value);
        return { term, value };
      });
    }
    view.lines.forEach((line, i) => {
      const cell = lineCells[i];
      if (!cell) return;
      setText(cell.term, line.label);
      setText(cell.value, line.value);
    });
    if (zoneCells.length !== view.zones.length) {
      zones.replaceChildren();
      zoneCells = view.zones.map(() => {
        const row = el(doc, 'div', 'stats__zone');
        const label = el(doc, 'span', 'stats__zone-label');
        const bar = el(doc, 'span', 'stats__zone-bar');
        const fill = el(doc, 'span', 'stats__zone-fill');
        bar.append(fill);
        const value = el(doc, 'span', 'stats__zone-value');
        row.append(label, bar, value);
        zones.append(row);
        return { row, label, fill, value };
      });
    }
    view.zones.forEach((zone, i) => {
      const cell = zoneCells[i];
      if (!cell) return;
      setText(cell.label, zone.label);
      setText(cell.value, zone.value);
      cell.fill.style.width = `${(zone.progress * 100).toFixed(1)}%`;
      cell.row.classList.toggle('stats__zone--locked', !zone.owned);
      cell.row.classList.toggle('stats__zone--done', zone.owned && zone.progress >= 1);
    });
  };

  return {
    element,
    open: (view) => {
      render(view);
      element.hidden = false;
    },
    close: () => {
      element.hidden = true;
    },
    isOpen: () => !element.hidden,
    update: (view) => {
      if (!element.hidden) render(view);
    },
    dispose: () => element.remove(),
  };
}
