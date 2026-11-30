/** Carrying gear: the capacity of the carried load (see docs/UPGRADES.md § 3). */
import type { ItemConfig } from './item.ts';

/** Automatic deposit of the carried load, without walking to a hopper. */
export interface AutoDepositConfig {
  /** Seconds between automatic deposits; 0 deposits on every simulation step. */
  readonly intervalS: number;
  /** Lowest zone index the player must be standing in (and own); `null` means anywhere. */
  readonly minZone: number | null;
}

/** One carrying item. Each replaces the one before. */
export interface CarryingConfig extends ItemConfig {
  /** Maximum carried olives (`Infinity` for the pocket-dimension sack). */
  readonly capacity: number;
  /** Automatic deposit, if the item provides one. */
  readonly autoDeposit: AutoDepositConfig | null;
}

/** All carrying items in purchase order. Index 0 is the starting gear. */
export const CARRYING: readonly CarryingConfig[] = [
  {
    id: 'C1',
    capacity: 100,
    price: 0,
    unlockZone: 0,
    autoDeposit: null,
  },
  {
    id: 'C2',
    capacity: 600,
    price: 25,
    unlockZone: 0,
    autoDeposit: null,
  },
  {
    id: 'C3',
    capacity: 5e3,
    price: 400,
    unlockZone: 1,
    autoDeposit: null,
  },
  {
    id: 'C4',
    capacity: 25e3,
    price: 5e3,
    unlockZone: 1,
    autoDeposit: null,
  },
  {
    id: 'C5',
    capacity: 3e5,
    price: 6e4,
    unlockZone: 2,
    autoDeposit: null,
  },
  {
    id: 'C6',
    capacity: 2e6,
    price: 8e5,
    unlockZone: 2,
    autoDeposit: null,
  },
  {
    id: 'C7',
    capacity: 25e6,
    price: 1e7,
    unlockZone: 3,
    autoDeposit: null,
  },
  {
    id: 'C8',
    capacity: 25e7,
    price: 1.5e8,
    unlockZone: 3,
    autoDeposit: null,
  },
  {
    id: 'C9',
    capacity: 3e9,
    price: 2e9,
    unlockZone: 4,
    autoDeposit: null,
  },
  {
    id: 'C10',
    capacity: 3e9,
    price: 3e10,
    unlockZone: 5,
    autoDeposit: { intervalS: 2, minZone: 3 },
  },
  {
    id: 'C11',
    capacity: Infinity,
    price: 1e12,
    unlockZone: 5,
    autoDeposit: { intervalS: 0, minZone: null },
  },
];

/** Lowest zone index of the zone-bound auto-deposit (the pneumatic pipeline, C10). */
export const PIPELINE_MIN_ZONE =
  CARRYING.find((c) => c.autoDeposit !== null && c.autoDeposit.minZone !== null)?.autoDeposit?.minZone ?? 3;
