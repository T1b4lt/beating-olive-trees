/**
 * Base buildings and props (docs/ART_DIRECTION.md § 4 "Base", docs/GAME_DESIGN.md § 6).
 *
 * Each builder takes a seed and returns one merged, vertex-coloured geometry in local space plus the colliders the
 * first-person controller needs. Local space convention: the origin is the centre of the footprint at ground level,
 * and the front (door, counter, ramp) faces +Z. `render/base.ts` places, rotates and merges them.
 */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  PlaneGeometry,
  Shape,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type ColorRepresentation,
} from 'three';
import { boxCollider, circleCollider, type Collider } from '../core/collision.ts';
import { mulberry32, randomRange, type Rng } from '../core/rng.ts';
import { flipWinding, jitterVertices, mergeParts, part, shade, type PartTransform } from './geometry.ts';
import { buildOliveGeometry, OLIVE_COLORS, oliveMix, pickOliveVariant } from './olive.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';

/** A built building or prop. */
export interface BuildingAsset {
  /** Merged geometry (position, normal, color), in local space. */
  readonly geometry: BufferGeometry;
  /** Collision shapes in local space (see `core/collision.ts`). */
  readonly colliders: readonly Collider[];
}

/** The shop also returns the chalkboard face, which needs its own textured material. */
export interface ShopAsset extends BuildingAsset {
  /** A plane with UVs for the chalkboard canvas texture, in local space. */
  readonly signGeometry: BufferGeometry;
  /** Width and height of the chalkboard face, in metres (for the texture's aspect ratio). */
  readonly signSize: { readonly width: number; readonly height: number };
}

// --- Dimensions shared with the layout (render/base-layout.ts) -------------------------------------------------

/** Cortijo house main block: width (X), depth (Z), wall height. */
export const CORTIJO_SIZE = { width: 14, depth: 7, height: 3.6 } as const;
/** Cortijo annex (lean-to) attached to the west (-X) end. */
export const CORTIJO_ANNEX_SIZE = { width: 4, depth: 5, height: 2.8 } as const;
/** Shop block. */
export const SHOP_SIZE = { width: 5, depth: 4, height: 3.4 } as const;
/** Silo radius and body height. */
export const SILO_SIZE = { radius: 1.8, height: 6.5 } as const;
/** Chalkboard face above the shop's awning, in metres. */
export const SHOP_SIGN_SIZE = { width: 3.2, height: 0.62 } as const;
/** Hopper pad footprint (including the ramp). */
export const HOPPER_SIZE = { width: 4.6, depth: 7.6 } as const;
/** Height of the hopper's open top (the grate), where deposited olives pour in. */
export const HOPPER_TOP_Y = 2.5;
/** Distance from the shop's centre to the middle of its counter, along the front (+Z) axis. */
export const SHOP_COUNTER_Z = SHOP_SIZE.depth / 2 + 0.45;

// --- Small helpers -----------------------------------------------------------------------------------------------

/** A box part centred at `position`. */
function box(
  size: readonly [number, number, number],
  color: ColorRepresentation,
  transform: PartTransform = {},
): BufferGeometry {
  return part(new BoxGeometry(size[0], size[1], size[2]), color, transform);
}

/** A cylinder part (axis along Y), centred at `position`. */
function cylinder(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  sides: number,
  color: ColorRepresentation,
  transform: PartTransform = {},
  openEnded = false,
): BufferGeometry {
  return part(new CylinderGeometry(radiusTop, radiusBottom, height, sides, 1, openEnded), color, transform);
}

/**
 * A prism: the convex 2D outline `points` (x, y) extruded by `depth` along +Z from z = 0, then transformed. Used for
 * gables, wedges and ramps.
 */
function prism(
  points: readonly (readonly [number, number])[],
  depth: number,
  color: ColorRepresentation,
  transform: PartTransform = {},
): BufferGeometry {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return part(new ExtrudeGeometry(shape, { depth, bevelEnabled: false }), color, transform);
}

/** Slight per-build tint so repeated props do not look copy-pasted. */
function tint(color: ColorRepresentation, rng: Rng, amount = 0.06): ColorRepresentation {
  return shade(color, 1 + randomRange(rng, -amount, amount));
}

/**
 * A gable roof with a corrugated (curved tile) profile. The ridge runs along X; `halfDepth` includes the overhang.
 * Returns the slopes, the tile rows and the ridge cap. `baseY` is the wall top.
 */
function gableRoof(width: number, halfDepth: number, baseY: number, pitch: number, rng: Rng): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const rise = Math.tan(pitch) * halfDepth;
  const slopeLength = halfDepth / Math.cos(pitch);
  const thickness = 0.12;
  const tileSpacing = 0.45;
  const tiles = Math.floor(width / tileSpacing);
  for (const side of [1, -1] as const) {
    const angle = pitch * side;
    const z = (side * halfDepth) / 2;
    const y = baseY + rise / 2;
    parts.push(
      box([width, thickness, slopeLength], shade(PALETTE.terracotta, 0.85), {
        position: [0, y, z],
        rotation: [angle, 0, 0],
      }),
    );
    // Rows of half-round tiles running down the slope, approximated by 3-sided prisms.
    const normalY = Math.cos(pitch);
    const normalZ = Math.sin(pitch) * side;
    for (let i = 0; i < tiles; i++) {
      const x = -width / 2 + tileSpacing * (i + 0.5);
      parts.push(
        cylinder(
          0.11,
          0.11,
          slopeLength,
          3,
          tint(PALETTE.terracotta, rng, 0.08),
          {
            position: [x, y + normalY * 0.08, z + normalZ * 0.08],
            rotation: [Math.PI / 2 + angle, 0, 0],
          },
          true,
        ),
      );
    }
  }
  // Ridge cap.
  parts.push(
    cylinder(0.16, 0.16, width + 0.1, 4, shade(PALETTE.terracotta, 0.9), {
      position: [0, baseY + rise + 0.04, 0],
      rotation: [0, 0, Math.PI / 2],
    }),
  );
  return parts;
}

