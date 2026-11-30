/**
 * Toast texts for simulation events (docs/GAME_DESIGN.md § 8): purchases, completed zones, milestones and the end
 * of the game, in the active language. Pure, so every message is unit-tested; `toasts.ts` shows them.
 */
import { ZONES } from '../config/zones.ts';
import { itemName, milestoneText, t, zoneName } from '../i18n/i18n.ts';
import { findItem } from '../sim/shop.ts';
import { outOfOlivesText } from './shop-view.ts';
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
      const name = itemName(item.id);
      if (item.track === 'land') return { text: t('toasts.landBought', { name }), tone: 'success' };
      if (item.track === 'worker') return { text: t('toasts.hired', { name }), tone: 'success' };
      if (item.track === 'tool') return { text: t('toasts.toolBought', { name }), tone: 'success' };
      return { text: t('toasts.bought', { name }), tone: 'success' };
    }
    case 'zoneCompleted': {
      const zone = event.payload.zone;
      if (!ZONES[zone]) return null;
      return { text: t('toasts.zoneCompleted', { zone: zoneName(zone) }), tone: 'milestone' };
    }
    case 'milestone': {
      const text = milestoneText(event.payload.id);
      return text === null ? null : { text, tone: 'milestone' };
    }
    case 'gameCompleted':
      return { text: t('toasts.gameCompleted'), tone: 'milestone' };
    case 'outOfOlives':
      return { text: outOfOlivesText(), tone: 'info' };
  }
}
