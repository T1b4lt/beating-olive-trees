/**
 * The shop overlay, the Cooperative Shop (docs/GAME_DESIGN.md § 6.1): tabs, item cards with Buy buttons
 * (and a small "Sell 1" button on hired worker types), and the Sell tab. Everything it shows comes from `shop-view.ts`, and every button calls back into the simulation
 * through {@link ShopHandlers}; the overlay never changes the game state itself.
 *
 * While it is open the simulation keeps running, so `update()` is called a few times per second. Cards are patched
 * in place when only their texts change, so buttons do not flicker or lose hover under the mouse. Items further
 * ahead than the next two of a tab show as a row of "???" chips.
 */
import type { BuyResult, SellWorkerResult } from '../sim/shop.ts';
import type { LandShortfall } from '../sim/softlock.ts';
import type { GameState } from '../sim/state.ts';
import { formatNumber } from '../core/format.ts';
import { itemName, onLanguageChange, t, type MessageKey } from '../i18n/i18n.ts';
import { el, setText } from './dom.ts';
import { applyTranslations, translated } from './i18n-dom.ts';
import {
  SHOP_TAB_IDS,
  shopTabLabel,
  outOfOlivesHint,
  sellView,
  shopCards,
  type ShopCardView,
  type ShopTabId,
} from './shop-view.ts';

/** What the shop reads and calls. */
export interface ShopHandlers {
  readonly getState: () => GameState;
  /** The estimated income in coins per second, for "Affordable in ~…" (`estimatedIncome` from `sim/income.ts`). */
  readonly getIncome: () => number;
  /** Buys an item through the simulation. */
  readonly buy: (itemId: string) => BuyResult;
  /** Sells all storage through the simulation; returns the coins earned. */
  readonly sellAll: () => number;
  /** Sells back one unit of a worker type through the simulation. */
  readonly sellWorker: (workerIndex: number) => SellWorkerResult;
  /** Whether the player is out of olives and short of the next land (`landShortfall` from `sim/softlock.ts`). */
  readonly getShortfall: () => LandShortfall | null;
  /** The player asked to close the shop (`E`, `Esc` or the close button). */
  readonly requestClose: () => void;
}

/** Handle returned by {@link createShop}. */
export interface Shop {
  readonly element: HTMLElement;
  readonly open: () => void;
  /** Hides the overlay (the caller handles the pointer lock). */
  readonly close: () => void;
  readonly isOpen: () => boolean;
  /** The tab shown. */
  readonly tab: () => ShopTabId;
  readonly selectTab: (tab: ShopTabId) => void;
  /** Re-reads the state and refreshes the open tab. */
  readonly update: () => void;
  readonly dispose: () => void;
}

/** The DOM of one card, kept to patch it in place. */
interface CardElements {
  readonly root: HTMLElement;
  readonly stat: HTMLElement;
  readonly price: HTMLElement;
  readonly note: HTMLElement;
  readonly button: HTMLButtonElement | null;
  readonly sellButton: HTMLButtonElement | null;
}

/** Messages for refused purchases (normally the Buy button is disabled before that can happen). */
const BUY_FAILURES: Readonly<Record<Exclude<BuyResult, { ok: true }>['reason'], MessageKey>> = {
  'unknown-item': 'shop.failures.unknownItem',
  'already-owned': 'shop.failures.alreadyOwned',
  'out-of-order': 'shop.failures.outOfOrder',
  locked: 'shop.failures.locked',
  unaffordable: 'shop.failures.unaffordable',
};

