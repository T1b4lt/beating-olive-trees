/**
 * Carry followers (docs/UPGRADES.md § 3, docs/ART_DIRECTION.md § 4 "Carry gear"): from the wheelbarrow on, the
 * player's load is drawn in the world. The wheelbarrow rides in front of the player; the mule, the tractor and
 * trailer, the tipper truck and the road train follow the player's trail, each car of the road train following the
 * one before it. They are visual only (no collision), and a heap of olives in each grows with the carried load.
 *
 * The trail is a list of breadcrumbs dropped as the player moves; a follower stands at a fixed distance back along
 * it, which gives simple, stable steering round corners. The trail logic is pure ({@link trailPush},
 * {@link trailSample}, {@link followerSegments}) and unit-tested.
 */
import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import {
  buildMule,
  buildOliveHeap,
  buildRoadTrainTrailer,
  buildTipperTruck,
  buildTractorTrailer,
  buildWheelbarrow,
  type CarrierAsset,
} from '../assets/vehicles.ts';

/** The carriers drawn in the world. */
export type CarrierKind = 'wheelbarrow' | 'mule' | 'tractor-trailer' | 'truck' | 'road-train';

/** The carrier of each carrying index (C1 … C11): none for the worn gear and the pocket-dimension sack. */
export const CARRIERS: readonly (CarrierKind | null)[] = [
  null, // apron
  null, // basket
  null, // esparto pannier
  null, // burlap sacks
  'wheelbarrow',
  'mule',
  'tractor-trailer',
  'truck',
  'road-train',
  'road-train', // the pipeline keeps the road train for the trips it still makes (Phase 6 may change this)
  null, // the pocket-dimension sack carries everything out of sight
];

/** The carrier for a carrying index, or `null`. */
export function carrierFor(carryingIndex: number): CarrierKind | null {
  return CARRIERS[carryingIndex] ?? null;
}

/** Breadcrumbs of the player's path, newest last. */
export interface Trail {
  readonly xs: number[];
  readonly zs: number[];
}

/** Distance between breadcrumbs, in metres. */
export const TRAIL_SPACING_M = 0.4;

/** Longest trail kept, in metres (the road train is about 20 m long). */
export const TRAIL_LENGTH_M = 40;

/** A fresh trail: a straight line `length` metres behind (`x`, `z`), for a player facing `yaw`. */
export function createTrail(x: number, z: number, yaw: number, length: number = TRAIL_LENGTH_M): Trail {
  const trail: Trail = { xs: [], zs: [] };
  // Forward is (−sin yaw, −cos yaw), so behind is (sin yaw, cos yaw).
  for (let d = length; d >= 0; d -= TRAIL_SPACING_M) {
    trail.xs.push(x + Math.sin(yaw) * d);
    trail.zs.push(z + Math.cos(yaw) * d);
  }
  return trail;
}

/**
 * Drops a breadcrumb at (`x`, `z`) when the player is at least {@link TRAIL_SPACING_M} from the last one, and trims
 * the oldest ones beyond {@link TRAIL_LENGTH_M}. Mutates and returns `trail`.
 */
export function trailPush(trail: Trail, x: number, z: number): Trail {
  const n = trail.xs.length;
  const lastX = trail.xs[n - 1];
  const lastZ = trail.zs[n - 1];
  if (lastX !== undefined && lastZ !== undefined && Math.hypot(x - lastX, z - lastZ) < TRAIL_SPACING_M) return trail;
  trail.xs.push(x);
  trail.zs.push(z);
  const keep = Math.ceil(TRAIL_LENGTH_M / TRAIL_SPACING_M) + 2;
  if (trail.xs.length > keep) {
    trail.xs.splice(0, trail.xs.length - keep);
    trail.zs.splice(0, trail.zs.length - keep);
  }
  return trail;
}

/**
 * The point `distance` metres back along the path from the head (`headX`, `headZ`, the player now) through the
 * breadcrumbs, newest to oldest. Past the oldest breadcrumb it stays there. Pure.
 */
