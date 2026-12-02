# Economy and Balance

This document defines the formulas, pacing targets and balance method. The item values are in
[UPGRADES.md](UPGRADES.md).

## 1. Core quantities

| Symbol       | Meaning                                    | Start value       |
| ------------ | ------------------------------------------ | ----------------- |
| `remaining`  | Olives still on trees (sum over all trees) | 6,207,705,060,500 |
| `carried`    | Olives in the player's load                | 0                 |
| `capacity`   | Maximum `carried`                          | 100               |
| `storage`    | Deposited, unsold olives                   | 0                 |
| `coins`      | Money                                      | 0                 |
| `price`      | Coins per olive = `1 × Π valueMultipliers` | 1                 |
| `toolRate`   | Equipped tool's olives/s                   | 2                 |
| `netMult`    | `Π netMultipliers` (applies to tools ≥ T3) | 1                 |
| `workerRate` | `Σ workers[i].owned × workers[i].rate`     | 0                 |

## 2. Formulas

```
activeRate   = toolRate × (tool ≥ T3 ? netMult : 1)                  // while LMB is held on valid targets
perTreeRate  = activeRate / count(targeted trees with olives > 0)    // split across targets
harvest(dt)  = min(activeRate × dt, capacity − carried, olives in targeted owned trees)
workers(dt)  = min(workerRate × dt, olives left in owned zones)      // straight to storage
sell()       : coins += storage × price; storage = 0
workerPrice(i, n) = basePrice_i × 1.15ⁿ                              // n = units already owned
workerRefund(i, n) = workerPrice(i, n − 1) × 0.5                     // selling back 1 of n units (n ≥ 1)
```

- Workers work as **crews**: each unit of a worker type, up to the type's `maxCrews` (A1 10, A2 6, A3 4, A4 3,
  A5–A7 2), is a crew with a tree of its own (`state.workerSites[type][crew]`); further units join those crews and
  make them faster. A crew takes its share of `workers(dt)` (units × rate of its type ÷ its crews) from its tree;
  when the tree is empty it moves to the next free tree of the same **parcel** (a 64 m chunk of the layout), then to
  the nearest parcel with a free tree in the owned zones and fewer than 4 crews (searched up to 6 chunks away), and
  only when there is none to the first free tree from the lowest id with olives left (the "worker frontier"). No two
  crews work the same tree: a crew with no free tree waits (it is not drawn) and its share goes to the other crews,
  so the total is the same. The crews never look at the player. If the player is harvesting the
  same tree, both draw from it and the tree is clamped at 0.
- Which trees the crews pick changes nothing in the economy: the total is the same `workers(dt)`. The zone-level
  balance simulator has no parcels and simply sweeps the frontier outward from the base.
- Fractional olives build up in a per-source accumulator. Only whole olives move between `remaining`, `carried`
  and `storage`, so the counters always show integers. When a step is clamped (full load, empty trees, end of the
  owned zones) the accumulator is reset, so fractions can never be banked for later. The active accumulator is
  also reset on any step where the tool is not in use and whenever the equipped tool changes (equip or purchase).
- When several trees are targeted and one runs out, its share moves to the others in the same step.
- All quantities fit in IEEE-754 doubles with integer precision. The maximum is total revenue ≈ 7.0 × 10¹⁴,
  well under `Number.MAX_SAFE_INTEGER` ≈ 9 × 10¹⁵. **No big-number library is needed.**

## 3. Pacing targets

| Milestone                  | Bot time (sim) | Human target   |
| -------------------------- | -------------- | -------------- |
| First upgrade (basket)     | 0:21           | < 1:00         |
| Z1 bought                  | 1:55           | 2–4 min        |
| Z2 bought                  | 8:58           | 10–15 min      |
| Z3 bought                  | 19:15          | 22–30 min      |
| Z4 bought                  | 31:27          | 35–45 min      |
| Z5 bought (fantasy starts) | 40:15          | 50–60 min      |
| Z6 bought                  | 49:02          | 65–80 min      |
| Chrono-pole (last tool)    | 52:10          | 75–100 min     |
| Game completed             | **56:57**      | **80–110 min** |

