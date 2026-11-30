/**
 * The last olive (docs/GAME_DESIGN.md § 10, step 2): once the grove is harvested, a single olive is left on
 * Grandpa's Tree, a deliberate exception that the tree store never counted. It hangs at hand height on the side that
 * faces the courtyard, glows softly so it can be found, and is picked by hand as the game's final action.
 *
 * Choosing its spot, the player's landing pose and the "can pick" test are pure ({@link lastOliveSpot},
 * {@link landingEye}, {@link canPickLastOlive}); {@link createLastOlive} draws it.
 */
import {
  AdditiveBlending,
  Color,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import { buildOliveGeometry, OLIVE_COLORS, OLIVE_DISPLAY_SCALE, OLIVE_RADIUS_M } from '../assets/olive.ts';
import { cachedCanopyOliveSlots, type OliveSlot } from '../assets/olive-slots.ts';
import { EYE_HEIGHT_M } from '../config/player.ts';
import type { Vec3 } from '../world/spatial.ts';
import { OLIVES_PER_TREE, OLIVE_SLOT_SEED } from './olives.ts';

/** Heights above the tree's base where the last olive may hang (within reach of a hand). */
export const LAST_OLIVE_MIN_Y_M = 1.2;
export const LAST_OLIVE_MAX_Y_M = 3.2;

/** The height the spot prefers, near the eyes. */
const PREFERRED_Y_M = 2;

/** How far from the olive the player lands, horizontally, in metres. */
export const LANDING_DISTANCE_M = 2;

/** Furthest the olive can be from the eyes and still be picked by hand, in metres. */
export const PICK_REACH_M = 3;

/** Largest angle between the view and the olive that still counts as aiming at it, in radians (about 12°). */
export const PICK_ANGLE_RAD = 0.21;

/** The last olive is shown this many times bigger than a representative olive, so it reads as the one. */
const SIZE_FACTOR = 1.6;

/** Grandpa's Tree as the last olive needs it. */
export interface LastOliveTree {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly angle: number;
  readonly scale: number;
  /** Local-space geometry (its leaf faces carry the olive slots). */
  readonly geometry: BufferGeometry;
}

/** Where the last olive hangs (world space) and the outward direction of the canopy there (horizontal, unit). */
export interface LastOliveSpot {
  readonly position: Vec3;
  readonly outward: { readonly x: number; readonly z: number };
}

/** A slot of the tree geometry in world space. */
function worldSlot(tree: LastOliveTree, slot: OliveSlot): LastOliveSpot & { readonly lift: number } {
  const c = Math.cos(tree.angle);
  const s = Math.sin(tree.angle);
  // Rotation round +Y by `angle` (three.js convention): x' = x cos + z sin, z' = −x sin + z cos.
  const x = (slot.x * c + slot.z * s) * tree.scale;
  const z = (-slot.x * s + slot.z * c) * tree.scale;
  const nx = slot.nx * c + slot.nz * s;
  const nz = -slot.nx * s + slot.nz * c;
  // A slot on top of the crown points up: fall back to the direction from the trunk.
  const length = Math.hypot(nx, nz) > 0.2 ? Math.hypot(nx, nz) : Math.hypot(x, z) || 1;
  const outward = Math.hypot(nx, nz) > 0.2 ? { x: nx / length, z: nz / length } : { x: x / length, z: z / length };
  const lift = slot.y * tree.scale;
  return { position: { x: tree.x + x, y: tree.y + lift, z: tree.z + z }, outward, lift };
}

/**
 * Picks the last olive's slot among a tree's olive slots: within hand height, facing `toward` (a horizontal
 * direction, the courtyard) as much as possible, and near eye height. Falls back to the lowest slot when none is
 * within hand height, and returns `null` only for a tree without slots.
 */
export function lastOliveSpot(
  tree: LastOliveTree,
  slots: readonly OliveSlot[],
  toward: { readonly x: number; readonly z: number },
): LastOliveSpot | null {
  const length = Math.hypot(toward.x, toward.z) || 1;
  const dir = { x: toward.x / length, z: toward.z / length };
  let best: LastOliveSpot | null = null;
  let bestScore = -Infinity;
  let lowest: (LastOliveSpot & { readonly lift: number }) | null = null;
  for (const slot of slots) {
    const spot = worldSlot(tree, slot);
    if (!lowest || spot.lift < lowest.lift) lowest = spot;
    if (spot.lift < LAST_OLIVE_MIN_Y_M || spot.lift > LAST_OLIVE_MAX_Y_M) continue;
    const score = spot.outward.x * dir.x + spot.outward.z * dir.z - Math.abs(spot.lift - PREFERRED_Y_M) * 0.4;
    if (score > bestScore) {
      bestScore = score;
      best = { position: spot.position, outward: spot.outward };
    }
  }
  return best ?? (lowest ? { position: lowest.position, outward: lowest.outward } : null);
}

/**
 * The eyes of the player standing {@link LANDING_DISTANCE_M} out from the olive (on the ground given by `heightAt`),
 * and the olive as the point they look at: where the ending's camera flight lands.
 */
export function landingEye(
  spot: LastOliveSpot,
  heightAt: (x: number, z: number) => number,
): { readonly position: Vec3; readonly target: Vec3 } {
  const x = spot.position.x + spot.outward.x * LANDING_DISTANCE_M;
  const z = spot.position.z + spot.outward.z * LANDING_DISTANCE_M;
  return { position: { x, y: heightAt(x, z) + EYE_HEIGHT_M, z }, target: spot.position };
}

/** Whether the eyes at `eye`, looking along the unit vector `dir`, are aiming at the olive at `olive` within reach. */
export function canPickLastOlive(eye: Vec3, dir: Vec3, olive: Vec3): boolean {
  const dx = olive.x - eye.x;
  const dy = olive.y - eye.y;
  const dz = olive.z - eye.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > PICK_REACH_M) return false;
  if (distance < 1e-6) return true;
  const cos = (dx * dir.x + dy * dir.y + dz * dir.z) / distance;
  return cos >= Math.cos(PICK_ANGLE_RAD);
}