/** A framed window on a wall facing +Z at `z` (the wall surface). */
function windowOnWall(x: number, y: number, z: number, width: number, height: number): BufferGeometry[] {
  return [
    box([width, height, 0.08], SUPPORT_COLORS.frameBlue, { position: [x, y, z + 0.04] }),
    box([width - 0.2, height - 0.2, 0.1], SUPPORT_COLORS.glass, { position: [x, y, z + 0.05] }),
    box([width + 0.2, 0.08, 0.2], shade(PALETTE.whitewash, 0.9), { position: [x, y - height / 2 - 0.04, z + 0.1] }),
  ];
}

// --- Buildings ---------------------------------------------------------------------------------------------------

/**
 * The cortijo house: a long whitewashed block with a stone plinth, a terracotta gable roof with curved tiles, a
 * dark-blue door and window frames, a chimney, and a lower lean-to annex on its west end.
 */
export function buildCortijo(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const { width: w, depth: d, height: h } = CORTIJO_SIZE;
  const parts: BufferGeometry[] = [];

  // Plinth, walls and the attic prism that fills the gable ends.
  parts.push(box([w + 0.06, 0.6, d + 0.06], SUPPORT_COLORS.stoneDark, { position: [0, 0.3, 0] }));
  parts.push(box([w, h, d], PALETTE.whitewash, { position: [0, h / 2, 0] }));
  const pitch = (24 * Math.PI) / 180;
  const rise = Math.tan(pitch) * (d / 2);
  parts.push(
    prism(
      [
        [-d / 2, 0],
        [d / 2, 0],
        [0, rise],
      ],
      w,
      PALETTE.whitewash,
      { position: [-w / 2, h, 0], rotation: [0, Math.PI / 2, 0] },
    ),
  );
  parts.push(...gableRoof(w + 0.6, d / 2 + 0.45, h - Math.tan(pitch) * 0.45, pitch, rng));

  // Chimney.
  parts.push(box([0.7, 1.9, 0.7], PALETTE.whitewash, { position: [w / 2 - 2.2, h + 1.2, -1.2] }));
  parts.push(box([0.9, 0.12, 0.9], PALETTE.terracotta, { position: [w / 2 - 2.2, h + 2.2, -1.2] }));

  // Front (+Z): door with a frame and a step, four windows. Back: two small windows.
  const front = d / 2;
  parts.push(box([1.5, 2.45, 0.08], SUPPORT_COLORS.frameBlue, { position: [0, 1.22, front + 0.04] }));
  parts.push(box([1.15, 2.2, 0.1], shade(SUPPORT_COLORS.frameBlue, 0.7), { position: [0, 1.1, front + 0.06] }));
  parts.push(box([1.9, 0.15, 0.7], SUPPORT_COLORS.stone, { position: [0, 0.075, front + 0.35] }));
  for (const x of [-5, -2.6, 2.6, 5]) parts.push(...windowOnWall(x, 2.05, front, 1.0, 1.25));
  for (const x of [-3.5, 3.5]) {
    parts.push(...windowOnWall(x, 2.2, front, 0.7, 0.8).map((p) => p.rotateY(Math.PI)));
  }

  // West annex with a mono-pitch roof.
  const annex = CORTIJO_ANNEX_SIZE;
  const ax = -w / 2 - annex.width / 2;
  const az = -(d - annex.depth) / 2;
  parts.push(box([annex.width, 0.5, annex.depth + 0.04], SUPPORT_COLORS.stoneDark, { position: [ax, 0.25, az] }));
  parts.push(
    box([annex.width, annex.height, annex.depth], PALETTE.whitewash, { position: [ax, annex.height / 2, az] }),
  );
  const annexPitch = (14 * Math.PI) / 180;
  const annexSlope = (annex.depth + 0.6) / Math.cos(annexPitch);
  parts.push(
    box([annex.width + 0.4, 0.12, annexSlope], shade(PALETTE.terracotta, 0.92), {
      position: [ax, annex.height + 0.35, az],
      rotation: [annexPitch, 0, 0],
    }),
  );
  parts.push(box([1.1, 1.9, 0.08], SUPPORT_COLORS.frameBlue, { position: [ax, 0.95, az + annex.depth / 2 + 0.04] }));

  const colliders: Collider[] = [
    boxCollider(0, 0, w + 0.1, d + 0.1),
    boxCollider(ax, az, annex.width + 0.05, annex.depth + 0.05),
  ];
  return { geometry: mergeParts(parts), colliders };
}

/**
 * The hopper (tolva): an inverted truncated square pyramid of galvanised steel on four legs, standing on a concrete
 * pad, with a grate on top and a ramp up to a small tipping platform on its front side.
 */
