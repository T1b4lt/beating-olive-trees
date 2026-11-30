/**
 * Toast texts for simulation events (docs/GAME_DESIGN.md § 8): purchases, completed zones, milestones and the end
 * of the game. Pure, so every message is unit-tested; `toasts.ts` shows them.
 */
import { MILESTONES } from '../config/milestones.ts';
import { ZONES } from '../config/zones.ts';
import { findItem } from '../sim/shop.ts';
import { OUT_OF_OLIVES_HINT } from './shop-view.ts';
import type { SimEvents } from '../sim/events.ts';

/** How a toast is styled. */
export type ToastTone = 'info' | 'success' | 'milestone';

/** Optional action button shown inside a toast (for example downloading a corrupt save). */
export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

/** One toast. */
export interface ToastMessage {
  readonly text: string;
  readonly tone: ToastTone;
  readonly action?: ToastAction;
}

/** The events that show a toast. */
export type ToastEvent =
  | { readonly type: 'purchase'; readonly payload: SimEvents['purchase'] }
  | { readonly type: 'zoneCompleted'; readonly payload: SimEvents['zoneCompleted'] }
  | { readonly type: 'milestone'; readonly payload: SimEvents['milestone'] }
  | { readonly type: 'gameCompleted'; readonly payload: SimEvents['gameCompleted'] }
  /** The owned zones are empty and the next land is out of reach, but workers can be sold back. */
  | { readonly type: 'outOfOlives' };

/** The toast for an event, or `null` for unknown items or milestones. */
export function toastFor(event: ToastEvent): ToastMessage | null {
  switch (event.type) {
    case 'purchase': {
      const item = findItem(event.payload.itemId);
      if (!item) return null;
      const name = item.config.name;
      if (item.track === 'land') return { text: `${name} is yours: its trees can be harvested now`, tone: 'success' };
      if (item.track === 'worker') return { text: `Hired: ${name}`, tone: 'success' };
      if (item.track === 'tool') return { text: `Bought ${name} (equipped)`, tone: 'success' };
      return { text: `Bought ${name}`, tone: 'success' };
    }
    case 'zoneCompleted': {
      const zone = ZONES[event.payload.zone];
      if (!zone) return null;
      return { text: `Every olive of ${zone.name} harvested!`, tone: 'milestone' };
    }
    case 'milestone': {
      const milestone = MILESTONES.find((m) => m.id === event.payload.id);
      return milestone ? { text: milestone.text, tone: 'milestone' } : null;
    }
    case 'gameCompleted':
      return { text: 'The last olive is in. The whole grove is harvested!', tone: 'milestone' };
    case 'outOfOlives':
      return { text: OUT_OF_OLIVES_HINT, tone: 'info' };
  }
}
