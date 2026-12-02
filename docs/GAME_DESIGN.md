# Game Design Document

## 1. Vision

> _Pick one olive. Then the next. Then every olive on Earth, and a few that should not exist._

**Beating Olive Trees** is a short, first-person, low-poly incremental game in the tradition of
_50 Trillion Grains of Sand_ and _Every Last Grain_. The player stands in a winter olive grove next to an
Andalusian farmhouse (cortijo). They pick olives by hand, carry them to a hopper, sell them and buy better tools.
Then they keep going until every olive in an absurdly large grove is gone.

- **Genre**: incremental / idle-active hybrid, first person, 3D.
- **Platform**: desktop web browsers (keyboard and mouse). Mobile is out of scope.
- **Session length**: one playthrough of **1–2 hours** (target: 80–110 minutes for a first-time player).
- **End condition**: the game ends when the **remaining olives counter reaches 0**.

## 2. Design pillars

1. **One giant number going down.** A huge counter of remaining olives is always on screen. Every action makes it
   visibly smaller. Seeing whole regions of the grove change colour is the main reward.
2. **Real first, then absurd.** The first half of the upgrades are real harvesting tools in the order history
   invented them (see [RESEARCH.md](RESEARCH.md)). The second half is fantasy and sci-fi that escalates the
   same verbs: _beat, shake, catch, carry_.
3. **Physical, then abstract.** At first the player walks, aims at one tree and carries a basket. By the end they
   fly, hit hundreds of trees at once, and olives teleport home. Each upgrade removes one kind of friction.
4. **Always a next goal.** The player should never wait more than about 60–90 seconds without something to buy or
   a zone to unlock.
5. **Finite and respectful.** No prestige, no microtransactions, no padding. The game ends when the work is done.

## 3. Core loop

```
 ┌─────────────┐   harvest    ┌──────────────┐  walk / fly  ┌────────────┐   sell   ┌──────────┐
 │ Aim at tree │ ───────────▶ │ Carry olives │ ───────────▶ │ Hopper     │ ───────▶ │ Shop     │
 │ (hold LMB)  │              │ (capacity)   │   deposit    │ (base)     │  coins   │ upgrades │
 └─────────────┘              └──────────────┘              └────────────┘          └────┬─────┘
        ▲                                                                                │
        └────────────────── faster tools, bigger baskets, faster movement, workers ──────┘
```

1. **Harvest**: hold the left mouse button while aiming at a tree, or at an area for later tools. Olives go into the
   **carried load**.
2. **Carry**: the load has a **capacity**. When it is full, harvesting stops and the HUD says
   "Basket full, take it to the hopper".
3. **Deposit**: walk to the **hopper** at the base, or to any owned **outpost** hopper, and press `E`. The olives move
   into **storage**. Deposited olives count as harvested for the end condition.
4. **Sell**: at the **shop**, next to the hopper, press `E` → **Sell all**. Storage turns into coins at the
   current price per olive.
5. **Upgrade**: buy tools, nets, carrying gear, movement, workers, value upgrades and land (new zones).

Harvested-but-carried olives already count as _removed from trees_. The **remaining olives** counter tracks olives
still on trees, so it drops the moment the player harvests. The end condition is _remaining = 0 and carried = 0_,
which means the last load must be delivered. The final delivery is the climax.

### Idle part

Automation (workers, robots, drones…) harvests trees in owned zones and delivers to storage on its own. Each hired
unit (up to a cap per type) is a crew that sets out from the farmhouse and goes from tree to tree and from parcel to
parcel by itself, whatever the player does. A late
upgrade, the _Weighbridge auto-sell contract_ in the shop's Value tab, sells storage automatically. The game keeps
running while the tab is open. There are **no offline gains**, because the game is short and active-first.

## 4. Controls

| Input             | Action                                                                 |
| ----------------- | ---------------------------------------------------------------------- |
| Mouse             | Look (Pointer Lock)                                                    |
| `W` `A` `S` `D`   | Move                                                                   |
| `Shift`           | Sprint (×1.5 speed)                                                    |
| `Space`           | Jump. With the jetpack: hold to fly up                                 |
| `C`               | With the jetpack: fly down                                             |
| Left mouse (hold) | Use the equipped tool                                                  |
| `E`               | Interact (deposit at hopper, open shop, open gates, use beacons)       |
| `1`–`9` / wheel   | Switch between owned tools (the best one is auto-equipped on purchase) |
| `Tab`             | Toggle the statistics overlay                                          |
| `M`               | Toggle the grove map (from Zone 3 onward)                              |
| `Esc`             | Pause menu (resume, settings, save, quit to title)                     |

