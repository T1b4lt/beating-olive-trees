/**
 * Carried load, storage and selling (see docs/GAME_DESIGN.md § 3): deposit at a hopper, sell at the shop, plus the
 * automatic deposit (pipeline, pocket sack) and the automatic sale (weighbridge contract).
 */
import { CARRYING } from '../config/carrying.ts';
import { AUTO_SELL } from '../config/value.ts';
import type { SimContext } from './context.ts';
import { itemAt, pricePerOlive } from './economy.ts';

/** Moves the whole carried load into storage. Returns the amount moved. */
export function deposit(ctx: SimContext, auto = false): number {
  const amount = ctx.state.carried;
  if (amount <= 0) return 0;
  ctx.state.carried = 0;
  ctx.state.storage += amount;
  ctx.events.emit('deposited', { amount, auto });
  return amount;
}

/** Sells all storage at the current price per olive. Returns the coins earned. */
export function sellAll(ctx: SimContext, auto = false): number {
  const amount = ctx.state.storage;
  if (amount <= 0) return 0;
  const coins = amount * pricePerOlive(ctx.state);
  ctx.state.storage = 0;
  ctx.state.coins += coins;
  ctx.state.stats.earned += coins;
  ctx.events.emit('sold', { amount, coins, auto });
  return coins;
}

/**
 * Whether the current carrying item may auto-deposit with the player in `playerZone` (`null` when outside every
 * zone, for example in the base courtyard).
 */
export function canAutoDeposit(ctx: SimContext, playerZone: number | null): boolean {
  const rule = itemAt(CARRYING, ctx.state.owned.carrying).autoDeposit;
  if (!rule) return false;
  if (rule.minZone === null) return true;
  return playerZone !== null && playerZone >= rule.minZone && playerZone <= ctx.state.owned.zones;
}

/** Runs the automatic deposit and sale timers for `dtS` seconds. */
export function inventoryStep(ctx: SimContext, dtS: number, playerZone: number | null): void {
  const { state } = ctx;
  const rule = itemAt(CARRYING, state.owned.carrying).autoDeposit;
  if (rule && canAutoDeposit(ctx, playerZone)) {
    state.timers.autoDepositS += dtS;
    if (state.timers.autoDepositS >= rule.intervalS) {
      state.timers.autoDepositS = rule.intervalS > 0 ? state.timers.autoDepositS % rule.intervalS : 0;
      deposit(ctx, true);
    }
  } else {
    state.timers.autoDepositS = 0;
  }

  if (state.owned.autoSell) {
    state.timers.autoSellS += dtS;
    if (state.timers.autoSellS >= AUTO_SELL.intervalS) {
      state.timers.autoSellS %= AUTO_SELL.intervalS;
      sellAll(ctx, true);
    }
  }
}
