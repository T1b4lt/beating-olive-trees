/** Land: buying the next zone opens its gates and reveals its items (see docs/UPGRADES.md § 7). */
import type { ItemConfig } from './item.ts';

/** One land purchase. Zones are bought in ring order. */
export interface LandConfig extends ItemConfig {
  /** Index of the zone this purchase gives. */
  readonly zone: number;
}

/** Land purchases for Z1–Z6 (Z0 is owned from the start). Each unlocks once the previous zone is owned. */
export const LAND: readonly LandConfig[] = [
  {
    id: 'Z1',
    zone: 1,
    name: 'The Backyard Orchard',
    description: 'A few rows behind the cortijo, with stone walls and a well.',
    price: 300,
    unlockZone: 0,
  },
  {
    id: 'Z2',
    zone: 2,
    name: 'The Village Groves',
    description: 'Small plots, dirt tracks and a white chapel.',
    price: 25e3,
    unlockZone: 1,
  },
  {
    id: 'Z3',
    zone: 3,
    name: 'The Cortijo Estate',
    description: 'Long, regular rows of big trees, with outposts to deposit at.',
    price: 2e6,
    unlockZone: 2,
  },
  {
    id: 'Z4',
    zone: 4,
    name: 'The Valley Terraces',
    description: 'Terraced hillsides of centenarian trees, for kilometres.',
    price: 1e8,
    unlockZone: 3,
  },
  {
    id: 'Z5',
    zone: 5,
    name: 'The Sea of Olives',
    description: 'Endless rows to the horizon. The trees are impossibly loaded.',
    price: 5e9,
    unlockZone: 4,
  },
  {
    id: 'Z6',
    zone: 6,
    name: 'The Elder Grove',
    description: 'Millennial trees, three times taller, with faintly glowing olives.',
    price: 3e11,
    unlockZone: 5,
  },
];
