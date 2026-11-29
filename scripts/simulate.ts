/**
 * Balance simulation (see docs/ECONOMY.md § 4): runs the greedy bot on the real config and sim rules, then prints
 * the purchase timeline and a summary. Run with `just simulate` (add `--all` to list every worker unit).
 */
import { formatNumber } from '../src/core/format.ts';
import type { BotPurchase } from '../src/sim/balance-bot.ts';
import { runBalanceBot } from '../src/sim/balance-bot.ts';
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

/** One timeline line. */
function line(p: BotPurchase): string {
  const what = p.track === 'land' ? p.itemId : p.name;
  const unit = p.first ? '' : ' (+1)';
  return `${clock(p.timeS)}  ${LABELS[p.track]} ${what}${unit}  [${formatNumber(p.price)}]`;
}

const showAll = process.argv.includes('--all');
const result = runBalanceBot();

for (const p of result.purchases) if (showAll || p.first) console.log(line(p));

console.log(
  `\n${result.completed ? 'COMPLETED' : 'STUCK'} at ${clock(result.timeS).trim()} — ` +
    `${(result.harvestedFraction * 100).toFixed(2)}%`,
);
console.log(`Workers owned: ${result.workersOwned.map((w) => `${w.name} ${w.owned}`).join(', ')}`);

const times = [0, ...result.purchases.map((p) => p.timeS)];
const longestGap = Math.max(...times.slice(1).map((t, i) => t - (times[i] ?? 0)));
console.log(`Purchases: ${result.purchases.length}, longest gap: ${clock(longestGap).trim()}`);
console.log(`Capacity-limited seconds: ${result.capacityLimitedS}`);

console.log('\nSoftlock check (next zone: revenue − items − earlier land − price = margin)');
for (const row of softlockTable()) {
  console.log(
    `  Z${row.zone}: ${formatNumber(row.revenue)} (×${row.priceMultiplier}) − ${formatNumber(row.itemsCost)} − ` +
      `${formatNumber(row.landCost)} − ${formatNumber(row.zonePrice)} = ${formatNumber(row.margin)}`,
  );
}