export function buildHopper(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  const legHeight = 1.1;
  const bodyHeight = HOPPER_TOP_Y - legHeight;
  const topRadius = 1.75; // corner radius of the 4-sided cylinder, so the top is about 2.5 m square
  const topY = legHeight + bodyHeight;
  const steel = tint(SUPPORT_COLORS.steel, rng, 0.04);

  parts.push(
    box([HOPPER_SIZE.width, 0.15, HOPPER_SIZE.depth], SUPPORT_COLORS.concrete, {
      position: [0, 0.075, (HOPPER_SIZE.depth - HOPPER_SIZE.width) / 2],
    }),
  );
  for (const [x, z] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ] as const) {
    parts.push(
      box([0.16, legHeight + 0.4, 0.16], SUPPORT_COLORS.steelDark, { position: [x, (legHeight + 0.4) / 2, z] }),
    );
  }

  // The funnel: outside and a darker inside (open top, so the inner faces must exist).
  const funnel = { position: [0, legHeight + bodyHeight / 2, 0], rotation: [0, Math.PI / 4, 0] } as const;
  parts.push(cylinder(topRadius, 0.32, bodyHeight, 4, steel, funnel, true));
  parts.push(
    flipWinding(
      cylinder(topRadius * 0.97, 0.3, bodyHeight * 0.98, 4, shade(SUPPORT_COLORS.steelDark, 0.8), funnel, true),
    ),
  );
  parts.push(cylinder(0.22, 0.22, 0.4, 6, SUPPORT_COLORS.steelDark, { position: [0, legHeight - 0.15, 0] }));

  // Rim and grate.
  const side = topRadius * Math.SQRT2;
  for (const s of [1, -1]) {
    parts.push(box([side + 0.12, 0.12, 0.12], SUPPORT_COLORS.steelDark, { position: [0, topY, (s * side) / 2] }));
    parts.push(box([0.12, 0.12, side + 0.12], SUPPORT_COLORS.steelDark, { position: [(s * side) / 2, topY, 0] }));
  }
  for (let i = 1; i < 5; i++) {
    const x = -side / 2 + (side * i) / 5;
    parts.push(box([0.05, 0.06, side], SUPPORT_COLORS.steelDark, { position: [x, topY - 0.02, 0] }));
  }

  // Tipping platform and ramp on the front.
  const platformY = 1.0;
  const platformZ = side / 2 + 0.45;
  parts.push(box([1.6, 0.1, 0.8], steel, { position: [0, platformY, platformZ] }));
  for (const x of [-0.7, 0.7]) {
    parts.push(
      box([0.08, platformY, 0.08], SUPPORT_COLORS.steelDark, { position: [x, platformY / 2, platformZ + 0.3] }),
    );
  }
  const rampLength = 3.2;
  const rampWidth = 1.4;
  parts.push(
    prism(
      [
        [0, 0],
        [rampLength, 0],
        [0, platformY + 0.05],
      ],
      rampWidth,
      SUPPORT_COLORS.concrete,
      { position: [rampWidth / 2, 0.15, platformZ + 0.4], rotation: [0, -Math.PI / 2, 0] },
    ),
  );

  const colliders: Collider[] = [
    boxCollider(0, 0, side + 0.2, side + 0.2),
    boxCollider(0, platformZ + 0.4 + rampLength / 2 - 0.4, rampWidth, rampLength + 0.8),
  ];
  return { geometry: mergeParts(parts), colliders };
}

/**
 * The shop (La Tienda de la Cooperativa): a small whitewashed building with a serving hatch, a striped awning on two
 * posts, a counter, crates of olives, and a chalkboard sign above the awning.
 */
export function buildShop(seed: number): ShopAsset {
  const rng = mulberry32(seed);
  const { width: w, depth: d, height: h } = SHOP_SIZE;
  const front = d / 2;
  const parts: BufferGeometry[] = [];

  parts.push(box([w + 0.06, 0.5, d + 0.06], SUPPORT_COLORS.stoneDark, { position: [0, 0.25, 0] }));
  parts.push(box([w, h, d], PALETTE.whitewash, { position: [0, h / 2, 0] }));
  // Mono-pitch tiled roof falling towards the back.
  const pitch = (10 * Math.PI) / 180;
  parts.push(
    box([w + 0.4, 0.14, d + 0.5], PALETTE.terracotta, { position: [0, h + 0.2, 0], rotation: [-pitch, 0, 0] }),
  );

  // Serving hatch: a dark opening with blue frame.
  parts.push(box([2.9, 1.5, 0.08], SUPPORT_COLORS.frameBlue, { position: [0, 1.65, front + 0.04] }));
  parts.push(box([2.6, 1.25, 0.1], shade(SUPPORT_COLORS.wood, 0.35), { position: [0, 1.65, front + 0.05] }));

  // Striped awning, sloping down towards the customer, on two posts.
  const stripes = 7;
  const awningDepth = 1.7;
  const awningPitch = (18 * Math.PI) / 180;
  const awningTop = 2.6;
  const stripeWidth = (w + 0.2) / stripes;
  const awningCenterZ = front + (Math.cos(awningPitch) * awningDepth) / 2;
  const awningCenterY = awningTop - (Math.sin(awningPitch) * awningDepth) / 2;
  for (let i = 0; i < stripes; i++) {
    const color = i % 2 === 0 ? PALETTE.terracotta : PALETTE.whitewash;
    parts.push(
      box([stripeWidth, 0.05, awningDepth], color, {
        position: [-(w + 0.2) / 2 + stripeWidth * (i + 0.5), awningCenterY, awningCenterZ],
        rotation: [awningPitch, 0, 0],
      }),
    );
  }
  const postZ = front + Math.cos(awningPitch) * awningDepth - 0.1;
  const postHeight = awningTop - Math.sin(awningPitch) * awningDepth;
  for (const x of [-(w / 2), w / 2]) {
    parts.push(cylinder(0.05, 0.06, postHeight, 5, SUPPORT_COLORS.wood, { position: [x, postHeight / 2, postZ] }));
  }

  // Counter and crates of olives.
  const counterZ = SHOP_COUNTER_Z;
  parts.push(box([3.0, 1.0, 0.6], SUPPORT_COLORS.wood, { position: [0, 0.5, counterZ] }));
  parts.push(box([3.1, 0.06, 0.7], SUPPORT_COLORS.woodLight, { position: [0, 1.03, counterZ] }));
  const crateSpots: readonly (readonly [number, number, number])[] = [
    [-0.8, 1.06, counterZ],
    [0.4, 1.06, counterZ],
    [-1.95, 0, counterZ + 0.15],
    [1.95, 0, counterZ + 0.1],
    [1.95, 0.36, counterZ + 0.1],
  ];
  const mixOfOlives = oliveMix(seed);
  for (const [x, y, z] of crateSpots) {
    const yaw = randomRange(rng, -0.25, 0.25);
    parts.push(
      box([0.6, 0.34, 0.42], tint(SUPPORT_COLORS.woodLight, rng, 0.1), {
        position: [x, y + 0.17, z],
        rotation: [0, yaw, 0],
      }),
    );
    for (let i = 0; i < 9; i++) {
      const variant = pickOliveVariant(mixOfOlives, rng());
      const olive = buildOliveGeometry({ radius: 0.045, detail: 0, color: OLIVE_COLORS[variant] });
      olive.rotateY(randomRange(rng, 0, Math.PI));
      olive.translate(
        x + randomRange(rng, -0.22, 0.22),
        y + 0.34 + randomRange(rng, 0, 0.04),
        z + randomRange(rng, -0.14, 0.14),
      );
      parts.push(olive);
    }
  }

  // Chalkboard frame above the awning; the slate face is a separate textured plane.
  const signSize = SHOP_SIGN_SIZE;
  const signY = h - 0.42;
  parts.push(
    box([signSize.width + 0.16, signSize.height + 0.16, 0.06], SUPPORT_COLORS.wood, {
      position: [0, signY, front + 0.03],
    }),
  );
  const signGeometry = new PlaneGeometry(signSize.width, signSize.height);
  signGeometry.translate(0, signY, front + 0.065);

  const colliders: Collider[] = [
    boxCollider(0, 0, w + 0.1, d + 0.1),
    boxCollider(0, counterZ + 0.05, 4.6, 0.9),
    circleCollider(-(w / 2), postZ, 0.08),
    circleCollider(w / 2, postZ, 0.08),
  ];
  return { geometry: mergeParts(parts), colliders, signGeometry, signSize };
}

