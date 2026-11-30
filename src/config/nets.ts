/** Nets: catching multipliers for every tool that `usesNets` (see docs/UPGRADES.md § 2). */
import type { ItemConfig } from './item.ts';

/** One net upgrade. Multipliers stack multiplicatively. */
export interface NetConfig extends ItemConfig {
  /** Factor applied on top of the nets already owned. */
  readonly multiplier: number;
}

/** All nets in purchase order. */
export const NETS: readonly NetConfig[] = [
  {
    id: 'N1',
    multiplier: 1.5,
    price: 500,
    unlockZone: 1,
  },
  {
    id: 'N2',
    multiplier: 2,
    price: 2e5,
    unlockZone: 2,
  },
  {
    id: 'N3',
    multiplier: 3,
    price: 2e8,
    unlockZone: 3,
  },
];
