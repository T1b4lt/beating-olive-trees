/** Movement gear (see docs/UPGRADES.md § 4). */
import type { ItemConfig } from './item.ts';

/** One movement item. Each replaces the one before. */
export interface MovementConfig extends ItemConfig {
  /** Base (non-sprint) speed in m/s. */
  readonly speedMps: number;
  /** Fast travel between the base and owned outposts with `E`. Kept by every later item. */
  readonly fastTravel: boolean;
  /** Free flight up to `maxAltitudeM`; `null` means no flight. */
  readonly maxAltitudeM: number | null;
}

/** All movement items in purchase order. Index 0 is the starting gear. */
export const MOVEMENT: readonly MovementConfig[] = [
  {
    id: 'M1',
    speedMps: 4,
    price: 0,
    unlockZone: 0,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M2',
    speedMps: 5,
    price: 60,
    unlockZone: 0,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M3',
    speedMps: 10,
    price: 1.5e3,
    unlockZone: 1,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M4',
    speedMps: 16,
    price: 4e4,
    unlockZone: 2,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M5',
    speedMps: 25,
    price: 1e6,
    unlockZone: 3,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M6',
    speedMps: 35,
    price: 2e7,
    unlockZone: 4,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M7',
    speedMps: 35,
    price: 3e9,
    unlockZone: 4,
    fastTravel: true,
    maxAltitudeM: null,
  },
  {
    id: 'M8',
    speedMps: 70,
    price: 1e10,
    unlockZone: 5,
    fastTravel: true,
    maxAltitudeM: 300,
  },
];
