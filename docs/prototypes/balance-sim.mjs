// Prototype balance simulation for Beating Olive Trees.
//
// A greedy "perfect player" bot plays the economy described in docs/UPGRADES.md
// with a 1-second time step and prints a purchase timeline.
// Run with: node docs/prototypes/balance-sim.mjs
//
// This is a design artefact, not production code. Phase 1 ported it to TypeScript
// (src/sim/balance-bot.ts, run by `just simulate`) on top of the real src/config tables,
// then re-tuned the values. This file keeps the original, pre-tuning values for reference.

/** Fraction of time the active player actually harvests (the rest is walking/depositing). */
const ACTIVE_EFFICIENCY = 0.6;
/** Price growth per owned unit of a worker type. */
const WORKER_PRICE_GROWTH = 1.15;
/** Buy the next zone when the owned pool would run out within this many seconds. */
const ZONE_LOOKAHEAD_S = 45;
/** Safety stop for the simulation (seconds). */
const MAX_TIME_S = 4 * 3600;

const zones = [
  { id: 'Z0', trees: 1, olivesPerTree: 500, price: 0 },
  { id: 'Z1', trees: 20, olivesPerTree: 3_000, price: 300 },
  { id: 'Z2', trees: 400, olivesPerTree: 12_500, price: 25e3 },
  { id: 'Z3', trees: 8_000, olivesPerTree: 25_000, price: 2e6 },
  { id: 'Z4', trees: 150_000, olivesPerTree: 50_000, price: 1e8 },
  { id: 'Z5', trees: 1_000_000, olivesPerTree: 200_000, price: 5e9 },
  { id: 'Z6', trees: 2_000_000, olivesPerTree: 1_500_000, price: 3e11 },
].map((z) => ({ ...z, olives: z.trees * z.olivesPerTree }));

const tools = [
  ['Bare hands', 2, 0],
  ['Hand rake', 10, 40],
  ['Vara', 60, 900],
  ['Telescopic fibreglass pole', 300, 8e3],
  ['Electric vibrating rake', 2e3, 1e5],
  ['Pneumatic comb rig', 1e4, 1.5e6],
  ['Portable branch shaker', 6e4, 1.5e7],
  ['Tractor trunk shaker', 3e5, 1e8],
  ['Umbrella trunk shaker', 2e6, 3e9],
  ['Straddle harvester', 1e7, 2e10],
  ['Resonance tuning fork', 6e7, 2e11],
  ['Gravity harp', 3e8, 2e12],
  ["Swarm conductor's baton", 1e9, 1.5e13],
  ['Orbital shaker uplink', 3e9, 6e13],
  ['Chrono-vara', 1e10, 1e14],
].map(([name, rate, price]) => ({ name, rate, price }));
/** Index of the first tool that benefits from nets (the vara). */
const FIRST_NET_TOOL = 2;

const nets = [
  ['Jute sheets', 1.5, 500],
  ['Nylon mesh nets', 2, 2e5],
  ['Mechanical net rollers', 3, 2e8],
].map(([name, mult, price]) => ({ name, mult, price }));

const values = [
  ['Hand sorting', 1.5, 120],
  ['Cleaning and washing machine', 2, 1.5e5],
  ['Mill contract', 2, 1e8],
  ['Own oil mill (EVOO)', 2.5, 1e10],
  ['Protected Designation of Origin', 2.5, 7e11],
  ['Interplanetary olive exchange', 3, 3e13],
].map(([name, mult, price]) => ({ name, mult, price }));

// [name, rate per unit, base price, unlock zone index]
const workers = [
  ['Day labourer', 4, 150, 1],
  ['Harvest crew', 120, 1.5e4, 2],
  ['Mechanised team', 4e3, 3e6, 3],
  ['Cooperative contract', 1.2e5, 2e8, 4],
  ['Harvest robot', 4e6, 1e10, 5],
  ['Drone hive', 1.2e8, 3e11, 5],
  ['Nanite bloom', 2e9, 1e13, 6],
].map(([name, rate, basePrice, unlock]) => ({ name, rate, basePrice, unlock, owned: 0 }));

