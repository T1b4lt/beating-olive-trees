/**
 * Subtle autosave / manual-save status badge in the top-left corner of the screen (the minimap holds the top-right).
 */
import type { SaveStatus } from '../persistence/storage.ts';
import { t } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';

/** How long "Saved" stays visible before fading out, in milliseconds. */
export const SAVE_INDICATOR_HOLD_MS = 2_000;

/** Handle returned by {@link createSaveIndicator}. */
export interface SaveIndicator {
  readonly element: HTMLElement;
  readonly setStatus: (status: SaveStatus) => void;
  readonly dispose: () => void;
}

/** Creates the save indicator inside `root`. */
export function createSaveIndicator(root: HTMLElement): SaveIndicator {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;
  const element = el(doc, 'div', 'save-indicator');
  element.setAttribute('aria-live', 'polite');
  element.hidden = true;
  root.append(element);

  let hideTimer: number | null = null;
  const clearTimer = (): void => {
    if (hideTimer !== null) {
      win.clearTimeout(hideTimer);
      hideTimer = null;
    }
  };

  return {
    element,
    setStatus: (status) => {
      clearTimer();
      element.hidden = false;
      element.dataset.status = status;
      if (status === 'saving') {
        setText(element, t('save.saving'));
      } else if (status === 'saved') {
        setText(element, t('save.saved'));
        hideTimer = win.setTimeout(() => {
          hideTimer = null;
          element.hidden = true;
        }, SAVE_INDICATOR_HOLD_MS);
      } else {
        setText(element, t('save.failed'));
        hideTimer = win.setTimeout(() => {
          hideTimer = null;
          element.hidden = true;
        }, SAVE_INDICATOR_HOLD_MS * 2);
      }
    },
    dispose: () => {
      clearTimer();
      element.remove();
    },
  };
}
