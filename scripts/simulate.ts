/**
 * Balance simulation (see docs/ECONOMY.md § 4): runs the greedy bot on the real config and sim rules, then prints
 * the purchase timeline (with the time of day, 0 dawn … 1 sunset, at each zone purchase), a summary, the softlock
 * table and the worker-spammer check. Run with `just simulate` (add `--all` to list every worker unit).
 */
import { TOTAL_OLIVES } from '../src/config/zones.ts';
import { formatNumber } from '../src/core/format.ts';
import { itemName } from '../src/i18n/i18n.ts';
import type { BotPurchase } from '../src/sim/balance-bot.ts';
import { longestPurchaseGap, runBalanceBot } from '../src/sim/balance-bot.ts';
import { timeOfDay } from '../src/sim/progression.ts';
import type { ItemTrack } from '../src/sim/shop.ts';
import { softlockTable } from '../src/sim/softlock.ts';

/** Timeline label per track (fixed width, as in the prototype). */
const LABELS: Record<ItemTrack, string> = {
  tool: 'tool ',
  net: 'nets ',
  value: 'value',
  autoSell: 'sell ',
  worker: 'work ',
  carrying: 'carry',
  movement: 'move ',
  land: 'ZONE ',
};

/** `  5m 07s`, right-aligned like the prototype output. */
function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(3)}m ${String(s % 60).padStart(2, '0')}s`;
}

/** The time of day after each step of the run, by simulated time (purchases happen at a step's time). */
const skyAt = new Map<number, number>();

/** One timeline line; zone purchases also show the time of day. */
function line(p: BotPurchase): string {
  const what = p.track === 'land' ? p.itemId : itemName(p.itemId);
  const unit = p.first ? '' : ' (+1)';
  const sky = p.track === 'land' ? `  · sky ${(skyAt.get(p.timeS) ?? 0).toFixed(2)}` : '';
  return `${clock(p.timeS)}  ${LABELS[p.track]} ${what}${unit}  [${formatNumber(p.price)}]${sky}`;
}

const showAll = process.argv.includes('--all');
const result = runBalanceBot({
  onStep: (state) => skyAt.set(state.timePlayedS, timeOfDay(state.stats.harvested, TOTAL_OLIVES)),
});

for (const p of result.purchases) if (showAll || p.first) console.log(line(p));

console.log(
  `\n${result.completed ? 'COMPLETED' : 'STUCK'} at ${clock(result.timeS).trim()} — ` +
    `${(result.harvestedFraction * 100).toFixed(2)}%`,
);
console.log(`Workers owned: ${result.workersOwned.map((w) => `${itemName(w.id)} ${w.owned}`).join(', ')}`);

const longestGap = longestPurchaseGap(result); // includes the tail from the last purchase to the end
console.log(`Purchases: ${result.purchases.length}, longest gap: ${clock(longestGap).trim()}`);
console.log(`Capacity-limited seconds: ${result.capacityLimitedS}`);

console.log('\nSoftlock check (next zone: revenue − items − earlier land − price = margin)');
for (const row of softlockTable()) {
  console.log(
    `  Z${row.zone}: ${formatNumber(row.revenue)} (×${row.priceMultiplier}) − ${formatNumber(row.itemsCost)} − ` +
      `${formatNumber(row.landCost)} − ${formatNumber(row.zonePrice)} = ${formatNumber(row.margin)}`,
  );
}

// The worker spammer (docs/ECONOMY.md § 6): every coin into workers, land only once the owned zones are empty, and
// worker sell-back when it is short. It must still buy every zone and finish.
const spammer = runBalanceBot({ strategy: 'workerSpammer', maxTimeS: 8 * 3600 });
const refunded = spammer.sellBacks.reduce((sum, s) => sum + s.refund, 0);
console.log(
  `\nWorker spammer: ${spammer.completed ? 'COMPLETED' : 'STUCK'} at ${clock(spammer.timeS).trim()}; ` +
    `sold back ${spammer.sellBacks.length} worker units for ${formatNumber(refunded)} coins`,
);
for (const land of spammer.purchases.filter((p) => p.track === 'land')) {
  const sales = spammer.sellBacks.filter((s) => s.timeS === land.timeS);
  const coins = sales.reduce((sum, s) => sum + s.refund, 0);
  console.log(`  ${clock(land.timeS)}  ${land.itemId}  sold back ${sales.length} units (${formatNumber(coins)})`);
}
