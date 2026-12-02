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
 * Buys the next zone for free: grants exactly its price and buys it, so the usual `purchase` event fires. When the
 * purchase is refused, the grant is taken back, so no free coins are left behind. Returns the purchase result, or
 * `null` when every zone is owned.
 */
export function unlockNextZone(ctx: SimContext): BuyResult | null {
  const land = nextItem('land', ctx.state);
  if (!land) return null;
  const price = currentPrice(land, ctx.state);
  const before = ctx.state.coins;
  grantCoins(ctx, price);
  const result = buy(ctx, land.id);
  if (!result.ok) ctx.state.coins = before;
  return result;
}

/**
 * Harvests the whole grove at once, as if the workers had (debug, to reach the ending quickly): every tree is emptied
 * into storage, except `leave` olives on Grandpa's Tree, so the player can pick them and make the last delivery by
 * hand (hired workers may take them first). The game completes on the next step once nothing is left on the trees or in the load. Returns the olives
 * taken. Zones that are not owned are emptied too: buy them first (`unlockNextZone`) for a normal ending.
 */
export function harvestGrove(ctx: SimContext, leave = 0): number {
  const { store, state } = ctx;
  const keep = Math.min(Math.max(Math.floor(Number.isFinite(leave) ? leave : 0), 0), store.remaining(0));
  let taken = store.take(0, store.remaining(0) - keep);
  if (store.treeCount > 1) taken += store.takeFromFrontier(1, store.treeCount, store.totalRemaining() - keep).taken;
  state.storage += taken;
  state.stats.harvested += taken;
  // The frontier is the lowest id that may still have olives: Grandpa's Tree while some are left on it.
  state.workerFrontier = keep > 0 ? 0 : store.treeCount;
  state.workerSites.length = 0;
  return taken;
}