export function trailSample(
  trail: Trail,
  headX: number,
  headZ: number,
  distance: number,
): { readonly x: number; readonly z: number } {
  let x = headX;
  let z = headZ;
  let left = Math.max(distance, 0);
  for (let i = trail.xs.length - 1; i >= 0; i--) {
    const nx = trail.xs[i] ?? x;
    const nz = trail.zs[i] ?? z;
    const step = Math.hypot(nx - x, nz - z);
    if (step >= left && step > 0) {
      const t = left / step;
      return { x: x + (nx - x) * t, z: z + (nz - z) * t };
    }
    left -= step;
    x = nx;
    z = nz;
  }
  return { x, z };
}

/** Where one car of a follower stands: its centre and the yaw of its local +Z (its front). */
export interface CarPlacement {
  readonly x: number;
  readonly z: number;
  /** Rotation around Y (three.js: local +Z → (sin yaw, cos yaw)). */
  readonly yaw: number;
  /** Front and back points on the ground (to tilt the car on slopes). */
  readonly front: { readonly x: number; readonly z: number };
  readonly back: { readonly x: number; readonly z: number };
}

/**
 * Places a chain of cars with lengths `lengths` behind the head, the first one `gap` metres back and each next one
 * a `hitch` behind the one before. Pure.
 */
export function followerSegments(
  trail: Trail,
  headX: number,
  headZ: number,
  lengths: readonly number[],
  gap: number,
  hitch: number,
): CarPlacement[] {
  const cars: CarPlacement[] = [];
  let d = gap;
  for (const length of lengths) {
    const front = trailSample(trail, headX, headZ, d);
    const back = trailSample(trail, headX, headZ, d + length);
    const dx = front.x - back.x;
    const dz = front.z - back.z;
    const yaw = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : 0;
    cars.push({ x: (front.x + back.x) / 2, z: (front.z + back.z) / 2, yaw, front, back });
    d += length + hitch;
  }
  return cars;
}

/** How full a heap looks for a load fraction: hidden when empty, then growing (a cube root reads well). */
export function heapScale(fill: number): number {
  if (!(fill > 0.002)) return 0;
  return 0.35 + 0.65 * Math.cbrt(Math.min(fill, 1));
}

/** Gap between the player and the first follower, metres, plus a share of its length (big vehicles keep further). */
const FOLLOW_GAP_M = 1.4;
const FOLLOW_GAP_PER_M = 0.25;

/** Gap between two cars of the road train. */
const HITCH_M = 0.6;

/** How far ahead of the player the wheelbarrow rides (its centre). */
const WHEELBARROW_AHEAD_M = 1.5;

/** One drawn car: its body mesh, heap mesh and asset data. */
interface Car {
  readonly body: Mesh;
  readonly heap: Mesh;
  readonly asset: CarrierAsset;
}

/** What the followers need each frame. */
export interface FollowerFrame {
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  /** Carrying index owned. */
  readonly carrying: number;
  /** Carried load over capacity, 0 … 1. */
  readonly fill: number;
  /** Hidden while the player hovers or flies (debug hover, the jetpack later). */
  readonly visible: boolean;
}

/** The followers layer. */
export interface Followers {
  readonly group: Group;
  readonly update: (frame: FollowerFrame) => void;
  /** Starts a fresh trail (after a teleport), so the followers appear behind the player at once. */
  readonly reset: (x: number, z: number, yaw: number) => void;
  /** The carrier drawn now. */
  readonly kind: () => CarrierKind | null;
  readonly dispose: () => void;
}

