/**
 * Vehicles (docs/ART_DIRECTION.md § 4 "Vehicles, characters and effects"), all low-poly merged geometries:
 *
 * - **Ride rigs** for the movement upgrades, drawn in camera space by the viewmodel while the player moves (the
 *   camera at the origin looking down -Z): bicycle, moped and quad handlebars (the hands hold the grips) and the
 *   pickup's cab (the hands are hidden).
 * - **Carry followers** for the carrying upgrades, drawn in the world (local +Z is forward, the ground at y = 0):
 *   wheelbarrow, mule, tractor with trailer, tipper truck and the road train's trailers. Each has an olive heap
 *   built separately, so the heap can grow with the load.
 * - **Machines** for the worker representatives: a tractor with a trunk shaker and a straddle harvester.
 *
 * Units are metres.
 */
import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type ColorRepresentation,
} from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { jitterVertices, mergeParts, part, segment, shade } from './geometry.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';

/** Vehicles the player rides (movement upgrades M3–M6), and the jetpack's control arms (M8). */
export type RideModel = 'bicycle' | 'moped' | 'quad' | 'pickup' | 'jetpack';

/** Rides with handlebars (the hands hold the grips). */
export type HandlebarModel = Exclude<RideModel, 'pickup'>;

/** The ride of each movement index (M1 … M8). Boots and espadrilles have none. */
export const RIDE_MODELS: readonly (RideModel | null)[] = [
  null,
  null,
  'bicycle',
  'moped',
  'quad',
  'pickup',
  'pickup', // blink beacons keep the pickup for driving
  'jetpack',
];

/** The ride for a movement index, or `null` when the player walks. */
export function rideModelFor(movementIndex: number): RideModel | null {
  return RIDE_MODELS[movementIndex] ?? null;
}

/** Where the right hand grips the handlebars, in camera space (the left grip mirrors X). */
export const HANDLEBAR_GRIPS: Readonly<Record<HandlebarModel, { x: number; y: number; z: number }>> = {
  bicycle: { x: 0.3, y: -0.26, z: -0.6 },
  moped: { x: 0.33, y: -0.25, z: -0.62 },
  quad: { x: 0.4, y: -0.27, z: -0.6 },
  jetpack: { x: 0.36, y: -0.3, z: -0.48 },
};

/** A wheel standing in the YZ plane (axle along X), `radius` with a tyre of `tube`. */
function wheel(radius: number, tube: number, at: readonly [number, number, number], color: ColorRepresentation) {
  return part(new TorusGeometry(radius, tube, 4, 12), color, { position: at, rotation: [0, Math.PI / 2, 0] });
}

/** A box part. */
function box(
  size: readonly [number, number, number],
  color: ColorRepresentation,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
): BufferGeometry {
  return part(new BoxGeometry(...size), color, { position, rotation });
}

/** The handlebar bar between the grips, with rubber grips at both ends. */
function bar(grip: { x: number; y: number; z: number }, color: ColorRepresentation): BufferGeometry[] {
  const parts = [segment([-grip.x, grip.y, grip.z], [grip.x, grip.y, grip.z], 0.012, 0.012, 5, color)];
  for (const side of [-1, 1]) {
    parts.push(
      segment(
        [side * (grip.x - 0.06), grip.y, grip.z],
        [side * (grip.x + 0.05), grip.y, grip.z],
        0.018,
        0.018,
        5,
        SUPPORT_COLORS.rubber,
      ),
    );
  }
  return parts;
}