The bot is a greedy "perfect player". It wastes no time, buys at the exact optimal moment, and spends 40% of its
time travelling (`ACTIVE_EFFICIENCY = 0.6`). Real players hesitate, explore, read the shop and make suboptimal
choices. A factor of **1.5–2×** over the bot gives the 1–2 hour target.

Rules of thumb that the balance tests must keep:

1. **No dead air**: the gap between two purchases the bot can make is **under 5 minutes**. This includes the wait
   from the start to the first purchase and from the last purchase to the end of the game.
2. **Bot completion** stays between **45 and 70 minutes**.
3. **No softlock** (see § 6).
4. **Every item gets bought** by the bot before the end. Items it never buys are dead content and must be
   re-tuned.
5. **Workers matter in their own zone**: every worker type is first hired before the next zone is bought.
6. **The last tool is enjoyed**: the chrono-vara is bought at least 3 minutes (target about 5) before the end.
7. **The carrying gear keeps up**: the bot's load never fills up during a harvest step.

The numbers behind these rules live in `src/config/balance.ts` (`BALANCE_TARGETS`).

## 4. Balance method

1. The data tables live in `src/config/*.ts`, the single source of truth for every number.
2. `scripts/simulate.ts` runs the greedy bot of `src/sim/balance-bot.ts` against the real config and the real
   `sim/` functions (`buy`, `harvestStep`, `workersStep`, `deposit`, `sellAll`, `progressionStep`). It is a port of
   the original prototype [`docs/prototypes/balance-sim.mjs`](prototypes/balance-sim.mjs), which is kept for
   reference only.
3. `just simulate` prints the purchase timeline (`just simulate --all` also lists every worker unit) with the time of
   day (`sky`, 0 dawn … 1 sunset, GAME_DESIGN.md § 9) at each zone purchase, the longest gap (including the tail from
   the last purchase to the end), and the softlock table. `src/sim/balance.test.ts`
   asserts the rules in § 3 on every `just check`.
4. Tuning loop: change config → `just simulate` → check the timeline → playtest → repeat. Any change to a table
   must also update `UPGRADES.md`.

### 4.1 Greedy bot

The grove is an aggregate `TreeStore` with one virtual tree per zone: per-tree detail does not change the economy,
and the real harvest and worker code runs unchanged on it. On each 1-second step:

1. Harvest with the equipped tool for `ACTIVE_EFFICIENCY` (0.6) of the step, split across the owned zones that
   still have olives. Run the workers for the whole step. Deposit and sell at once.
2. If the owned olives would run out within 45 s, buy the next zone as soon as it is affordable (and save up for it).
3. Otherwise, consider: the next tool, the next net, the next value upgrade, and one more unit of each unlocked
   worker. Score each by **payback time** = `price / Δincome`, and buy the best one when affordable (waiting for it
   if needed). Repeat until nothing is affordable.
4. When the best upgrade is not affordable yet, buy the next **efficiency item** (carrying, movement, the weighbridge
   contract) if it costs at most 60 s of income. These do not change the bot's rate, which models them with the
   constant `ACTIVE_EFFICIENCY`, but paying for them keeps their prices honest and proves they are not dead content.

The bot parameters are in `src/config/balance.ts`.

## 5. Simulation results

`just simulate` with the current config prints (first purchase of each item):

