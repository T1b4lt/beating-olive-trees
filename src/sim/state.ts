/**
 * `GameState`: the plain, serialisable state of a game (see docs/ARCHITECTURE.md § 4).
 *
 * The large per-tree array lives outside it, in the `TreeStore`.
 */
import { DEFAULT_SEED, SAVE_VERSION } from '../config/constants.ts';
import { DEFAULT_SETTINGS, sanitizeSettings, type Settings } from '../config/settings.ts';
import { WORKERS } from '../config/workers.ts';

export type { Settings };

/**
 * What the player owns. Sequenced tabs store either the index of the best item owned (`tool`, `carrying`,
 * `movement`, where index 0 is the starting gear) or how many items are owned (`net`, `value`).
 */
export interface OwnedItems {
  /** Highest owned zone index (zone 0 is owned from the start). */
  zones: number;
  /** Index of the best tool owned; every lower tool is owned too. */
  tool: number;
  /** Index of the tool in use (≤ `tool`). */
  equippedTool: number;
  /** Number of nets owned. */
  net: number;
  /** Index of the carrying item in use. */
  carrying: number;
  /** Index of the movement item in use. */
  movement: number;
  /** Number of value multipliers owned. */
  value: number;
  /** Whether the weighbridge auto-sell contract is owned. */
  autoSell: boolean;
  /** Units owned per worker type, in `WORKERS` order. */
  workers: number[];
}

/** Lifetime statistics. */
export interface LifetimeStats {
  /** Olives taken from trees (by the player and by workers). */
  harvested: number;
  /** Coins earned from sales. */
  earned: number;
  /** Distance travelled by the player in metres (updated by the player controller). */
  distanceM: number;
  /** Number of purchases. */
  purchases: number;
  /** Worker units sold back. */
  workersSold: number;
  /** Coins returned by worker sell-backs (not counted in `earned`). */
  refunded: number;
}

/** The whole serialisable game state. */
export interface GameState {
  /** Save schema version. */
  version: number;
  /** World seed. */
  seed: number;
  /** Simulated seconds played. */
  timePlayedS: number;
  /** Money (may hold fractions after multipliers; the HUD truncates). */
  coins: number;
  /** Deposited, unsold olives. */
  storage: number;
  /** Olives in the player's load. */
  carried: number;
  /** Owned items. */
  owned: OwnedItems;
  /** Fractional olives not yet moved, per source, so that only whole olives change hands. */
  accumulators: { active: number; workers: number };
  /** Seconds since the last automatic deposit and sale. */
  timers: { autoDepositS: number; autoSellS: number };
  /** Lowest tree id that may still have olives (workers harvest outward from here). */
  workerFrontier: number;
  /**
   * The tree each worker crew is working on, by worker type, one entry per crew (`-1`: none yet). Every unit up to the
   * type's `maxCrews` is a crew; a crew empties its tree, then the rest of its parcel, then moves to the nearest parcel
   * with olives (`sim/workers.ts`).
   */
  workerSites: number[][];
  /** Zones whose trees are all empty, in completion order. */
  zonesCompleted: number[];
  /** Milestone ids already reached. */
  milestones: string[];
  /** Lifetime statistics. */
  stats: LifetimeStats;
  /** `timePlayedS` at which the game was completed, or `null`. */
  completedAt: number | null;
  /**
   * Whether the player picked the last olive left on Grandpa's Tree after the end (docs/GAME_DESIGN.md § 10): the
   * final action of the game, after which the final statistics and the credits show.
   */
  lastOlivePicked: boolean;
  /** Player settings. */
  settings: Settings;
}

/** Options for {@link createInitialState}. */
export interface InitialStateOptions {
  /** World seed (defaults to `DEFAULT_SEED`). */
  seed?: number;
  /** Initial player settings (defaults to {@link DEFAULT_SETTINGS}). */
  settings?: Partial<Settings>;
}

/** Creates the state of a new game: Z0 owned, starting gear, no money. */
export function createInitialState(options: InitialStateOptions = {}): GameState {
  return {
    version: SAVE_VERSION,
    seed: options.seed ?? DEFAULT_SEED,
    timePlayedS: 0,
    coins: 0,
    storage: 0,
    carried: 0,
    owned: {
      zones: 0,
      tool: 0,
      equippedTool: 0,
      net: 0,
      carrying: 0,
      movement: 0,
      value: 0,
      autoSell: false,
      workers: WORKERS.map(() => 0),
    },
    accumulators: { active: 0, workers: 0 },
    timers: { autoDepositS: 0, autoSellS: 0 },
    workerFrontier: 0,
    workerSites: [],
    zonesCompleted: [],
    milestones: [],
    stats: { harvested: 0, earned: 0, distanceM: 0, purchases: 0, workersSold: 0, refunded: 0 },
    completedAt: null,
    lastOlivePicked: false,
    settings: options.settings
      ? sanitizeSettings({ ...DEFAULT_SETTINGS, ...options.settings })
      : { ...DEFAULT_SETTINGS },
  };
}