/** Creates the followers with the shared vertex-coloured material (owned by the caller). Add `group` to the scene. */
export function createFollowers(
  seed: number,
  material: Material,
  heightAt: (x: number, z: number) => number,
): Followers {
  const group = new Group();
  group.name = 'followers';
  const geometries: BufferGeometry[] = [];
  const makeCar = (asset: CarrierAsset, k: number): Car => {
    const heapGeometry = buildOliveHeap(asset.heap.width, asset.heap.length, seed + k);
    geometries.push(asset.geometry, heapGeometry);
    const body = new Mesh(asset.geometry, material);
    body.castShadow = true;
    body.receiveShadow = true;
    const heap = new Mesh(heapGeometry, material);
    heap.position.set(asset.heap.x, asset.heap.y, asset.heap.z);
    body.add(heap);
    return { body, heap, asset };
  };
  const chains = new Map<CarrierKind, Car[]>();
  const chainFor = (kind: CarrierKind): Car[] => {
    let cars = chains.get(kind);
    if (!cars) {
      switch (kind) {
        case 'wheelbarrow':
          cars = [makeCar(buildWheelbarrow(seed + 1), 1)];
          break;
        case 'mule':
          cars = [makeCar(buildMule(seed + 2), 2)];
          break;
        case 'tractor-trailer':
          cars = [makeCar(buildTractorTrailer(seed + 3), 3)];
          break;
        case 'truck':
          cars = [makeCar(buildTipperTruck(seed + 4), 4)];
          break;
        case 'road-train':
          cars = [
            makeCar(buildTipperTruck(seed + 5), 5),
            makeCar(buildRoadTrainTrailer(seed + 6), 6),
            makeCar(buildRoadTrainTrailer(seed + 7), 7),
          ];
          break;
      }
      chains.set(kind, cars);
    }
    return cars;
  };

  let trail = createTrail(0, 0, 0);
  let shown: CarrierKind | null = null;

  /** Puts a car on the ground at a placement, tilted to the slope between its ends. */
  const placeCar = (car: Car, at: CarPlacement): void => {
    const hf = heightAt(at.front.x, at.front.z);
    const hb = heightAt(at.back.x, at.back.z);
    const length = Math.max(Math.hypot(at.front.x - at.back.x, at.front.z - at.back.z), 0.1);
    car.body.position.set(at.x, (hf + hb) / 2, at.z);
    car.body.rotation.set(-Math.atan2(hf - hb, length), at.yaw, 0, 'YXZ');
  };

  return {
    group,
    update: (frame) => {
      trailPush(trail, frame.x, frame.z);
      const kind = frame.visible ? carrierFor(frame.carrying) : null;
      if (kind !== shown) {
        group.clear();
        if (kind) for (const car of chainFor(kind)) group.add(car.body);
        shown = kind;
      }
      if (!kind) return;
      const cars = chainFor(kind);
      const s = heapScale(frame.fill);
      for (const car of cars) {
        car.heap.visible = s > 0;
        car.heap.scale.set(s, s, s);
      }
      if (kind === 'wheelbarrow') {
        const car = cars[0];
        if (!car) return;
        // Pushed ahead: its front a bit further out along the player's facing.
        const fx = -Math.sin(frame.yaw);
        const fz = -Math.cos(frame.yaw);
        const half = car.asset.length / 2;
        const cx = frame.x + fx * WHEELBARROW_AHEAD_M;
        const cz = frame.z + fz * WHEELBARROW_AHEAD_M;
        placeCar(car, {
          x: cx,
          z: cz,
          yaw: Math.atan2(fx, fz),
          front: { x: cx + fx * half, z: cz + fz * half },
          back: { x: cx - fx * half, z: cz - fz * half },
        });
        return;
      }
      const placements = followerSegments(
        trail,
        frame.x,
        frame.z,
        cars.map((c) => c.asset.length),
        FOLLOW_GAP_M + FOLLOW_GAP_PER_M * (cars[0]?.asset.length ?? 0),
        HITCH_M,
      );
      cars.forEach((car, i) => {
        const at = placements[i];
        if (at) placeCar(car, at);
      });
    },
    reset: (x, z, yaw) => {
      trail = createTrail(x, z, yaw);
    },
    kind: () => shown,
    dispose: () => {
      group.removeFromParent();
      group.clear();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
