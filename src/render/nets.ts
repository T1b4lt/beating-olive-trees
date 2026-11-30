/**
 * Nets under the worked tree (docs/UPGRADES.md § 2): once the player owns nets, a sheet is spread under the tree
 * they beat, following the ground, and stays there until they work another tree. With the mechanical net rollers
 * (N3) two small machines sit at the sheet's edge and wind it in and out as it moves from tree to tree.
 *
 * Nets show only with tools that use them (the vara onward) and not with the umbrella shaker and the straddle
 * harvester, which catch the olives themselves. One mesh for the sheet and one instanced mesh for the rollers; the
 * sheet's vertices are rewritten only when it moves. The rules are pure functions ({@link netSpread},
 * {@link netRadius}, {@link netsShown}, {@link rollerPlacement}).
 */
import {
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
} from 'three';
import { buildNetRoller, buildNetSheet } from '../assets/nets.ts';
import type { ToolModel } from '../assets/tools.ts';
import type { Targeting } from '../config/tools.ts';

/** Seconds for a sheet to spread out under a new tree. */
export const NET_SPREAD_S = 0.6;

/** How far the sheet reaches beyond the canopy, as a factor of its radius. */
const NET_REACH = 1.15;

/** Height of the sheet above the ground, so it never flickers into it. */
const NET_LIFT_M = 0.04;

/** Roller machines with the N3 nets. */
const ROLLERS = 2;

/** How far a sheet is spread, 0 … 1, `ageS` seconds after it started moving to a tree (eased). */
export function netSpread(ageS: number): number {
  const t = Math.min(Math.max(ageS / NET_SPREAD_S, 0), 1);
  return 1 - (1 - t) ** 3;
}

/** The sheet's radius for a tree's canopy radius. */
export function netRadius(canopyRadius: number): number {
  return Math.max(1.5, canopyRadius * NET_REACH);
}

/** Whether nets show: some owned, and a single-tree or cone tool that uses them without catching the olives itself. */
export function netsShown(
  tier: number,
  tool: ToolModel,
  usesNets: boolean,
  targeting: Targeting['mode'] = 'single',
): boolean {
  return (
    tier > 0 &&
    usesNets &&
    tool !== 'umbrella-shaker' &&
    tool !== 'straddle' &&
    targeting !== 'area' &&
    targeting !== 'zone'
  );
}

/**
 * Where roller `i` of `count` stands around a sheet of `radius` at spread `spread`: on the edge (pulled in while the
 * sheet spreads), facing out, with a slow drift around the tree so the machines look busy. Angles in radians.
 */
export function rollerPlacement(
  i: number,
  count: number,
  radius: number,
  spread: number,
  timeS: number,
): { readonly angle: number; readonly distance: number } {
  const angle = (i / count) * Math.PI * 2 + 0.4 + Math.sin(timeS * 0.3) * 0.15;
  return { angle, distance: radius * (0.35 + 0.65 * spread) + 0.3 };
}

/** The tree the nets go under. */
export interface NetTree {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly canopyRadius: number;
}

/** What the nets need each frame. */
export interface NetFrame {
  readonly dtS: number;
  /** Nets owned (0 … 3). */
  readonly tier: number;
  /** Whether nets show with the equipped tool (see {@link netsShown}). */
  readonly shown: boolean;
  /** The tree being worked right now, or `null` (the sheet stays under the last one). */
  readonly worked: NetTree | null;
}

/** The nets layer. */
export interface Nets {
  readonly group: Group;
  readonly update: (frame: NetFrame) => void;
  /** The tree the sheet lies under, or `null`. */
  readonly treeId: () => number | null;
  readonly dispose: () => void;
}

