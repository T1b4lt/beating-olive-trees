/** Value upgrades (price per olive) and the weighbridge auto-sell contract (see docs/UPGRADES.md § 6). */
import type { ItemConfig } from './item.ts';

/** One price multiplier. Multipliers stack multiplicatively on `BASE_PRICE`. */
export interface ValueConfig extends ItemConfig {
  /** Factor applied to the price per olive. */
  readonly multiplier: number;
}

/** Value multipliers in purchase order. */
export const VALUES: readonly ValueConfig[] = [
  {
    id: 'V1',
    multiplier: 1.5,
    price: 120,
    unlockZone: 1,
  },
  {
    id: 'V2',
    multiplier: 2,
    price: 1.5e5,
    unlockZone: 2,
  },
  {
    id: 'V3',
    multiplier: 2,
    price: 1e8,
    unlockZone: 3,
  },
  {
    id: 'V4',
    multiplier: 2.5,
    price: 5e9,
    unlockZone: 4,
  },
  {
    id: 'V5',
    multiplier: 2.5,
    price: 7e11,
    unlockZone: 5,
  },
  {
    id: 'V6',
    multiplier: 3,
    price: 1e13,
    unlockZone: 6,
  },
];

/** The weighbridge contract: sells storage automatically. Shown in the Value tab, bought independently. */
export interface AutoSellConfig extends ItemConfig {
  /** Seconds between automatic sales. */
  readonly intervalS: number;
}

/** The weighbridge auto-sell contract (W1). */
export const AUTO_SELL: AutoSellConfig = {
  id: 'W1',
  intervalS: 5,
  price: 5e4,
  unlockZone: 2,
};
