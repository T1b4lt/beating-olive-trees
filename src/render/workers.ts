/**
 * Worker representatives (docs/UPGRADES.md § 5: "A few low-poly representatives are rendered at the trees they are
 * working on"). Each unit of a hired worker type, up to the type's `maxCrews`, is a crew working a tree of its own
 * (`state.workerSites`, chosen by `sim/workers.ts` without regard to the player): the crew is drawn at that tree, and
 * when the simulation moves it on it walks or drives there ({@link CREW_SPEED}), or appears there when the tree is far
 * ({@link CREW_SNAP_M}). A newly hired crew sets out from the farmhouse ({@link CREW_SET_OUT_M}).
 *
 * One instanced mesh per worker kind (A1 a labourer on a ladder, A2 a crew of four with poles and a net, A3 a tractor
 * with a trunk shaker and a trailer, A4 a convoy with a straddle harvester, A5 a six-legged harvest robot, A6 a drone
 * hive tower with its drones circling the crown), and A7's nanite bloom as drifting silver point clouds over the
 * canopy: about one draw call per kind, only for the crews within {@link CREW_DRAW_RADIUS_M} of the player. The worked
 * trees near the player shake, below the player's own targets. The travel step and the drone orbits are pure
 * ({@link crewStep}, {@link hiveDronePosition}).
 */
import {
  AdditiveBlending,
  Group,
  InstancedMesh,
  Matrix4,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { buildCrew, buildDrone, buildNaniteMist, CREW_KINDS, isMistCrew, type CrewKind } from '../assets/characters.ts';
import { SUPPORT_COLORS } from '../assets/palette.ts';
import { WORKERS } from '../config/workers.ts';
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

/** Crews further than this from the player are not drawn (they keep working, and the minimap shows them). */
export const CREW_DRAW_RADIUS_M = 300;

/** A new crew sets out from the farmhouse when its first tree is at most this far away (metres); else it appears. */
export const CREW_SET_OUT_M = 200;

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
  /** The tree each crew works on, by worker type and crew (`state.workerSites`; `-1`: none yet). */
  readonly sites: readonly (readonly number[])[];
  /** The player: crews are drawn within {@link CREW_DRAW_RADIUS_M} and shake their trees within 60 m. */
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
  /**
   * Whether a tree still has olives: a crew only shakes a tree that has some (once the grove is harvested the
   * simulation stops and the crews stand still at their last, empty trees).
   */
  readonly hasOlives: (id: number) => boolean;
  /** Shakes a tree (render/tree-shake.ts) with the given priority. */
  readonly shake: (id: number, x: number, z: number, amplitude: number, durationS: number, priority: number) => void;
  /** Where new crews set out from (the farmhouse courtyard). Without it they appear at their first tree. */
  readonly home?: CrewPoint;
}

/** The workers layer. */
export interface WorkerCrews {
  readonly group: Group;
  readonly update: (frame: WorkersFrame) => void;
  /** The tree of every crew, drawn or not, by worker type then crew. */
  readonly sites: () => readonly number[];
  /** Where every crew is now (it may be on its way to its tree), in the order of {@link WorkerCrews.sites}. */
  readonly positions: () => readonly CrewPoint[];
  /** How many crews were drawn in the last frame (the ones near the player). */
  readonly drawn: () => number;
  readonly dispose: () => void;
}

/** Where a crew is and which way it faces; `travelling` while a new crew walks out from the farmhouse. */
interface Placed {
  x: number;
  z: number;
  yaw: number;
  setOut: boolean;
}

/** The meshes of one crew kind: instanced, one instance per drawn crew. */
interface KindVisual {
  /** Starts a frame: no crew drawn yet. */
  readonly begin: () => void;
  /** Draws one crew at `matrix` (position and yaw), animated at `timeS`. */
  readonly add: (matrix: Matrix4, x: number, y: number, z: number, yaw: number, timeS: number) => void;
  /** Ends the frame: adds the used objects to the group. */
  readonly end: (group: Group, timeS: number) => void;
}

