/** Global game constants. Every balance number lives in `src/config`; nothing is hard-coded elsewhere. */

/** Coins paid per olive before any value upgrade. */
export const BASE_PRICE = 1;

/** Price growth per owned unit of a worker type: the n-th unit costs `basePrice × 1.15ⁿ`. */
export const WORKER_PRICE_GROWTH = 1.15;

/**
 * Share of the price paid for the last unit of a worker type that selling it back returns (docs/UPGRADES.md § 5).
 * Sell-back is what keeps stacking workers from soft-locking the economy (docs/ECONOMY.md § 6).
 */
export const WORKER_REFUND_RATE = 0.5;

/** Simulation steps per second (fixed timestep, see docs/ARCHITECTURE.md § 3). */
export const SIM_HZ = 20;

/** Olives in one kilogram (statistics screen conversions). */
export const OLIVES_PER_KG = 250;

/** Kilograms of olives needed for one litre of oil. */
export const KG_PER_LITRE = 8;

/** Radius of the base clearing at the centre of the grove, in metres. */
export const BASE_CLEARING_RADIUS_M = 30;

/** Base walking speed in m/s (the boots); sprinting multiplies the current movement speed. */
export const BASE_WALK_SPEED_MPS = 4;

/** Speed multiplier while sprinting. */
export const SPRINT_MULTIPLIER = 1.5;

/** How many upcoming items each shop tab reveals; later ones show as "???". */
export const SHOP_VISIBLE_AHEAD = 2;

/** World seed used when the player does not pick one. */
export const DEFAULT_SEED = 20_241_101;

/** Version of the serialised `GameState` schema. Bump it together with a migration. */
export const SAVE_VERSION = 1;
