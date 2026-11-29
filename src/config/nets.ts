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
    name: 'Jute sheets (mantos de arpillera)',
    description: 'Spread under the tree so beaten olives are not lost in the grass.',
    multiplier: 1.5,
    price: 500,
    unlockZone: 1,
  },
  {
    id: 'N2',
    name: 'Nylon mesh nets',
    description: 'Light, tough and quick to move from tree to tree.',
    multiplier: 2,
    price: 2e5,
    unlockZone: 2,
  },
  {
    id: 'N3',
    name: 'Mechanical net rollers',
    description: 'Small machines pull the nets in and out for you.',
    multiplier: 3,
    price: 2e8,
    unlockZone: 3,
  },
];
