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
    name: 'Hand sorting',
    description: 'Pick out leaves and twigs before selling.',
    multiplier: 1.5,
    price: 120,
    unlockZone: 1,
  },
  {
    id: 'V2',
    name: 'Cleaning and washing machine',
    description: 'A noisy blower and washer at the hopper.',
    multiplier: 2,
    price: 1.5e5,
    unlockZone: 2,
  },
  {
    id: 'V3',
    name: 'Mill contract (24 h delivery)',
    description: 'Fresh olives make better oil.',
    multiplier: 2,
    price: 1e8,
    unlockZone: 3,
  },
  {
    id: 'V4',
    name: 'Own oil mill: cold-extracted EVOO',
    description: 'A mill building appears next to the cortijo.',
    multiplier: 2.5,
    price: 1e10,
    unlockZone: 4,
  },
  {
    id: 'V5',
    name: 'Protected Designation of Origin',
    description: 'A label on every bottle.',
    multiplier: 2.5,
    price: 7e11,
    unlockZone: 5,
  },
  {
    id: 'V6',
    name: 'Interplanetary olive exchange',
    description: 'Martian colonies pay a premium for Earth-grown oil.',
    multiplier: 3,
    price: 3e13,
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
  name: 'Weighbridge auto-sell contract',
  description: 'Storage is sold automatically every 5 seconds.',
  intervalS: 5,
  price: 5e4,
  unlockZone: 2,
};
