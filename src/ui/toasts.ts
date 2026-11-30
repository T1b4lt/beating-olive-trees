/**
 * Toasts (docs/GAME_DESIGN.md § 8): short messages that slide in for purchases, completed zones and milestones, and
 * fade away. At most {@link MAX_TOASTS} are shown; older ones make room.
 */
import { el } from './dom.ts';
import type { ToastMessage } from './toast-messages.ts';

/** How long a toast stays, in milliseconds. */
export const TOAST_DURATION_MS = 4_000;

/** How long a toast with an interactive action stays, in milliseconds. */
export const TOAST_ACTION_DURATION_MS = 12_000;

/** Most toasts on screen at once. */
export const MAX_TOASTS = 4;

/** Handle returned by {@link createToasts}. */
export interface Toasts {
  readonly element: HTMLElement;
  readonly show: (message: ToastMessage) => void;
  readonly dispose: () => void;
}

/** Creates the toast stack inside `root`. */
export function createToasts(root: HTMLElement): Toasts {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const element = el(doc, 'div', 'toasts');
  element.setAttribute('aria-live', 'polite');
  root.append(element);
  const timers = new Set<number>();
  /** The 4 s lifetime timer of each toast still on screen. */
  const lifetimes = new Map<HTMLElement, number>();

  const remove = (toast: HTMLElement): void => {
    // A toast pushed out early must not be removed again when its lifetime ends.
    const lifetime = lifetimes.get(toast);
    if (lifetime !== undefined) {
      win.clearTimeout(lifetime);
      timers.delete(lifetime);
      lifetimes.delete(toast);
    }
    if (toast.classList.contains('toast--leaving')) return;
    toast.classList.add('toast--leaving');
    const timer = win.setTimeout(() => {
      timers.delete(timer);
      toast.remove();
    }, 300);
    timers.add(timer);
  };

  return {
    element,
    show: (message) => {
      const toast = el(doc, 'div', `toast toast--${message.tone}`, message.action ? undefined : message.text);
      if (message.action) {
        const text = el(doc, 'span', 'toast__text', message.text);
        const btn = el(doc, 'button', 'toast__action', message.action.label);
        btn.type = 'button';
        const onClick = message.action.onClick;
        btn.addEventListener('click', () => {
          onClick();
          remove(toast);
        });
        toast.append(text, btn);
      }
      element.append(toast);
      const live = [...element.children].filter((c) => !c.classList.contains('toast--leaving'));
      for (const old of live.slice(0, Math.max(0, live.length - MAX_TOASTS))) remove(old as HTMLElement);
      const duration = message.action ? TOAST_ACTION_DURATION_MS : TOAST_DURATION_MS;
      const timer = win.setTimeout(() => {
        timers.delete(timer);
        lifetimes.delete(toast);
        remove(toast);
      }, duration);
      timers.add(timer);
      lifetimes.set(toast, timer);
    },
    dispose: () => {
      for (const timer of timers) win.clearTimeout(timer);
      timers.clear();
      lifetimes.clear();
      element.remove();
    },
  };
}
