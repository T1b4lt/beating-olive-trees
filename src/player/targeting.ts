/**
 * Target selection per tool (docs/GAME_DESIGN.md § 7, docs/ARCHITECTURE.md § 6): turns the equipped tool's
 * targeting mode and reach into the list of tree ids a harvest step works on. Pure: the grove queries are injected,
 * so the rules are unit-tested without the real index.
 *
 * - `single`: the tree under the crosshair, within the tool's reach (the aim ray stops at buildings and terrain).
 * - `cone`: the `trees` nearest trees with olives, in owned zones, inside a forward cone on the ground plane within
 *   the tool's reach (the straddle harvester). When the cone holds none, the tree under the crosshair is returned
 *   instead, so the prompts can still say "Zone locked" or "This tree is bare".
 * - `area` and `zone` (Phase 6): every tree with olives within the tool's radius of a centre. "Self" tools (reach
 *   `null`: the tuning fork, the swarm baton, the chrono-vara) centre it on the player; the others (the gravity harp,
 *   the orbital uplink) on the **aim point**, where the look ray meets a tree or the ground within the reach, or the
 *   ground under the end of the ray when it meets neither ({@link aimPoint}). The trees are not filtered by zone here:
 *   the harvest skips the unowned ones and says "Zone locked" when no other is left. When the circle holds no tree
 *   with olives, the tree under the crosshair is returned instead, for the prompts.
 */
import type { Targeting } from '../config/tools.ts';
import type { TreeHit, Vec3 } from '../world/spatial.ts';

/** Half-angle of the straddle harvester's forward cone, in radians (a 120° wedge in front of the cab). */
export const CONE_HALF_ANGLE = Math.PI / 3;

/** Aim distance of the crosshair ray for "self" area tools (for the prompts; the area is centred on the player). */
export const SELF_REACH_FALLBACK_M = 6;

/**
 * Longest crosshair ray of the aimed area tools. The orbital uplink reaches 2 km, but the tree under the crosshair
 * only matters for the prompts and to snap the aim point onto a tree nearby; beyond it the ground decides.
 */
export const AREA_RAY_MAX_M = 150;

/** The grove queries target selection needs. */
export interface TargetQueries {
  /** The nearest tree hit by a ray within `maxDistance` (`dir` normalised). */
  readonly raycast: (origin: Vec3, dir: Vec3, maxDistance: number) => TreeHit | null;
  /** Trees with olives within `range` of `origin` on the ground plane and within `halfAngle` of `dir`. */
  readonly treesInCone: (origin: Vec3, dir: Vec3, halfAngle: number, range: number) => ArrayLike<number>;
  /** A tree's trunk position on the ground plane. */
  readonly positionOf: (id: number) => { readonly x: number; readonly z: number };
  /** Whether a tree may be harvested (its zone is owned). */
  readonly harvestable: (id: number) => boolean;
  /** Trees with olives within `radius` of (`x`, `z`) on the ground plane (area and zone tools). */
  readonly treesInRadius: (x: number, z: number, radius: number) => readonly number[];
  /** Ground height, to place the aim point of the aimed area tools. */
  readonly heightAt: (x: number, z: number) => number;
}

/** The circle an area or zone tool works on this frame. */
export interface AimArea {
  readonly x: number;
  readonly z: number;
  /** Ground height at the centre. */
  readonly y: number;
  readonly radius: number;
  /** Whether the centre is an aim point (the harp, the uplink) rather than the player. */
  readonly aimed: boolean;
}

/** What the tool aims at this frame. */
export interface AimTargets {
  /** The trees a harvest step works on (may be empty). */
  readonly treeIds: readonly number[];
  /** The tree under the crosshair, if any (for the prompts and the crosshair). */
  readonly aimed: number | null;
  /** The area of an area or zone tool, `null` for the others. */
  readonly area: AimArea | null;
}

/** No target. */
const NONE: AimTargets = { treeIds: [], aimed: null, area: null };

/**
 * The `count` ids nearest to (`x`, `z`) among `ids` that pass `accept`, nearest first (ties by id). Pure; does not
 * keep a reference to `ids`.
 */
export function nearestIds(
  ids: ArrayLike<number>,
  count: number,
  x: number,
  z: number,
  positionOf: (id: number) => { readonly x: number; readonly z: number },
  accept: (id: number) => boolean = () => true,
): number[] {
  if (count <= 0) return [];
  const best: { id: number; d2: number }[] = [];
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i] ?? 0;
    if (!accept(id)) continue;
    const p = positionOf(id);
    const d2 = (p.x - x) ** 2 + (p.z - z) ** 2;
    // Insertion into a short sorted list: `count` is tiny (3), so this beats sorting every candidate.
    let at = best.length;
    while (at > 0) {
      const prev = best[at - 1];
      if (!prev || prev.d2 < d2 || (prev.d2 === d2 && prev.id < id)) break;
      at--;
    }
    if (at >= count) continue;
    best.splice(at, 0, { id, d2 });
    if (best.length > count) best.pop();
  }
  return best.map((b) => b.id);
}

