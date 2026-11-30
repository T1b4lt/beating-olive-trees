/**
 * Worker representatives (docs/UPGRADES.md § 5: "A few low-poly representatives are rendered at the trees they are
 * working on"). Workers harvest outward from the base along the worker frontier (`state.workerFrontier`, the lowest
 * tree id that may still have olives). Tree ids are in radial order, so the next few thousand ids after the frontier
 * are a thin ring around the base: the crews stand at the trees of that ring nearest to the player, so the player
 * sees them whenever they are close, and they move on as the frontier sweeps outward.
 *
 * One merged mesh per hired worker type (A1 a labourer on a ladder, A2 a crew of four with poles and a net, A3 a
 * tractor with a trunk shaker and a trailer, A4 a convoy with a straddle harvester): at most four draw calls. The
 * worked trees near the player shake, below the player's own targets. Site selection is pure ({@link workerSites}, {@link hiredCrews}).
 */
import { Group, Mesh, type BufferGeometry, type Material } from 'three';
import { buildCrew, CREW_KINDS, type CrewKind } from '../assets/characters.ts';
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
};

/** The hired crews to draw, the most advanced first: one per worker type with units, A1–A4 only. Pure. */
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

/** Creates the worker crews. Add `group` to the scene. */
export function createWorkerCrews(options: WorkersOptions): WorkerCrews {
  const { seed, material, positions, hasOlives, heightAt, shake } = options;
  const group = new Group();
  group.name = 'worker-crews';
  const geometries = new Map<CrewKind, BufferGeometry>();
  const meshes = new Map<CrewKind, Mesh>();
  const meshFor = (kind: CrewKind): Mesh => {
    let mesh = meshes.get(kind);
    if (!mesh) {
      const geometry = buildCrew(kind, seed + CREW_KINDS.indexOf(kind) * 31);
      geometries.set(kind, geometry);
      mesh = new Mesh(geometry, material);
      mesh.name = `crew-${kind}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      meshes.set(kind, mesh);
    }
    return mesh;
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
        const mesh = meshFor(kind);
        const x = positions[id * 2] ?? 0;
        const z = positions[id * 2 + 1] ?? 0;
        // A steady, per-tree orientation, and a little working bob.
        const yaw = hashToUnit(hash2(id, 17, seed)) * Math.PI * 2;
        mesh.position.set(x, heightAt(x, z) + Math.abs(Math.sin(timeS * 3 + i)) * 0.03, z);
        mesh.rotation.set(0, yaw, 0);
        group.add(mesh);
        if (Math.hypot(x - frame.playerX, z - frame.playerZ) <= CREW_SHAKE_RADIUS_M) {
          shake(id, x, z, CREW_SHAKE[kind], 0.2, SHAKE_PRIORITY.crew);
        }
      });
    },
    sites: () => sites,
    dispose: () => {
      group.removeFromParent();
      group.clear();
      for (const geometry of geometries.values()) geometry.dispose();
    },
  };
}