/** Creates the (hidden) shop inside `root`. */
export function createShop(root: HTMLElement, handlers: ShopHandlers): Shop {
  const doc = root.ownerDocument;
  const win = doc.defaultView ?? window;

  const element = el(doc, 'div', 'shop');
  element.hidden = true;
  element.setAttribute('role', 'dialog');
  translated(element, { 'aria-label': 'shop.dialog' });
  const panel = el(doc, 'div', 'shop__panel');
  const header = el(doc, 'header', 'shop__header');
  const title = translated(el(doc, 'h2', 'shop__title'), { text: 'shop.title' });
  const coins = el(doc, 'div', 'shop__coins');
  const closeButton = el(doc, 'button', 'shop__close', '×');
  closeButton.type = 'button';
  translated(closeButton, { title: 'shop.closeTitle', 'aria-label': 'shop.closeLabel' });
  header.append(title, coins, closeButton);

  const nav = el(doc, 'nav', 'shop__tabs');
  const tabButtons = new Map<ShopTabId, HTMLButtonElement>();
  for (const id of SHOP_TAB_IDS) {
    const button = el(doc, 'button', 'shop__tab', shopTabLabel(id));
    button.type = 'button';
    button.dataset.tab = id;
    tabButtons.set(id, button);
    nav.append(button);
  }
  const body = el(doc, 'div', 'shop__body');
  const message = el(doc, 'div', 'shop__message');
  const footer = translated(el(doc, 'footer', 'shop__footer'), { text: 'shop.footer' });
  panel.append(header, nav, body, message, footer);
  element.append(panel);
  root.append(element);

  let open = false;
  let tab: ShopTabId = 'sell';
  let signature = '';
  let cards = new Map<string, CardElements>();
  let sellParts: {
    storage: HTMLElement;
    price: HTMLElement;
    value: HTMLElement;
    earned: HTMLElement;
    carried: HTMLElement;
    button: HTMLButtonElement;
  } | null = null;
  let messageTimer = 0;

  const flash = (text: string): void => {
    setText(message, text);
    win.clearTimeout(messageTimer);
    messageTimer = win.setTimeout(() => setText(message, ''), 2_500);
  };

  /**
   * The purchase flourish: the bought card (when it is still shown) bounces with a golden shine, and the panel glows.
   * The animations restart when two purchases come quickly.
   */
  const flourish = (itemId: string): void => {
    const targets = [panel, cards.get(itemId)?.root].filter((x): x is HTMLElement => x !== undefined);
    for (const target of targets) {
      target.classList.remove('flourish');
      void target.offsetWidth;
      target.classList.add('flourish');
    }
  };

  /** Builds one card. */
  const buildCard = (card: ShopCardView): CardElements => {
    const rootCard = el(doc, 'article', `shop-card shop-card--${card.status}`);
    rootCard.dataset.item = card.id;
    const name = el(doc, 'h3', 'shop-card__name', card.name);
    rootCard.append(name);
    const flavour = el(doc, 'p', 'shop-card__flavour', card.flavour);
    const stat = el(doc, 'p', 'shop-card__stat', card.stat);
    const row = el(doc, 'div', 'shop-card__row');
    const price = el(doc, 'span', 'shop-card__price', card.price);
    row.append(price);
    let button: HTMLButtonElement | null = null;
    let sellButton: HTMLButtonElement | null = null;
    if (card.sellBack) {
      sellButton = el(doc, 'button', 'shop-card__sell', card.sellBack.label);
      sellButton.type = 'button';
      sellButton.dataset.sellWorker = String(card.sellBack.workerIndex);
      sellButton.title = t('shop.sellOneTitle');
      row.append(sellButton);
    }
    if (card.status === 'available') {
      button = el(doc, 'button', 'shop-card__buy', t('shop.buy'));
      button.type = 'button';
      button.dataset.buy = card.id;
      row.append(button);
    }
    const note = el(doc, 'p', 'shop-card__note', card.note);
    rootCard.append(flavour, stat, row, note);
    return { root: rootCard, stat, price, note, button, sellButton };
  };

  /** Applies the dynamic parts of a card. */
  const patchCard = (parts: CardElements, card: ShopCardView): void => {
    setText(parts.stat, card.stat);
    setText(parts.price, card.price);
    setText(parts.note, card.note);
    parts.root.classList.toggle('shop-card--dimmed', card.dimmed);
    if (parts.button) parts.button.disabled = !card.canBuy;
    if (parts.sellButton && card.sellBack) setText(parts.sellButton, card.sellBack.label);
  };

  const renderSell = (state: GameState): void => {
    const view = sellView(state);
    if (!sellParts || signature !== 'sell') {
      body.replaceChildren();
      cards = new Map();
      const sell = el(doc, 'section', 'shop-sell');
      const line = (label: string): HTMLElement => {
        const value = el(doc, 'span', 'shop-sell__value');
        const row = el(doc, 'div', 'shop-sell__row');
        row.append(el(doc, 'span', 'shop-sell__label', label), value);
        sell.append(row);
        return value;
      };
      const storage = line(t('shop.sell.storage'));
      const price = line(t('shop.sell.pricePerOlive'));
      const value = line(t('shop.sell.saleValue'));
      const button = el(doc, 'button', 'shop-sell__button', t('shop.sell.sellAll'));
      button.type = 'button';
      button.dataset.sell = '';
      const carried = el(doc, 'p', 'shop-sell__note');
      sell.append(button, carried);
      const earned = line(t('shop.sell.earned'));
      body.append(sell);
      sellParts = { storage, price, value, earned, carried, button };
      signature = 'sell';
    }
    setText(sellParts.storage, view.storage);
    setText(sellParts.price, view.pricePerOlive);
    setText(sellParts.value, view.saleValue);
    setText(sellParts.earned, view.earned);
    setText(sellParts.carried, view.carriedNote);
    sellParts.button.disabled = !view.canSell;
  };

  const renderCatalogue = (
    state: GameState,
    current: Exclude<ShopTabId, 'sell'>,
    income: number,
    shortfall: LandShortfall | null,
  ): void => {
    const views = shopCards(current, state, income, shortfall);
    const next = `${current}|${views.map((c) => `${c.id}:${c.status}:${c.sellBack ? 'sb' : ''}`).join(',')}`;
    if (next !== signature) {
      sellParts = null;
      body.replaceChildren();
      const grid = el(doc, 'div', 'shop__grid');
      cards = new Map();
      for (const view of views.filter((v) => v.status !== 'hidden')) {
        const parts = buildCard(view);
        cards.set(view.id, parts);
        grid.append(parts.root);
      }
      body.append(grid);
      // Items further ahead stay a mystery: one small "???" chip each.
      const hidden = views.filter((v) => v.status === 'hidden').length;
      if (hidden > 0) {
        const later = el(doc, 'div', 'shop__later', t('shop.later'));
        for (let i = 0; i < hidden; i++) later.append(el(doc, 'span', 'shop__mystery', '???'));
        body.append(later);
      }
      signature = next;
    }
    for (const view of views) {
      const parts = cards.get(view.id);
      if (parts) patchCard(parts, view);
    }
  };

  /** Marks tabs that have something affordable to buy (and Workers when selling some back is the way out). */
  const updateTabs = (state: GameState, income: number, shortfall: LandShortfall | null): void => {
    for (const [id, button] of tabButtons) {
      button.classList.toggle('shop__tab--active', id === tab);
      button.setAttribute('aria-pressed', String(id === tab));
      const ready =
        id === 'sell'
          ? state.storage > 0
          : (id === 'workers' && outOfOlivesHint(shortfall) !== '') ||
            shopCards(id, state, income).some((card) => card.status === 'available' && card.canBuy);
      button.classList.toggle('shop__tab--ready', ready);
    }
  };

  const update = (): void => {
    if (!open) return;
    const state = handlers.getState();
    setText(coins, t('units.coins', { n: formatNumber(state.coins) }));
    const income = handlers.getIncome();
    const shortfall = handlers.getShortfall();
    updateTabs(state, income, shortfall);
    if (tab === 'sell') renderSell(state);
    else renderCatalogue(state, tab, income, shortfall);
  };

  const selectTab = (next: ShopTabId): void => {
    if (next === tab) return;
    tab = next;
    signature = '';
    sellParts = null;
    setText(message, '');
    update();
  };

  const onClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const tabButton = target.closest<HTMLElement>('[data-tab]');
    if (tabButton?.dataset.tab) {
      selectTab(tabButton.dataset.tab as ShopTabId);
      return;
    }
    const buyButton = target.closest<HTMLButtonElement>('[data-buy]');
    if (buyButton?.dataset.buy) {
      const result = handlers.buy(buyButton.dataset.buy);
      flash(result.ok ? t('shop.flash.bought', { name: itemName(result.item.id) }) : t(BUY_FAILURES[result.reason]));
      update();
      if (result.ok) flourish(result.item.id);
      return;
    }
    const sellWorkerButton = target.closest<HTMLButtonElement>('[data-sell-worker]');
    if (sellWorkerButton?.dataset.sellWorker) {
      const result = handlers.sellWorker(Number(sellWorkerButton.dataset.sellWorker));
      flash(
        result.ok
          ? t('shop.flash.soldWorker', {
              name: itemName(result.item.id),
              coins: t('units.coins', { n: formatNumber(result.refund) }),
            })
          : t('shop.flash.noWorker'),
      );
      update();
      return;
    }
    if (target.closest('[data-sell]')) {
      const earned = handlers.sellAll();
      flash(
        earned > 0
          ? t('shop.flash.sold', { coins: t('units.coins', { n: formatNumber(earned) }) })
          : t('shop.flash.nothingToSell'),
      );
      update();
      return;
    }
    if (target === closeButton) handlers.requestClose();
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!open || event.repeat) return;
    if (event.code === 'Escape' || event.code === 'KeyE') {
      event.preventDefault();
      handlers.requestClose();
    }
  };

  /** Redraws every label in the new language (cards and the Sell tab are rebuilt on the next update). */
  const relabel = (): void => {
    applyTranslations(element);
    for (const [id, button] of tabButtons) setText(button, shopTabLabel(id));
    signature = '';
    sellParts = null;
    update();
  };

  element.addEventListener('click', onClick);
  win.addEventListener('keydown', onKeyDown);
  const stopRelabel = onLanguageChange(relabel);

  return {
    element,
    open: () => {
      if (open) return;
      open = true;
      element.hidden = false;
      signature = '';
      sellParts = null;
      setText(message, '');
      update();
    },
    close: () => {
      open = false;
      element.hidden = true;
    },
    isOpen: () => open,
    tab: () => tab,
    selectTab,
    update,
    dispose: () => {
      stopRelabel();
      win.clearTimeout(messageTimer);
      element.removeEventListener('click', onClick);
      win.removeEventListener('keydown', onKeyDown);
      element.remove();
    },
  };
}