/** The storage silo: a banded steel cylinder with a cone roof, a window strip (the fill gauge) and a ladder. */
export function buildSilo(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const { radius: r, height: h } = SILO_SIZE;
  const parts: BufferGeometry[] = [];
  const steel = tint(SUPPORT_COLORS.steel, rng, 0.04);
  const baseHeight = 0.35;

  parts.push(
    cylinder(r + 0.35, r + 0.4, baseHeight, 12, SUPPORT_COLORS.concrete, { position: [0, baseHeight / 2, 0] }),
  );
  parts.push(cylinder(r, r, h, 12, steel, { position: [0, baseHeight + h / 2, 0] }));
  for (let i = 1; i < 5; i++) {
    const y = baseHeight + (h * i) / 5;
    parts.push(cylinder(r + 0.04, r + 0.04, 0.1, 12, SUPPORT_COLORS.steelDark, { position: [0, y, 0] }));
  }
  parts.push(cylinder(0.15, r + 0.2, 1.3, 12, SUPPORT_COLORS.steelDark, { position: [0, baseHeight + h + 0.65, 0] }));
  parts.push(cylinder(0.2, 0.2, 0.25, 6, steel, { position: [0, baseHeight + h + 1.4, 0] }));

  // Window strip facing +Z (the fill gauge; Phase 3 animates the level).
  parts.push(box([0.42, h - 1.2, 0.12], SUPPORT_COLORS.steelDark, { position: [0, baseHeight + h / 2, r + 0.01] }));
  parts.push(box([0.28, h - 1.4, 0.14], SUPPORT_COLORS.glass, { position: [0, baseHeight + h / 2, r + 0.02] }));

  // Ladder on the +X side.
  const ladderX = r + 0.18;
  for (const z of [-0.22, 0.22]) {
    parts.push(box([0.05, h, 0.05], SUPPORT_COLORS.steelDark, { position: [ladderX, baseHeight + h / 2, z] }));
  }
  for (let i = 0; i < 12; i++) {
    parts.push(
      box([0.04, 0.04, 0.44], SUPPORT_COLORS.steelDark, { position: [ladderX, baseHeight + 0.4 + i * 0.5, 0] }),
    );
  }

  return { geometry: mergeParts(parts), colliders: [circleCollider(0, 0, r + 0.4), circleCollider(ladderX, 0, 0.25)] };
}

// --- Upgrade buildings (Phase 5) ---------------------------------------------------------------------------------

/** Oil mill footprint (V4), without the tanks. */
export const MILL_SIZE = { width: 7, depth: 6, height: 4.2 } as const;
/** Weighbridge deck (W1): width (X) and length (Z). */
export const WEIGHBRIDGE_SIZE = { width: 3.2, length: 8 } as const;

/**
 * The cleaning and washing machine (V2): a steel washer tub on legs with a blower box and an outlet chute, set
 * behind the hopper.
 */
export function buildWasher(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const steel = tint(SUPPORT_COLORS.steel, rng, 0.04);
  const parts: BufferGeometry[] = [
    box([2.2, 0.15, 1.5], SUPPORT_COLORS.concrete, { position: [0, 0.075, 0] }),
    box([1.6, 0.9, 1.0], steel, { position: [0, 1.25, 0] }),
    box([1.7, 0.1, 1.1], SUPPORT_COLORS.steelDark, { position: [0, 1.75, 0] }),
    // The blower: an orange motor box with a round fan housing.
    box([0.6, 0.5, 0.5], SUPPORT_COLORS.motorOrange, { position: [-0.75, 2.05, -0.1] }),
    cylinder(0.32, 0.32, 0.25, 10, SUPPORT_COLORS.steelDark, {
      position: [-0.75, 2.05, 0.25],
      rotation: [Math.PI / 2, 0, 0],
    }),
    // The outlet chute towards the hopper (+Z).
    box([0.5, 0.08, 1.1], SUPPORT_COLORS.steelDark, { position: [0.4, 1.55, 0.85], rotation: [-0.35, 0, 0] }),
  ];
  for (const x of [-0.7, 0.7]) {
    for (const z of [-0.4, 0.4])
      parts.push(box([0.08, 0.8, 0.08], SUPPORT_COLORS.steelDark, { position: [x, 0.4, z] }));
  }
  return { geometry: mergeParts(parts), colliders: [boxCollider(0, 0, 2.2, 1.5)] };
}