```
  0m 21s  carry Wicker basket  [25]
  0m 55s  tool  Hand rake  [40]
  1m 05s  move  Espadrilles  [60]
  1m 55s  ZONE  Z1  [300]  · sky 0.00
  4m 25s  tool  Wooden beating pole  [900]
  4m 29s  value Hand sorting  [120]
  4m 36s  carry Esparto pannier  [400]
  4m 46s  nets  Jute sheets  [500]
  5m 04s  move  Bicycle  [1,500]
  6m 43s  tool  Telescopic fibreglass pole  [8,000]
  6m 44s  work  Day labourer  [150]
  8m 04s  carry Burlap sacks  [5,000]
  8m 58s  ZONE  Z2  [25.0 K]  · sky 0.20
 11m 54s  tool  Electric vibrating rake  [100 K]
 12m 08s  move  Moped  [40.0 K]
 12m 26s  sell  Weighbridge auto-sell contract  [50.0 K]
 12m 47s  carry Wheelbarrow  [60.0 K]
 13m 39s  value Cleaning and washing machine  [150 K]
 14m 14s  nets  Nylon mesh nets  [200 K]
 16m 29s  tool  Pneumatic comb rig  [1.50 M]
 16m 30s  work  Harvest crew  [15.0 K]
 18m 15s  carry Mule with panniers  [800 K]
 19m 15s  ZONE  Z3  [2.00 M]  · sky 0.39
 19m 31s  move  Quad bike  [1.00 M]
 23m 19s  tool  Portable branch shaker  [15.0 M]
 23m 22s  work  Mechanised team  [750 K]
 23m 52s  carry Tractor trailer  [10.0 M]
 28m 30s  tool  Tractor trunk shaker  [100 M]
 29m 31s  value Mill contract (24 h delivery)  [100 M]
 30m 16s  carry Tipper truck  [150 M]
 31m 17s  nets  Mechanical net rollers  [200 M]
 31m 27s  ZONE  Z4  [100 M]  · sky 0.54
 31m 30s  work  Cooperative contract  [20.0 M]
 31m 36s  move  Off-road pickup  [20.0 M]
 35m 25s  tool  Umbrella trunk shaker  [3.00 B]
 35m 55s  carry Road train  [2.00 B]
 36m 38s  move  Blink beacons  [3.00 B]
 37m 51s  value Own oil mill: cold-extracted EVOO  [5.00 B]
 39m 45s  tool  Straddle harvester  [20.0 B]
 40m 15s  ZONE  Z5  [5.00 B]  · sky 0.70
 40m 27s  move  Jetpack  [10.0 B]
 41m 01s  carry Pneumatic olive pipeline  [30.0 B]
 44m 49s  tool  Resonance tuning fork  [200 B]
 44m 50s  work  Harvest robot  [4.00 B]
 45m 14s  work  Drone hive  [120 B]
 46m 57s  value Protected Designation of Origin  [700 B]
 47m 53s  carry Pocket-dimension sack  [1.00 T]
 48m 58s  tool  Gravity harp  [2.00 T]
 49m 02s  ZONE  Z6  [300 B]  · sky 0.85
 51m 00s  value Interplanetary olive exchange  [10.0 T]
 51m 22s  tool  Swarm conductor's baton  [5.00 T]
 51m 44s  tool  Orbital shaker uplink  [10.0 T]
 52m 10s  tool  Chrono-pole  [20.0 T]
 52m 27s  work  Nanite bloom  [10.0 T]

COMPLETED at 56m 57s — 100.00%
Workers owned: Day labourer 60, Harvest crew 51, Mechanised team 48, Cooperative contract 49, Harvest robot 37, Drone hive 36, Nanite bloom 15
Purchases: 343, longest gap: 4m 38s
Capacity-limited seconds: 0
```

### Tuning done in Phase 1

The port first reproduced the prototype exactly (hand rake 0:34, Z1 1:24, vara 3:54 …). Buying the efficiency
items moved the original values to **62:35**, with a 5:08 gap in Z4 and the chrono-vara 5 seconds before the end.
These changes fixed the issues listed in the design:

| Change                                  | Old → new                                     | Why                                                                                |
| --------------------------------------- | --------------------------------------------- | ---------------------------------------------------------------------------------- |
| A3 Mechanised team base price           | 3 M → 750 K                                   | First hired at 23:22 (with the branch shaker, in Z3) instead of 49:06 (Z5).        |
| A4 Cooperative contract base price      | 200 M → 20 M                                  | First hired right after Z4 (31:30) instead of 54:16 (just before Z6).              |
| A5 Harvest robot / A6 Drone hive prices | 10 B → 4 B, 300 B → 120 B                     | Hired in Z5 (44:50, 45:14) instead of a few seconds before Z6.                     |
| V4 Own oil mill price                   | 10 B → 5 B                                    | Bought in Z4 (37:51) instead of Z5, which also splits the 4:43 wait for T10.       |
| Z6 olives per tree                      | 1.5 M → 3 M (Z6 = 6 T, total 6.2 T)           | A longer final zone, so there is room for a final sprint.                          |
| T13–T15 rates                           | 1 B / 3 B / 10 B → 500 M / 1 B / 2 B olives/s | With nets, 10 B/s emptied all of Z6 in about a minute, which left no final sprint. |
| T13–T15 prices                          | 15 T / 60 T / 100 T → 5 T / 10 T / 20 T       | Z6 items cost about 65% of Z6's revenue, so they all arrived at the very end.      |
| V6 Interplanetary exchange price        | 30 T → 10 T                                   | Same reason; bought 2 minutes into Z6.                                             |
| A7 Nanite bloom rate                    | 2 B → 500 M olives/s                          | Late workers pay back in seconds at ×112.5 and would end the game before T15.      |

Result: completed at **56:57**, longest gap 4:38 (the tail after the last purchase is 4:30), every item bought,
and the **chrono-vara arrives 4:47 before the end**.

Why the endgame needed rates, not only prices: the greedy player reinvests every coin. Workers become very cheap at
the late price multipliers (at ×112.5 the first drone hive pays for itself in about 9 s), so the rate keeps growing
fast after the last tool. A 5-minute final sprint needs `olives left ≈ 300 s × final rate`, and with Z6 at a few
trillion olives that caps the useful Z6 rates at a few billion olives per second. In the search, growing Z6 alone
(up to ×6.7) reached only about 3 minutes and flooded the bot with workers, while flattening the tools alone made
the sci-fi tools barely better than the gravity harp. The chosen mix keeps about a ×2 step per sci-fi tool, and the
visual reach still grows from 200 m to 1.5 km.

### Open points for playtests

- **Z0 and Z1 are short for the bot (1.9 minutes).** That is fine for a human tutorial, but check it in playtests.
- The longest waits (about 4.5 minutes) sit in Z3 and Z4, while the bot saves up for the tractor trunk shaker and the
  straddle harvester. Humans buy workers meanwhile, but watch these spots.
- The bot hires many cheap old workers late in the game (for example 60 day labourers). They are harmless, but
  Phase 9 might hide or merge early worker types once they are obsolete.

## 6. Softlock safety

The next zone's price, plus the land already bought (Z1 … Z(n−1)) and every non-stacking item unlocked so far, must
be lower than the total revenue of the owned zones. Revenue is counted at the price multiplier reachable in those
zones. `src/sim/softlock.ts` computes this table from config (`just simulate` prints it), and `balance.test.ts`
fails if any margin is not positive.

**Workers are covered by sell-back.** Workers stack without limit and each unit costs 15% more, so they are left out
of the table: a player could otherwise sink the revenue of every owned zone into workers, which then empty the
owned zones and leave nothing to sell (this happened in a playtest before Z6). Any worker unit can be sold back for
half the price paid for the last unit (`workerRefund`, `WORKER_REFUND_RATE = 0.5`), which also brings the next
unit's price back down. Selling every unit returns half of everything spent on workers, and that always covers
the next zone: with `c` coins left and `W` spent on workers once the zones are empty (and the value multipliers
bought, as the table assumes), `c + W ≥ revenue − items − land`, so `c + W / 2 ≥ (revenue − items − land) / 2`, which is at least the zone price for Z2–Z6 (workers unlock
with Z1). When the owned zones are empty and coins plus unsold olives do not cover the next land
(`landShortfall`), the shop's Land card and a toast say "Out of olives? Sell workers back in the Workers tab".
The **worker-spammer** bot (`runBalanceBot({ strategy: 'workerSpammer' })`) puts every coin into workers, buys land
only once the owned zones are empty and then sells workers back: it buys every zone and completes at about
4:01:00 (four times slower than the greedy bot), selling back 59 units in all (5–18 before each of Z2–Z6). The
greedy bot never needs sell-back.