The jetpack descends with `C`, not `Ctrl` as first planned (Phase 6): `Ctrl+W` closes the browser tab, and the
pointer lock does not stop it, so flying down while pressing forward would end the game.

On a blink beacon pad (M7), `E` opens the fast-travel list (Phase 5): `1`–`9` travel straight to a listed pad,
`W`/`S`, the arrow keys or the wheel move the selection, and `E` travels to it (choosing the pad underfoot, `Q` or
`Backspace` closes the list). The game keeps running behind the list, as with the map.

## 5. The world

### 5.1 Layout

The world is a flat-ish disc of olive grove with gentle low-poly hills. The **base sits at the centre**, and zones
are **concentric rings** around it. Each ring is fenced and must be bought before its trees can be harvested.
Progress spreads outward, so the harvested area is easy to read from above.

| Zone | Name                 | Trees         | Olives per tree | Olives in zone        | Spacing | Outer radius | Land price |
| ---- | -------------------- | ------------- | --------------- | --------------------- | ------- | ------------ | ---------- |
| Z0   | Grandpa's Tree       | 1             | 500             | 500                   | —       | (in base)    | free       |
| Z1   | The Backyard Orchard | 20            | 3,000           | 60,000                | 7 m     | ≈ 35 m       | 300        |
| Z2   | The Village Groves   | 400           | 12,500          | 5,000,000             | 7 m     | ≈ 86 m       | 25 K       |
| Z3   | The Farmhouse Estate | 8,000         | 25,000          | 200,000,000           | 7 m     | ≈ 364 m      | 2 M        |
| Z4   | The Valley Terraces  | 150,000       | 50,000          | 7,500,000,000         | 7 m     | ≈ 1.57 km    | 100 M      |
| Z5   | The Sea of Olives    | 1,000,000     | 200,000         | 200,000,000,000       | 7 m     | ≈ 4.25 km    | 5 B        |
| Z6   | The Elder Grove      | 2,000,000     | 3,000,000       | 6,000,000,000,000     | 10 m    | ≈ 9.04 km    | 300 B      |
|      | **Total**            | **3,158,421** |                 | **6,207,705,060,500** |         |              |            |

The base clearing has a radius of 30 m. Ring radii follow from tree count and spacing:
`r_outer = sqrt(r_inner² + trees · spacing² / π)`. Between two zones the layout leaves a 4 m lane for the wall, so
the real rings are a few metres wider than the table (Z5 ends at about 4.25 km and Z6 at about 9.04 km; the
measured radii are in ARCHITECTURE.md § 5.1).

### 5.2 Zone flavour

- **Z0 Grandpa's Tree**: a young, gnarled tree right next to the hopper. It is the tutorial: pick by hand, fill the
  apron, deposit, sell, buy a rake.
- **Z1 The Backyard Orchard**: a few rows behind the cortijo with stone walls and a well. This is where the _vara_
  (pole) and the first nets arrive.
- **Z2 The Village Groves**: small plots with dirt tracks, a white chapel and a village silhouette on the horizon.
  Workers and powered combs appear here.
- **Z3 The Farmhouse Estate**: long regular rows of big trees and the first outposts. Tractors with trunk shakers
  belong here.
- **Z4 The Valley Terraces**: terraced hillsides of centenarian trees, stretching for kilometres. Umbrella shakers
  and straddle harvesters arrive, along with the last of the real technology.
- **Z5 The Sea of Olives**: a reference to the "mar de olivos" of Jaén. Endless rows to the horizon. The trees are
  impossibly loaded, and the locals call it a blessing. The first fantasy tools appear.
- **Z6 The Elder Grove**: mythical millennial trees, three times taller, with faintly glowing olives and silver
  leaves. Sci-fi tools and orbital machinery. The final zone.
- Details decided in Phase 5 (the scenery stands from the start, so a zone shows what it holds over its wall):
  - Z1: a whitewashed well in its own clearing (south-west) and eight short dry-stone field walls running in from
    the Z2 wall between the trees, so the orchard reads as small plots without closing the way round.
  - Z2: a white chapel (an _ermita_ with a bell gable) in a 9 m clearing to the north-west, its door facing the
    base. The village silhouette on the horizon is left for Phase 9 (the fog hides anything that far).
  - Z3: its long regular rows and the outposts, nothing added.
  - Z4: low dry-stone terrace walls in broken arcs every 28 m, in the gaps between the trees. They are decorative
    and do not collide, so driving the pickup at 35 m/s never snags on them.
