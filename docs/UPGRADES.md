# Upgrade Catalogue

Everything the player can buy at **the Cooperative Shop** (_La Tienda de la Cooperativa_ in Spanish). Prices are in coins. Rates are olives per second.
Abbreviations: K = 10³, M = 10⁶, B = 10⁹, T = 10¹², Qa = 10¹⁵.

**Unlock** is the zone the player must own before the item shows up in the shop. Within a tab, items are bought in
order, and each one replaces the one before (except Workers, which stack). The weighbridge contract (W1) is shown
in the Value tab but is bought independently of the value multipliers.

The code in `src/config/` is authoritative, and these tables mirror it. The values were tuned in Phase 1 with the
balance bot (see [ECONOMY.md § 5](ECONOMY.md#5-simulation-results)), and `balance.test.ts` guards them.

## 1. Tools (harvesting)

The equipped tool decides what you can hit and how fast. Real tools come first (T1–T10), then fantasy (T11–T15).

| #   | Tool                       | Real/Fantasy | Rate  | Price | Unlock | Targeting        | Reach |
| --- | -------------------------- | ------------ | ----- | ----- | ------ | ---------------- | ----- |
| T1  | Bare hands                 | Real         | 2     | —     | Z0     | single           | 2.5 m |
| T2  | Hand rake                  | Real         | 10    | 40    | Z0     | single           | 2.5 m |
| T3  | Wooden beating pole        | Real         | 60    | 900   | Z1     | single           | 4 m   |
| T4  | Telescopic fibreglass pole | Real         | 300   | 8 K   | Z1     | single           | 6 m   |
| T5  | Electric vibrating rake    | Real         | 2 K   | 100 K | Z2     | single           | 5 m   |
| T6  | Pneumatic comb rig         | Real         | 10 K  | 1.5 M | Z2     | single           | 5 m   |
| T7  | Portable branch shaker     | Real         | 60 K  | 15 M  | Z3     | single           | 4 m   |
| T8  | Tractor trunk shaker       | Real         | 300 K | 100 M | Z3     | single           | 8 m   |
| T9  | Umbrella trunk shaker      | Real         | 2 M   | 3 B   | Z4     | single           | 8 m   |
| T10 | Straddle harvester         | Real         | 10 M  | 20 B  | Z4     | cone (3 trees)   | 10 m  |
| T11 | Resonance tuning fork      | Fantasy      | 60 M  | 200 B | Z5     | area, r = 25 m   | self  |
| T12 | Gravity harp               | Fantasy      | 300 M | 2 T   | Z5     | area, r = 60 m   | 150 m |
| T13 | Swarm conductor's baton    | Sci-fi       | 500 M | 5 T   | Z6     | area, r = 200 m  | self  |
| T14 | Orbital shaker uplink      | Sci-fi       | 1 B   | 10 T  | Z6     | zone, r = 500 m  | 2 km  |
| T15 | Chrono-pole                | Sci-fi       | 2 B   | 20 T  | Z6     | zone, r = 1.5 km | self  |

### Tool descriptions (shop flavour and viewmodel)

- **T1 Bare hands**: "How Grandpa did it. And his grandpa." The viewmodel shows two low-poly hands. Each pick plucks one
  representative olive, and the left hand drops it in the apron.
- **T2 Hand rake**: "A plastic comb on a short handle. Gentle on the fruit." A raking motion along a branch, with
  2–3 olives falling per stroke.
- **T3 Vara**: "Olive-wood pole. This is why the game has the name it has." An overhead swing with a branch-shake
  reaction and a cascade of olives. The first tool helped by nets.
- **T4 Telescopic fibreglass pole**: "Lighter, longer, reaches the crown." A longer swing with more reach.
- **T5 Electric vibrating rake**: "Battery on your belt, buzzing fingers on a pole." A continuous buzz, with the
  branch jittering.
- **T6 Pneumatic comb rig**: "A compressor on the tractor feeds four combs at once." Two combs on hoses, with the
  compressor heard in the distance.
- **T7 Portable branch shaker**: "A backpack motor with a hook. Grab a limb, shake it hard." A hook clamps a limb
  and the whole limb vibrates.
- **T8 Tractor trunk shaker**: "Clamp the trunk, shake the whole tree for four seconds." A first-person tractor cab with a
  clamp arm. The whole tree shakes.
- **T9 Umbrella trunk shaker**: "An upside-down umbrella catches everything. No nets needed." The cab, plus an inverted
  umbrella that opens around the trunk.
- **T10 Straddle harvester**: "Drives over the rows like a giant beetle." A high cab view. It harvests the 3 trees nearest
  in a forward cone.
- **T11 Resonance tuning fork**: "Strike it, and every olive within earshot lets go. Nobody knows who forged it."
  A large brass fork. Visible sound rings expand outward and olives float free.
- **T12 Gravity harp**: "Pluck the strings and gravity politely reverses for olives." A floating harp. Aim at a point,
  and olives rise in spirals and flow toward you.
- **T13 Swarm conductor's baton**: "Two thousand drones follow your wrist." A baton, with a swarm of small drones that
  orbit the player and dive into the trees around them.
- **T14 Orbital shaker uplink**: "A satellite tickles the ground at exactly the right frequency." A tablet viewmodel.
  Aim at a distant ground point, and a beam from the sky plus a rippling shockwave cover a 500 m radius.
- **T15 Chrono-pole**: "Beat the same tree in ten thousand moments at once." A glowing pole. Ghost copies of the
  player swing at every tree within 1.5 km.

Viewmodels (Phase 5): T3–T7 are held in the right hand (the pneumatic rig puts a second comb in the left hand); T8–T10
are cabs drawn in camera space with the hands hidden. The trunk shakers reach out a clamp arm and shake the cab and
the tree for most of each loop; the umbrella opens with the clamp; the straddle harvester's high cab lifts the camera
2.2 m and rumbles. The worked tree shakes harder the heavier the tool.

Viewmodels and effects (Phase 6): the fantasy tools are held in the right hand, with glowing parts drawn unlit: the
brass fork with three sound rings round its tines (struck against the left palm), the floating gilded harp with
glowing strings (the left hand sweeps them), the white baton with a cyan tip (conducting), the rugged tablet with a
map and a red target on its screen (the left hand taps it), and the pale chrono-vara with cyan spiral bands. In the
world: the fork's sound rings expand through the canopy and olives float free; the harp's olives spiral up at the
aim point and fly to the player; 40 drones orbit the player and dive into the trees while the baton works; the uplink
puts a beam from the sky on the aim point with a shockwave rippling out to 500 m; and translucent cyan ghosts of the
player beat up to 16 trees around them with the chrono-vara. A ring on the ground shows each tool's area.

## 2. Nets (catching multiplier)

Nets multiply the rate of every tool from **T3 onward**. Multipliers stack multiplicatively.

| #   | Item                   | Multiplier | Total | Price | Unlock | Flavour                                                          |
| --- | ---------------------- | ---------- | ----- | ----- | ------ | ---------------------------------------------------------------- |
| N1  | Jute sheets            | ×1.5       | ×1.5  | 500   | Z1     | Spread under the tree so beaten olives are not lost in the grass |
| N2  | Nylon mesh nets        | ×2         | ×3    | 200 K | Z2     | Light, tough and quick to move from tree to tree                 |
| N3  | Mechanical net rollers | ×3         | ×9    | 200 M | Z3     | Small machines pull the nets in and out for you                  |

Visual: nets appear under the tree the player is working on. With N3, small roller machines pull them in and out.
They are not drawn with the umbrella shaker and the straddle harvester, which catch the olives themselves.

## 3. Carrying (capacity)

The capacity is the maximum carried load. Each tier is sized to roughly 30–90 seconds of the best harvesting rate
available at that point.

| #   | Item                     | Capacity   | Price | Unlock | Flavour and notes                                                   |
| --- | ------------------------ | ---------- | ----- | ------ | ------------------------------------------------------------------- |
| C1  | Apron pouch              | 100        | —     | Z0     | Starting gear                                                       |
| C2  | Wicker basket            | 600        | 25    | Z0     | Woven willow on your hip. Six hundred olives, if you pack them well |
| C3  | Esparto pannier          | 5 K        | 400   | Z1     | Woven esparto grass, the way the cortijo has always carried olives  |
| C4  | Burlap sacks             | 25 K       | 5 K   | Z1     | Fill one, tie it off, start the next                                |
| C5  | Wheelbarrow              | 300 K      | 60 K  | Z2     | Rendered pushed in front of the player                              |
| C6  | Mule with panniers       | 2 M        | 800 K | Z2     | A mule follows the player                                           |
| C7  | Tractor trailer          | 25 M       | 10 M  | Z3     | A tractor and trailer follow the player                             |
| C8  | Tipper truck             | 250 M      | 150 M | Z3     | A tipper truck follows the player                                   |
| C9  | Road train               | 3 B        | 2 B   | Z4     | A truck with two trailers follows the player                        |
| C10 | Pneumatic olive pipeline | 3 B + auto | 30 B  | Z5     | Auto-deposits every 2 s while inside any owned zone ≥ Z3            |
| C11 | Pocket-dimension sack    | ∞ + auto   | 1 T   | Z5     | Removes carrying entirely: auto-deposit, anywhere                   |

Visual (Phase 5): C1–C4 are worn and not drawn. From C5 the load is drawn in the world: the wheelbarrow rides about
1.6 m in front of the player, and the mule, trailer, truck and road train follow the player's trail (each trailer
follows the one before it). They are visual only (no collision), and a heap of olives in them grows with the load.

Phase 6: the pipeline keeps the road train for the trips it still makes and adds an inlet beside every owned outpost
from Z3 (a steel funnel on a pipe, opposite the beacon pad). The pocket-dimension sack draws no follower. Their
auto-deposits whisk a few olives into the hip.

## 4. Movement

Base walking speed is 4 m/s, and sprint is ×1.5. Speeds are the base (non-sprint) speed.

| #   | Item            | Speed           | Price | Unlock | Flavour and notes                                                                |
| --- | --------------- | --------------- | ----- | ------ | -------------------------------------------------------------------------------- |
| M1  | Boots           | 4 m/s           | —     | Z0     | Starting gear                                                                    |
| M2  | Espadrilles     | 5 m/s           | 60    | Z0     | Rope soles, light on the clods                                                   |
| M3  | Bicycle         | 10 m/s          | 1.5 K | Z1     | Handlebars in the viewmodel when moving                                          |
| M4  | Moped           | 16 m/s          | 40 K  | Z2     | A two-stroke buzz between the rows. Handlebars when moving                       |
| M5  | Quad bike       | 25 m/s          | 1 M   | Z3     | Four fat tyres. Handlebars when moving                                           |
| M6  | Off-road pickup | 35 m/s          | 20 M  | Z4     | A dusty four-by-four. A cab (dashboard, wheel, pillars) when moving              |
| M7  | Blink beacons   | instant travel  | 3 B   | Z4     | `E` at an outpost or the base opens fast-travel targets; driving stays at 35 m/s |
| M8  | Jetpack         | 70 m/s + flight | 10 B  | Z5     | Free flight, max altitude 300 m                                                  |

Vehicle tools (T8–T10) use the player's movement speed. The cab is a visual layer, a deliberate simplification.

Jetpack (Phase 6): `Space` lifts off and climbs at 30 m/s, `C` descends (not `Ctrl`: `Ctrl+W` closes the tab), and
with neither the player hovers without fuel. The ceiling is 300 m above the ground below; on the ground the player
walks at 70 m/s holding the jetpack's two control arms in view.

## 5. Workers (automation)

Workers stack. Each unit adds its rate. The price of the _n_-th unit is `basePrice × 1.15ⁿ` (n starts at 0).
Each unit hired is a **crew** of its own, up to a cap per type (the _Crews_ column; further units join those crews
and make them faster), so two labourers hired are two labourers seen at work. A crew works the owned zones on its
own: it empties its tree, the rest of its parcel (a 64 m square of the grove), then moves on to the nearest parcel
with a free tree (docs/ECONOMY.md § 2). Workers deliver straight to storage and ignore carrying and movement. The
crews are rendered as low-poly representatives at the trees they are working on, within 300 m of the player: a new
crew sets out from the farmhouse courtyard, and every crew walks or drives to its next tree (people at 4 m/s,
tractors at 9–10 m/s, drones and nanites faster) or appears there when it is more than 80 m away. They do not
follow the player; the minimap shows where they are.

**Sell-back.** One unit of a hired worker type can be sold back for **50% of the price paid for the last unit**,
`basePrice × 1.15ⁿ⁻¹ × 0.5` with _n_ units owned (`WORKER_REFUND_RATE` in `src/config/constants.ts`). The unit is
gone, so the next one costs that price again. Sell-back is not a trade (half the coins are lost); it is the way out
when the player has spent everything on workers and the owned zones are empty (docs/ECONOMY.md § 6). Sold units and
refunded coins are counted in the lifetime statistics (`workersSold`, `refunded`), not in the earnings.

| #   | Worker               | Rate per unit | Base price | Unlock | Crews | Representation                                        |
| --- | -------------------- | ------------- | ---------- | ------ | ----- | ----------------------------------------------------- |
| A1  | Day labourer         | 4             | 150        | Z1     | 10    | Person on a ladder, picking                           |
| A2  | Harvest crew         | 120           | 15 K       | Z2     | 6     | Four people with poles and nets                       |
| A3  | Mechanised team      | 4 K           | 750 K      | Z3     | 4     | Tractor with trunk shaker, plus a trailer             |
| A4  | Cooperative contract | 120 K         | 20 M       | Z4     | 3     | Convoys of tractors and straddle harvesters           |
| A5  | Harvest robot        | 4 M           | 4 B        | Z5     | 2     | Six-legged walker with comb arms                      |
| A6  | Drone hive           | 120 M         | 120 B      | Z5     | 2     | Hexagonal hive tower and a cloud of drones            |
| A7  | Nanite bloom         | 500 M         | 10 T       | Z6     | 2     | A shimmering silver mist that flows across the canopy |

Phase 6 draws A5–A7 like the real crews, at the trees they are working on: a white six-legged robot with comb
arms in the canopy, a hexagonal hive tower with 12 drones circling the tree's crown, and a drifting, breathing cloud
of silver points over the crown.

## 6. Value (price per olive)

The base price is **1 coin per olive**. Value upgrades multiply it.

| #   | Item                              | Multiplier | Price | Unlock | Flavour                                            |
| --- | --------------------------------- | ---------- | ----- | ------ | -------------------------------------------------- |
| V1  | Hand sorting                      | ×1.5       | 120   | Z1     | Pick out leaves and twigs before selling           |
| V2  | Cleaning and washing machine      | ×2         | 150 K | Z2     | A noisy blower and washer at the hopper            |
| W1  | Weighbridge auto-sell contract    | auto-sell  | 50 K  | Z2     | Storage is sold automatically every 5 seconds      |
| V3  | Mill contract (24 h delivery)     | ×2         | 100 M | Z3     | Fresh olives make better oil                       |
| V4  | Own oil mill: cold-extracted EVOO | ×2.5       | 5 B   | Z4     | A mill building appears next to the cortijo        |
| V5  | Protected Designation of Origin   | ×2.5       | 700 B | Z5     | A label on every bottle                            |
| V6  | Interplanetary olive exchange     | ×3         | 10 T  | Z6     | Martian colonies pay a premium for Earth-grown oil |

Cumulative price multiplier: ×1.5 → ×3 → ×6 → ×15 → ×37.5 → **×112.5**.

Phase 6 builds V5 and V6 at the base: the PDO bottling stand south of the mill and the interplanetary olive exchange
(a rocket on its pad and a dish) south-west of the spawn.

## 7. Land

Buying a zone opens its gates, adds its outposts (Z3+), and reveals the zone's items in the shop.

| Zone | Price | Flavour                                                           |
| ---- | ----- | ----------------------------------------------------------------- |
| Z1   | 300   | A few rows behind the cortijo, with stone walls and a well        |
| Z2   | 25 K  | Small plots, dirt tracks and a white chapel                       |
| Z3   | 2 M   | Long, regular rows of big trees, with outposts to deposit at      |
| Z4   | 100 M | Terraced hillsides of centenarian trees, for kilometres           |
| Z5   | 5 B   | Endless rows to the horizon. The trees are impossibly loaded      |
| Z6   | 300 B | Millennial trees, three times taller, with faintly glowing olives |

Every item has a flavour line in its `description` (shown on its shop card); `config.test.ts` checks that none is
empty.

Zone 6 holds 3 M olives per tree (6 T olives in all) since Phase 1, so the chrono-vara has a final sprint to
enjoy; see [ECONOMY.md § 5](ECONOMY.md#5-simulation-results).

Design rule (**no softlocks**): the price of the next zone, plus the land already bought and every non-stacking
item unlocked so far, must be lower than the total revenue of the zones already owned, sold at the price multiplier
reachable in them. The check is laid out in [ECONOMY.md § 6](ECONOMY.md#6-softlock-safety), and the balance tests
in Phase 1 enforce it.
