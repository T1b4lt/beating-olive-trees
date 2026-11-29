/** Zone completion, milestones, the end condition and the time-of-day factor (see docs/GAME_DESIGN.md § 9–10). */
import { MILESTONES } from '../config/milestones.ts';
import type { TreeStore } from '../world/tree-store.ts';
import type { SimContext } from './context.ts';
import { sellAll } from './inventory.ts';

/** The game is complete when no olive is left on any tree and the last load has been delivered. */
export function isGameComplete(ctx: SimContext): boolean {
  return ctx.store.totalRemaining() === 0 && ctx.state.carried === 0;
}

/**
 * Checks for newly completed zones, newly reached milestones and the end of the game, recording them in the state
 * and sending `zoneCompleted`, `milestone` and `gameCompleted` events. Each is reported once.
 *
 * When the game completes and the weighbridge auto-sell contract is owned, the storage left is sold at once (a final
 * settlement) before `gameCompleted` is sent, because `simTick` stops running the auto-sell timer after the end.
 * Without the contract, the storage stays for the player to sell by hand.
 */
export function progressionStep(ctx: SimContext): void {
  const { state, store, events } = ctx;
  for (let zone = 0; zone <= state.owned.zones && zone < store.zoneCount; zone++) {
    if (store.zoneRemaining(zone) === 0 && !state.zonesCompleted.includes(zone)) {
      state.zonesCompleted.push(zone);
      events.emit('zoneCompleted', { zone });
    }
  }
  for (const milestone of MILESTONES) {
    if (state.stats.harvested >= milestone.harvested && !state.milestones.includes(milestone.id)) {
      state.milestones.push(milestone.id);
      events.emit('milestone', { id: milestone.id });
    }
  }
  if (state.completedAt === null && isGameComplete(ctx)) {
    if (state.owned.autoSell) sellAll(ctx, true);
    state.completedAt = state.timePlayedS;
    events.emit('gameCompleted', { timeS: state.timePlayedS });
  }
}

/** Fraction of a zone already harvested, in [0, 1]. */
export function zoneProgress(store: TreeStore, zone: number, initialOlives: number): number {
  if (initialOlives <= 0) return 1;
  return 1 - store.zoneRemaining(zone) / initialOlives;
}

/**
 * Time of day in [0, 1] driven by progress: 0 is dawn, 0.5 midday, 1 golden sunset. It follows the harvested olives
 * on a log scale, so the sky keeps moving through a game whose numbers grow by twelve orders of magnitude.
 */
export function timeOfDay(harvested: number, total: number): number {
  if (total <= 0 || harvested <= 0) return 0;
  if (harvested >= total) return 1;
  return Math.log1p(harvested) / Math.log1p(total);
}