/** The aim distance of a tool's crosshair ray: its reach, or the fallback for "self" tools. */
export function aimReach(reachM: number | null): number {
  return reachM ?? SELF_REACH_FALLBACK_M;
}

/**
 * Distance along a ray to where it goes below the ground, or `null` within `maxDistance`. A coarse march whose step
 * grows with the distance (2 % of it, at least 0.5 m), refined by bisection: a 2 km ray takes about 300 height
 * samples, where a fixed small step would take thousands. Good to a few centimetres, plenty for an aim point.
 */
export function groundDistance(
  origin: Vec3,
  dir: Vec3,
  heightAt: (x: number, z: number) => number,
  maxDistance: number,
): number | null {
  const below = (t: number): boolean => origin.y + dir.y * t < heightAt(origin.x + dir.x * t, origin.z + dir.z * t);
  if (below(0)) return 0;
  let previous = 0;
  for (let t = Math.min(0.5, maxDistance); ; t = Math.min(t + Math.max(0.5, t * 0.02), maxDistance)) {
    if (below(t)) {
      let lo = previous;
      let hi = t;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (below(mid)) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    if (t >= maxDistance) return null;
    previous = t;
  }
}

/**
 * Where an aimed area tool lands (on the ground plane): on the trunk of `hit` (the tree under the crosshair) when
 * there is one, else where the ray meets the ground within `reach`, else the ground under the end of the ray, so a
 * look at the sky still aims `reach` metres ahead. Pure.
 */
export function aimPoint(
  eye: Vec3,
  dir: Vec3,
  reach: number,
  hit: TreeHit | null,
  queries: Pick<TargetQueries, 'positionOf' | 'heightAt'>,
): { x: number; z: number } {
  const ground = groundDistance(eye, dir, queries.heightAt, reach);
  if (hit && (ground === null || hit.distance <= ground)) return queries.positionOf(hit.id);
  const t = ground ?? reach;
  return { x: eye.x + dir.x * t, z: eye.z + dir.z * t };
}

/**
 * Caches a radius query. An area tool queries tens of thousands of trees, and copying them every frame would cost
 * about a millisecond: the cached list is reused while the centre stays within 2 % of the radius (at least 1 m) and
 * for at most `maxAgeS` seconds. A stale list is harmless: trees never gain olives, and the harvest skips the ones
 * emptied since. `now` is a clock in seconds.
 */
export function createRadiusCache(
  query: (x: number, z: number, radius: number) => ArrayLike<number>,
  now: () => number,
  maxAgeS = 0.25,
): (x: number, z: number, radius: number) => readonly number[] {
  let last: { x: number; z: number; radius: number; atS: number; ids: number[] } | null = null;
  return (x, z, radius) => {
    const t = now();
    if (
      last &&
      last.radius === radius &&
      t - last.atS <= maxAgeS &&
      t >= last.atS &&
      Math.hypot(x - last.x, z - last.z) <= Math.max(1, radius * 0.02)
    ) {
      return last.ids;
    }
    last = { x, z, radius, atS: t, ids: Array.from(query(x, z, radius)) };
    return last.ids;
  };
}

/**
 * The trees the tool works on, from the eye position and the look direction (normalised). See the module comment
 * for each targeting mode.
 */
export function resolveTargets(
  targeting: Targeting,
  reachM: number | null,
  eye: Vec3,
  dir: Vec3,
  queries: TargetQueries,
): AimTargets {
  const reach = aimReach(reachM);
  const areaTool = targeting.mode === 'area' || targeting.mode === 'zone';
  const hit = queries.raycast(eye, dir, areaTool ? Math.min(reach, AREA_RAY_MAX_M) : reach);
  const aimed = hit ? hit.id : null;
  if (targeting.mode === 'cone') {
    const candidates = queries.treesInCone(eye, dir, CONE_HALF_ANGLE, reach);
    const ids = nearestIds(candidates, targeting.trees, eye.x, eye.z, queries.positionOf, queries.harvestable);
    if (ids.length > 0) return { treeIds: ids, aimed, area: null };
  }
  if (targeting.mode === 'area' || targeting.mode === 'zone') {
    const centre = reachM === null ? { x: eye.x, z: eye.z } : aimPoint(eye, dir, reach, hit, queries);
    const area: AimArea = {
      ...centre,
      y: queries.heightAt(centre.x, centre.z),
      radius: targeting.radiusM,
      aimed: reachM !== null,
    };
    const ids = queries.treesInRadius(centre.x, centre.z, targeting.radiusM);
    if (ids.length > 0) return { treeIds: ids, aimed, area };
    return { treeIds: aimed === null ? [] : [aimed], aimed, area };
  }
  // `single` and an empty cone: the tree under the crosshair.
  return aimed === null ? NONE : { treeIds: [aimed], aimed, area: null };
}