- Details decided in Phase 6:
  - Z5: the loaded trees are tinted a deeper purple than elsewhere (the tree shader tells them apart by the trunk's
    distance from the base), and their representative olives skew ripe and dark and are drawn 35 % bigger.
  - Z6: the Elder trees (2.5–3× scale, silver canopy since Phase 4) carry large pale-gold olives that glow from within
    (the olive material lights bright olives). The trees' hollows are still left for Phase 9.

### 5.3 Gates and outposts

- Each ring boundary has a **low stone wall** with gates at the four compass points. Buying a zone in the shop
  opens all of its gates.
- From Z3 onward, each owned zone gets **4 outposts**, at N, E, S and W on the ring's middle radius. An outpost is a
  small hopper where the player can deposit. Outposts are included in the land price. Later, outposts host **blink
  beacons** (fast travel) and **pneumatic pipeline** inlets.
- Details decided in Phase 4:
  - The walls are low (0.9 m) dry-stone walls, so the player can see and aim over them. Each gate is a 4.5 m opening
    between two whitewashed pillars with a wooden two-leaf farm gate. A closed gate (and the wall) blocks the way;
    near a closed gate the HUD says "Gate locked: buy the next zone in shop (Land)", and aiming at a tree of a zone
    not owned still says "Zone locked: buy in shop (Land)". A last wall without gates closes the edge of the grove.
  - An outpost is a mini hopper (60 % of the base hopper) with a green flag, in a 6 m clearing among the trees, its
    ramp towards the base. `E` within 3 m deposits the whole load, like the base hopper. Outposts appear when their
    zone is bought.
  - The zone the player stands in (between its inner wall and the next one; the base counts as no zone) feeds the
    pipeline's auto-deposit, which works only in owned zones from Z3.

### 5.4 The grove map

- `M` opens a top-down map of the whole grove from Z3 onward (before that, `M` shows a toast saying when it opens).
  The game keeps running behind it and the world stops taking input, as in the shop, but the pointer stays locked,
  so `M` closes it at once (`Esc` pauses as usual).
- The map shows the canopy progress map (dark green loaded, silver-green harvested, soil where there are no trees),
  the zone walls with their ids (brighter when owned), the base, the owned outposts and the player as a red arrow.
- The mouse wheel zooms ×1 (the whole 18 km disc) to ×32 (about 570 m across), centred on the player. From ×16 each
  tree is drawn as a dot coloured by its remaining olives. The map redraws twice a second while open.

## 6. The base

The base is a whitewashed **cortijo** courtyard with:

- **The Hopper (tolva)**: an inverted-pyramid steel hopper on a concrete pad, like the reception hopper at a real
  mill. Press `E` here to deposit the whole carried load. It plays a satisfying pour animation in which olives
  stream from the basket.
- **The Shop (the Cooperative Shop; _La Tienda de la Cooperativa_ in Spanish)**: a small building with an awning, a
  counter and a chalkboard sign showing its name in the game language,
  next to the hopper. Press `E` to open the shop overlay. The game pauses input to the world, but simulation and
  automation keep running.
- **Storage silo**: a visual silo whose fill level reflects storage.
- **The cortijo house**: decorative, with a bench, a dog sleeping in the sun, and an old _vara_ leaning on the wall.
- Added in Phase 5, each appearing when bought: the **washing machine** (V2) behind the hopper, the **weighbridge**
  (W1) with its booth on the open ground east of the spawn, the **own oil mill** (V4) with a brick chimney and steel
  tanks next to the cortijo's west end, and the **blink beacon pad** (M7) by the well, with one beside every owned
  outpost.
- Added in Phase 6: the **PDO bottling stand** (V5: an open shed with a bottling table, crates of labelled green
  bottles and a pallet of boxes) south of the mill, and the **interplanetary olive exchange** (V6: a white rocket with
  a terracotta nose on a launch pad, and a satellite dish) on the open ground south-west of the spawn.

### 6.1 Shop UI

- Tabs: **Sell**, **Tools**, **Nets**, **Carrying**, **Movement**, **Workers**, **Value**, **Land**.
- Each item shows: name, short flavour line, key stat (for example "+1,250 olives/s"), price, and a
  **Buy** button. Items the player cannot afford are dimmed and show the time until affordable at the current
  income.
