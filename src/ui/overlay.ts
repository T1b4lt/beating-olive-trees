/**
 * Click-to-play start screen and pause overlay. Pointer lock needs a user gesture, so the game starts behind a
 * click. When the lock is lost (Esc, alt-tab) the pause overlay appears; clicking it locks the pointer again.
 * Deliberately minimal: the full menus come in Phase 7.
 */

/** The overlay's states. */
export type OverlayMode = 'start' | 'paused' | 'hidden';

/** Handle returned by {@link createOverlay}. */
export interface Overlay {
  readonly element: HTMLElement;
  readonly mode: () => OverlayMode;
  readonly show: (mode: OverlayMode) => void;
  /** Shows a short hint under the button (for example when the browser refused the pointer lock). */
  readonly hint: (text: string) => void;
  readonly dispose: () => void;
}

const CONTROLS: readonly (readonly [string, string])[] = [
  ['Mouse', 'Look'],
  ['W A S D', 'Move'],
  ['Shift', 'Sprint'],
  ['Space', 'Jump'],
  ['Left mouse', 'Harvest (hold)'],
  ['E', 'Deposit at the hopper, open the shop'],
  ['1–9 / wheel', 'Switch tools'],
  ['M', 'Grove map (from Zone 3)'],
  ['Esc', 'Pause'],
];

/**
 * Creates the overlay inside `root` (the `#ui` layer). `onActivate` runs on a click on the overlay; it should
 * request the pointer lock.
 */
export function createOverlay(root: HTMLElement, onActivate: () => void): Overlay {
  const doc = root.ownerDocument;
  const element = doc.createElement('div');
  element.className = 'overlay';
  element.setAttribute('role', 'dialog');

  const title = doc.createElement('h1');
  title.className = 'overlay__title';
  const subtitle = doc.createElement('p');
  subtitle.className = 'overlay__subtitle';
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'overlay__button';
  const hintLine = doc.createElement('p');
  hintLine.className = 'overlay__hint';
  const controls = doc.createElement('dl');
  controls.className = 'overlay__controls';
  for (const [key, action] of CONTROLS) {
    const dt = doc.createElement('dt');
    dt.textContent = key;
    const dd = doc.createElement('dd');
    dd.textContent = action;
    controls.append(dt, dd);
  }
  element.append(title, subtitle, button, hintLine, controls);
  root.append(element);

  let mode: OverlayMode = 'hidden';
  const show = (next: OverlayMode): void => {
    mode = next;
    element.hidden = next === 'hidden';
    hintLine.textContent = '';
    if (next === 'start') {
      title.textContent = 'Beating Olive Trees';
      subtitle.textContent = 'A winter harvest morning in Andalusia.';
      button.textContent = 'Click to play';
    } else if (next === 'paused') {
      title.textContent = 'Paused';
      subtitle.textContent = '';
      button.textContent = 'Click to resume';
    }
  };
  const onClick = (): void => onActivate();
  element.addEventListener('click', onClick);
  show('start');

  return {
    element,
    mode: () => mode,
    show,
    hint: (text) => {
      hintLine.textContent = text;
    },
    dispose: () => {
      element.removeEventListener('click', onClick);
      element.remove();
    },
  };
}