/**
 * Creates the worker crews. Add `group` to the scene. Every crew of every hired type is drawn on its own (up to the
 * type's `maxCrews`): one instanced mesh per kind, so still about one draw call per kind, and only the crews within
 * {@link CREW_DRAW_RADIUS_M} of the player.
 */
export function createWorkerCrews(options: WorkersOptions): WorkerCrews {
  const { seed, material, positions, heightAt, hasOlives, shake, home } = options;
  const group = new Group();
  group.name = 'worker-crews';
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const instanced: InstancedMesh[] = [];
  const visuals = new Map<CrewKind, KindVisual>();
  const capacity = (kind: CrewKind): number => WORKERS[CREW_KINDS.indexOf(kind)]?.maxCrews ?? 1;

  const instancedMesh = (geometry: BufferGeometry, count: number, name: string): InstancedMesh => {
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    // The crews are spread over the grove: the geometry's own bounds say nothing about where they are.
    mesh.frustumCulled = false;
    mesh.count = 0;
    instanced.push(mesh);
    return mesh;
  };

  /** A plain crew (people, machines, robots): one instance each. */
  const buildSolid = (kind: CrewKind): KindVisual => {
    const geometry = buildCrew(kind, seed + CREW_KINDS.indexOf(kind) * 31);
    geometries.push(geometry);
    const mesh = instancedMesh(geometry, capacity(kind), `crew-${kind}`);
    let n = 0;
    return {
      begin: () => {
        n = 0;
      },
      add: (matrix) => {
        mesh.setMatrixAt(n++, matrix);
      },
      end: (target) => {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
        if (n > 0) target.add(mesh);
      },
    };
  };

  /** The drone hive: the towers, plus each tower's drones circling its tree's crown. */
  const buildHive = (kind: CrewKind): KindVisual => {
    const tower = buildSolid(kind);
    const droneGeometry = buildDrone(seed + 77);
    geometries.push(droneGeometry);
    const drones = instancedMesh(droneGeometry, capacity(kind) * HIVE_DRONES, 'crew-hive-drones');
    drones.castShadow = false;
    const local = new Matrix4();
    const world = new Matrix4();
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const at = new Vector3();
    const one = new Vector3(1, 1, 1);
    let n = 0;
    return {
      begin: () => {
        tower.begin();
        n = 0;
      },
      add: (matrix, x, y, z, yaw, t) => {
        tower.add(matrix, x, y, z, yaw, t);
        for (let i = 0; i < HIVE_DRONES; i++) {
          const p = hiveDronePosition(i, t);
          turn.setFromAxisAngle(up, -t * (0.6 + (i % 5) * 0.12));
          local.compose(at.set(p.x, p.y, p.z), turn, one);
          drones.setMatrixAt(n++, world.multiplyMatrices(matrix, local));
        }
      },
      end: (target, t) => {
        tower.end(target, t);
        drones.count = n;
        drones.instanceMatrix.needsUpdate = true;
        if (n > 0) target.add(drones);
      },
    };
  };

  /** The nanite bloom: a soft silver mist that breathes and turns slowly over each crown (one cloud per crew). */
  const buildMist = (kind: CrewKind): KindVisual => {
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
    const clouds = Array.from({ length: capacity(kind) }, () => {
      const points = new Points(geometry, mistMaterial);
      points.name = 'crew-nanite';
      return points;
    });
    let n = 0;
    return {
      begin: () => {
        n = 0;
      },
      add: (_matrix, x, y, z, yaw, t) => {
        const points = clouds[n++];
        if (!points) return;
        points.position.set(x, y, z);
        points.rotation.set(0, yaw + t * 0.15, 0);
        points.scale.set(1 + Math.sin(t * 0.8) * 0.06, 1 + Math.sin(t * 1.3) * 0.1, 1 + Math.cos(t * 0.8) * 0.06);
      },
      end: (target, t) => {
        mistMaterial.opacity = 0.45 + 0.15 * Math.sin(t * 2.1);
        for (let i = 0; i < n; i++) {
          const points = clouds[i];
          if (points) target.add(points);
        }
      },
    };
  };

  const visualFor = (kind: CrewKind): KindVisual => {
    let visual = visuals.get(kind);
    if (!visual) {
      visual = isMistCrew(kind) ? buildMist(kind) : kind === 'hive' ? buildHive(kind) : buildSolid(kind);
      visuals.set(kind, visual);
    }
    return visual;
  };

  const placed = new Map<string, Placed>();
  const matrix = new Matrix4();
  const spin = new Quaternion();
  const up = new Vector3(0, 1, 0);
  const at = new Vector3();
  const one = new Vector3(1, 1, 1);
  let sites: number[] = [];
  let points: CrewPoint[] = [];
  let drawn = 0;
  let timeS = 0;

  return {
    group,
    update: (frame) => {
      timeS += frame.dtS;
      group.clear();
      sites = [];
      points = [];
      drawn = 0;
      for (const visual of visuals.values()) visual.begin();
      const seen = new Set<string>();
      CREW_KINDS.forEach((kind, type) => {
        if ((frame.workers[type] ?? 0) <= 0) return;
        (frame.sites[type] ?? []).forEach((tree, crew) => {
          if (tree < 0 || tree * 2 + 1 >= positions.length) return;
          const key = `${type}:${crew}`;
          seen.add(key);
          const target = { x: positions[tree * 2] ?? 0, z: positions[tree * 2 + 1] ?? 0 };
          let before = placed.get(key);
          if (!before && home && Math.hypot(target.x - home.x, target.z - home.z) <= CREW_SET_OUT_M) {
            // A new crew sets out from the farmhouse, so the player sees what they hired.
            before = { x: home.x, z: home.z, yaw: 0, setOut: true };
          }
          const move = crewStep(
            before ?? null,
            target,
            CREW_SPEED[kind],
            frame.dtS,
            before?.setOut ? Infinity : CREW_SNAP_M,
          );
          // At work: a steady, per-tree orientation. On the way: facing where it goes.
          const yaw = move.arrived
            ? hashToUnit(hash2(tree, 17, seed)) * Math.PI * 2
            : (move.heading ?? before?.yaw ?? 0);
          placed.set(key, { x: move.x, z: move.z, yaw, setOut: !move.arrived && (before?.setOut ?? false) });
          sites.push(tree);
          points.push({ x: move.x, z: move.z });
          const fromPlayer = Math.hypot(move.x - frame.playerX, move.z - frame.playerZ);
          if (fromPlayer > CREW_DRAW_RADIUS_M) return;
          // Each crew keeps its own rhythm, so a row of labourers does not move as one.
          const phase = timeS + type * 0.9 + crew * 1.7;
          const bob = move.arrived ? Math.abs(Math.sin(phase * 3)) * 0.03 : Math.abs(Math.sin(phase * 8)) * 0.05;
          const y = heightAt(move.x, move.z) + bob;
          matrix.compose(at.set(move.x, y, move.z), spin.setFromAxisAngle(up, yaw), one);
          visualFor(kind).add(matrix, move.x, y, move.z, yaw, phase);
          drawn++;
          if (move.arrived && fromPlayer <= CREW_SHAKE_RADIUS_M && hasOlives(tree)) {
            shake(tree, target.x, target.z, CREW_SHAKE[kind], 0.2, SHAKE_PRIORITY.crew);
          }
        });
      });
      for (const key of placed.keys()) if (!seen.has(key)) placed.delete(key);
      for (const visual of visuals.values()) visual.end(group, timeS);
    },
    sites: () => sites,
    positions: () => points,
    drawn: () => drawn,
    dispose: () => {
      group.removeFromParent();
      group.clear();
      for (const geometry of geometries) geometry.dispose();
      for (const m of materials) m.dispose();
      for (const mesh of instanced) mesh.dispose();
    },
  };
}