/** Handlebars of a ride in camera space. */
export function buildHandlebars(model: HandlebarModel, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const grip = HANDLEBAR_GRIPS[model];
  const parts: BufferGeometry[] = [];
  if (model === 'bicycle') {
    const frame = shade(SUPPORT_COLORS.frameBlue, randomRange(rng, 0.9, 1.1));
    parts.push(...bar(grip, SUPPORT_COLORS.steel));
    parts.push(segment([0, grip.y, grip.z], [0, grip.y - 0.12, grip.z - 0.05], 0.015, 0.015, 5, SUPPORT_COLORS.steel));
    // Head tube, fork and the top of the front wheel below.
    parts.push(segment([0, grip.y - 0.12, grip.z - 0.05], [0, -0.95, -0.85], 0.02, 0.016, 5, frame));
    parts.push(segment([0, -0.55, -0.6], [0, -0.75, 0.2], 0.022, 0.022, 5, frame));
    parts.push(wheel(0.34, 0.025, [0, -1.25, -0.92], SUPPORT_COLORS.rubber));
    // A little bell on the left.
    parts.push(
      part(new SphereGeometry(0.025, 6, 4, 0, Math.PI * 2, 0, Math.PI / 2), SUPPORT_COLORS.steel, {
        position: [-0.16, grip.y + 0.012, grip.z],
      }),
    );
  } else if (model === 'moped') {
    const paint = shade(SUPPORT_COLORS.batteryBlue, randomRange(rng, 0.95, 1.1));
    parts.push(...bar(grip, SUPPORT_COLORS.steelDark));
    // Headlight cowl with a speedometer, mirrors on stalks, and the leg shield below.
    parts.push(box([0.3, 0.12, 0.16], paint, [0, grip.y - 0.02, grip.z - 0.06], [0.3, 0, 0]));
    parts.push(
      part(new CylinderGeometry(0.04, 0.04, 0.02, 8), PALETTE.whitewash, {
        position: [0, grip.y + 0.045, grip.z - 0.02],
        rotation: [-0.6, 0, 0],
      }),
    );
    for (const side of [-1, 1]) {
      parts.push(
        segment(
          [side * 0.22, grip.y, grip.z],
          [side * 0.3, grip.y + 0.2, grip.z - 0.05],
          0.006,
          0.006,
          4,
          SUPPORT_COLORS.steel,
        ),
      );
      parts.push(box([0.08, 0.05, 0.012], SUPPORT_COLORS.glass, [side * 0.3, grip.y + 0.22, grip.z - 0.05]));
    }
    parts.push(box([0.42, 0.5, 0.06], paint, [0, -0.72, -0.62], [-0.35, 0, 0]));
    parts.push(wheel(0.25, 0.04, [0, -1.15, -0.95], SUPPORT_COLORS.rubber));
  } else if (model === 'jetpack') {
    // Two control arms coming forward from the pack at the hips, each with a throttle grip and a glowing gauge.
    const paint = shade(SUPPORT_COLORS.steelDark, randomRange(rng, 0.95, 1.1));
    for (const side of [-1, 1]) {
      const x = side * grip.x;
      parts.push(segment([side * 0.45, -0.75, 0.05], [x, grip.y - 0.05, grip.z + 0.05], 0.025, 0.02, 5, paint));
      parts.push(segment([x, grip.y - 0.06, grip.z], [x, grip.y + 0.04, grip.z], 0.02, 0.02, 5, SUPPORT_COLORS.rubber));
      parts.push(box([0.05, 0.03, 0.06], SUPPORT_COLORS.motorOrange, [x, grip.y - 0.075, grip.z - 0.01]));
      parts.push(box([0.03, 0.012, 0.03], SUPPORT_COLORS.glowCyan, [x, grip.y - 0.055, grip.z - 0.02]));
    }
  } else {
    const paint = shade(SUPPORT_COLORS.harvesterYellow, randomRange(rng, 0.92, 1.05));
    parts.push(...bar(grip, SUPPORT_COLORS.steelDark));
    parts.push(segment([0, grip.y, grip.z], [0, -0.7, -0.7], 0.03, 0.035, 6, SUPPORT_COLORS.steelDark));
    // Fuel tank, front fenders over the fat wheels, and the luggage rack.
    parts.push(box([0.36, 0.18, 0.5], paint, [0, -0.62, -0.25]));
    for (const side of [-1, 1]) {
      parts.push(box([0.34, 0.06, 0.55], paint, [side * 0.42, -0.72, -0.95]));
      parts.push(wheel(0.22, 0.08, [side * 0.42, -0.98, -0.95], SUPPORT_COLORS.rubber));
    }
    parts.push(box([0.75, 0.03, 0.35], SUPPORT_COLORS.rubber, [0, -0.68, -1.15]));
    for (const x of [-0.3, -0.1, 0.1, 0.3]) {
      parts.push(box([0.02, 0.02, 0.35], SUPPORT_COLORS.steelDark, [x, -0.64, -1.15]));
    }
  }
  return mergeParts(parts);
}