/** Creates the nets. `heightAt` is the ground height. Add `group` to the scene. */
export function createNets(seed: number, heightAt: (x: number, z: number) => number): Nets {
  const group = new Group();
  group.name = 'nets';
  const material = new MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.95,
    transparent: true,
    opacity: 0.88,
    side: DoubleSide,
    depthWrite: false,
  });
  const sheets = new Map<number, BufferGeometry>();
  const sheetFor = (tier: number): BufferGeometry => {
    const key = Math.min(tier, 3);
    let geometry = sheets.get(key);
    if (!geometry) {
      geometry = buildNetSheet(key, seed + key);
      sheets.set(key, geometry);
    }
    return geometry;
  };
  // The unit sheet's positions; the drawn sheet is a copy laid on the ground.
  let tier = 0;
  let unit = sheetFor(1);
  const sheet = new Mesh(unit.clone(), material);
  sheet.name = 'net-sheet';
  sheet.frustumCulled = false;
  sheet.receiveShadow = true;
  sheet.visible = false;
  sheet.renderOrder = 1;
  const rollerGeometry = buildNetRoller(seed + 9);
  const rollerMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.8 });
  const rollers = new InstancedMesh(rollerGeometry, rollerMaterial, ROLLERS);
  rollers.name = 'net-rollers';
  rollers.castShadow = true;
  rollers.frustumCulled = false;
  rollers.visible = false;
  group.add(sheet, rollers);

  let tree: NetTree | null = null;
  let ageS = 0;
  let timeS = 0;
  let laidSpread = -1;
  const matrix = new Matrix4();
  const rotation = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const position = new Vector3();
  const scale = new Vector3(1, 1, 1);

  /** Writes the sheet's vertices: the unit sheet scaled to the tree, each vertex on the ground. */
  const lay = (spread: number): void => {
    if (!tree) return;
    const radius = netRadius(tree.canopyRadius) * Math.max(spread, 0.05);
    const from = unit.getAttribute('position');
    const to = sheet.geometry.getAttribute('position');
    for (let i = 0; i < from.count; i++) {
      const x = tree.x + from.getX(i) * radius;
      const z = tree.z + from.getZ(i) * radius;
      to.setXYZ(i, x, heightAt(x, z) + NET_LIFT_M, z);
    }
    to.needsUpdate = true;
    sheet.geometry.computeVertexNormals();
    sheet.geometry.computeBoundingSphere();
    laidSpread = spread;
  };

  return {
    group,
    update: (frame) => {
      timeS += frame.dtS;
      if (frame.tier !== tier && frame.tier > 0) {
        tier = frame.tier;
        unit = sheetFor(tier);
        sheet.geometry.dispose();
        sheet.geometry = unit.clone();
        laidSpread = -1;
      }
      if (frame.worked && frame.worked.id !== tree?.id) {
        tree = frame.worked;
        ageS = 0;
        laidSpread = -1;
      }
      const visible = frame.shown && tree !== null && tier > 0;
      sheet.visible = visible;
      rollers.visible = visible && tier >= 3;
      if (!visible || !tree) return;
      ageS += frame.dtS;
      const spread = netSpread(ageS);
      if (spread !== laidSpread) lay(spread);
      if (!rollers.visible) return;
      const radius = netRadius(tree.canopyRadius);
      for (let i = 0; i < ROLLERS; i++) {
        const p = rollerPlacement(i, ROLLERS, radius, spread, timeS);
        const x = tree.x + Math.cos(p.angle) * p.distance;
        const z = tree.z + Math.sin(p.angle) * p.distance;
        // Local +Z faces away from the trunk.
        rotation.setFromAxisAngle(up, Math.atan2(Math.cos(p.angle), Math.sin(p.angle)));
        matrix.compose(position.set(x, heightAt(x, z), z), rotation, scale);
        rollers.setMatrixAt(i, matrix);
      }
      rollers.instanceMatrix.needsUpdate = true;
    },
    treeId: () => (tree ? tree.id : null),
    dispose: () => {
      group.removeFromParent();
      sheet.geometry.dispose();
      for (const geometry of sheets.values()) geometry.dispose();
      rollerGeometry.dispose();
      rollers.dispose();
      material.dispose();
      rollerMaterial.dispose();
    },
  };
}
