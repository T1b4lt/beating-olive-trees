/**
 * The no-softlock check of docs/ECONOMY.md § 6, computed from config.
 *
 * Before buying zone n, the player can at most earn the revenue of zones 0 … n−1 at the price multiplier reachable
 * there. That must pay for zone n plus every non-stacking item unlocked so far (workers stack, so they are optional).
 */
import { CARRYING } from '../config/carrying.ts';
import { BASE_PRICE } from '../config/constants.ts';
import type { ItemConfig } from '../config/item.ts';
import { LAND } from '../config/land.ts';
import { MOVEMENT } from '../config/movement.ts';
import { NETS } from '../config/nets.ts';
import { TOOLS } from '../config/tools.ts';
import { AUTO_SELL, VALUES } from '../config/value.ts';
import { ZONES, zoneOlives } from '../config/zones.ts';

/** One row of the softlock table. */
export interface SoftlockRow {
  /** Zone being bought. */
  readonly zone: number;
  /** Price multiplier reachable in the zones already owned. */
  readonly priceMultiplier: number;
  /** Revenue of every olive in the owned zones at that multiplier. */
  readonly revenue: number;
  /** Price of every non-stacking item unlocked so far. */
  readonly itemsCost: number;
  /** Price of the zone. */
  readonly zonePrice: number;
  /** `revenue − itemsCost − zonePrice`; must be positive. */
  readonly margin: number;
}

const NON_STACKING: readonly ItemConfig[] = [...TOOLS, ...NETS, ...CARRYING, ...MOVEMENT, ...VALUES, AUTO_SELL];

/** Computes the softlock table for every zone purchase. */
export function softlockTable(): SoftlockRow[] {
  return LAND.map((land) => {
    const ownedMax = land.zone - 1;
    const priceMultiplier = VALUES.filter((v) => v.unlockZone <= ownedMax).reduce((m, v) => m * v.multiplier, 1);
    const olives = ZONES.filter((z) => z.index <= ownedMax).reduce((sum, z) => sum + zoneOlives(z), 0);
    const revenue = olives * BASE_PRICE * priceMultiplier;
    const itemsCost = NON_STACKING.filter((i) => i.unlockZone <= ownedMax).reduce((sum, i) => sum + i.price, 0);
    return {
      zone: land.zone,
      priceMultiplier,
      revenue,
      itemsCost,
      zonePrice: land.price,
      margin: revenue - itemsCost - land.price,
    };
  });
}
