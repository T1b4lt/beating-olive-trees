/** Workers: stacking automation (see docs/UPGRADES.md § 5). */
import type { ItemConfig } from './item.ts';

/** One worker type. `price` is the base price of the first unit. */
export interface WorkerConfig extends ItemConfig {
  /** Olives per second added by each unit. */
  readonly rate: number;
}

/** All worker types, in unlock order. */
export const WORKERS: readonly WorkerConfig[] = [
  {
    id: 'A1',
    rate: 4,
    price: 150,
    unlockZone: 1,
  },
  {
    id: 'A2',
    rate: 120,
    price: 1.5e4,
    unlockZone: 2,
  },
  {
    id: 'A3',
    rate: 4e3,
    price: 7.5e5,
    unlockZone: 3,
  },
  {
    id: 'A4',
    rate: 1.2e5,
    price: 2e7,
    unlockZone: 4,
  },
  {
    id: 'A5',
    rate: 4e6,
    price: 4e9,
    unlockZone: 5,
  },
  {
    id: 'A6',
    rate: 1.2e8,
    price: 1.2e11,
    unlockZone: 5,
  },
  {
    id: 'A7',
    rate: 5e8,
    price: 1e13,
    unlockZone: 6,
  },
];