/** The pickup's cab in camera space: pillars, roof edge, dashboard, steering wheel, bonnet and a mirror. */
export function buildPickupCab(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const paint = shade('#7A8C6A', randomRange(rng, 0.9, 1.05));
  const frame = shade(paint, 0.7);
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(segment([side * 0.72, -0.4, -0.85], [side * 0.62, 0.35, -0.45], 0.035, 0.035, 4, frame));
    // The door's window sill.
    parts.push(segment([side * 0.78, -0.42, -0.8], [side * 0.8, -0.42, 0.3], 0.03, 0.03, 4, frame));
  }
  parts.push(segment([-0.66, 0.36, -0.46], [0.66, 0.36, -0.46], 0.04, 0.04, 4, frame));
  parts.push(box([1.5, 0.05, 0.9], frame, [0, 0.4, 0.0]));
  // Dashboard, wheel on the left (Spanish cars drive on the right, with the wheel on the left).
  parts.push(box([1.5, 0.2, 0.35], SUPPORT_COLORS.rubber, [0, -0.42, -0.8]));
  parts.push(segment([-0.36, -0.45, -0.75], [-0.36, -0.3, -0.64], 0.022, 0.022, 5, SUPPORT_COLORS.steelDark));
  parts.push(
    part(new TorusGeometry(0.17, 0.018, 4, 12), SUPPORT_COLORS.rubber, {
      position: [-0.36, -0.28, -0.62],
      rotation: [-1.0, 0, 0],
    }),
  );
  // The bonnet sloping away, and the rear-view mirror.
  parts.push(box([1.6, 0.12, 1.4], paint, [0, -0.62, -1.6], [0.08, 0, 0]));
  parts.push(box([0.2, 0.07, 0.03], SUPPORT_COLORS.glass, [0, 0.28, -0.5]));
  return mergeParts(parts);
}

/** The olive heap of a carrier: a flattened mound, its base on y = 0, `width` × `length` across. */
export function buildOliveHeap(width: number, length: number, seed: number): BufferGeometry {
  const mound = part(new DodecahedronGeometry(0.5, 0), PALETTE.oliveRipe, {
    position: [0, 0.18, 0],
    scale: [width, 0.45, length],
  });
  return mergeParts([jitterVertices(mound, 0.03, seed)]);
}

/** A carry follower: its body, and where (and how big) its olive heap sits. */
export interface CarrierAsset {
  readonly geometry: BufferGeometry;
  /** The heap's base centre in local space, and its size when full. */
  readonly heap: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly width: number;
    readonly length: number;
  };
  /** Length from the front to the back, in metres (followers keep this much room behind the one ahead). */
  readonly length: number;
}

