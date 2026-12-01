/**
 * The ending on screen (docs/GAME_DESIGN.md § 10): the captions over the camera flight, then the final statistics
 * screen and the credits, which return to the title. The texts come from `ending-view.ts` and `stats-view.ts`.
 */
import type { MessageKey } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';
import type { CaptionText } from './ending-view.ts';
import { applyTranslations, translated } from './i18n-dom.ts';
import { CREDITS_LINES } from './menus-view.ts';
import type { StatLine } from './stats-view.ts';

/** What the final screen needs from `game.ts`. */
export interface EndingHandlers {
  /** "Return to title" on the final screen or the credits; it may wait for the save. */
  readonly onReturnToTitle: () => Promise<void> | void;
}

/** Handle returned by {@link createEnding}. */
export interface Ending {
  /** Shows a caption over the flight, or fades it out (`null`). */
  readonly caption: (caption: CaptionText | null) => void;
  /** Opens the final statistics screen with these lines. */
  readonly showFinal: (lines: readonly StatLine[]) => void;
  /** Closes the final screen and the captions. */
  readonly hide: () => void;
  readonly isFinalOpen: () => boolean;
  readonly dispose: () => void;
}

/** Creates the (hidden) captions and final screen inside `root`. */
export function createEnding(root: HTMLElement, handlers: EndingHandlers): Ending {
  const doc = root.ownerDocument;

  // Captions over the camera flight.
  const captionBox = el(doc, 'div', 'ending-caption');
  captionBox.setAttribute('aria-live', 'polite');
  const captionText = el(doc, 'div', 'ending-caption__text');
  const captionDetail = el(doc, 'div', 'ending-caption__detail');
  captionBox.append(captionText, captionDetail);
  let captionIndex = -1;

  // The final statistics screen and the credits.
  const element = el(doc, 'div', 'overlay ending');
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  element.setAttribute('aria-modal', 'true');
  const panel = el(doc, 'div', 'menu__panel ending__panel');

  const statsView = el(doc, 'div', 'menu__view menu__view--wide');
  const title = translated(el(doc, 'h1', 'overlay__title ending__title'), { text: 'ending.title' });
  const subtitle = translated(el(doc, 'p', 'overlay__subtitle'), { text: 'ending.subtitle' });
  const lines = el(doc, 'dl', 'stats__lines ending__lines');
  const statsRow = el(doc, 'div', 'menu__row');
  const button = (className: string, key: MessageKey): HTMLButtonElement => {
    const b = translated(el(doc, 'button', className), { text: key });
    b.type = 'button';
    return b;
  };
  const btnCredits = button('overlay__button overlay__button--primary', 'ending.credits');
  const btnTitle = button('overlay__button overlay__button--secondary', 'ending.toTitle');
  statsRow.append(btnCredits, btnTitle);
  statsView.append(title, subtitle, lines, statsRow);

  const creditsView = el(doc, 'div', 'menu__view menu__view--wide');
  creditsView.hidden = true;
  const creditsHeading = translated(el(doc, 'h2', 'menu__heading'), { text: 'menu.credits' });
  const creditsList = el(doc, 'dl', 'credits__list');
  for (const line of CREDITS_LINES) {
    const term = el(doc, 'dt', '', line.term);
    if (line.termKey) translated(term, { text: line.termKey });
    const value = el(doc, 'dd', '', line.value);
    if (line.valueKey) translated(value, { text: line.valueKey });
    creditsList.append(term, value);
  }
  const creditsFooter = translated(el(doc, 'p', 'menu__copy'), { text: 'credits.footer' });
  const thanks = translated(el(doc, 'p', 'ending__thanks'), { text: 'ending.thanks' });
  const btnCreditsTitle = button('overlay__button overlay__button--primary', 'ending.toTitle');
  creditsView.append(creditsHeading, creditsList, creditsFooter, thanks, btnCreditsTitle);

  panel.append(statsView, creditsView);
  element.append(panel);
  root.append(captionBox, element);

  let lastLines: readonly StatLine[] = [];
  const renderLines = (): void => {
    lines.replaceChildren();
    for (const line of lastLines) lines.append(el(doc, 'dt', '', line.label), el(doc, 'dd', '', line.value));
  };

  btnCredits.addEventListener('click', () => {
    statsView.hidden = true;
    creditsView.hidden = false;
  });
  const returnToTitle = (): void => void handlers.onReturnToTitle();
  btnTitle.addEventListener('click', returnToTitle);
  btnCreditsTitle.addEventListener('click', returnToTitle);

  const hideCaption = (): void => {
    captionIndex = -1;
    captionBox.classList.remove('ending-caption--shown');
  };

  return {
    caption: (caption) => {
      if (!caption) {
        hideCaption();
        return;
      }
      if (caption.index !== captionIndex) {
        captionIndex = caption.index;
        captionBox.classList.add('ending-caption--shown');
      }
      setText(captionText, caption.text);
      setText(captionDetail, caption.detail);
      captionDetail.hidden = caption.detail === '';
    },
    showFinal: (finalLines) => {
      hideCaption();
      lastLines = finalLines;
      renderLines();
      applyTranslations(element);
      statsView.hidden = false;
      creditsView.hidden = true;
      element.hidden = false;
    },
    hide: () => {
      hideCaption();
      element.hidden = true;
    },
    isFinalOpen: () => !element.hidden,
    dispose: () => {
      captionBox.remove();
      element.remove();
    },
  };
}
