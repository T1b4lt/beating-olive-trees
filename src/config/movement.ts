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
    name: 'Boots',
    description: 'Starting gear.',
    speedMps: 4,
    price: 0,
    unlockZone: 0,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M2',
    name: 'Espadrilles (alpargatas)',
    description: 'Rope soles, light on the clods.',
    speedMps: 5,
    price: 60,
    unlockZone: 0,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M3',
    name: 'Bicycle',
    description: 'Two wheels down the dirt tracks. Handlebars in view while you ride.',
    speedMps: 10,
    price: 1.5e3,
    unlockZone: 1,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M4',
    name: 'Moped',
    description: 'A two-stroke buzz between the rows.',
    speedMps: 16,
    price: 4e4,
    unlockZone: 2,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M5',
    name: 'Quad bike',
    description: 'Four fat tyres. The terraces are no trouble now.',
    speedMps: 25,
    price: 1e6,
    unlockZone: 3,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M6',
    name: 'Off-road pickup',
    description: 'A dusty four-by-four with the windows down.',
    speedMps: 35,
    price: 2e7,
    unlockZone: 4,
    fastTravel: false,
    maxAltitudeM: null,
  },
  {
    id: 'M7',
    name: 'Blink beacons',
    description: 'Press E at an outpost or the base to fast-travel. You keep the pickup for driving.',
    speedMps: 35,
    price: 3e9,
    unlockZone: 4,
    fastTravel: true,
    maxAltitudeM: null,
  },
  {
    id: 'M8',
    name: 'Jetpack',
    description: 'Free flight up to 300 m.',
    speedMps: 70,
    price: 1e10,
    unlockZone: 5,
    fastTravel: true,
    maxAltitudeM: 300,
  },
];