/**
 * The weighbridge (W1): a long steel deck on a concrete frame, flush with the ground so trucks (and the player) drive
 * over it, and a small whitewashed booth with a window on its east side. Only the booth collides.
 */
export function buildWeighbridge(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const { width: w, length: l } = WEIGHBRIDGE_SIZE;
  const parts: BufferGeometry[] = [
    box([w + 0.5, 0.08, l + 0.5], SUPPORT_COLORS.concrete, { position: [0, 0.04, 0] }),
    box([w, 0.1, l], tint(SUPPORT_COLORS.steelDark, rng, 0.05), { position: [0, 0.09, 0] }),
  ];
  // Chequer-plate ribs across the deck.
  for (let i = 0; i < 8; i++) {
    parts.push(
      box([w - 0.2, 0.03, 0.08], SUPPORT_COLORS.steel, { position: [0, 0.15, -l / 2 + 0.5 + i * ((l - 1) / 7)] }),
    );
  }
  // Booth.
  const bx = w / 2 + 1.6;
  parts.push(box([1.8, 2.4, 2.0], PALETTE.whitewash, { position: [bx, 1.2, 0] }));
  parts.push(box([2.1, 0.12, 2.3], PALETTE.terracotta, { position: [bx, 2.46, 0] }));
  parts.push(...windowOnWall(0, 1.5, 0, 1.0, 0.7).map((p) => p.rotateY(-Math.PI / 2).translate(bx - 0.9, 0, 0)));
  parts.push(box([0.9, 1.9, 0.08], SUPPORT_COLORS.frameBlue, { position: [bx, 0.95, 1.04] }));
  // The display post at the deck's end.
  parts.push(box([0.1, 1.6, 0.1], SUPPORT_COLORS.steelDark, { position: [-w / 2 - 0.4, 0.8, l / 2] }));
  parts.push(box([0.6, 0.35, 0.12], SUPPORT_COLORS.slate, { position: [-w / 2 - 0.4, 1.7, l / 2] }));
  return { geometry: mergeParts(parts), colliders: [boxCollider(bx, 0, 1.9, 2.1)] };
}

/**
 * The own oil mill (V4): a whitewashed mill house with a terracotta roof, a tall brick chimney, a wide blue door, and
 * three stainless-steel oil tanks beside it on its west side (local -X).
 */
export function buildOilMill(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const { width: w, depth: d, height: h } = MILL_SIZE;
  const parts: BufferGeometry[] = [
    box([w + 0.06, 0.5, d + 0.06], SUPPORT_COLORS.stoneDark, { position: [0, 0.25, 0] }),
    box([w, h, d], PALETTE.whitewash, { position: [0, h / 2, 0] }),
  ];
  const pitch = (22 * Math.PI) / 180;
  const rise = Math.tan(pitch) * (d / 2);
  parts.push(
    prism(
      [
        [-d / 2, 0],
        [d / 2, 0],
        [0, rise],
      ],
      w,
      PALETTE.whitewash,
      { position: [-w / 2, h, 0], rotation: [0, Math.PI / 2, 0] },
    ),
  );
  parts.push(...gableRoof(w + 0.5, d / 2 + 0.4, h - Math.tan(pitch) * 0.4, pitch, rng));
  // Brick chimney at the back.
  parts.push(cylinder(0.45, 0.6, 9, 8, tint('#9A5236', rng), { position: [w / 2 - 1.2, 4.5, -d / 2 + 1.0] }));
  parts.push(cylinder(0.55, 0.55, 0.3, 8, shade('#9A5236', 0.7), { position: [w / 2 - 1.2, 9.1, -d / 2 + 1.0] }));
  // Front: a wide door and two windows, and the painted sign band.
  parts.push(box([2.4, 2.8, 0.08], SUPPORT_COLORS.frameBlue, { position: [0, 1.4, d / 2 + 0.04] }));
  parts.push(box([2.1, 2.6, 0.1], shade(SUPPORT_COLORS.frameBlue, 0.7), { position: [0, 1.3, d / 2 + 0.06] }));
  for (const x of [-2.4, 2.4]) parts.push(...windowOnWall(x, 2.2, d / 2, 0.9, 1.1));
  parts.push(box([4.6, 0.5, 0.06], PALETTE.oliveGreen, { position: [0, 3.5, d / 2 + 0.04] }));
  // Stainless tanks on a pad at the west side.
  const tx = -(w / 2 + 1.6);
  parts.push(box([2.6, 0.2, d], SUPPORT_COLORS.concrete, { position: [tx, 0.1, 0] }));
  for (const z of [-1.8, 0, 1.8]) {
    parts.push(cylinder(0.75, 0.75, 3.2, 10, tint(SUPPORT_COLORS.steel, rng, 0.03), { position: [tx, 1.8, z] }));
    parts.push(cylinder(0.1, 0.78, 0.35, 10, SUPPORT_COLORS.steelDark, { position: [tx, 3.57, z] }));
  }
  return {
    geometry: mergeParts(parts),
    colliders: [boxCollider(0, 0, w + 0.1, d + 0.1), boxCollider(tx, 0, 2.6, d)],
  };
}

/**
 * The PDO bottling stand (V5, "a label on every bottle"): an open shed with a terracotta lean-to roof over a
 * bottling table, crates of green bottles with cream labels, and a pallet of boxed bottles beside it. Its open front
 * faces local +Z. About 5 × 3.5 m.
 */