const TOTAL_OLIVES = zones.reduce((sum, z) => sum + z.olives, 0);

const state = {
  time: 0,
  coins: 0,
  harvested: 0,
  ownedOlives: zones[0].olives,
  nextZone: 1,
  tool: 0,
  net: 0,
  value: 0,
  netMult: 1,
  price: 1,
};
const timeline = [];

const netMultFor = (toolIndex) => (toolIndex >= FIRST_NET_TOOL ? state.netMult : 1);
const activeRate = () => tools[state.tool].rate * netMultFor(state.tool) * ACTIVE_EFFICIENCY;
const workerRate = () => workers.reduce((sum, w) => sum + w.owned * w.rate, 0);
const workerPrice = (w) => w.basePrice * WORKER_PRICE_GROWTH ** w.owned;
const record = (label) => timeline.push({ time: state.time, label });

/** Lists every purchase the bot could make now, with its payback time in seconds. */
function candidates(rate) {
  const income = rate * state.price;
  const list = [];
  const z = zones[state.nextZone];
  if (z && state.ownedOlives - state.harvested < rate * ZONE_LOOKAHEAD_S) {
    list.push({
      price: z.price,
      payback: 0,
      buy: () => {
        state.ownedOlives += z.olives;
        state.nextZone++;
        record(`ZONE ${z.id}`);
      },
    });
  }
  const nextTool = tools[state.tool + 1];
  if (nextTool) {
    const gain =
      (nextTool.rate - tools[state.tool].rate) * netMultFor(state.tool + 1) * ACTIVE_EFFICIENCY * state.price;
    list.push({
      price: nextTool.price,
      payback: nextTool.price / gain,
      buy: () => (state.tool++, record(`tool  ${nextTool.name}`)),
    });
  }
  const nextNet = nets[state.net];
  if (nextNet && state.tool >= FIRST_NET_TOOL) {
    const gain = tools[state.tool].rate * ACTIVE_EFFICIENCY * state.netMult * (nextNet.mult - 1) * state.price;
    list.push({
      price: nextNet.price,
      payback: nextNet.price / gain,
      buy: () => ((state.netMult *= nextNet.mult), state.net++, record(`nets  ${nextNet.name}`)),
    });
  }
  const nextValue = values[state.value];
  if (nextValue) {
    list.push({
      price: nextValue.price,
      payback: nextValue.price / (income * (nextValue.mult - 1)),
      buy: () => ((state.price *= nextValue.mult), state.value++, record(`value ${nextValue.name}`)),
    });
  }
  for (const w of workers) {
    if (w.unlock >= state.nextZone) continue;
    const price = workerPrice(w);
    list.push({
      price,
      payback: price / (w.rate * state.price),
      buy: () => (w.owned++ === 0 ? record(`work  ${w.name}`) : undefined),
    });
  }
  return list;
}

while (state.harvested < TOTAL_OLIVES && state.time < MAX_TIME_S) {
  const rate = activeRate() + workerRate();
  const harvested = Math.min(rate, state.ownedOlives - state.harvested);
  state.harvested += harvested;
  state.coins += harvested * state.price;
  state.time++;

  for (;;) {
    const list = candidates(rate);
    const pick = list.find((c) => c.payback === 0) ?? list.sort((a, b) => a.payback - b.payback)[0];
    if (!pick || pick.price > state.coins) break;
    state.coins -= pick.price;
    pick.buy();
  }
}

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(3)}m ${String(s % 60).padStart(2, '0')}s`;
for (const { time, label } of timeline) console.log(`${mmss(time)}  ${label}`);
const done = state.harvested >= TOTAL_OLIVES;
console.log(
  `\n${done ? 'COMPLETED' : 'STUCK'} at ${mmss(state.time)} — ${((state.harvested / TOTAL_OLIVES) * 100).toFixed(2)}%`,
);
console.log(workers.map((w) => `${w.name}: ${w.owned}`).join(', '));
