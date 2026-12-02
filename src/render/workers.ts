/**
 * Worker representatives (docs/UPGRADES.md § 5: "A few low-poly representatives are rendered at the trees they are
 * working on"). Every hired worker type is one crew working a tree of its own (`state.workerSites`, chosen by
 * `sim/workers.ts` without regard to the player): the crew is drawn at that tree, and when the simulation moves it on
 * it walks or drives there ({@link CREW_SPEED}), or appears there when the tree is far ({@link CREW_SNAP_M}).
 *
 * One merged mesh per hired worker type (A1 a labourer on a ladder, A2 a crew of four with poles and a net, A3 a
 * tractor with a trunk shaker and a trailer, A4 a convoy with a straddle harvester, A5 a six-legged harvest robot, A6
 * a drone hive tower with its drones circling the crown), and A7's nanite bloom as a drifting silver point cloud over
 * the canopy: at most eight draw calls. The worked trees near the player shake, below the player's own targets.
 * The travel step and the drone orbits are pure ({@link crewStep}, {@link hiredCrews}, {@link hiveDronePosition}).
 */
import {
  AdditiveBlending,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { buildCrew, buildDrone, buildNaniteMist, CREW_KINDS, isMistCrew, type CrewKind } from '../assets/characters.ts';
import { SUPPORT_COLORS } from '../assets/palette.ts';
import { hash2, hashToUnit } from '../core/rng.ts';
import { SHAKE_PRIORITY } from './tree-shake.ts';

/** How fast each crew travels to its next tree, in metres per second. */
export const CREW_SPEED: Readonly<Record<CrewKind, number>> = {
  labourer: 4,
  crew: 4,
  mechanised: 9,
  convoy: 10,
  robot: 6,
  hive: 15,
  nanite: 25,
};

/** A crew further than this from its tree appears there instead of travelling (metres). */
export const CREW_SNAP_M = 80;

/** Closer than this to its tree, a crew is at work (metres). */
const ARRIVED_M = 0.05;

/**
 * Crews further than this from the player do not shake their tree: the sway is not visible from there, and the shake
 * slots are few. Crew shakes also have a lower priority than the player's own (`SHAKE_PRIORITY`).
 */
export const CREW_SHAKE_RADIUS_M = 60;

/** How hard each crew shakes its tree. */
const CREW_SHAKE: Readonly<Record<CrewKind, number>> = {
  labourer: 0.004,
  crew: 0.012,
  mechanised: 0.03,
  convoy: 0.025,
  robot: 0.015,
  hive: 0.01,
  nanite: 0.006,
};

/** Drones circling the crown of a drone hive's tree. */
export const HIVE_DRONES = 12;

/**
 * Where drone `i` of a hive is at `timeS`, relative to the tree's trunk base: circling the crown on a tilted orbit,
 * each at its own radius, height and speed, dipping into the canopy now and then. Pure.
 */
export function hiveDronePosition(i: number, timeS: number): { x: number; y: number; z: number } {
  const speed = 0.6 + (i % 5) * 0.12;
  const a = timeS * speed + (i / HIVE_DRONES) * Math.PI * 2;
  const radius = 3 + (i % 3) * 0.8 + Math.sin(timeS * 0.9 + i) * 0.6;
  const dip = Math.max(0, Math.sin(timeS * 0.7 + i * 1.7)) ** 6 * 1.5;
  return { x: Math.cos(a) * radius, y: 5.5 + (i % 4) * 0.5 + Math.sin(a * 2) * 0.4 - dip, z: Math.sin(a) * radius };
}

/** The hired crews to draw, the most advanced first: one per worker type with units. Pure. */
export function hiredCrews(workers: readonly number[]): CrewKind[] {
  const crews: CrewKind[] = [];
  for (let i = Math.min(workers.length, CREW_KINDS.length) - 1; i >= 0; i--) {
    const kind = CREW_KINDS[i];
    if (kind && (workers[i] ?? 0) > 0) crews.push(kind);
  }
  return crews;
}

/** Where a crew stands on the ground plane. */
export interface CrewPoint {
  readonly x: number;
  readonly z: number;
}

/** One step of a crew towards its tree. */
export interface CrewMove extends CrewPoint {
  /** Whether it has reached the tree (and works on it). */
  readonly arrived: boolean;
  /** Heading of travel (yaw about +Y, as `atan2(dx, dz)`), or `null` when it did not move. */
  readonly heading: number | null;
}

/**
 * Moves a crew from `from` towards `to` at `speed` for `dtS` seconds. It appears at the tree directly when there is
 * no `from` (a new crew) or when the tree is more than `snapM` away. Pure.
 */
export function crewStep(
  from: CrewPoint | null,
  to: CrewPoint,
  speed: number,
  dtS: number,
  snapM: number = CREW_SNAP_M,
): CrewMove {
  if (!from) return { x: to.x, z: to.z, arrived: true, heading: null };
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const distance = Math.hypot(dx, dz);
  if (distance > snapM || distance <= ARRIVED_M) return { x: to.x, z: to.z, arrived: true, heading: null };
  const stepM = Math.max(0, speed * dtS);
  if (stepM >= distance) return { x: to.x, z: to.z, arrived: true, heading: Math.atan2(dx, dz) };
  return {
    x: from.x + (dx / distance) * stepM,
    z: from.z + (dz / distance) * stepM,
    arrived: false,
    heading: Math.atan2(dx, dz),
  };
}

/** What the workers layer needs each frame. */
export interface WorkersFrame {
  readonly dtS: number;
  /** Units owned per worker type. */
  readonly workers: readonly number[];
  /** The tree each crew works on, by worker type (`state.workerSites`; `-1` or missing: none yet). */
  readonly sites: readonly number[];
  /** The player, only to shake the worked trees nearby. */
  readonly playerX: number;
  readonly playerZ: number;
}

/** What the workers layer reads from the world. */
export interface WorkersOptions {
  readonly seed: number;
  /** The shared vertex-coloured material (owned by the caller). */
  readonly material: Material;
  readonly positions: ArrayLike<number>;
  readonly heightAt: (x: number, z: number) => number;
  /** Shakes a tree (render/tree-shake.ts) with the given priority. */
  readonly shake: (id: number, x: number, z: number, amplitude: number, durationS: number, priority: number) => void;
}

/** The workers layer. */
export interface WorkerCrews {
  readonly group: Group;
  readonly update: (frame: WorkersFrame) => void;
  /** The tree each drawn crew works on, in draw order. */
  readonly sites: () => readonly number[];
  /** Where each drawn crew is now (it may be on its way to its tree), in draw order. */
  readonly positions: () => readonly CrewPoint[];
  readonly dispose: () => void;
}

/** How a crew is drawn: the object to place at its tree, and an optional animation (seconds since start). */
interface CrewVisual {
  readonly object: Object3D;
  readonly animate?: (timeS: number) => void;
}

/** Creates the worker crews. Add `group` to the scene. */
export function createWorkerCrews(options: WorkersOptions): WorkerCrews {
  const { seed, material, positions, heightAt, shake } = options;
  const group = new Group();
  group.name = 'worker-crews';
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const visuals = new Map<CrewKind, CrewVisual>();

  /** The nanite bloom: a soft silver mist that breathes and turns slowly over the crown. */
  const buildMist = (kind: CrewKind): CrewVisual => {
    const geometry = buildNaniteMist(seed + CREW_KINDS.indexOf(kind) * 31);
    const mistMaterial = new PointsMaterial({
      color: SUPPORT_COLORS.naniteSilver,
      size: 0.22,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    geometries.push(geometry);
    materials.push(mistMaterial);
    const points = new Points(geometry, mistMaterial);
    points.name = 'crew-nanite';
    return {
      object: points,
      animate: (t) => {
        points.rotation.y = t * 0.15;
        points.scale.set(1 + Math.sin(t * 0.8) * 0.06, 1 + Math.sin(t * 1.3) * 0.1, 1 + Math.cos(t * 0.8) * 0.06);
        mistMaterial.opacity = 0.45 + 0.15 * Math.sin(t * 2.1);
      },
    };
  };

  /** The drone hive: the tower, plus its drones circling the tree's crown. */
  const buildHive = (mesh: Mesh): CrewVisual => {
    const droneGeometry = buildDrone(seed + 77);
    geometries.push(droneGeometry);
    const drones = new InstancedMesh(droneGeometry, material, HIVE_DRONES);
    drones.name = 'crew-hive-drones';
    drones.frustumCulled = false;
    const holder = new Group();
    holder.add(mesh, drones);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const one = new Vector3(1, 1, 1);
    return {
      object: holder,
      animate: (t) => {
        for (let i = 0; i < HIVE_DRONES; i++) {
          const p = hiveDronePosition(i, t);
          turn.setFromAxisAngle(up, -t * (0.6 + (i % 5) * 0.12));
          drones.setMatrixAt(i, matrix.compose(at.set(p.x, p.y, p.z), turn, one));
        }
        drones.instanceMatrix.needsUpdate = true;
      },
    };
  };

  const visualFor = (kind: CrewKind): CrewVisual => {
    let visual = visuals.get(kind);
    if (!visual) {
      if (isMistCrew(kind)) {
        visual = buildMist(kind);
      } else {
        const geometry = buildCrew(kind, seed + CREW_KINDS.indexOf(kind) * 31);
        geometries.push(geometry);
        const mesh = new Mesh(geometry, material);
        mesh.name = `crew-${kind}`;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        visual = kind === 'hive' ? buildHive(mesh) : { object: mesh };
      }
      visuals.set(kind, visual);
    }
    return visual;
  };

  /** Where each crew kind stands and which way it faces (kept while it is hired). */
  const placed = new Map<CrewKind, { x: number; z: number; yaw: number }>();
  let sites: number[] = [];
  let points: CrewPoint[] = [];
  let timeS = 0;

  return {
    group,
    update: (frame) => {
      timeS += frame.dtS;
      group.clear();
      sites = [];
      points = [];
      const crews = hiredCrews(frame.workers);
      for (const kind of CREW_KINDS) if (!crews.includes(kind)) placed.delete(kind);
      crews.forEach((kind, i) => {
        const tree = frame.sites[CREW_KINDS.indexOf(kind)] ?? -1;
        if (tree < 0 || tree * 2 + 1 >= positions.length) return;
        const target = { x: positions[tree * 2] ?? 0, z: positions[tree * 2 + 1] ?? 0 };
        const before = placed.get(kind) ?? null;
        const move = crewStep(before, target, CREW_SPEED[kind], frame.dtS);
        // At work: a steady, per-tree orientation. On the way: facing where it goes.
        const yaw = move.arrived ? hashToUnit(hash2(tree, 17, seed)) * Math.PI * 2 : (move.heading ?? before?.yaw ?? 0);
        placed.set(kind, { x: move.x, z: move.z, yaw });
        sites.push(tree);
        points.push({ x: move.x, z: move.z });
        const visual = visualFor(kind);
        const bob = move.arrived ? Math.abs(Math.sin(timeS * 3 + i)) * 0.03 : Math.abs(Math.sin(timeS * 8 + i)) * 0.05;
        visual.object.position.set(move.x, heightAt(move.x, move.z) + bob, move.z);
        visual.object.rotation.set(0, yaw, 0);
        visual.animate?.(timeS + i);
        group.add(visual.object);
        if (move.arrived && Math.hypot(target.x - frame.playerX, target.z - frame.playerZ) <= CREW_SHAKE_RADIUS_M) {
          shake(tree, target.x, target.z, CREW_SHAKE[kind], 0.2, SHAKE_PRIORITY.crew);
        }
      });
    },
    sites: () => sites,
    positions: () => points,
    dispose: () => {
      group.removeFromParent();
      group.clear();
      for (const geometry of geometries) geometry.dispose();
      for (const m of materials) m.dispose();
      for (const visual of visuals.values()) {
        visual.object.traverse((o) => {
          if (o instanceof InstancedMesh) o.dispose();
        });
      }
    },
  };
}
