# Art Direction

## 1. Style

- **Low poly, flat shaded.** Every mesh uses faceted normals (`flatShading: true`). There are no textures except
  small generated data textures (gradients, the canopy progress map).
- **All assets are built in code with three.js**, from primitives plus vertex jitter driven by a seeded random
  number generator. The repository has no imported 3D model files, so the same seed always gives the same world.
- **Readable silhouettes**: olive trees have twisted, gnarled trunks and wide, rounded, layered canopies.
  They should read as "olive tree" from 500 m away.
- **Mood**: a winter harvest morning in Andalusia that ends at a golden sunset. Calm and warm, slightly dreamy.
  The fantasy zones add soft glow and silver tones without breaking the palette.

## 2. Palette

| Role                     | Colour                | Notes                                    |
| ------------------------ | --------------------- | ---------------------------------------- |
| Olive leaf (top)         | `#5F7A3A`             | Main canopy colour                       |
| Olive leaf (silver)      | `#9AAA7E`             | Vertex-colour variation, harvested trees |
| Trunk                    | `#5A4636`             | Dark grey-brown                          |
| Ripe olive               | `#3B2A3F`             | Purple-black                             |
| Veraison olive           | `#6E3B4E`             | Wine red                                 |
| Green olive              | `#7E8F2F`             |                                          |
| Soil                     | `#B9814F`             | Andalusian reddish earth                 |
| Dry grass                | `#C9B37A`             |                                          |
| Whitewash                | `#F2EEE4`             | Cortijo walls                            |
| Terracotta               | `#B5562F`             | Roof tiles, pots                         |
| Net (green mesh)         | `#3E8E5A`             | Semi-transparent                         |
| Sky top / horizon (dawn) | `#7FA6D9` / `#F4C9A0` | Animated with progress                   |
| Elder glow               | `#E9F2C2`             | Emissive on Zone 6 olives                |

Each tree's olives mix ripe, veraison and green colours by a seeded ratio. Zone 5 trees skew dark, and Zone 6 olives
are pale gold with a gentle emissive glow.

## 3. Lighting and atmosphere

- One **directional sun** with shadows, limited to a camera-following shadow frustum of about 60 m, plus a
  **hemisphere light** (sky blue / soil brown).
- **Exponential fog** tinted to the horizon colour. It hides LOD transitions and sells the scale.
- **Time of day follows progress** (see the Game Design document, § 9): the sun's elevation and colour, the sky
  gradient and fog colour are blended from a small set of keyframes (dawn, morning, noon, afternoon, golden hour).
- Optional post-processing on High: a slight vignette and a warm colour grade. No bloom on Low.
- Implementation (Phase 2): `NeutralToneMapping` (keeps the palette's hue and saturation while taming the bright
  whitewash), `FogExp2` with density 0.005 (under 5 % visibility at the 350 m terrain edge), and a sky dome whose
  lower half is the horizon colour so the fogged terrain melts into it. The shadow frustum is snapped to shadow-map
  texels to avoid shimmering. The keyframes live in `src/render/time-of-day.ts`.
- Phase 4: the grove goes on for 9 km, so the fog no longer hides a terrain edge, only the LOD transitions.
  `FogExp2` density is **0.0013** on the ground (96 % visibility at 150 m, 9 % at 1.2 km, the end of the mid trees)
  and thins to 32 % of that at 300 m above the ground (`fogDensityAt` in `src/render/scene.ts`), so the canopy map
  reads from the air. The camera's far plane follows the fog (where visibility drops below 0.3 %, at most 6 km).
- Phase 9: the time of day follows the harvest (GAME_DESIGN.md § 9), eased over about 2 s. The ending's camera
  flight goes up to about 7 km: above 300 m the fog keeps thinning to 5 % of the ground density at 6 km, and leans
  from the fog colour to the sky's horizon colour; the far plane and the terrain grow to 40 km. three.js mixes fog in
  after tone mapping, so the sky dome now paints the fog's own colour (in the output colour space) below the horizon,
  and the land's edge, wherever it ends, melts into the haze. The terrain's quadtree root is 65 km across so its
  square edge stays out in that haze. The last olive on Grandpa's Tree is a ripe olive 1.6× the representative size,
  with a warm emissive pulse and a soft additive halo.

## 4. Procedural asset list

Every asset is a builder function in `src/assets/` that returns a `BufferGeometry` (merged) or a small `Group`.
Each builder takes a seed and options. Builders produce non-indexed geometry with one colour per triangle
(`position`, `normal`, `color` only), so any parts merge into one draw call; materials use `vertexColors` and
`flatShading`. Colours the palette table does not cover (wood, steel, stone, the dark-blue frames, skin, the sleeve)
are the supporting tones in `src/assets/palette.ts`.