/** The last olive on screen. */
export interface LastOlive {
  readonly group: Group;
  /** Where the olive hangs (world space), and the canopy's outward direction there. */
  readonly spot: LastOliveSpot;
  /** Shows or hides it. */
  readonly setVisible: (visible: boolean) => void;
  /** Pulses the glow. */
  readonly update: (dtS: number) => void;
  readonly dispose: () => void;
}

/** Creates the last olive on Grandpa's Tree, facing `toward` (hidden until {@link LastOlive.setVisible}). */
export function createLastOlive(tree: LastOliveTree, toward: { readonly x: number; readonly z: number }): LastOlive {
  const slots = cachedCanopyOliveSlots(tree.geometry, OLIVES_PER_TREE, OLIVE_SLOT_SEED);
  const spot = lastOliveSpot(tree, slots, toward) ?? {
    position: { x: tree.x, y: tree.y + PREFERRED_Y_M, z: tree.z + 1 },
    outward: { x: 0, z: 1 },
  };
  const radius = OLIVE_RADIUS_M * OLIVE_DISPLAY_SCALE * SIZE_FACTOR;
  const geometry = buildOliveGeometry({ detail: 1, radius, color: OLIVE_COLORS.ripe });
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.35,
    metalness: 0,
    emissive: new Color(0xffb35c),
    emissiveIntensity: 0.3,
  });
  const olive = new Mesh(geometry, material);
  olive.name = 'last-olive';
  // It hangs: the long axis points down, with a little tilt.
  olive.rotation.set(Math.PI / 2 + 0.25, 0.4, 0);
  const haloGeometry = new IcosahedronGeometry(radius * 2.2, 2);
  const haloMaterial = new MeshBasicMaterial({
    color: 0xffd08a,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const halo = new Mesh(haloGeometry, haloMaterial);
  halo.name = 'last-olive-halo';
  const group = new Group();
  group.name = 'last-olive';
  group.position.set(spot.position.x, spot.position.y, spot.position.z);
  group.add(olive, halo);
  group.visible = false;
  let timeS = 0;
  return {
    group,
    spot,
    setVisible: (visible) => {
      group.visible = visible;
    },
    update: (dtS) => {
      if (!group.visible) return;
      timeS += dtS;
      const pulse = 0.5 + 0.5 * Math.sin(timeS * 2.4);
      material.emissiveIntensity = 0.2 + 0.4 * pulse;
      haloMaterial.opacity = 0.12 + 0.18 * pulse;
      halo.scale.setScalar(1 + 0.15 * pulse);
    },
    dispose: () => {
      group.removeFromParent();
      geometry.dispose();
      material.dispose();
      haloGeometry.dispose();
      haloMaterial.dispose();
    },
  };
}
