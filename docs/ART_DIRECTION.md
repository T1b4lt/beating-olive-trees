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
- **Time of day follows progress** (see the Game Design document): the sun's elevation and colour, the sky
  gradient and fog colour are blended from a small set of keyframes (dawn, morning, noon, afternoon, golden hour).
- Optional post-processing on High: a slight vignette and a warm colour grade. No bloom on Low.
- Implementation (Phase 2): `NeutralToneMapping` (keeps the palette's hue and saturation while taming the bright
  whitewash), `FogExp2` with density 0.005 (under 5 % visibility at the 350 m terrain edge), and a sky dome whose
  lower half is the horizon colour so the fogged terrain melts into it. The shadow frustum is snapped to shadow-map
  texels to avoid shimmering. The keyframes live in `src/render/time-of-day.ts`.

## 4. Procedural asset list

Every asset is a builder function in `src/assets/` that returns a `BufferGeometry` (merged) or a small `Group`.
Each builder takes a seed and options. Builders produce non-indexed geometry with one colour per triangle
(`position`, `normal`, `color` only), so any parts merge into one draw call; materials use `vertexColors` and
`flatShading`. Colours the palette table does not cover (wood, steel, stone, the dark-blue frames, skin, the sleeve)
are the supporting tones in `src/assets/palette.ts`.

### Nature

| Asset              | Construction                                                                                                                                                                | Variants                                               |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Olive tree (near)  | Trunk: 2–3 twisted, tapered cylinders (6 sides) with noise. Canopy: 5–9 jittered icosahedrons (detail 0–1), squashed vertically, vertex-coloured. Merged into one geometry. | 8 seeded variants per zone family, ≈ 300–600 triangles |
| Olive tree (mid)   | One tapered cylinder plus 2–3 icosahedrons                                                                                                                                  | ≈ 60 tris                                              |
| Olive tree (far)   | Rendered through the canopy progress map on the ground (see Architecture)                                                                                                   | —                                                      |
| Elder tree (Z6)    | Near-tree builder at ×2.5–3 scale, a wider trunk with "hollows", silver canopy                                                                                              | 4 variants                                             |
| Olive              | Icosahedron detail 1, scaled to an ellipsoid (1 : 1 : 1.25), radius ≈ 1.2 cm, shown at ×3 for readability                                                                   | InstancedMesh                                          |
| Ground             | Large subdivided plane with low-amplitude simplex hills and vertex-colour soil/grass patches                                                                                | Chunked                                                |
| Rocks, grass tufts | Jittered dodecahedrons, crossed low-poly blades                                                                                                                             | Instanced scatter                                      |
| Stone walls        | Instanced jittered boxes along each ring boundary, with gates at N, E, S and W                                                                                              | —                                                      |

### Base

| Asset          | Construction                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Cortijo house  | White boxes, terracotta gable roofs (prism with a corrugated profile), dark-blue door and window frames, a chimney       |
| Hopper (tolva) | Inverted truncated square pyramid on four legs, galvanised grey, with a ramp                                             |
| Shop           | A small box building with a striped awning, a counter, crates of olives and a chalkboard sign (canvas texture with text) |
| Silo           | Cylinder plus a cone roof. The fill level is shown through a window strip                                                |
| Props          | Bench, well, sleeping dog (a few boxes), pots with geraniums, a leaning vara                                             |
| Outpost        | Mini hopper, a flag pole, and a beacon pad (later)                                                                       |

### Tools (viewmodels)

Viewmodels are rendered in a separate overlay pass, so they never clip into the world. Each has a procedural
animation driven by a `use` cycle.

| Tool                  | Construction highlights                                                                            |
| --------------------- | -------------------------------------------------------------------------------------------------- |
| Hands                 | Mitten-style low-poly hands, with a sleeve                                                         |
| Hand rake             | Small comb head with 8 prongs on a short handle                                                    |
| Vara                  | Long, slightly curved tapered cylinder                                                             |
| Fibreglass pole       | Segmented yellow pole with grip tape                                                               |
| Electric rake         | Pole with a rotating 2-head comb and a battery pack                                                |
| Pneumatic comb        | Comb head plus a curved hose (TubeGeometry)                                                        |
| Branch shaker         | Motor box, shaft and hook                                                                          |
| Trunk/umbrella shaker | Cab frame (window pillars, steering wheel), boom arm and clamp. The umbrella is a cone of segments |
| Straddle harvester    | Tall cab with a view down to the hedgerow                                                          |
| Resonance fork        | Brass tuning fork with emissive rings                                                              |
| Gravity harp          | Floating triangular harp with glowing strings                                                      |
| Swarm baton           | Baton plus instanced quad-drones (box and 4 discs)                                                 |
| Orbital uplink        | Rugged tablet with a screen canvas showing a map                                                   |
| Chrono-vara           | Vara with emissive spiral bands. Ghost copies use a transparent material                           |

### Vehicles, characters and effects

- **Carry gear**: basket, sacks, wheelbarrow, mule, trailer, truck, road train. The bigger ones follow the
  player at a fixed offset and with simple steering.
- **Workers**: blocky people (boxes plus a capsule head, straw hat), tractors, a six-legged robot, drones, nanite
  mist (instanced points).
- **Effects**: falling olives (instanced particles with gravity, landing on nets), sound rings (expanding
  torus), the orbital beam (a cylinder with an additive gradient), float-up spirals, and pour streams at the hopper.

## 5. Performance budget (Medium preset)

- ≤ 250 draw calls, ≤ 1.5 M triangles per frame, at 60 fps on a mid-range laptop GPU at 1080p.
- Near trees: InstancedMesh per variant, ≤ 3,000 instances within about 150 m.
- Mid trees: InstancedMesh, ≤ 40,000 instances within about 1.2 km.
- Olives: one InstancedMesh with ≤ 60 olives × the nearest 200 trees = 12,000 instances.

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
