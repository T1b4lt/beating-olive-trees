/**
 * The colour palette from docs/ART_DIRECTION.md § 2, plus a few supporting tones for materials the table does not
 * list (wood, stone, steel). Colours are sRGB hex strings; three.js converts them to linear when they are used.
 */
export const PALETTE = {
  leaf: '#5F7A3A',
  leafSilver: '#9AAA7E',
  trunk: '#5A4636',
  oliveRipe: '#3B2A3F',
  oliveVeraison: '#6E3B4E',
  oliveGreen: '#7E8F2F',
  soil: '#B9814F',
  dryGrass: '#C9B37A',
  whitewash: '#F2EEE4',
  terracotta: '#B5562F',
  net: '#3E8E5A',
  skyTopDawn: '#7FA6D9',
  horizonDawn: '#F4C9A0',
  elderGlow: '#E9F2C2',
} as const;

/** Supporting tones used by buildings and props (not in the main palette table). */
export const SUPPORT_COLORS = {
  /** Dark-blue door and window frames of the cortijo. */
  frameBlue: '#2E4A6E',
  /** Weathered wood: benches, crates, counter, the vara. */
  wood: '#8A6A48',
  woodLight: '#A88A5E',
  /** Galvanised steel: hopper and silo. */
  steel: '#9BA3A6',
  steelDark: '#6F777B',
  /** Poured concrete pads. */
  concrete: '#BDB6A8',
  /** Dry-stone well and plinths. */
  stone: '#CFC6B4',
  stoneDark: '#9E9585',
  /** Chalkboard slate. */
  slate: '#2F3532',
  /** Glass of the silo window. */
  glass: '#3A4A55',
  /** Geranium flowers. */
  geranium: '#C8323C',
  /** The sleeping dog. */
  dogFur: '#9A6B43',
  dogFurLight: '#D9C2A0',
  /** Skin and sleeve of the first-person hands. */
  skin: '#D9A27A',
  sleeve: '#5B6E8C',
  /** Coloured plastic of the hand rake's comb. */
  rakePlastic: '#C2412D',
  /** Fibreglass of the telescopic pole, and its black grip tape. */
  fibreglass: '#E2B43C',
  rubber: '#2A2A2A',
  /** Painted machinery: tractors and shakers (red), the straddle harvester and quads (yellow), motors (orange). */
  tractorRed: '#B23A2A',
  harvesterYellow: '#D9A520',
  motorOrange: '#D9692B',
  /** Battery packs and the moped's paint. */
  batteryBlue: '#2D5F8A',
  /** Jute sheets (N1) and the mule's coat. */
  jute: '#B79A68',
  muleCoat: '#6E5A48',
  /** Clothes of the day labourers and the crews. */
  shirtWhite: '#E6E1D3',
  shirtCheck: '#8C3B3B',
  trousers: '#4A4E58',
  strawHat: '#D8BE7A',
  /** The blink beacon's glow (a pale cyan, kept soft so it sits in the warm palette). */
  beaconGlow: '#9FE3E0',
  /** Fantasy and sci-fi tools (Phase 6): the tuning fork's brass, the harp's gilded frame, the uplink's tablet. */
  brass: '#C9A24A',
  harpGold: '#D8B45A',
  batonWhite: '#EDE8DC',
  tabletShell: '#3A3F44',
  tabletBumper: '#D9692B',
  /** Glows: the fork's sound rings and the harp's strings (warm), the sci-fi screens and drones (cyan). */
  glowWarm: '#FFE7A8',
  glowCyan: '#8FE8FF',
  /** Elder olives: pale gold, lit from within. */
  elderOlive: '#EAD98A',
  /** The harvest robots' and drones' white shells and the nanite mist's silver. */
  robotShell: '#E4E6E1',
  naniteSilver: '#D8E2E6',
} as const;
