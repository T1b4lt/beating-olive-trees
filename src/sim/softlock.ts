/**
 * The no-softlock check of docs/ECONOMY.md § 6, computed from config.
 *
 * Before buying zone n, the player can at most earn the revenue of zones 0 … n−1 at the price multiplier reachable
 * there. That must pay for zone n, the land of every earlier zone (Z1 … Z(n−1)) and every non-stacking item unlocked
 * so far (workers stack, so they are optional).
 */
import { CARRYING } from '../config/carrying.ts';
import { BASE_PRICE } from '../config/constants.ts';
import type { ItemConfig } from '../config/item.ts';
import type { LandConfig } from '../config/land.ts';
import { LAND } from '../config/land.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import type { ValueConfig } from '../config/value.ts';
import { AUTO_SELL, VALUES } from '../config/value.ts';
import type { ZoneConfig } from '../config/zones.ts';
import { ZONES, zoneOlives } from '../config/zones.ts';

/** One row of the softlock table. */
export interface SoftlockRow {
  /** Zone being bought. */
  readonly zone: number;
  /** Price multiplier reachable in the zones already owned. */
  readonly priceMultiplier: number;
  /** Revenue of every olive in the owned zones at that multiplier. */
  readonly revenue: number;
  /** Price of every non-stacking item unlocked so far (land excluded). */
  readonly itemsCost: number;
  /** Price of the land already bought before this zone (Z1 … Z(n−1)). */
  readonly landCost: number;
  /** Price of the zone. */
  readonly zonePrice: number;
  /** `revenue − itemsCost − landCost − zonePrice`; must be positive. */
  readonly margin: number;
}

/** The config tables the softlock check reads. Defaults to the real config; tests pass their own. */
export interface SoftlockConfig {
  /** Zones, with their olives. */
  readonly zones: readonly Pick<ZoneConfig, 'index' | 'trees' | 'olivesPerTree'>[];
  /** Land purchases, in zone order. */
  readonly land: readonly LandConfig[];
  /** Value upgrades (their multipliers raise the reachable price). */
  readonly values: readonly Pick<ValueConfig, 'multiplier' | 'unlockZone'>[];
  /** Every non-stacking item except land (tools, nets, carrying, movement, values, auto-sell). */
  readonly items: readonly Pick<ItemConfig, 'price' | 'unlockZone'>[];
  /** Coins per olive before value upgrades. */
  readonly basePrice: number;
}

/** The real config tables. */
export const SOFTLOCK_CONFIG: SoftlockConfig = {
  zones: ZONES,
  land: LAND,
  values: VALUES,
  items: [...TOOLS, ...NETS, ...CARRYING, ...MOVEMENT, ...VALUES, AUTO_SELL],
  basePrice: BASE_PRICE,
};

/** Computes the softlock table for every zone purchase. */
export function softlockTable(config: SoftlockConfig = SOFTLOCK_CONFIG): SoftlockRow[] {
  return config.land.map((land) => {
    const ownedMax = land.zone - 1;
    const priceMultiplier = config.values.filter((v) => v.unlockZone <= ownedMax).reduce((m, v) => m * v.multiplier, 1);
    const olives = config.zones.filter((z) => z.index <= ownedMax).reduce((sum, z) => sum + zoneOlives(z), 0);
    const revenue = olives * config.basePrice * priceMultiplier;
    const itemsCost = config.items.filter((i) => i.unlockZone <= ownedMax).reduce((sum, i) => sum + i.price, 0);
    const landCost = config.land.filter((l) => l.zone < land.zone).reduce((sum, l) => sum + l.price, 0);
    return {
      zone: land.zone,
      priceMultiplier,
      revenue,
      itemsCost,
      landCost,
      zonePrice: land.price,
      margin: revenue - itemsCost - landCost - land.price,
    };
  });
}
