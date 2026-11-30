/**
 * Worker representatives (docs/UPGRADES.md § 5: "A few low-poly representatives are rendered at the trees they are
 * working on"). Workers harvest outward from the base along the worker frontier (`state.workerFrontier`, the lowest
 * tree id that may still have olives). Tree ids are in radial order, so the next few thousand ids after the frontier
 * are a thin ring around the base: the crews stand at the trees of that ring nearest to the player, so the player
 * sees them whenever they are close, and they move on as the frontier sweeps outward.
 *
 * One merged mesh per hired worker type (A1 a labourer on a ladder, A2 a crew of four with poles and a net, A3 a
 * tractor with a trunk shaker and a trailer, A4 a convoy with a straddle harvester, A5 a six-legged harvest robot, A6
 * a drone hive tower with its drones circling the crown), and A7's nanite bloom as a drifting silver point cloud over
 * the canopy: at most eight draw calls. The worked trees near the player shake, below the player's own targets.
 * Site selection and the drone orbits are pure ({@link workerSites}, {@link hiredCrews}, {@link hiveDronePosition}).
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

/** How many ids past the frontier are searched for sites. */
export const SITE_WINDOW = 4096;

/** How often the sites are picked again, in seconds (sooner when a site's tree is emptied). */
const SITE_REFRESH_S = 1;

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

/** What {@link workerSites} reads. */
export interface SiteQuery {
  /** First id that may still have olives. */
  readonly frontier: number;
  /** One past the last id the workers may harvest (the end of the owned zones). */
  readonly end: number;
  /** Interleaved tree positions (`x = positions[2·id]`). */
  readonly positions: ArrayLike<number>;
  readonly hasOlives: (id: number) => boolean;
  /** The player, to pick the sites nearest to them. */
  readonly x: number;
  readonly z: number;
  readonly count: number;
  /** How many ids past the frontier to search (default {@link SITE_WINDOW}). */
  readonly window?: number;
  /** Least distance between two sites, so crews do not stand in each other (metres). */
  readonly spacingM?: number;
}

/**
 * The sites for the crews: up to `count` trees with olives among the `window` ids after the frontier, nearest to
 * the player first, at least `spacingM` apart. Pure.
 */
export function workerSites(query: SiteQuery): number[] {
  const { frontier, positions, hasOlives, x, z, count } = query;
  const end = Math.min(query.end, frontier + (query.window ?? SITE_WINDOW));
  const spacing2 = (query.spacingM ?? 12) ** 2;
  const candidates: { id: number; d2: number }[] = [];
  for (let id = Math.max(frontier, 0); id < end; id++) {
    if (!hasOlives(id)) continue;
    const dx = (positions[id * 2] ?? 0) - x;
    const dz = (positions[id * 2 + 1] ?? 0) - z;
    candidates.push({ id, d2: dx * dx + dz * dz });
  }
  candidates.sort((a, b) => a.d2 - b.d2 || a.id - b.id);
  const sites: number[] = [];
  for (const c of candidates) {
    if (sites.length >= count) break;
    const cx = positions[c.id * 2] ?? 0;
    const cz = positions[c.id * 2 + 1] ?? 0;
    const crowded = sites.some(
      (s) => ((positions[s * 2] ?? 0) - cx) ** 2 + ((positions[s * 2 + 1] ?? 0) - cz) ** 2 < spacing2,
    );
    if (!crowded) sites.push(c.id);
  }
  return sites;
}

/** What the workers layer needs each frame. */
export interface WorkersFrame {
  readonly dtS: number;
  /** Units owned per worker type. */
  readonly workers: readonly number[];
  readonly frontier: number;
  /** One past the last id of the owned zones. */
  readonly end: number;
  readonly playerX: number;
  readonly playerZ: number;
}

/** What the workers layer reads from the world. */
export interface WorkersOptions {
  readonly seed: number;
  /** The shared vertex-coloured material (owned by the caller). */
  readonly material: Material;
  readonly positions: ArrayLike<number>;
  readonly hasOlives: (id: number) => boolean;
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
  readonly dispose: () => void;
}

/** How a crew is drawn: the object to place at its tree, and an optional animation (seconds since start). */
interface CrewVisual {
  readonly object: Object3D;
  readonly animate?: (timeS: number) => void;
}

/** Creates the worker crews. Add `group` to the scene. */
export function createWorkerCrews(options: WorkersOptions): WorkerCrews {
  const { seed, material, positions, hasOlives, heightAt, shake } = options;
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

  let sites: number[] = [];
  let crews: CrewKind[] = [];
  let refreshS = SITE_REFRESH_S;
  let timeS = 0;

  return {
    group,
    update: (frame) => {
      timeS += frame.dtS;
      refreshS += frame.dtS;
      const wanted = hiredCrews(frame.workers);
      const siteEmptied = sites.some((id) => !hasOlives(id));
      if (refreshS >= SITE_REFRESH_S || siteEmptied || wanted.length !== crews.length) {
        refreshS = 0;
        crews = wanted;
        sites =
          crews.length === 0 || frame.frontier >= frame.end
            ? []
            : workerSites({
                frontier: frame.frontier,
                end: frame.end,
                positions,
                hasOlives,
                x: frame.playerX,
                z: frame.playerZ,
                count: crews.length,
              });
      }
      group.clear();
      sites.forEach((id, i) => {
        const kind = crews[i];
        if (!kind) return;
        const visual = visualFor(kind);
        const x = positions[id * 2] ?? 0;
        const z = positions[id * 2 + 1] ?? 0;
        // A steady, per-tree orientation, and a little working bob.
        const yaw = hashToUnit(hash2(id, 17, seed)) * Math.PI * 2;
        visual.object.position.set(x, heightAt(x, z) + Math.abs(Math.sin(timeS * 3 + i)) * 0.03, z);
        visual.object.rotation.set(0, yaw, 0);
        visual.animate?.(timeS + i);
        group.add(visual.object);
        if (Math.hypot(x - frame.playerX, z - frame.playerZ) <= CREW_SHAKE_RADIUS_M) {
          shake(id, x, z, CREW_SHAKE[kind], 0.2, SHAKE_PRIORITY.crew);
        }
      });
    },
    sites: () => sites,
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