The other things that could hold coins back cannot lock the game: olives carried or in storage are counted as coins
to come (deposit and sell them, "Affordable after selling"), the weighbridge contract only sells storage sooner,
land is never lost, and every other item is bought once. One path remains outside the table: a player who skips
the value multipliers (the table counts revenue at the reachable price) and buys every other item. Skipping only
the newest multiplier keeps every margin positive up to Z5, but before Z6 (Z5 olives sold at ×15 instead of ×37.5
while still buying every other Z5 item) the margin is ≈ −0.46 T. Workers sold back help there, but not without
limit. This needs a player to ignore a ×2.5 price upgrade for a whole zone; it is left as an open point for
playtests (a general sell-back for the newest item of a track would close it).

| Next zone | Revenue of owned zones | Items unlocked so far | Earlier land | Zone price | Margin    |
| --------- | ---------------------- | --------------------- | ------------ | ---------- | --------- |
| Z1        | 500 × 1 = 500          | 125                   | 0            | 300        | ✅ 75     |
| Z2        | ≈ 90.7 K (Z1 at ×1.5)  | ≈ 16.5 K              | 300          | 25 K       | ✅ 48.9 K |
| Z3        | ≈ 15.2 M (Z2 at ×3)    | ≈ 2.92 M              | ≈ 25.3 K     | 2 M        | ✅ 10.2 M |
| Z4        | ≈ 1.23 B (Z3 at ×6)    | ≈ 579 M               | ≈ 2.03 M     | 100 M      | ✅ 549 M  |
| Z5        | ≈ 116 B (Z4 at ×15)    | ≈ 33.6 B              | ≈ 102 M      | 5 B        | ✅ 76.9 B |
| Z6        | ≈ 7.79 T (Z5 at ×37.5) | ≈ 3.97 T              | ≈ 5.10 B     | 300 B      | ✅ 3.51 T |

## 7. Number formatting

- **Remaining-olives counter**: always the full integer with thousands separators (`6,207,705,060,500`). The
  digits ticking down are the point of the genre.
- **Everywhere else**: short form with 3 significant digits, `1.25 K`, `3.40 M`, `12.0 B`, `1.50 T`, `2.00 Qa`.
  Below 10,000, plain integers (with separators). Values are truncated, never rounded up, so the HUD never shows
  more coins than the player has (`1,999,999` is `1.99 M`). Above 999 Qa, scientific notation (`1.00e18`).
- **Rates**: `+1.25 M/s` (`formatRate`); rates below 10 keep one decimal (`+1.2/s`).
- **Durations**: `34s`, `5m 07s`, `1h 02m 03s` (`formatDuration`).
- An optional setting forces short form on the main counter too.
- Implementation: one pure function `formatNumber(value, mode)` in `src/core/format.ts`, unit-tested at each
  suffix boundary.
- **Spanish** (Phase 8) swaps the separators and suffixes: `6.207.705.060.500`, `12,3 mil`, `1,25 M`, `12,0 mil M`,
  `1,50 B` (_billón_ = 10¹²), `2,00 mil B`; rates `+2,5/s`. See
  [ARCHITECTURE.md § 13](ARCHITECTURE.md#13-internationalisation-phase-8).

## 8. Fun conversions (statistics screen)

- `kg = olives / 250`
- `litres of oil = kg / 8 = olives / 2,000`
- Total: 6.2 T olives → about **24.8 million tonnes** of olives → about **3.1 billion litres** of oil.
