/** Workers: stacking automation (see docs/UPGRADES.md § 5). */
import type { ItemConfig } from './item.ts';

/** One worker type. `price` is the base price of the first unit. */
export interface WorkerConfig extends ItemConfig {
  /** Olives per second added by each unit. */
  readonly rate: number;
  /**
   * Most crews of this type working at once (docs/UPGRADES.md § 5): each unit up to this many is a crew of its own
   * with its own tree; further units join those crews and make them faster. High for the cheap early workers, so
   * every hired labourer is seen at work, low for the late ones, which are hired by the dozen.
   */
  readonly maxCrews: number;
}

/** All worker types, in unlock order. */
export const WORKERS: readonly WorkerConfig[] = [
  {
    id: 'A1',
    rate: 4,
    maxCrews: 10,
    price: 150,
    unlockZone: 1,
  },
  {
    id: 'A2',
    rate: 120,
    maxCrews: 6,
    price: 1.5e4,
    unlockZone: 2,
  },
  {
    id: 'A3',
    rate: 4e3,
    maxCrews: 4,
    price: 7.5e5,
    unlockZone: 3,
  },
  {
    id: 'A4',
    rate: 1.2e5,
    maxCrews: 3,
    price: 2e7,
    unlockZone: 4,
  },
  {
    id: 'A5',
    rate: 4e6,
    maxCrews: 2,
    price: 4e9,
    unlockZone: 5,
  },
  {
    id: 'A6',
    rate: 1.2e8,
    maxCrews: 2,
    price: 1.2e11,
    unlockZone: 5,
  },
  {
    id: 'A7',
    rate: 5e8,
    maxCrews: 2,
    price: 1e13,
    unlockZone: 6,
  },
];
