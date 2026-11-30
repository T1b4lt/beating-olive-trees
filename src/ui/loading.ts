/**
 * The loading screen shown while the layout worker plants the grove (docs/ARCHITECTURE.md § 5.1). The target is
 * under a second, so it is plain text without a progress bar.
 */
import { formatNumber } from '../core/format.ts';
import { t } from '../i18n/i18n.ts';
import { el } from './dom.ts';

/** Handle returned by {@link createLoadingScreen}. */
export interface LoadingScreen {
  readonly element: HTMLElement;
  /** Replaces the status line (for example with an error). */
  readonly setText: (text: string) => void;
  readonly dispose: () => void;
}

/** Shows the loading screen inside `root` for a grove of `trees` trees. */
export function createLoadingScreen(root: HTMLElement, trees: number): LoadingScreen {
  const doc = root.ownerDocument;
  const element = el(doc, 'div', 'loading');
  element.setAttribute('role', 'status');
  const title = el(doc, 'div', 'loading__title', t('game.title'));
  const text = el(doc, 'div', 'loading__text', t('loading.planting', { trees: formatNumber(trees, 'full') }));
  element.append(title, text);
  root.append(element);
  return {
    element,
    setText: (value) => {
      text.textContent = value;
    },
    dispose: () => element.remove(),
  };
}
