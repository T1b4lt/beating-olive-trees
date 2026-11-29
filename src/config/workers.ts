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
    name: 'Day labourer (jornalero)',
    description: 'A person on a ladder, picking by hand.',
    rate: 4,
    price: 150,
    unlockZone: 1,
  },
  {
    id: 'A2',
    name: 'Harvest crew (cuadrilla)',
    description: 'Four people with poles and nets.',
    rate: 120,
    price: 1.5e4,
    unlockZone: 2,
  },
  {
    id: 'A3',
    name: 'Mechanised team',
    description: 'A tractor with a trunk shaker, plus a trailer.',
    rate: 4e3,
    price: 7.5e5,
    unlockZone: 3,
  },
  {
    id: 'A4',
    name: 'Cooperative contract',
    description: 'Convoys of tractors and straddle harvesters.',
    rate: 1.2e5,
    price: 2e7,
    unlockZone: 4,
  },
  {
    id: 'A5',
    name: 'Harvest robot',
    description: 'A six-legged walker with comb arms.',
    rate: 4e6,
    price: 4e9,
    unlockZone: 5,
  },
  {
    id: 'A6',
    name: 'Drone hive',
    description: 'A hexagonal hive tower and a cloud of drones.',
    rate: 1.2e8,
    price: 1.2e11,
    unlockZone: 5,
  },
  {
    id: 'A7',
    name: 'Nanite bloom',
    description: 'A shimmering silver mist that flows across the canopy.',
    rate: 5e8,
    price: 1e13,
    unlockZone: 6,
  },
];