### Nature

| Asset              | Construction                                                                                                                                                                                                                   | Variants                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Olive tree (near)  | Trunk: 2–3 twisted, tapered, outward-facing cylinders (6 sides) with noise, capped at the crown and limb tips. Canopy: 5–9 jittered icosahedrons (detail 0–1), squashed vertically, vertex-coloured. Merged into one geometry. | 8 seeded variants per zone family, ≈ 300–600 triangles |
| Olive tree (mid)   | One tapered four-sided cylinder plus 2 icosahedrons (detail 0)                                                                                                                                                                 | 48 tris                                                |
| Olive tree (far)   | Rendered through the canopy progress map on the ground (see Architecture)                                                                                                                                                      | —                                                      |
| Elder tree (Z6)    | Near-tree builder at ×2.5–3 scale, a 1.6× wider trunk, silver canopy (the "hollows" are left for Phase 9)                                                                                                                      | 4 variants                                             |
| Olive              | Icosahedron detail 1, scaled to an ellipsoid (1 : 1 : 1.25), radius ≈ 1.2 cm, shown at ×3 for readability; an octahedron (8 tris) on all but the nearest 30 trees                                                              | InstancedMesh                                          |
| Ground             | Quadtree of 32 × 32 tiles (128 m near the camera up to 4 km far away) with skirts, value-noise hills and vertex-colour soil/grass patches                                                                                      | Chunked                                                |
| Rocks, grass tufts | Jittered dodecahedrons, crossed low-poly blades                                                                                                                                                                                | Instanced scatter                                      |
| Stone walls        | Instanced segments of jittered stones (48 tris) along each ring boundary, whitewashed gate pillars and wooden gate leaves at N, E, S and W                                                                                     | —                                                      |

### Base

| Asset          | Construction                                                                                                              |
| -------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Cortijo house  | White boxes, terracotta gable roofs (prism with a corrugated profile), dark-blue door and window frames, a chimney        |
| Hopper (tolva) | Inverted truncated square pyramid on four legs, galvanised grey, with a ramp                                              |
| Shop           | A small box building with a striped awning, a counter, crates of olives and a chalkboard sign (canvas texture with text)  |
| Silo           | Cylinder plus a cone roof. The fill level is shown through a window strip                                                 |
| Props          | Bench, well, sleeping dog (a few boxes), pots with geraniums, a leaning vara                                              |
| Outpost        | Mini hopper, a flag pole, and a beacon pad beside it (M7)                                                                 |
| Upgrades       | Washer (V2: tub, blower, chute), weighbridge (W1: steel deck, booth), own oil mill (V4: mill house, chimney, steel tanks) |
| Beacon pad     | Stone plinth, four lamp posts with glowing heads, and an additive light column (`render/beacons.ts`)                      |
| Zone scenery   | Z1 well and dry-stone field walls, Z2 chapel (whitewashed nave, bell gable, cross), Z4 low terrace walls (wall segments)  |

### Tools (viewmodels)

Viewmodels are rendered in a separate overlay pass, so they never clip into the world. Each has a procedural
animation driven by a `use` cycle.

| Tool                  | Construction highlights                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| Hands                 | Medium-poly hands (see below): rounded palm, separate fingers, thumb, forearm sleeve off-screen    |
| Hand rake             | Small comb head with 8 prongs on a short handle                                                    |
| Vara                  | Long, slightly curved tapered cylinder                                                             |
| Fibreglass pole       | Segmented yellow pole with grip tape                                                               |
| Electric rake         | Pole with a rotating 2-head comb and a battery pack                                                |
| Pneumatic comb        | Comb head plus a curved hose (TubeGeometry)                                                        |
| Branch shaker         | Motor box, shaft and hook                                                                          |
| Trunk/umbrella shaker | Cab frame (window pillars, steering wheel), boom arm and clamp. The umbrella is a cone of segments |
| Straddle harvester    | Tall cab with a view down to the hedgerow                                                          |

The hands are on screen all the time and seen from a few centimetres away, so they are a deliberate exception to
the low-poly budget (about 1,000 triangles per hand plus 300 per forearm, still flat-shaded). Each arm has two parts
(`assets/hands.ts`): a forearm in a sleeve with a rolled cuff that runs back to the elbow, so the arm always leaves
the bottom of the screen, and a hand that bends at the wrist. The palms face each other (thumbs up), never palm-down.
The hand takes the shape the tool needs (`assets/grips.ts`):

- **Relaxed**: bare hands, fingers loosely curled.
- **Fist** (power grip) round the handle of the rake, the poles, the combs, the shaker and the tuning fork. The
  tool runs along the fist's handle, which leans forward like a real hammer grip, and the wrist bends down to aim the
  pole at the canopy. Fists also close round the handlebars, turned palm-down.