export function buildBottlingStand(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const wood = tint(SUPPORT_COLORS.wood, rng);
  const parts: BufferGeometry[] = [box([5, 0.15, 3.5], SUPPORT_COLORS.concrete, { position: [0, 0.075, 0] })];
  // Four posts and a lean-to roof sloping to the back.
  for (const [x, z, h] of [
    [-2.3, 1.6, 2.9],
    [2.3, 1.6, 2.9],
    [-2.3, -1.6, 2.4],
    [2.3, -1.6, 2.4],
  ] as const) {
    parts.push(box([0.15, h, 0.15], wood, { position: [x, h / 2, z] }));
  }
  parts.push(box([5.4, 0.1, 3.9], tint(PALETTE.terracotta, rng), { position: [0, 2.7, 0], rotation: [-0.14, 0, 0] }));
  // The bottling table with a row of bottles on it.
  parts.push(box([3.2, 0.08, 0.9], wood, { position: [0, 0.95, -0.6] }));
  for (const x of [-1.4, 1.4]) parts.push(box([0.08, 0.9, 0.8], wood, { position: [x, 0.5, -0.6] }));
  const bottle = (x: number, y: number, z: number): BufferGeometry[] => [
    cylinder(0.05, 0.05, 0.24, 6, '#2F5A32', { position: [x, y + 0.12, z] }),
    cylinder(0.018, 0.04, 0.1, 6, '#2F5A32', { position: [x, y + 0.29, z] }),
    cylinder(0.052, 0.052, 0.09, 6, '#EFE6C8', { position: [x, y + 0.12, z] }),
  ];
  for (let i = 0; i < 9; i++) parts.push(...bottle(-1.3 + i * 0.32, 0.99, -0.6));
  // Crates of bottles on the floor and a pallet of boxes beside the stand.
  for (const [x, z] of [
    [-1.6, 0.8],
    [-0.9, 0.9],
  ] as const) {
    parts.push(box([0.6, 0.3, 0.45], tint(SUPPORT_COLORS.woodLight, rng), { position: [x, 0.3, z] }));
    for (let i = 0; i < 3; i++) parts.push(...bottle(x - 0.18 + i * 0.18, 0.45, z));
  }
  parts.push(box([1.2, 0.15, 1.0], wood, { position: [3.3, 0.075, 0.6] }));
  for (const [x, y, z] of [
    [3.0, 0.4, 0.35],
    [3.6, 0.4, 0.35],
    [3.0, 0.4, 0.85],
    [3.6, 0.4, 0.85],
    [3.3, 0.9, 0.6],
  ] as const) {
    parts.push(box([0.55, 0.5, 0.45], tint('#C8A877', rng), { position: [x, y, z] }));
  }
  return {
    geometry: mergeParts(parts),
    colliders: [boxCollider(0, -0.6, 3.4, 1.0), boxCollider(3.3, 0.6, 1.3, 1.1)],
  };
}

/**
 * A pneumatic pipeline inlet (C10): a steel funnel on a thick vertical pipe that bends into the ground, a pressure
 * gauge and a green valve wheel. About 3 m tall, centred on its pipe.
 */
export function buildPipelineInlet(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const steel = tint(SUPPORT_COLORS.steel, rng, 0.04);
  const parts: BufferGeometry[] = [
    cylinder(0.65, 0.65, 0.12, 10, SUPPORT_COLORS.concrete, { position: [0, 0.06, 0] }),
    cylinder(0.22, 0.22, 2.3, 8, steel, { position: [0, 1.2, 0] }),
    cylinder(0.26, 0.26, 0.12, 8, SUPPORT_COLORS.steelDark, { position: [0, 1.2, 0] }),
    // The funnel mouth, open side up, and a band of olive green.
    cylinder(0.7, 0.24, 0.7, 10, steel, { position: [0, 2.7, 0] }, true),
    cylinder(0.71, 0.71, 0.08, 10, PALETTE.oliveGreen, { position: [0, 3.02, 0] }, true),
  ];
  parts.push(flipWinding(cylinder(0.7, 0.24, 0.7, 10, shade(steel, 0.6), { position: [0, 2.7, 0] }, true)));
  // A gauge and a valve wheel on the pipe.
  parts.push(
    cylinder(0.09, 0.09, 0.05, 8, PALETTE.whitewash, { position: [0.24, 1.6, 0], rotation: [0, 0, Math.PI / 2] }),
  );
  parts.push(part(new TorusGeometry(0.14, 0.025, 4, 10), PALETTE.net, { position: [0, 0.9, 0.26] }));
  return { geometry: mergeParts(parts), colliders: [circleCollider(0, 0, 0.5)] };
}

/** The exchange's rocket: how tall it stands on its pad. */
export const EXCHANGE_ROCKET_HEIGHT = 11;

/**
 * The interplanetary olive exchange (V6): a round launch pad with a slim white rocket on its fins, its nose cone in
 * terracotta, an olive-green band, and a satellite dish on a lattice mast beside it, turned to the sky.
 */
