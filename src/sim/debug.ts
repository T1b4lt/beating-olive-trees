/**
 * Debug commands behind `?debug` (see docs/ARCHITECTURE.md § 9). They live in `sim/` so that even cheats change
 * the economy through the simulation, never from the UI.
 */
import type { SimContext } from './context.ts';
import { currentPrice, nextItem, buy, type BuyResult } from './shop.ts';

/** Adds coins out of thin air (not counted as earnings). Ignores amounts that are not positive and finite. */
export function grantCoins(ctx: SimContext, amount: number): void {
  if (!(amount > 0) || !Number.isFinite(amount)) return;
  ctx.state.coins += amount;
}

/**
 * Buys the next zone for free: grants exactly its price and buys it, so the usual `purchase` event fires. Returns
 * the purchase result, or `null` when every zone is owned.
 */
export function unlockNextZone(ctx: SimContext): BuyResult | null {
  const land = nextItem('land', ctx.state);
  if (!land) return null;
  grantCoins(ctx, currentPrice(land, ctx.state));
  return buy(ctx, land.id);
}
