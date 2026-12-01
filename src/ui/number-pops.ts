/**
 * Number pops (docs/ROADMAP.md Phase 10, "juice"): small numbers that jump out near the crosshair and float away when
 * olives come in (`+12`), are stored (`+340` in amber) or sold (`+1.2 K` with a coin). Harvests arrive twenty times a
 * second, so {@link createPopAccumulator} sums them and lets one pop out every few tenths of a second.
 * {@link popText} and the accumulator are pure; {@link createNumberPops} owns the DOM.
 */
import { formatNumber } from '../core/format.ts';
import { el } from './dom.ts';

/** What a pop counts. */
export type PopKind = 'olives' | 'stored' | 'coins';

/** Seconds between pops of the same kind. */
export const POP_INTERVAL_S = 0.35;

/** How long a pop lives on screen, in milliseconds (matches the CSS animation). */
export const POP_LIFE_MS = 1_100;

/** Most pops on screen at once; the oldest goes first. */
export const MAX_POPS = 10;

/** The text of a pop: a plus sign and the amount in short form. */
export function popText(amount: number): string {
  return `+${formatNumber(amount, 'short')}`;
}

/** Sums amounts per kind and releases them at most once per interval. */
export interface PopAccumulator {
  readonly add: (kind: PopKind, amount: number) => void;
  /** Advances time; returns the pops due now (kind and summed amount). */
  readonly tick: (dtS: number) => { readonly kind: PopKind; readonly amount: number }[];
}

/** Creates a pop accumulator. A kind's first amount after a quiet moment pops on the next tick. */
export function createPopAccumulator(intervalS = POP_INTERVAL_S): PopAccumulator {
  const kinds: PopKind[] = ['olives', 'stored', 'coins'];
  const sums = new Map<PopKind, number>(kinds.map((k) => [k, 0]));
  const waits = new Map<PopKind, number>(kinds.map((k) => [k, 0]));
  return {
    add: (kind, amount) => {
      if (amount > 0 && Number.isFinite(amount)) sums.set(kind, (sums.get(kind) ?? 0) + amount);
    },
    tick: (dtS) => {
      const due: { kind: PopKind; amount: number }[] = [];
      for (const kind of kinds) {
        const wait = Math.max(0, (waits.get(kind) ?? 0) - Math.max(dtS, 0));
        waits.set(kind, wait);
        const sum = sums.get(kind) ?? 0;
        if (sum <= 0 || wait > 0) continue;
        due.push({ kind, amount: sum });
        sums.set(kind, 0);
        waits.set(kind, intervalS);
      }
      return due;
    },
  };
}

/** The number pop layer. */
export interface NumberPops {
  /** Shows a pop of `kind` with `amount`. */
  readonly show: (kind: PopKind, amount: number) => void;
  /** Calm pops (no jump or drift) for "Reduce motion". */
  readonly setCalm: (calm: boolean) => void;
  readonly dispose: () => void;
}

/** Creates the pop layer inside `root`. `rng` spreads the pops sideways so they do not stack. */
export function createNumberPops(root: HTMLElement, rng: () => number = Math.random): NumberPops {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const layer = el(doc, 'div', 'number-pops');
  layer.setAttribute('aria-hidden', 'true');
  root.append(layer);
  const live: { element: HTMLElement; timer: number }[] = [];
  const remove = (entry: { element: HTMLElement; timer: number }): void => {
    win.clearTimeout(entry.timer);
    entry.element.remove();
    const i = live.indexOf(entry);
    if (i >= 0) live.splice(i, 1);
  };
  return {
    show: (kind, amount) => {
      if (live.length >= MAX_POPS && live[0]) remove(live[0]);
      const element = el(doc, 'div', `number-pop number-pop--${kind}`, popText(amount));
      // Olives rise right of the crosshair, stored loads left of it, coins straight above it.
      const side = kind === 'olives' ? 1 : kind === 'stored' ? -1 : 0;
      element.style.setProperty('--pop-x', `${side * 3 + (rng() - 0.5) * 3}rem`);
      layer.append(element);
      const entry = { element, timer: 0 };
      entry.timer = win.setTimeout(() => remove(entry), POP_LIFE_MS);
      live.push(entry);
    },
    setCalm: (calm) => {
      layer.classList.toggle('number-pops--calm', calm);
    },
    dispose: () => {
      for (const entry of [...live]) remove(entry);
      layer.remove();
    },
  };
}