export function buildOliveExchange(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const white = tint(PALETTE.whitewash, rng, 0.03);
  const parts: BufferGeometry[] = [
    cylinder(3.4, 3.6, 0.3, 12, SUPPORT_COLORS.concrete, { position: [0, 0.15, 0] }),
    cylinder(2.2, 2.2, 0.02, 12, SUPPORT_COLORS.harvesterYellow, { position: [0, 0.31, 0] }),
    cylinder(2.0, 2.0, 0.03, 12, SUPPORT_COLORS.concrete, { position: [0, 0.32, 0] }),
  ];
  const body = EXCHANGE_ROCKET_HEIGHT - 3;
  parts.push(cylinder(0.75, 0.75, body, 10, white, { position: [0, 1 + body / 2, 0] }));
  parts.push(cylinder(0.77, 0.77, 0.7, 10, PALETTE.oliveGreen, { position: [0, 1 + body * 0.7, 0] }));
  parts.push(
    part(new ConeGeometry(0.75, 2.2, 10), tint(PALETTE.terracotta, rng), { position: [0, 1 + body + 1.1, 0] }),
  );
  parts.push(cylinder(0.55, 0.7, 0.9, 10, SUPPORT_COLORS.steelDark, { position: [0, 0.75, 0] }));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    parts.push(
      box([0.08, 1.8, 1.1], tint(PALETTE.terracotta, rng), {
        position: [Math.sin(a) * 0.95, 1.4, Math.cos(a) * 0.95],
        rotation: [0, a, 0],
      }),
    );
  }
  // The dish on its mast, west of the pad, tilted up towards the sky.
  const mx = -4.6;
  for (const [dx, dz] of [
    [-0.3, -0.3],
    [0.3, -0.3],
    [0, 0.35],
  ] as const) {
    parts.push(
      part(new CylinderGeometry(0.05, 0.08, 3.2, 4), SUPPORT_COLORS.steel, {
        position: [mx + dx * 0.5, 1.6, dz * 0.5],
        rotation: [dz * 0.12, 0, -dx * 0.12],
      }),
    );
  }
  const dish = part(new SphereGeometry(1.6, 10, 4, 0, Math.PI * 2, 0, 0.9), SUPPORT_COLORS.steel, {
    position: [mx, 2.6, 0],
    rotation: [0.6, 0, 0.3],
  });
  parts.push(dish, flipWinding(dish.clone()));
  parts.push(
    part(new CylinderGeometry(0.04, 0.04, 1.4, 4), SUPPORT_COLORS.steelDark, {
      position: [mx - 0.35, 3.6, 0.55],
      rotation: [0.6, 0, 0.3],
    }),
  );
  return {
    geometry: mergeParts(parts),
    colliders: [circleCollider(0, 0, 1.4), circleCollider(mx, 0, 0.6)],
  };
}

/**
 * The white chapel of Z2 (an ermita): a whitewashed nave on a stone plinth with a terracotta gable roof, a bell gable
 * (espadaña) with a bell over the door on its front (+Z), a round window and a small iron cross. The footprint
 * matches `CHAPEL_FOOTPRINT` in `world/scenery.ts` (5.2 × 8.6 m).
 */
export function buildChapel(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const w = 5;
  const l = 8.4;
  const h = 4.2;
  const parts: BufferGeometry[] = [
    box([w + 0.2, 0.4, l + 0.2], SUPPORT_COLORS.stoneDark, { position: [0, 0.2, 0] }),
    box([w, h, l], PALETTE.whitewash, { position: [0, h / 2, 0] }),
  ];
  const pitch = (30 * Math.PI) / 180;
  const rise = Math.tan(pitch) * (w / 2);
  // Gable ends (the roof ridge runs along Z, so the prism is extruded along Z).
  parts.push(
    prism(
      [
        [-w / 2, 0],
        [w / 2, 0],
        [0, rise],
      ],
      l,
      PALETTE.whitewash,
      { position: [0, h, -l / 2] },
    ),
  );
  const roof = gableRoof(l + 0.4, w / 2 + 0.35, h - Math.tan(pitch) * 0.35, pitch, rng);
  for (const p of roof) parts.push(p.rotateY(Math.PI / 2));
  // The bell gable on the front wall: a whitewashed slab rising above the roof with an arched bell opening.
  const front = l / 2;
  parts.push(box([2.4, 2.6, 0.5], PALETTE.whitewash, { position: [0, h + rise + 0.6, front - 0.1] }));
  parts.push(box([0.9, 1.1, 0.52], shade(SUPPORT_COLORS.slate, 1.2), { position: [0, h + rise + 0.8, front - 0.1] }));
  parts.push(cylinder(0.12, 0.3, 0.55, 8, '#8C6A2E', { position: [0, h + rise + 0.65, front - 0.1] }));
  parts.push(box([2.6, 0.15, 0.6], PALETTE.terracotta, { position: [0, h + rise + 1.95, front - 0.1] }));
  parts.push(box([0.08, 0.7, 0.08], SUPPORT_COLORS.slate, { position: [0, h + rise + 2.35, front - 0.1] }));
  parts.push(box([0.4, 0.08, 0.08], SUPPORT_COLORS.slate, { position: [0, h + rise + 2.45, front - 0.1] }));
  // Door with a stone step, and a round window above it.
  parts.push(box([1.4, 2.5, 0.08], SUPPORT_COLORS.frameBlue, { position: [0, 1.25, front + 0.04] }));
  parts.push(box([1.1, 2.3, 0.1], shade(SUPPORT_COLORS.wood, 0.7), { position: [0, 1.15, front + 0.06] }));
  parts.push(box([2, 0.15, 0.8], SUPPORT_COLORS.stone, { position: [0, 0.075, front + 0.4] }));
  parts.push(
    cylinder(0.35, 0.35, 0.08, 10, SUPPORT_COLORS.glass, {
      position: [0, 3.3, front + 0.04],
      rotation: [Math.PI / 2, 0, 0],
    }),
  );
  // Two small side windows on each long wall.
  for (const side of [-1, 1]) {
    for (const z of [-1.8, 1.4]) {
      parts.push(
        ...windowOnWall(0, 2.6, 0, 0.5, 0.9).map((p) =>
          p.rotateY((side * Math.PI) / 2).translate(side * (w / 2), 0, z),
        ),
      );
    }
  }
  return { geometry: mergeParts(parts), colliders: [boxCollider(0, 0, w + 0.2, l + 0.2)] };
}

// --- Props -------------------------------------------------------------------------------------------------------

/** A wooden bench with a backrest (local front +Z). */
export function buildBench(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const wood = tint(SUPPORT_COLORS.wood, rng);
  const parts: BufferGeometry[] = [
    box([1.7, 0.08, 0.42], wood, { position: [0, 0.46, 0] }),
    box([1.7, 0.3, 0.06], wood, { position: [0, 0.82, -0.2], rotation: [-0.12, 0, 0] }),
  ];
  for (const x of [-0.72, 0.72]) {
    for (const z of [-0.16, 0.16]) parts.push(box([0.07, 0.46, 0.07], shade(wood, 0.8), { position: [x, 0.23, z] }));
    parts.push(box([0.07, 0.5, 0.07], shade(wood, 0.8), { position: [x, 0.7, -0.2] }));
  }
  return { geometry: mergeParts(parts), colliders: [boxCollider(0, -0.02, 1.75, 0.5)] };
}