/** The wheelbarrow (C5): a steel tub on one front wheel, two handles towards the player (local -Z). */
export function buildWheelbarrow(seed: number): CarrierAsset {
  const rng = mulberry32(seed);
  const tub = shade('#4F7A6A', randomRange(rng, 0.9, 1.1));
  const parts: BufferGeometry[] = [
    part(new CylinderGeometry(0.42, 0.28, 0.32, 4, 1, true), tub, {
      position: [0, 0.48, 0.05],
      rotation: [0, Math.PI / 4, 0],
      scale: [1, 1, 1.3],
    }),
    box([0.42, 0.03, 0.5], shade(tub, 0.8), [0, 0.33, 0.05]),
    wheel(0.18, 0.05, [0, 0.23, 0.62], SUPPORT_COLORS.rubber),
  ];
  for (const side of [-1, 1]) {
    parts.push(segment([side * 0.22, 0.3, -0.85], [side * 0.15, 0.3, 0.6], 0.02, 0.02, 4, SUPPORT_COLORS.wood));
    parts.push(segment([side * 0.18, 0.3, -0.1], [side * 0.18, 0, -0.2], 0.015, 0.015, 4, SUPPORT_COLORS.steelDark));
  }
  return { geometry: mergeParts(parts), heap: { x: 0, y: 0.45, z: 0.05, width: 0.6, length: 0.8 }, length: 1.7 };
}

/** The mule with panniers (C6). */
export function buildMule(seed: number): CarrierAsset {
  const rng = mulberry32(seed);
  const coat = shade(SUPPORT_COLORS.muleCoat, randomRange(rng, 0.9, 1.1));
  const parts: BufferGeometry[] = [
    jitterVertices(box([0.5, 0.55, 1.3], coat, [0, 1.05, 0]), 0.03, seed),
    // Neck, head and the long ears.
    segment([0, 1.2, 0.55], [0, 1.55, 0.85], 0.15, 0.12, 5, coat),
    box([0.22, 0.24, 0.5], shade(coat, 0.95), [0, 1.55, 1.05], [0.5, 0, 0]),
    box([0.16, 0.14, 0.12], shade(coat, 0.6), [0, 1.42, 1.28], [0.5, 0, 0]),
  ];
  for (const side of [-1, 1]) {
    parts.push(box([0.05, 0.28, 0.08], coat, [side * 0.08, 1.85, 0.85], [0, 0, side * 0.2]));
    // Legs, and the esparto panniers hanging at the sides.
    for (const z of [-0.45, 0.45]) {
      parts.push(segment([side * 0.15, 0.8, z], [side * 0.15, 0, z], 0.06, 0.05, 4, shade(coat, 0.85)));
    }
    parts.push(box([0.3, 0.45, 0.6], SUPPORT_COLORS.strawHat, [side * 0.42, 1.0, 0]));
  }
  parts.push(segment([0, 1.2, -0.65], [0, 0.75, -0.8], 0.03, 0.02, 3, shade(coat, 0.6)));
  parts.push(box([0.6, 0.06, 0.7], SUPPORT_COLORS.jute, [0, 1.35, 0]));
  return { geometry: mergeParts(parts), heap: { x: 0, y: 1.22, z: 0, width: 1.1, length: 0.55 }, length: 2.2 };
}

/** A small farm tractor (local +Z forward), shared by the trailer follower and the worker teams. */
function tractorParts(paint: ColorRepresentation): BufferGeometry[] {
  const parts: BufferGeometry[] = [
    box([0.9, 0.7, 1.7], paint, [0, 1.0, 0.55]),
    box([1.3, 0.1, 1.2], SUPPORT_COLORS.rubber, [0, 2.3, -0.45]),
    segment([0.3, 1.3, 1.0], [0.3, 2.1, 1.0], 0.04, 0.035, 5, SUPPORT_COLORS.steelDark),
  ];
  for (const side of [-1, 1]) {
    parts.push(wheel(0.6, 0.18, [side * 0.75, 0.78, -0.45], SUPPORT_COLORS.rubber));
    parts.push(wheel(0.35, 0.12, [side * 0.6, 0.47, 1.05], SUPPORT_COLORS.rubber));
    parts.push(segment([side * 0.6, 0.8, -0.95], [side * 0.6, 2.3, -0.95], 0.03, 0.03, 4, SUPPORT_COLORS.rubber));
    parts.push(segment([side * 0.6, 1.0, 0.05], [side * 0.55, 2.3, 0.05], 0.03, 0.03, 4, SUPPORT_COLORS.rubber));
    parts.push(box([0.35, 0.06, 1.0], paint, [side * 0.75, 1.25, -0.45]));
  }
  parts.push(box([0.8, 0.12, 0.7], SUPPORT_COLORS.rubber, [0, 1.15, -0.45]));
  return parts;
}