- Items unlock in sequence within each tab. The shop shows the next 2 items in each tab, and the later ones as "???".
- The **Sell** tab shows storage, current price per olive, a **Sell all** button, and lifetime earnings.
- Details decided in Phase 3:
  - The shop opens on the Sell tab and remembers the last tab. Owned items stay listed ("Owned", or "Equipped" and
    their number key for tools); the next item shows a **Buy** button, the one after it explains what it waits for
    ("After Hand rake", "Needs Z1 The Backyard Orchard (Land)"), and the rest are a row of "???" chips.
  - "Time until affordable" uses an **estimated income**: the equipped tool's rate for 60 % of the time (the rest is
    walking and depositing, as in the balance bot) plus every worker, at the current price per olive. The income is
    0 once the owned zones have no olives left ("Not affordable yet"). Unsold olives (carried and in storage) count
    as coins to come; when they cover the rest of the price, the card says "Affordable after selling".
  - A dot on a tab marks something affordable in it (or olives to sell in the Sell tab).
  - Close with `E`, `Esc` or the × button. `E` and × give the controls straight back; `Esc` shows the pause screen
    ("click to take the controls back"), because browsers only lock the pointer after a click or a key other than
    `Esc`.
  - The Sell tab reminds the player when olives are still in the carried load (deposit them first).
- Added in Phase 4 (after a playtest softlock before Z6):
  - Each hired worker type shows a small outline **Sell 1 (+X coins)** button next to **Buy**. It sells one unit
    back for half the price paid for the last unit (docs/UPGRADES.md § 5); the shop confirms "Sold 1 … for X
    coins".
  - When the owned zones are empty and the coins plus unsold olives do not cover the next land, the Land card's note
    says "Out of olives? Sell workers back in the Workers tab", a toast says the same once, and the Workers tab gets
    its dot. Nothing shows when no worker is hired.

## 7. Harvesting rules

- Every tree has a number of **remaining olives**.
- Each tool has a **rate** (olives per second while held on a valid target), a **reach** and a **targeting mode**.
  See [UPGRADES.md](UPGRADES.md).
- **Targeting modes**:
  - `single`: the tree under the crosshair, within reach.
  - `cone`: all trees in a short cone in front of the player (straddle harvester rows).
  - `area`: all trees within radius _R_ of the aim point or of the player.
  - `zone`: the area tools of the endgame, large radius, aimed at a ground point.
- When several trees are hit, the rate is **split evenly** among the trees that still have olives. When a tree
  empties, its share moves to the others.
- The harvest stops when the carried load is full, or when no targeted tree is in an **owned** zone. Trees in
  unowned zones show a padlock hint.
- **Nets** multiply the rate of every tool from the _vara_ onward. Later tools have catching built in, and the
  multiplier still applies so the math stays simple.
- Details decided in Phase 5:
  - Each tool uses its own `reachM` (2.5 m for the hands up to 10 m for the straddle harvester).
  - `cone` (the straddle harvester) works on the 3 nearest trees with olives in owned zones within a 120° wedge in
    front of the player, up to the reach. On the 7 m grid that is usually 2–3 trees.
  - The nets are drawn under the tree being worked (and stay there until another tree is worked): jute sheets (N1),
    green nylon (N2), and with N3 two small roller machines at the edge. They are not drawn with the umbrella shaker
    and the straddle harvester, which catch the olives themselves (the multiplier still applies).

- Details decided in Phase 6:
  - `area` and `zone` take every tree with olives within the tool's radius. The "self" tools (the tuning fork,
    the swarm baton, the chrono-vara) centre the circle on the player; the gravity harp and the orbital uplink on the
    **aim point**: the trunk of the tree under the crosshair (within 150 m), else where the look ray meets the
    ground within the reach, else the ground under the end of the ray, so a look at the sky still aims ahead.
  - Trees in zones not owned are skipped by the harvest; when the circle holds only those, the prompt says "Zone
    locked". When it holds no tree with olives, the tree under the crosshair drives the prompt ("This tree is bare").
  - A soft ring on the ground shows the circle whenever an area tool is equipped (brighter while in use), drawn over
    the canopy so it reads under the trees.
  - The rate is split over every tree in the circle, so a whole area empties at once. With the chrono-vara in
    Zone 6 that is about 70,000 trees, each giving up its 3 M olives in about 12 s.
  - Jetpack (M8): `Space` lifts off and climbs at 30 m/s, `C` descends, and with neither the player hovers (no fuel,
    no gravity). Touching the ground lands, and the player walks at 70 m/s. The ceiling is 300 m above the ground
    below. Above 6 m the trunks, walls and scenery stop colliding, above 20 m the base and the outposts; the carry
    followers wait on the ground.
  - Pipeline (C10): an inlet (a steel funnel on a pipe) stands beside every owned outpost from Z3, opposite the
    beacon pad. With a full load the prompt says the pipeline takes it from Zone 3 outward. Auto-deposits of the
    pipeline and the pocket-dimension sack whisk a few olives into the hip.