- **Pinch**: the conductor's baton between the thumb and the index.
- **Cradle**: an open hand under the floating harp, or holding the uplink tablet by its edge.
- **Point**: the left index plucking the harp and tapping the tablet.

Phase 5 builds T3–T10 (`assets/tools.ts`): the vara (three slightly bent, tapering segments), the telescopic pole
(three yellow sections with black collars), the electric rake (blue motor head, two red combs in a V, cable to the
belt), the pneumatic comb (one in each hand, with air hoses), the branch shaker (orange gearbox, flexible drive, hook)
and the cabs. Cabs live in camera space and must stay inside the viewmodel camera's 60° vertical field of view:
the pillars frame the edges, the roof edge the top, the dashboard and the bonnet the bottom.

Phase 6 builds T11–T15 (`assets/tools.ts`, `buildToolGlow` for the glowing parts):

| Tool           | Construction highlights                                                  |
| -------------- | ------------------------------------------------------------------------ |
| Resonance fork | Brass tuning fork with emissive rings                                    |
| Gravity harp   | Floating triangular harp with glowing strings                            |
| Swarm baton    | Baton plus instanced quad-drones (box and 4 discs)                       |
| Orbital uplink | Rugged tablet with a screen canvas showing a map                         |
| Chrono-pole    | Vara with emissive spiral bands. Ghost copies use a transparent material |

### Vehicles, characters and effects

- **Carry gear**: basket, sacks, wheelbarrow, mule, trailer, truck, road train. The bigger ones follow the
  player at a fixed offset and with simple steering. Phase 5 (`assets/vehicles.ts`): the worn gear (C1–C4) is not
  drawn; the wheelbarrow rides 1.5 m ahead of the player; the mule, the red tractor with its green trailer, the
  white-cabbed tipper truck and the road train (the truck plus two trailers) follow the player's trail. Each carries a
  heap of dark olives that grows with the load (cube root of the fill).
- **Rides** (M3–M6): bicycle (blue frame, bell), moped (blue leg shield, mirrors, speedometer), quad (yellow tank,
  fenders and rack) handlebars, and the pickup's cab (sage green bonnet, wheel on the left), in camera space.
- **Workers**: blocky people (boxes plus a capsule head, straw hat), tractors, a six-legged robot, drones, nanite
  mist (instanced points). Phase 5 (`assets/characters.ts`): A1 a labourer up a ladder with a basket, A2 four people
  with long poles round the tree on a green net, A3 a red tractor whose yellow clamp arm holds the trunk plus a loaded
  trailer, A4 a yellow straddle harvester over the row with two shaker tractors and a trailer.
- **Nets** (`assets/nets.ts`): a flat ring of 16 sectors × 3 rings, jute brown (N1) or net green (N2, N3), drawn
  semi-transparent and laid on the ground vertex by vertex; N3 adds two orange roller machines with a green drum.
- **Effects**: falling olives (instanced particles with gravity, landing on nets), sound rings (expanding
  torus), the orbital beam (a cylinder with an additive gradient), float-up spirals, and pour streams at the hopper.
  Phase 6 (`render/area-effects.ts`): the sound rings and the uplink's shockwave are terrain-following ribbons, the
  beam a pair of open cylinders fading upwards (additive, cyan), the swarm 40 instanced quad-drones, the chrono-vara's
  ghosts the player's silhouette with a raised pole in a translucent additive cyan. Warm glows (`glowWarm`) belong to
  the fantasy tools, cyan (`glowCyan`) to the sci-fi ones.
- **Juice** (Phase 10): each hit jolts the worked tree on top of its sway, heavy tools tilt the camera a little
  (at most 2°), better tools pour a thicker stream of olives, and "+12" pops rise near the crosshair (olive green
  for the harvest, amber for stored loads, gold with a coin for sales). A purchase bounces its card with a gold shine.
- **Fantasy workers** (Phase 6, `assets/characters.ts`): A5 a white six-legged robot with red comb arms, A6 a
  hexagonal hive tower with a cyan landing ring and drones circling the crown, A7 a cloud of 600 silver points.
- **Zone 5 and 6** (Phase 6): Zone 5's loaded leaves are tinted deeper and more purple (`OVERLOADED_TINT`), its
  olives skew ripe and show 35 % bigger; Zone 6's olives are pale gold (`elderOlive`), 2.2× bigger, and glow with the
  Elder glow colour.

## 5. Performance budget (Medium preset)

