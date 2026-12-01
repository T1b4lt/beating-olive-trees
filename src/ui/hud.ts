/**
 * The HUD (docs/GAME_DESIGN.md § 8): remaining counter and zone progress at the top, carried load and tool at the
 * bottom left, coins and workers at the bottom right, the crosshair in the middle and its contextual prompt at the
 * bottom centre, out of the way of the view. It only
 * writes a {@link HudView} into the DOM; `game.ts` decides how often (about 10 Hz).
 */
import { t } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';
import type { HudView } from './hud-view.ts';

/** Handle returned by {@link createHud}. */
export interface Hud {
  readonly element: HTMLElement;
  /** Writes the view into the DOM (only the parts that changed). */
  readonly update: (view: HudView) => void;
  /** Shows or hides the whole HUD (hidden on the start screen). */
  readonly setVisible: (visible: boolean) => void;
  /** Highlights the crosshair while it is on something usable. */
  readonly setCrosshairActive: (active: boolean) => void;
  readonly dispose: () => void;
}

/** Creates the HUD inside `root` (the `#ui` layer). */
export function createHud(root: HTMLElement): Hud {
  const doc = root.ownerDocument;
  const element = el(doc, 'div', 'hud');

  const top = el(doc, 'div', 'hud__top');
  const remaining = el(doc, 'div', 'hud__remaining');
  const remainingValue = el(doc, 'span', 'hud__remaining-value');
  const remainingLabel = el(doc, 'span', 'hud__remaining-label');
  remaining.append(remainingValue, doc.createTextNode(' '), remainingLabel);
  const zone = el(doc, 'div', 'hud__zone');
  const zoneBar = el(doc, 'div', 'hud__bar hud__bar--zone');
  const zoneFill = el(doc, 'div', 'hud__bar-fill');
  zoneBar.append(zoneFill);
  const zoneLabel = el(doc, 'span', 'hud__zone-label');
  zone.append(zoneBar, zoneLabel);
  top.append(remaining, zone);

  const center = el(doc, 'div', 'hud__center');
  const prompt = el(doc, 'div', 'hud__prompt');
  const crosshair = el(doc, 'div', 'hud__crosshair');
  center.append(crosshair);

  const left = el(doc, 'div', 'hud__corner hud__corner--left');
  const carryLine = el(doc, 'div', 'hud__line');
  const carryName = el(doc, 'span', 'hud__label');
  const carried = el(doc, 'span', 'hud__value');
  carryLine.append(carryName, carried);
  const carryBar = el(doc, 'div', 'hud__bar hud__bar--carry');
  const carryFill = el(doc, 'div', 'hud__bar-fill');
  carryBar.append(carryFill);
  const toolLine = el(doc, 'div', 'hud__line');
  const toolName = el(doc, 'span', 'hud__label');
  const toolRate = el(doc, 'span', 'hud__value');
  toolLine.append(toolName, toolRate);
  left.append(carryLine, carryBar, toolLine);

  const right = el(doc, 'div', 'hud__corner hud__corner--right');
  const coins = el(doc, 'div', 'hud__coins');
  const workers = el(doc, 'div', 'hud__workers');
  right.append(coins, workers);

  element.append(top, center, prompt, left, right);
  root.append(element);

  let lastZoneWidth = '';
  let lastCarryWidth = '';
  let lastLevel = '';

  return {
    element,
    update: (view) => {
      setText(remainingValue, view.remaining);
      setText(remainingLabel, t('hud.remaining'));
      setText(zoneLabel, view.zoneLabel);
      const zoneWidth = `${(view.zoneProgress * 100).toFixed(1)}%`;
      if (zoneWidth !== lastZoneWidth) zoneFill.style.width = lastZoneWidth = zoneWidth;
      setText(carryName, view.carryName);
      setText(carried, view.carried);
      const carryWidth = `${(view.carryFraction * 100).toFixed(1)}%`;
      if (carryWidth !== lastCarryWidth) carryFill.style.width = lastCarryWidth = carryWidth;
      if (view.carryLevel !== lastLevel) {
        carryBar.dataset.level = lastLevel = view.carryLevel;
        carried.dataset.level = view.carryLevel;
      }
      setText(toolName, view.toolName);
      setText(toolRate, view.toolRate);
      setText(coins, view.coins);
      setText(workers, view.workers);
      setText(prompt, view.prompt ?? '');
      prompt.hidden = view.prompt === null;
    },
    setVisible: (visible) => {
      element.hidden = !visible;
    },
    setCrosshairActive: (active) => {
      crosshair.classList.toggle('hud__crosshair--active', active);
    },
    dispose: () => element.remove(),
  };
}