### 7.1 Visual feedback

- Each nearby tree shows up to about 60 **representative olives** whose count is proportional to its remaining
  fraction. Hand picking removes them one at a time with a little pop, while beating tools make them rain onto
  the nets.
- Trees change colour as they empty: dark purple-green clusters become plain silver-green foliage.
- Each tool has a looping viewmodel animation: picking, raking, swinging the pole, buzzing comb, tractor cab
  shaking, and so on. The tree being worked shakes (a little with the poles, the whole tree with the trunk
  shakers), and with the beating tools olives rain down onto the ground or the nets.
- With a ride (bicycle, moped, quad, pickup), the viewmodel shows the handlebars or the cab while the player moves,
  and the tool again as soon as it is used.
- Floating "+N" numbers appear for small amounts. For large amounts a particle stream flows toward the player
  or the hopper.

## 8. HUD

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                     6,207,705,059,972 olives remaining               ( · ▲ ) │
│                    ▓▓░░░░░░░░░░░░░░░░░░░░░░  Z1 Backyard Orchard 12%  minimap │
│                                                                              │
│                                    +                                         │
│                                                                              │
│ 🧺 Wicker basket  412 / 600                         💰 1,284 coins           │
│ 🔨 Hand rake  · 10 olives/s                         ⚙ Workers  0 olives/s     │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **Top right**: the **minimap** (always on, from the start): a round, north-up view about 140 m across, centred
  on the player. Every tree is a dot coloured by its remaining olives (dark green loaded, silver harvested; trees of
  zones not owned yet are dimmed), with the zone walls, the owned outposts, the worker crews (amber dots) and the
  player as a red arrow. The base is a white square when it is in view; otherwise an arrow on the rim points home
  with the distance ("Base 1.2 km"), so the player keeps their bearings in the big zones. Hidden while the `M` map is
  open. The save badge sits in the top-left corner.
- **Top centre**: remaining olives as a full number with thousands separators, plus the current zone's progress
  bar.
- **Bottom left**: carried load and capacity (the bar turns orange at 90% and red when full), and the equipped
  tool with its rate.
