/**
 * Zone-completion celebrations (docs/GAME_DESIGN.md § 8): when every olive of a zone is in, a banner rises in the
 * middle of the screen with the zone's name and what comes next, while `game.ts` throws a burst of olives into the
 * air around the player. {@link celebrationView} is pure; {@link createCelebration} shows it.
 */
import { ZONES } from '../config/zones.ts';
import { formatNumber } from '../core/format.ts';
import { t, zoneLabel } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';

/** How long the banner stays, in milliseconds. */
export const CELEBRATION_MS = 5_000;

/** What the banner says. */
export interface CelebrationView {
  readonly title: string;
  readonly zone: string;
  readonly detail: string;
}

/**
 * The banner for a completed `zone`: the next zone to buy when it is not owned yet, else how many olives are still on
 * the trees, or, with every tree bare, the last load to deliver. `null` for an unknown zone.
 */
export function celebrationView(zone: number, ownedZones: number, remaining: number): CelebrationView | null {
  if (!ZONES[zone]) return null;
  const next = zone + 1;
  let detail: string;
  if (ZONES[next] && next > ownedZones) detail = t('celebration.next', { zone: zoneLabel(next) });
  else if (remaining > 0) detail = t('celebration.left', { n: formatNumber(remaining) });
  else detail = t('celebration.deliver');
  return { title: t('celebration.title'), zone: zoneLabel(zone), detail };
}

/** Handle returned by {@link createCelebration}. */
export interface Celebration {
  readonly element: HTMLElement;
  readonly show: (view: CelebrationView) => void;
  readonly hide: () => void;
  readonly dispose: () => void;
}

/** Creates the (hidden) celebration banner inside `root`. */
export function createCelebration(root: HTMLElement): Celebration {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const element = el(doc, 'div', 'celebration');
  element.hidden = true;
  element.setAttribute('aria-live', 'polite');
  const title = el(doc, 'div', 'celebration__title');
  const zone = el(doc, 'div', 'celebration__zone');
  const detail = el(doc, 'div', 'celebration__detail');
  element.append(title, zone, detail);
  root.append(element);
  let timer = 0;

  const hide = (): void => {
    win.clearTimeout(timer);
    element.hidden = true;
  };

  return {
    element,
    show: (view) => {
      setText(title, view.title);
      setText(zone, view.zone);
      setText(detail, view.detail);
      // Restart the entrance animation when a second zone completes while the banner is up.
      element.hidden = true;
      void element.offsetWidth;
      element.hidden = false;
      win.clearTimeout(timer);
      timer = win.setTimeout(hide, CELEBRATION_MS);
    },
    hide,
    dispose: () => {
      win.clearTimeout(timer);
      element.remove();
    },
  };
}
