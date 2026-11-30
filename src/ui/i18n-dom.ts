/**
 * Static labels that follow the game language. An element marked with {@link translated} remembers its message keys
 * in `data-i18n*` attributes; {@link applyTranslations} rewrites every marked element under a root after the
 * language changes. Dynamic texts (the HUD, shop cards…) are recomputed by their views instead.
 */
import { t, type MessageKey } from '../i18n/i18n.ts';

/** What a key can translate on an element. */
export type TranslatedPart = 'text' | 'title' | 'aria-label';

/** The `data-*` attribute that stores the key of each part. */
const ATTRIBUTES: Readonly<Record<TranslatedPart, string>> = {
  text: 'data-i18n',
  title: 'data-i18n-title',
  'aria-label': 'data-i18n-aria-label',
};

const SELECTOR = Object.values(ATTRIBUTES)
  .map((attribute) => `[${attribute}]`)
  .join(',');

/** Writes the translated parts of one marked element. */
function translateElement(element: Element): void {
  const text = element.getAttribute(ATTRIBUTES.text);
  if (text !== null) element.textContent = t(text as MessageKey);
  const title = element.getAttribute(ATTRIBUTES.title);
  if (title !== null) element.setAttribute('title', t(title as MessageKey));
  const label = element.getAttribute(ATTRIBUTES['aria-label']);
  if (label !== null) element.setAttribute('aria-label', t(label as MessageKey));
}

/** Marks `element` so its parts follow the language, writes them now, and returns it. */
export function translated<E extends Element>(element: E, keys: Partial<Record<TranslatedPart, MessageKey>>): E {
  for (const part of Object.keys(keys) as TranslatedPart[]) {
    const key = keys[part];
    if (key !== undefined) element.setAttribute(ATTRIBUTES[part], key);
  }
  translateElement(element);
  return element;
}

/** Rewrites `root` and every marked element inside it in the active language. */
export function applyTranslations(root: Element): void {
  translateElement(root);
  for (const element of root.querySelectorAll(SELECTOR)) translateElement(element);
}