- **Bottom right**: coins, and automation rate.
- **Contextual prompts** at the bottom centre (out of the way of the view), in priority order: "E: Deposit N olives" (or "Hopper: harvest some
  olives first") at the hopper, "E: Shop" at the counter, "Basket full: take it to the hopper", then for the aimed
  tree "Zone locked: buy in shop (Land)", "This tree is bare" or "Hold left mouse: harvest". The crosshair brightens
  on anything usable.
- The zone progress bar shows the **newest zone owned** (where the player is working).
- The HUD scales with the window (a responsive base size, about 1.5× the original on 1080p), so it stays readable on
  large screens.
- **Toasts** for purchases ("Hired: Day labourer") and milestones: every power of ten harvested from a thousand
  olives to a trillion, and half the grove (Phase 9, `config/milestones.ts`).
- **Zone-completion celebrations** (Phase 9): when the last olive of a zone is in, a banner rises in the lower middle
  of the screen ("Zone harvested", the zone's name, then the next zone to buy, the olives left, or the last load to
  deliver) and a burst of olives flies up round the player. The last zone of all leaves the stage to the ending.
- **Statistics overlay** (`Tab`): time played, total harvested, the weight of the olives (÷250 kg, in tonnes from a
  tonne) and litres of oil (÷2,000), coins earned, the estimated income per minute, distance travelled, purchases, and
  each zone's progress ("Locked" before it is bought). It works like the map: the world stops taking input while it
  is open, the grove keeps working, `Tab` closes it.

## 9. Progression and pacing (summary)

The details are in [ECONOMY.md](ECONOMY.md).

| Phase of play | Minutes (human target) | Highlights                                                     |
| ------------- | ---------------------- | -------------------------------------------------------------- |
| Tutorial (Z0) | 0–3                    | Hands, apron, first sale, hand rake, wicker basket             |
| Early (Z1–Z2) | 3–25                   | Vara, nets, bicycle, first day labourers, electric rake        |
| Mid (Z3–Z4)   | 25–60                  | Tractors, trunk/umbrella shakers, trailers, own mill           |
| Late (Z5)     | 60–80                  | First fantasy: resonance fork, gravity harp, jetpack, robots   |
| Endgame (Z6)  | 80–110                 | Drone swarms, orbital shaker, nanites, chrono-vara, the finale |

**Time of day** follows total progress on a log scale: `timeOfDay = log(1 + harvested) / log(1 + total)`, from 0
(**dawn**) to 1 (**golden sunset**). Midday (0.5) comes when about √total ≈ 2.5 M olives are harvested (Z3), and
Z4 starts about two thirds into the day, so the sky keeps moving through numbers that grow by twelve orders of
magnitude. Night never falls. The sky gives a subtle sense of "the day's work".

Phase 9 reshaped the curve: the plain log scale put a fifth of the day into the first two minutes (Grandpa's Tree
alone is 500 olives), so the scale now starts where Grandpa's Tree ends:
`timeOfDay = (L(harvested) − L(500)) / (1 − L(500))` with `L(n) = log(1 + n) / log(1 + total)`, clamped to [0, 1].
The sun rises once the tutorial is over, and from there the day moves almost evenly in play time. With the bot's
timeline (ECONOMY.md § 5) the sky is at 0.00 when Z1 is bought, 0.20 at Z2, 0.39 at Z3, 0.54 at Z4, 0.70 at Z5 and
0.85 at Z6: midday falls in Zone 3, about halfway through. The sky eases towards the value over a couple of seconds,
so a burst of olives never jolts it.

## 10. Ending

1. When the last carried olive is deposited, the world goes quiet: workers stop where they stand (the crews, the
   robots and the drones freeze). If the player owns the weighbridge auto-sell contract, the storage left is sold at
   that moment (a final settlement), so the coins earned on the statistics screen are complete. Without the contract,
   the storage stays for a sale by hand. The game is saved at once.
2. The camera rises out of the player's head over 10 seconds, high above the 9 km grove, and lights the whole
   harvested disc in sunset colours. It holds there for a few seconds, drifting slowly round the grove, then comes
   down beside Grandpa's Tree (about 26 seconds in all). Captions tell the end: "The last olive is in." with the
   trees and olives counted, "The whole grove, harvested in {time}.", and "Well… almost. Grandpa's Tree kept one
   back." A single olive is left on Grandpa's Tree, a deliberate exception that does not count: it hangs at hand
   height on the side facing the courtyard and glows softly. The player lands 2 m from it with bare hands, and a
   prompt invites them to pick it by hand as the last action, with the original "pop" sound and a bell that rings on.
3. **Final statistics screen**, three seconds after the pick: total time, olives harvested, tonnes of olives, litres
   of oil (_6.2 trillion olives ≈ 24.8 million tonnes ≈ 3.1 billion litres_), coins earned, tools bought (of 14),
   workers hired, purchases, distance travelled.
4. Credits, then return to title. The save stays as "Completed" with the time. Continue on a completed save walks the
   empty grove; if the game was closed before the last olive was picked, it still waits on Grandpa's Tree.

## 11. Settings and quality of life

- Language: **English** or **Spanish** (Phase 8). Every text, item name and number format follows it, switched live;
  the first launch picks the browser's language. Names are never mixed: no Spanish terms in brackets in English, and
  the reverse (see [ARCHITECTURE.md § 13](ARCHITECTURE.md#13-internationalisation-phase-8)).
- Mouse sensitivity, invert Y, field of view (60–100°), master/SFX/music volume.
- Graphics presets (Low / Medium / High): render distance, shadow quality, near-LOD radius, pixel ratio.
- Autosave every 15 seconds and on visibility change. Manual save, export/import as a file, new game with
  confirmation.
- Optional "Show numbers in short form" (1.2 T instead of full digits).
- "Reduce motion": no screen shake, no camera bob, calmer pop-ups (Phase 10).

## 12. Out of scope (v1)

- Multiplayer, mobile and gamepad support (gamepad may come later).
- Prestige, offline progress, monetisation.
- Weather and seasons beyond the time-of-day progression.
- Real terrain data or real place names beyond flavour.
