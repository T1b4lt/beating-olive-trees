# Economy and Balance

This document defines the formulas, pacing targets and balance method. The item values are in
[UPGRADES.md](UPGRADES.md).

## 1. Core quantities

| Symbol       | Meaning                                    | Start value       |
| ------------ | ------------------------------------------ | ----------------- |
| `remaining`  | Olives still on trees (sum over all trees) | 3,207,705,060,500 |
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
```

- Workers take olives from owned trees **in order of distance from the base** (the "worker frontier"). If the
  player is harvesting the same tree, both draw from it and the tree is clamped at 0.
- Fractional olives build up in a per-source accumulator. Only whole olives move between `remaining`, `carried`
  and `storage`, so the counters always show integers.
- All quantities fit in IEEE-754 doubles with integer precision. The maximum is total revenue ≈ 3.6 × 10¹⁴,
  well under `Number.MAX_SAFE_INTEGER` ≈ 9 × 10¹⁵. **No big-number library is needed.**

## 3. Pacing targets

| Milestone                  | Bot time (sim) | Human target   |
| -------------------------- | -------------- | -------------- |
| First upgrade (hand rake)  | 0:34           | < 1:00         |
| Z1 bought                  | 1:24           | 2–4 min        |
| Z2 bought                  | 8:08           | 10–15 min      |
| Z3 bought                  | 17:39          | 22–30 min      |
| Z4 bought                  | 27:06          | 35–45 min      |
| Z5 bought (fantasy starts) | 37:43          | 50–60 min      |
| Z6 bought                  | 47:31          | 65–80 min      |
| Game completed             | **55:29**      | **80–110 min** |

The bot is a greedy "perfect player". It wastes no time, buys at the exact optimal moment, and spends 40% of its
time travelling (`ACTIVE_EFFICIENCY = 0.6`). Real players hesitate, explore, read the shop and make suboptimal
choices. A factor of **1.5–2×** over the bot gives the 1–2 hour target.

Rules of thumb that the balance tests must keep:

1. **No dead air**: the gap between two purchases the bot can make is **under 5 minutes**.
2. **Bot completion** stays between **45 and 70 minutes**.
3. **No softlock** (see § 6).
4. **Every item gets bought** by the bot before the end. Items it never buys are dead content and must be
   re-tuned.

## 4. Balance method

1. The data tables live in `src/config/*.ts` (Phase 1).
2. `scripts/simulate.ts` runs the same greedy bot as the prototype
   [`docs/prototypes/balance-sim.mjs`](prototypes/balance-sim.mjs), but against the real config and the real
   `sim/` economy functions.
3. `just simulate` prints the purchase timeline. A Vitest test (`balance.test.ts`) asserts the rules in § 3.
4. Tuning loop: change config → `just simulate` → check the timeline → playtest → repeat. Any change to a table
   must also update `UPGRADES.md`.

### 4.1 Greedy bot

On each 1-second step:

1. Harvest `activeRate × ACTIVE_EFFICIENCY + workerRate`, capped by olives left in owned zones. Sell at once.
2. If the owned olives would run out within 45 s, buy the next zone as soon as it is affordable.
3. Otherwise, consider: the next tool, the next net, the next value upgrade, and one more unit of each unlocked
   worker. Score each by **payback time** = `price / Δincome`, and buy the best one if affordable. Repeat
   until nothing is affordable.

Carrying and movement items are not in the bot, because they change _efficiency_, not raw rate. The bot models them
as the constant `ACTIVE_EFFICIENCY`. Their prices are small next to the zone revenue (≤ 5%), so they do not
distort the economy.

## 5. Prototype results

The prototype with the values from `UPGRADES.md` produces this timeline:

```
  0m 34s  tool  Hand rake
  1m 24s  ZONE Z1
  3m 54s  tool  Vara
  3m 58s  value Hand sorting
  4m 07s  nets  Jute sheets
  5m 46s  tool  Telescopic fibreglass pole
  5m 47s  work  Day labourer
  8m 08s  ZONE Z2
 10m 40s  tool  Electric vibrating rake
 11m 35s  value Cleaning and washing machine
 12m 12s  nets  Nylon mesh nets
 14m 30s  tool  Pneumatic comb rig
 14m 31s  work  Harvest crew
 17m 39s  ZONE Z3
 19m 39s  tool  Portable branch shaker
 24m 46s  tool  Tractor trunk shaker
 25m 48s  value Mill contract
 26m 50s  nets  Mechanical net rollers
 27m 06s  ZONE Z4
 32m 09s  tool  Umbrella trunk shaker
 37m 18s  tool  Straddle harvester
 37m 43s  ZONE Z5
 38m 05s  value Own oil mill (EVOO)
 42m 12s  tool  Resonance tuning fork
 42m 12s  work  Mechanised team
 44m 36s  value Protected Designation of Origin
 47m 21s  tool  Gravity harp
 47m 21s  work  Cooperative contract
 47m 22s  work  Harvest robot
 47m 27s  work  Drone hive
 47m 31s  ZONE Z6
 50m 58s  tool  Swarm conductor's baton
 53m 14s  value Interplanetary olive exchange
 53m 30s  work  Nanite bloom
 54m 36s  tool  Orbital shaker uplink
 55m 23s  tool  Chrono-vara

COMPLETED at 55m 29s — 100.00%
Workers owned: Day labourer 39, Harvest crew 30, Mechanised team 17, Cooperative 11, Robot 8, Drone hive 8, Nanite 3
```

### Known tuning issues (to address in the balance phase)

- **Mid-game workers arrive late.** The bot buys its first mechanised team at 42 minutes, long after Z3 opens,
  because tools pay back faster. Workers should feel useful in Z3–Z4. Candidate fix: lower the base prices of A3
  and A4, or raise their rates.
- **The chrono-vara arrives 6 seconds before the end.** It should be bought about 5 minutes before the end so the
  final sprint can be enjoyed. Candidate fix: lower its price, or grow Z6.
- **Z0 and Z1 are short for the bot (1.4 minutes).** That is fine for a human tutorial, but check it in playtests.

## 6. Softlock safety

The next zone's price, plus every non-stacking item unlocked so far, must be lower than the total revenue of the
owned zones. Revenue is counted at the price multiplier reachable in those zones.

| Next zone | Revenue of owned zones | Items unlocked so far | Zone price | Margin   |
| --------- | ---------------------- | --------------------- | ---------- | -------- |
| Z1        | 500 × 1 = 500          | 125                   | 300        | ✅ 75    |
| Z2        | ≈ 90 K (Z1 at ×1.5)    | ≈ 16.5 K              | 25 K       | ✅ 48 K  |
| Z3        | ≈ 15 M (Z2 at ×3)      | ≈ 3 M                 | 2 M        | ✅ 10 M  |
| Z4        | ≈ 1.2 B (Z3 at ×6)     | ≈ 580 M               | 100 M      | ✅ 520 M |
| Z5        | ≈ 113 B (Z4 at ×15)    | ≈ 38 B                | 5 B        | ✅ 70 B  |
| Z6        | ≈ 7.5 T (Z5 at ×37.5)  | ≈ 4 T                 | 300 B      | ✅ 3.2 T |

The Phase 1 test suite computes this table from config and fails if any margin is negative.

## 7. Number formatting

- **Remaining-olives counter**: always the full integer with thousands separators (`3,207,705,060,500`). The
  digits ticking down are the point of the genre.
- **Everywhere else**: short form with 3 significant digits, `1.25 K`, `3.40 M`, `12.0 B`, `1.50 T`, `2.00 Qa`.
  Below 10,000, plain integers.
- **Rates**: `+1.25 M/s`.
- An optional setting forces short form on the main counter too.
- Implementation: one pure function `formatNumber(value, mode)` in `src/core/format.ts`, unit-tested at each
  suffix boundary.

## 8. Fun conversions (statistics screen)

- `kg = olives / 250`
- `litres of oil = kg / 8 = olives / 2,000`
- Total: 3.2 T olives → about **12.8 million tonnes** of olives → about **1.6 billion litres** of oil.
