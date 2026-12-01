/**
 * Representative olives on the trees near the player (docs/GAME_DESIGN.md § 7.1): up to
 * {@link OLIVES_PER_TREE} per tree with a count proportional to the olives the tree has left. When the count drops,
 * the olives that disappear are reported so the effects layer can play a pop.
 *
 * The olives live on a pool of {@link OLIVE_TREES} trees, the nearest to the player (`setTrees`, nearest first).
 * The nearest {@link FINE_OLIVE_TREES} use the detailed olive (80 triangles), the others an 8-triangle octahedron (a
 * pixel or two on screen at that distance), so the olive layer stays within the triangle budget. Each pooled tree owns a fixed block of instances; hidden olives get
 * a zero scale, so updating a tree only rewrites its own block. Trees entering or leaving the pool never pop.
 *
 * Phase 6 gives the last zones their look ({@link oliveLook}): Zone 5's trees are impossibly loaded with big, dark
 * olives, and Zone 6's Elder olives are pale gold and glow (the olive material lights bright olives from within,
 * {@link createOliveMaterial}).
 */
import {
  Color,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { buildOliveGeometry, OLIVE_COLORS, oliveMix, pickOliveVariant } from '../assets/olive.ts';
import { PALETTE, SUPPORT_COLORS } from '../assets/palette.ts';
import { cachedCanopyOliveSlots } from '../assets/olive-slots.ts';
import { mulberry32, shuffled } from '../core/rng.ts';
import type { Vec3 } from '../world/spatial.ts';

/**
 * Seed of the olive slots of a geometry. It is the same for every tree, so trees that share a geometry share its
 * slots (computed once, see `cachedCanopyOliveSlots`); each tree then shuffles them with its own seed.
 */
export const OLIVE_SLOT_SEED = 0x0b1e;

/** Most representative olives shown on one tree (docs/ART_DIRECTION.md § 6). */
export const OLIVES_PER_TREE = 60;

/** Trees that carry representative olives (docs/ART_DIRECTION.md § 5). */
export const OLIVE_TREES = 200;

/** The nearest trees, whose olives use the detailed geometry. */
export const FINE_OLIVE_TREES = 30;

/**
 * How many representative olives a tree shows: proportional to the fraction left, rounded up so the last olive on
 * the tree stays visible until the tree is truly empty. Always in [0, `max`].
 */
export function visibleOliveCount(remaining: number, initial: number, max: number = OLIVES_PER_TREE): number {
  if (!(remaining > 0) || !(initial > 0) || max <= 0) return 0;
  return Math.min(max, Math.ceil((max * Math.min(remaining, initial)) / initial));
}

/** How a zone's olives look: the ripeness skew, the size, and a colour that replaces the mix (the Elder gold). */
export interface OliveLook {
  /** Shift of the ripeness mix towards ripe, dark olives, 0–1 (`oliveMix`). */
  readonly darkSkew: number;
  /** Size multiplier of the olives on the tree. */
  readonly scale: number;
  /** One colour for every olive (sRGB hex), or `null` for the seeded ripe / veraison / green mix. */
  readonly color: string | null;
}

/** The Sea of Olives and the Elder Grove (docs/GAME_DESIGN.md § 5.2). */
const SEA_ZONE = 5;
const ELDER_ZONE = 6;

/**
 * The olives' look in a zone: Zone 5 skews dark and shows them bigger (impossibly loaded), Zone 6 shows large,
 * pale-gold Elder olives that glow. Every other zone keeps the seeded mix at the normal size. Pure.
 */
export function oliveLook(zone: number): OliveLook {
  if (zone === SEA_ZONE) return { darkSkew: 0.6, scale: 1.35, color: null };
  if (zone >= ELDER_ZONE) return { darkSkew: 0, scale: 2.2, color: SUPPORT_COLORS.elderOlive };
  return { darkSkew: 0, scale: 1, color: null };
}

/** Brighter olives than this (relative luminance of the linear colour) glow: only the Elder gold is that bright. */
export const OLIVE_GLOW_LUMA = 0.35;

/**
 * The olive material: the shared flat, vertex-coloured look, plus a glow from within for bright olives (the Elder
 * gold, see {@link OLIVE_GLOW_LUMA}), tinted like the Elder glow of docs/ART_DIRECTION.md § 2. The ripe, veraison and
 * green olives are far darker, so they are untouched. The caller owns the material.
 */
export function createOliveMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.6, metalness: 0 });
  const glow = new Color(PALETTE.elderGlow);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.oliveGlow = { value: glow };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 oliveGlow;`)
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `#include <emissivemap_fragment>
#if defined( USE_COLOR )
  float oliveLuma = dot( vColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  totalEmissiveRadiance += oliveGlow * smoothstep( ${OLIVE_GLOW_LUMA.toFixed(2)}, ${(OLIVE_GLOW_LUMA + 0.15).toFixed(2)}, oliveLuma ) * 0.55;
#endif
`,
      );
  };
  material.customProgramCacheKey = () => 'olive-glow';
  return material;
}

/** A tree that carries representative olives. */
export interface OliveTree {
  /** Tree id in the `TreeStore`. */
  readonly id: number;
  /** The tree's zone (its olives' look, {@link oliveLook}). */
  readonly zone: number;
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
  /** Shared vertex-coloured material (instance colours tint the white olive geometry). Owned by the caller. */
  readonly material: Material;
  /** How a tree is drawn (position, geometry, seed), or `null` for an unknown id. */
  readonly treeOf: (treeId: number) => OliveTree | null;
  /** Olives the tree started with. */
  readonly initialOlives: (treeId: number) => number;
  /** Olives the tree has now. */
  readonly remaining: (treeId: number) => number;
  /** Trees in the pool (default {@link OLIVE_TREES}). */
  readonly capacity?: number;
  /** Nearest trees with detailed olives (default {@link FINE_OLIVE_TREES}). */
  readonly fineCount?: number;
}

/** The olive layer. */
export interface OliveVisuals {
  /** Both olive meshes (detailed and simple). */
  readonly group: Group;
  /**
   * Sets the trees that carry olives, nearest first. Trees beyond the capacity are ignored; trees that leave or
   * enter the pool (or move between the detailed and simple olives) neither pop nor flash.
   */
  readonly setTrees: (treeIds: ArrayLike<number>) => void;
  /**
   * Syncs every pooled tree with the store. Returns the olives that disappeared since the last call (empty when
   * nothing changed). Cheap enough to call every frame.
   */
  readonly update: () => PoppedOlive[];
  /** A random visible olive of a tree (world space), or `null` when it shows none. `u` is uniform in [0, 1). */
  readonly visibleOlive: (treeId: number, u: number) => Vec3 | null;
  /** How many olives a tree shows right now (0 outside the pool). */
  readonly shownCount: (treeId: number) => number;
  /** Instances currently visible, for the performance report. */
  readonly visibleInstances: () => number;
  readonly dispose: () => void;
}

/** One placed olive. */
interface Slot {
  readonly position: Vector3;
  readonly normal: Vector3;
  readonly matrix: Matrix4;
  readonly color: Color;
}

/** A pooled tree. */
interface PooledTree {
  readonly fine: boolean;
  readonly block: number;
  readonly slots: Slot[];
  shown: number;
}

const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** Creates the olive layer, with an empty pool. */
export function createOliveVisuals(options: OliveVisualsOptions): OliveVisuals {
  const capacity = options.capacity ?? OLIVE_TREES;
  const fineCount = Math.min(options.fineCount ?? FINE_OLIVE_TREES, capacity);
  const fineGeometry = buildOliveGeometry({ detail: 1 });
  const coarseGeometry = buildOliveGeometry({ detail: 'far' });
  const makeMesh = (geometry: BufferGeometry, trees: number, name: string): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, options.material, Math.max(1, trees * OLIVES_PER_TREE));
    mesh.name = name;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    // Olives move with the pool, so the mesh is never culled as a whole.
    mesh.frustumCulled = false;
    for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, HIDDEN);
    mesh.setColorAt(0, new Color());
    return mesh;
  };
  const fineMesh = makeMesh(fineGeometry, fineCount, 'olives-fine');
  const coarseMesh = makeMesh(coarseGeometry, capacity - fineCount, 'olives');
  const group = new Group();
  group.name = 'olives';
  group.add(fineMesh, coarseMesh);

  const pooled = new Map<number, PooledTree>();
  const freeFine = Array.from({ length: fineCount }, (_, i) => fineCount - 1 - i);
  const freeCoarse = Array.from({ length: capacity - fineCount }, (_, i) => capacity - fineCount - 1 - i);
  const treeMatrix = new Matrix4();
  const treeRotation = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const oliveRotation = new Quaternion();
  const euler = new Euler();

  const meshOf = (fine: boolean): InstancedMesh => (fine ? fineMesh : coarseMesh);

  /** The olive slots of a tree in world space, in its own shuffled order. */
  const slotsOf = (tree: OliveTree): Slot[] => {
    treeRotation.setFromAxisAngle(up, tree.angle);
    treeMatrix.compose(
      new Vector3(tree.x, tree.y, tree.z),
      treeRotation,
      new Vector3(tree.scale, tree.scale, tree.scale),
    );
    const rng = mulberry32(tree.seed ^ 0x51f7);
    const look = oliveLook(tree.zone);
    const mix = oliveMix(tree.seed, look.darkSkew);
    const size = new Vector3(look.scale, look.scale, look.scale);
    const fixed = look.color === null ? null : new Color(look.color);
    const shared = cachedCanopyOliveSlots(tree.geometry, OLIVES_PER_TREE, OLIVE_SLOT_SEED);
    return shuffled(shared, rng).map((s): Slot => {
      const position = new Vector3(s.x, s.y, s.z).applyMatrix4(treeMatrix);
      const normal = new Vector3(s.nx, s.ny, s.nz).applyQuaternion(treeRotation).normalize();
      // Olives hang: the long axis (local Z) points roughly down, with a seeded tilt.
      euler.set(Math.PI / 2 + (rng() - 0.5) * 0.8, rng() * Math.PI * 2, (rng() - 0.5) * 0.8);
      oliveRotation.setFromEuler(euler);
      const matrix = new Matrix4().compose(position, oliveRotation, size);
      const variant = OLIVE_COLORS[pickOliveVariant(mix, rng())];
      const color = fixed ? fixed.clone() : new Color(variant);
      return { position, normal, matrix, color };
    });
  };

  /** Shows the first `count` olives of a pooled tree; returns the ones that were hidden (when `pop`). */
  const apply = (treeId: number, entry: PooledTree, count: number, pop: boolean): PoppedOlive[] => {
    const target = Math.min(count, entry.slots.length);
    const before = entry.shown;
    if (target === before) return [];
    const mesh = meshOf(entry.fine);
    const popped: PoppedOlive[] = [];
    for (let i = Math.min(before, target); i < Math.max(before, target); i++) {
      const slot = entry.slots[i];
      if (!slot) continue;
      const index = entry.block * OLIVES_PER_TREE + i;
      if (i < target) {
        mesh.setMatrixAt(index, slot.matrix);
      } else {
        mesh.setMatrixAt(index, HIDDEN);
        if (pop) popped.push({ treeId, position: slot.position, normal: slot.normal, color: slot.color });
      }
    }
    entry.shown = target;
    mesh.instanceMatrix.needsUpdate = true;
    return popped;
  };

  const release = (treeId: number, entry: PooledTree): void => {
    apply(treeId, entry, 0, false);
    pooled.delete(treeId);
    (entry.fine ? freeFine : freeCoarse).push(entry.block);
  };

  const countFor = (treeId: number): number =>
    visibleOliveCount(options.remaining(treeId), options.initialOlives(treeId));

  const setTrees = (treeIds: ArrayLike<number>): void => {
    const wanted = new Map<number, boolean>();
    for (let i = 0; i < treeIds.length; i++) {
      const id = treeIds[i] ?? -1;
      if (wanted.size >= capacity) break;
      if (!wanted.has(id)) wanted.set(id, wanted.size < fineCount);
    }
    for (const [id, entry] of pooled) if (wanted.get(id) !== entry.fine) release(id, entry);
    for (const [id, fine] of wanted) {
      if (pooled.has(id)) continue;
      const block = (fine ? freeFine : freeCoarse).pop();
      const tree = block === undefined ? null : options.treeOf(id);
      if (block === undefined) continue;
      if (!tree) {
        (fine ? freeFine : freeCoarse).push(block);
        continue;
      }
      const entry: PooledTree = { fine, block, slots: slotsOf(tree), shown: 0 };
      const mesh = meshOf(fine);
      entry.slots.forEach((slot, i) => mesh.setColorAt(block * OLIVES_PER_TREE + i, slot.color));
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      pooled.set(id, entry);
      apply(id, entry, countFor(id), false);
    }
  };

  const update = (): PoppedOlive[] => {
    const popped: PoppedOlive[] = [];
    for (const [id, entry] of pooled) popped.push(...apply(id, entry, countFor(id), true));
    return popped;
  };

  return {
    group,
    setTrees,
    update,
    visibleOlive: (treeId, u) => {
      const entry = pooled.get(treeId);
      if (!entry || entry.shown === 0) return null;
      const slot = entry.slots[Math.min(entry.shown - 1, Math.floor(u * entry.shown))];
      return slot ? slot.position : null;
    },
    shownCount: (treeId) => pooled.get(treeId)?.shown ?? 0,
    visibleInstances: () => [...pooled.values()].reduce((sum, e) => sum + e.shown, 0),
    dispose: () => {
      group.removeFromParent();
      fineMesh.dispose();
      coarseMesh.dispose();
      fineGeometry.dispose();
      coarseGeometry.dispose();
    },
  };
}
