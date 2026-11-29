/**
 * Representative olives on the trees near the player (docs/GAME_DESIGN.md § 7.1): up to
 * {@link OLIVES_PER_TREE} per tree, in one InstancedMesh, with a count proportional to the olives the tree has left.
 * When the count drops, the olives that disappear are reported so the effects layer can play a pop.
 *
 * Phase 3 covers the 21 trees of the base. Each tree owns a fixed block of instances; hidden olives get a zero
 * scale, so updating a tree only rewrites its own block.
 */
import { Color, Euler, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { buildOliveGeometry, OLIVE_COLORS, oliveMix, pickOliveVariant } from '../assets/olive.ts';
import { cachedCanopyOliveSlots } from '../assets/olive-slots.ts';
import { mulberry32, shuffled } from '../core/rng.ts';
import type { Vec3 } from '../world/spatial.ts';

/**
 * Seed of the olive slots of a geometry. It is the same for every tree, so trees that share a geometry share its
 * slots (computed once, see `cachedCanopyOliveSlots`); each tree then shuffles them with its own seed.
 */
const SLOT_SEED = 0x0b1e;

/** Most representative olives shown on one tree (docs/ART_DIRECTION.md § 6). */
export const OLIVES_PER_TREE = 60;

/**
 * How many representative olives a tree shows: proportional to the fraction left, rounded up so the last olive on
 * the tree stays visible until the tree is truly empty. Always in [0, `max`].
 */
export function visibleOliveCount(remaining: number, initial: number, max: number = OLIVES_PER_TREE): number {
  if (!(remaining > 0) || !(initial > 0) || max <= 0) return 0;
  return Math.min(max, Math.ceil((max * Math.min(remaining, initial)) / initial));
}

/** A tree that carries representative olives. */
export interface OliveTree {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly angle: number;
  readonly scale: number;
  /** Local-space tree geometry, used to place the olives on its leaves. */
  readonly geometry: BufferGeometry;
  readonly seed: number;
}

/** An olive that just left its tree (in world space). */
export interface PoppedOlive {
  readonly treeId: number;
  readonly position: Vec3;
  /** Outward direction of the canopy at the olive. */
  readonly normal: Vec3;
  readonly color: Color;
}

/** Options for {@link createOliveVisuals}. */
export interface OliveVisualsOptions {
  readonly trees: readonly OliveTree[];
  /** Shared vertex-coloured material (instance colours tint the white olive geometry). Owned by the caller. */
  readonly material: Material;
  /** Olives the tree started with. */
  readonly initialOlives: (treeId: number) => number;
  /** Olives the tree has now. */
  readonly remaining: (treeId: number) => number;
}

/** The olive layer. */
export interface OliveVisuals {
  readonly mesh: InstancedMesh;
  /**
   * Syncs every tree with the store. Returns the olives that disappeared since the last call (empty when nothing
   * changed). Cheap enough to call every frame for the trees of the base.
   */
  readonly update: () => PoppedOlive[];
  /** A random visible olive of a tree (world space), or `null` when it shows none. `u` is uniform in [0, 1). */
  readonly visibleOlive: (treeId: number, u: number) => Vec3 | null;
  /** How many olives a tree shows right now. */
  readonly shownCount: (treeId: number) => number;
  readonly dispose: () => void;
}

/** One placed olive. */
interface Slot {
  readonly position: Vector3;
  readonly normal: Vector3;
  readonly matrix: Matrix4;
  readonly color: Color;
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** Creates the representative olives for `trees`, showing each tree's current count. */
export function createOliveVisuals(options: OliveVisualsOptions): OliveVisuals {
  const geometry = buildOliveGeometry();
  const mesh = new InstancedMesh(geometry, options.material, Math.max(1, options.trees.length * OLIVES_PER_TREE));
  mesh.name = 'olives';
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  const slotsByTree = new Map<number, { readonly block: number; readonly slots: Slot[] }>();
  const shown = new Map<number, number>();
  const treeMatrix = new Matrix4();
  const treeRotation = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const oliveRotation = new Quaternion();
  const euler = new Euler();
  const one = new Vector3(1, 1, 1);

  options.trees.forEach((tree, block) => {
    treeRotation.setFromAxisAngle(up, tree.angle);
    treeMatrix.compose(
      new Vector3(tree.x, tree.y, tree.z),
      treeRotation,
      new Vector3(tree.scale, tree.scale, tree.scale),
    );
    const rng = mulberry32(tree.seed ^ 0x51f7);
    const mix = oliveMix(tree.seed);
    const shared = cachedCanopyOliveSlots(tree.geometry, OLIVES_PER_TREE, SLOT_SEED);
    const slots = shuffled(shared, rng).map((s): Slot => {
      const position = new Vector3(s.x, s.y, s.z).applyMatrix4(treeMatrix);
      const normal = new Vector3(s.nx, s.ny, s.nz).applyQuaternion(treeRotation).normalize();
      // Olives hang: the long axis (local Z) points roughly down, with a seeded tilt.
      euler.set(Math.PI / 2 + (rng() - 0.5) * 0.8, rng() * Math.PI * 2, (rng() - 0.5) * 0.8);
      oliveRotation.setFromEuler(euler);
      const matrix = new Matrix4().compose(position, oliveRotation, one);
      const color = new Color(OLIVE_COLORS[pickOliveVariant(mix, rng())]);
      return { position, normal, matrix, color };
    });
    slotsByTree.set(tree.id, { block, slots });
    slots.forEach((slot, i) => mesh.setColorAt(block * OLIVES_PER_TREE + i, slot.color));
    for (let i = 0; i < OLIVES_PER_TREE; i++) mesh.setMatrixAt(block * OLIVES_PER_TREE + i, HIDDEN);
    shown.set(tree.id, 0);
  });

  /** Shows the first `count` olives of a tree; returns the ones that were hidden. */
  const apply = (treeId: number, count: number): PoppedOlive[] => {
    const entry = slotsByTree.get(treeId);
    const before = shown.get(treeId) ?? 0;
    if (!entry) return [];
    const target = Math.min(count, entry.slots.length);
    if (target === before) return [];
    const popped: PoppedOlive[] = [];
    for (let i = Math.min(before, target); i < Math.max(before, target); i++) {
      const slot = entry.slots[i];
      if (!slot) continue;
      const index = entry.block * OLIVES_PER_TREE + i;
      if (i < target) {
        mesh.setMatrixAt(index, slot.matrix);
      } else {
        mesh.setMatrixAt(index, HIDDEN);
        popped.push({ treeId, position: slot.position, normal: slot.normal, color: slot.color });
      }
    }
    shown.set(treeId, target);
    mesh.instanceMatrix.needsUpdate = true;
    return popped;
  };

  const update = (): PoppedOlive[] => {
    const popped: PoppedOlive[] = [];
    for (const tree of options.trees) {
      const count = visibleOliveCount(options.remaining(tree.id), options.initialOlives(tree.id));
      popped.push(...apply(tree.id, count));
    }
    return popped;
  };

  update(); // the first sync shows the starting olives; nothing pops
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();

  return {
    mesh,
    update,
    visibleOlive: (treeId, u) => {
      const entry = slotsByTree.get(treeId);
      const count = shown.get(treeId) ?? 0;
      if (!entry || count === 0) return null;
      const slot = entry.slots[Math.min(count - 1, Math.floor(u * count))];
      return slot ? slot.position : null;
    },
    shownCount: (treeId) => shown.get(treeId) ?? 0,
    dispose: () => {
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
    },
  };
}