/** An open farm trailer box on two wheels with a drawbar forward (local +Z). */
function trailerParts(paint: ColorRepresentation, length: number, z: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [box([1.6, 0.12, length], SUPPORT_COLORS.steelDark, [0, 0.75, z])];
  for (const side of [-1, 1]) {
    parts.push(box([0.06, 0.55, length], paint, [side * 0.8, 1.05, z]));
    parts.push(wheel(0.4, 0.13, [side * 0.85, 0.53, z], SUPPORT_COLORS.rubber));
  }
  for (const end of [-1, 1]) parts.push(box([1.6, 0.55, 0.06], paint, [0, 1.05, z + (end * length) / 2]));
  parts.push(
    segment([0, 0.7, z + length / 2], [0, 0.6, z + length / 2 + 0.9], 0.05, 0.05, 4, SUPPORT_COLORS.steelDark),
  );
  return parts;
}

/** The tractor and trailer (C7). */
export function buildTractorTrailer(seed: number): CarrierAsset {
  const rng = mulberry32(seed);
  const red = shade(SUPPORT_COLORS.tractorRed, randomRange(rng, 0.9, 1.05));
  const tractor = tractorParts(red).map((p) => p.translate(0, 0, 2.2));
  const trailer = trailerParts(shade('#3F6A4A', randomRange(rng, 0.9, 1.1)), 2.6, -1.2);
  return {
    geometry: mergeParts([...tractor, ...trailer]),
    heap: { x: 0, y: 0.8, z: -1.2, width: 1.5, length: 2.4 },
    length: 6.2,
  };
}

/** The tipper truck (C8): a cab and a tipping steel bed on six wheels. */
export function buildTipperTruck(seed: number): CarrierAsset {
  const rng = mulberry32(seed);
  const cab = shade('#E7E2D6', randomRange(rng, 0.92, 1.02));
  const bed = shade('#8A4A2A', randomRange(rng, 0.9, 1.1));
  const parts: BufferGeometry[] = [
    box([2.2, 1.6, 1.7], cab, [0, 1.9, 2.4]),
    box([2.0, 0.6, 0.06], SUPPORT_COLORS.glass, [0, 2.25, 3.26]),
    box([2.2, 0.35, 6.4], SUPPORT_COLORS.rubber, [0, 0.85, 0.2]),
    box([2.3, 0.1, 4.2], bed, [0, 1.25, -1.0]),
  ];
  for (const side of [-1, 1]) {
    parts.push(box([0.08, 1.1, 4.2], bed, [side * 1.13, 1.8, -1.0]));
    for (const z of [2.4, -0.4, -1.9]) parts.push(wheel(0.5, 0.18, [side * 1.0, 0.68, z], SUPPORT_COLORS.rubber));
  }
  parts.push(box([2.3, 1.1, 0.08], bed, [0, 1.8, -3.1]));
  parts.push(box([2.3, 1.3, 0.08], bed, [0, 1.9, 1.1]));
  return { geometry: mergeParts(parts), heap: { x: 0, y: 1.3, z: -1.0, width: 2.1, length: 4.0 }, length: 6.6 };
}

