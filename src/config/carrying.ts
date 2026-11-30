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
    name: 'Apron pouch',
    description: 'Starting gear.',
    capacity: 100,
    price: 0,
    unlockZone: 0,
    autoDeposit: null,
  },
  {
    id: 'C2',
    name: 'Wicker basket',
    description: 'Woven willow on your hip. Six hundred olives, if you pack them well.',
    capacity: 600,
    price: 25,
    unlockZone: 0,
    autoDeposit: null,
  },
  {
    id: 'C3',
    name: 'Esparto pannier (espuerta)',
    description: 'Woven esparto grass, the way the cortijo has always carried olives.',
    capacity: 5e3,
    price: 400,
    unlockZone: 1,
    autoDeposit: null,
  },
  {
    id: 'C4',
    name: 'Burlap sacks',
    description: 'Fill one, tie it off, start the next.',
    capacity: 25e3,
    price: 5e3,
    unlockZone: 1,
    autoDeposit: null,
  },
  {
    id: 'C5',
    name: 'Wheelbarrow',
    description: 'One wheel, two handles. Pushed in front of you wherever you go.',
    capacity: 3e5,
    price: 6e4,
    unlockZone: 2,
    autoDeposit: null,
  },
  {
    id: 'C6',
    name: 'Mule with panniers',
    description: 'Patient, stubborn, and it follows you around.',
    capacity: 2e6,
    price: 8e5,
    unlockZone: 2,
    autoDeposit: null,
  },
  {
    id: 'C7',
    name: 'Tractor trailer',
    description: 'A farm trailer that follows you along the rows.',
    capacity: 25e6,
    price: 1e7,
    unlockZone: 3,
    autoDeposit: null,
  },
  {
    id: 'C8',
    name: 'Tipper truck',
    description: 'Tip the whole load into the hopper and go back for more. It follows you.',
    capacity: 25e7,
    price: 1.5e8,
    unlockZone: 3,
    autoDeposit: null,
  },
  {
    id: 'C9',
    name: 'Road train',
    description: 'A truck with two trailers in tow. Mind the corners.',
    capacity: 3e9,
    price: 2e9,
    unlockZone: 4,
    autoDeposit: null,
  },
  {
    id: 'C10',
    name: 'Pneumatic olive pipeline',
    description: 'Auto-deposits every 2 s while you are inside any owned zone from Z3 outward.',
    capacity: 3e9,
    price: 3e10,
    unlockZone: 5,
    autoDeposit: { intervalS: 2, minZone: 3 },
  },
  {
    id: 'C11',
    name: 'Pocket-dimension sack',
    description: 'Removes carrying entirely: auto-deposit, anywhere.',
    capacity: Infinity,
    price: 1e12,
    unlockZone: 5,
    autoDeposit: { intervalS: 0, minZone: null },
  },
];

/** Lowest zone index of the zone-bound auto-deposit (the pneumatic pipeline, C10). */
export const PIPELINE_MIN_ZONE =
  CARRYING.find((c) => c.autoDeposit !== null && c.autoDeposit.minZone !== null)?.autoDeposit?.minZone ?? 3;