- ≤ 250 draw calls, ≤ 1.5 M triangles per frame, at 60 fps on a mid-range laptop GPU at 1080p.
- Near trees: InstancedMesh per variant, ≤ 3,000 instances within about 150 m.
- Mid trees: InstancedMesh, ≤ 40,000 instances within about 1.2 km.
- Olives: one InstancedMesh with ≤ 60 olives × the nearest 200 trees = 12,000 instances.

How Phase 4 stays within it (`src/render/trees.ts`, `src/render/olives.ts`):

- Trees within 35 m (the sun's shadow frustum is 60 m across) are the only shadow casters. The other near trees are
  culled one by one against the view frustum; mid chunks are culled as a whole.
- Mid trees are all drawn up to 300 m, then thinned as `(300 / d)²`, which keeps them under about 25,000 on the
  densest grid (in practice 4,000–11,000 inside the frustum). The faux canopy on the terrain fills the ground
  between them from about 320–520 m.
- The nearest 30 olive trees get the 80-triangle olive, the other 170 an 8-triangle octahedron.

Measured in Phase 4 on the Medium preset at 1280 × 720, in headless Chrome (SwiftShader, so frame times only show
the CPU side; GPU frame times need a manual check on real hardware). `cpu` is the JavaScript part of a frame.

| Point                           | Draw calls | Triangles | Trees close / near / mid | cpu    |
| ------------------------------- | ---------- | --------- | ------------------------ | ------ |
| Base (spawn, looking north)     | 73         | 1.14 M    | 16 / 653 / 9,334         | 5 ms   |
| Z3 (middle of the ring)         | 76         | 1.14 M    | 77 / 514 / 9,527         | 2–4 ms |
| Z5 edge (12 m from the Z6 wall) | 80         | 0.76 M    | 63 / 335 / 4,657         | 3–4 ms |
| Z6 (middle of the ring)         | 51         | 0.73 M    | 37 / 401 / 4,660         | 2–3 ms |
| Z5, hovering 300 m up           | 56         | 0.86 M    | 0 / 0 / 11,084           | 3–4 ms |
| Z6, hovering 120 m up           | 43         | 0.57 M    | 0 / 81 / 4,917           | 2 ms   |

Phase 5, the same setup with every real upgrade bought (straddle harvester cab, road train, nets with rollers, 30
units of each worker type, the base upgrades and the beacons):

| Point                      | Draw calls | Triangles | Trees close / near / mid | cpu    |
| -------------------------- | ---------- | --------- | ------------------------ | ------ |
| Base (mill, weighbridge…)  | 88         | 1.17 M    | 16 / 650 / 9,332         | 10 ms  |
| Z3 (after driving a while) | 87         | 1.31 M    | 79 / 696 / 9,493         | 4 ms   |
| Z4 (terraces round)        | 77         | 1.30 M    | 76 / 689 / 9,401         | 2–3 ms |
| Z4, harvesting with T10    | 77         | 1.31 M    | 76 / 705 / 9,367         | 2 ms   |

Phase 6, the same setup with every upgrade bought (all seven worker types, the jetpack, the pocket sack), at fresh
spots in Zones 5 and 6, each fantasy tool equipped (the effects measured while in use):

| Point                       | Draw calls | Triangles | cpu (idle) | Area targets |
| --------------------------- | ---------- | --------- | ---------- | ------------ |
| Z5, resonance fork          | 93         | 1.07 M    | 10 ms      | 38           |
| Z5, gravity harp (aimed)    | 94         | 1.01 M    | 8 ms       | up to 227    |
| Z5, swarm baton (40 drones) | 96         | 1.02 M    | 7 ms       | ≈ 2,500      |
| Z5, orbital uplink (beam)   | 92         | 1.05 M    | 7 ms       | 16,032       |
| Z6, chrono-vara (16 ghosts) | 74         | 0.72 M    | 8 ms       | 70,693       |

Olives are 12,000 instances at every point (about 0.23 M triangles). SwiftShader itself takes 320–480 ms per frame
for these scenes, which says nothing about a real GPU.

Quality presets (`src/render/renderer.ts`):

| Preset | Max pixel ratio | Sun shadow map | PCF radius (texels) | MSAA |
| ------ | --------------- | -------------- | ------------------- | ---- |
| Low    | 1               | 1024²          | 1                   | off  |
| Medium | 1.5             | 2048²          | 1                   | on   |
| High   | 2               | 4096²          | 3                   | on   |

Every preset uses `PCFShadowMap`. three.js 0.187 removed `PCFSoftShadowMap` (it falls back to PCF with a warning),
so High gets its softer edges from a wider PCF radius on a larger map instead. VSM was rejected: it needs extra blur
passes and leaks light at contact points. The shadow type is set once and never changes, so switching presets does
not recompile materials. The map size and radius change live; MSAA only changes on reload.