/** One of the road train's two trailers (C9): a long tipping box on a chassis with a drawbar. */
export function buildRoadTrainTrailer(seed: number): CarrierAsset {
  const rng = mulberry32(seed);
  const bed = shade('#8A4A2A', randomRange(rng, 0.9, 1.1));
  const parts: BufferGeometry[] = [box([2.2, 0.3, 5.4], SUPPORT_COLORS.rubber, [0, 0.85, 0])];
  parts.push(box([2.3, 0.1, 5.2], bed, [0, 1.15, 0]));
  for (const side of [-1, 1]) {
    parts.push(box([0.08, 1.1, 5.2], bed, [side * 1.13, 1.7, 0]));
    for (const z of [1.8, -1.2, -2.2]) parts.push(wheel(0.5, 0.18, [side * 1.0, 0.68, z], SUPPORT_COLORS.rubber));
  }
  for (const end of [-1, 1]) parts.push(box([2.3, 1.1, 0.08], bed, [0, 1.7, end * 2.6]));
  parts.push(segment([0, 0.8, 2.7], [0, 0.8, 3.6], 0.06, 0.06, 4, SUPPORT_COLORS.steelDark));
  return { geometry: mergeParts(parts), heap: { x: 0, y: 1.2, z: 0, width: 2.1, length: 5.0 }, length: 6.4 };
}

/** A tractor with a trunk shaker's clamp arm out to the right (worker teams A3 and A4). */
export function buildShakerTractor(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const red = shade(SUPPORT_COLORS.tractorRed, randomRange(rng, 0.9, 1.05));
  const parts = tractorParts(red);
  parts.push(segment([0.5, 1.0, 0.8], [2.1, 1.0, 1.0], 0.09, 0.08, 6, SUPPORT_COLORS.harvesterYellow));
  parts.push(box([0.4, 0.35, 0.45], SUPPORT_COLORS.harvesterYellow, [2.3, 1.0, 1.0]));
  return mergeParts(parts);
}

/** The worker teams' trailer, on its own (local +Z forward, drawbar at the front). */
export function buildFarmTrailer(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts = trailerParts(shade('#3F6A4A', randomRange(rng, 0.9, 1.1)), 2.6, 0);
  parts.push(...buildOliveHeapParts(1.5, 2.4, seed, 0.8));
  return mergeParts(parts);
}

/** A full olive heap as parts (for static loads). */
function buildOliveHeapParts(width: number, length: number, seed: number, y: number): BufferGeometry[] {
  const heap = buildOliveHeap(width, length, seed);
  heap.translate(0, y, 0);
  return [heap];
}

/** A straddle harvester: a tall yellow portal on four legs that drives over a row (the A4 convoys). */
export function buildStraddleHarvester(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const yellow = shade(SUPPORT_COLORS.harvesterYellow, randomRange(rng, 0.92, 1.05));
  const parts: BufferGeometry[] = [
    box([3.4, 0.9, 4.2], yellow, [0, 3.9, 0]),
    box([1.4, 1.2, 1.4], yellow, [-0.9, 4.95, 1.2]),
    box([1.3, 0.8, 0.06], SUPPORT_COLORS.glass, [-0.9, 5.0, 1.91]),
    box([1.0, 1.0, 1.2], shade(yellow, 0.85), [1.0, 4.85, -1.0]),
  ];
  for (const side of [-1, 1]) {
    for (const z of [-1.6, 1.6]) {
      parts.push(segment([side * 1.5, 3.5, z], [side * 1.6, 0.6, z], 0.18, 0.14, 6, yellow));
      parts.push(wheel(0.55, 0.2, [side * 1.6, 0.75, z], SUPPORT_COLORS.rubber));
    }
    // The olive bins on top at the sides.
    parts.push(box([0.6, 0.7, 2.2], shade(SUPPORT_COLORS.steel, 0.9), [side * 1.3, 4.7, -0.6]));
  }
  parts.push(part(new ConeGeometry(0.1, 0.3, 5), SUPPORT_COLORS.motorOrange, { position: [-0.9, 5.7, 1.2] }));
  return mergeParts(parts);
}