/** A whitewashed well with a stone rim, two posts, a small tiled roof and a bucket. */
export function buildWell(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [
    cylinder(0.95, 1.0, 0.8, 10, PALETTE.whitewash, { position: [0, 0.4, 0] }),
    cylinder(1.02, 1.02, 0.12, 10, SUPPORT_COLORS.stone, { position: [0, 0.86, 0] }),
    cylinder(0.78, 0.78, 0.02, 10, '#1F2B2E', { position: [0, 0.9, 0] }),
  ];
  for (const x of [-0.9, 0.9]) parts.push(box([0.12, 1.9, 0.12], SUPPORT_COLORS.wood, { position: [x, 1.15, 0] }));
  parts.push(
    cylinder(0.05, 0.05, 1.9, 5, SUPPORT_COLORS.woodLight, { position: [0, 1.75, 0], rotation: [0, 0, Math.PI / 2] }),
  );
  parts.push(
    prism(
      [
        [-0.75, 0],
        [0.75, 0],
        [0, 0.5],
      ],
      2.2,
      PALETTE.terracotta,
      { position: [-1.1, 2.1, 0], rotation: [0, Math.PI / 2, 0] },
    ),
  );
  const bucketX = randomRange(rng, -0.3, 0.3);
  parts.push(cylinder(0.13, 0.1, 0.22, 6, SUPPORT_COLORS.steelDark, { position: [bucketX, 1.25, 0] }));
  parts.push(box([0.01, 0.45, 0.01], SUPPORT_COLORS.woodLight, { position: [bucketX, 1.55, 0] }));
  return { geometry: mergeParts(parts), colliders: [circleCollider(0, 0, 1.05)] };
}

/** A dog sleeping in the sun, made of a few boxes (curled up, head on its paws; local front +X is the head). */
export function buildSleepingDog(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const fur = tint(SUPPORT_COLORS.dogFur, rng, 0.1);
  const dark = shade(fur, 0.65);
  const curl = randomRange(rng, 0.15, 0.35);
  const parts: BufferGeometry[] = [
    box([0.72, 0.3, 0.36], fur, { position: [0, 0.15, 0], rotation: [0, curl * 0.3, 0] }),
    box([0.5, 0.12, 0.3], SUPPORT_COLORS.dogFurLight, { position: [0.05, 0.08, 0.06] }),
    box([0.28, 0.2, 0.24], fur, { position: [0.45, 0.11, 0.12], rotation: [0, -curl, 0.1] }),
    box([0.12, 0.1, 0.12], SUPPORT_COLORS.dogFurLight, { position: [0.62, 0.07, 0.17], rotation: [0, -curl, 0] }),
    box([0.06, 0.12, 0.1], dark, { position: [0.42, 0.24, 0.04], rotation: [0.4, 0, 0.3] }),
    box([0.06, 0.12, 0.1], dark, { position: [0.42, 0.24, 0.22], rotation: [-0.4, 0, 0.3] }),
    box([0.34, 0.07, 0.08], fur, { position: [0.38, 0.04, -0.1], rotation: [0, -0.2, 0] }),
    box([0.32, 0.08, 0.08], fur, { position: [-0.3, 0.05, 0.22], rotation: [0, 0.9 + curl, 0] }),
  ];
  return { geometry: mergeParts(parts), colliders: [circleCollider(0.1, 0.05, 0.45)] };
}

/** A terracotta pot with a seeded geranium bush. */
export function buildPot(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const size = randomRange(rng, 0.85, 1.15);
  const parts: BufferGeometry[] = [
    cylinder(0.22 * size, 0.15 * size, 0.36 * size, 8, tint(PALETTE.terracotta, rng), {
      position: [0, 0.18 * size, 0],
    }),
    cylinder(0.25 * size, 0.25 * size, 0.06 * size, 8, shade(PALETTE.terracotta, 0.9), {
      position: [0, 0.36 * size, 0],
    }),
  ];
  const bush = part(new IcosahedronGeometry(0.24 * size, 0), shade(PALETTE.leaf, 1.05), {
    position: [0, 0.5 * size, 0],
    scale: [1, 0.75, 1],
  });
  parts.push(jitterVertices(bush, 0.04, seed));
  const flowers = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < flowers; i++) {
    const angle = (i / flowers) * Math.PI * 2 + randomRange(rng, -0.4, 0.4);
    parts.push(
      part(new IcosahedronGeometry(0.07 * size, 0), tint(SUPPORT_COLORS.geranium, rng, 0.12), {
        position: [
          Math.cos(angle) * 0.16 * size,
          (0.6 + randomRange(rng, 0, 0.08)) * size,
          Math.sin(angle) * 0.16 * size,
        ],
      }),
    );
  }
  return { geometry: mergeParts(parts), colliders: [circleCollider(0, 0, 0.26 * size)] };
}

/** An old vara (harvesting pole) leaning against a wall behind it (local -Z). */
export function buildLeaningVara(seed: number): BuildingAsset {
  const rng = mulberry32(seed);
  const length = randomRange(rng, 3.0, 3.4);
  const lean = randomRange(rng, 0.18, 0.24);
  const geometry = cylinder(0.022, 0.032, length, 5, tint(SUPPORT_COLORS.woodLight, rng), {
    position: [0, (Math.cos(lean) * length) / 2, (-Math.sin(lean) * length) / 2],
    rotation: [-lean, 0, 0],
  });
  return { geometry: mergeParts([geometry]), colliders: [circleCollider(0, 0, 0.08)] };
}
