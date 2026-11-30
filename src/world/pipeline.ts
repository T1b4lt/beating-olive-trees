/**
 * The pneumatic olive pipeline (C10, docs/UPGRADES.md § 3): it sends the carried load home every 2 s while the player
 * stands in an owned zone from Z3 outward. Its inlets stand beside the outposts of those zones, a quarter turn
 * anticlockwise round the base from the hopper (the beacon pad is a quarter turn clockwise), so the pipeline reads
 * in the world. Pure geometry on the layout's outposts.
 */
import type { Outpost } from './layout.ts';

/** How far an inlet stands from its outpost's centre (inside the outpost's 6 m clearing, opposite the beacon). */
export const PIPELINE_INLET_OFFSET_M = 3.4;

/** Radius of an inlet's collision circle. */
export const PIPELINE_INLET_COLLIDER_M = 0.5;

/** Where the pipeline inlet of an outpost stands. */
export function pipelineInlet(outpost: Outpost): { readonly x: number; readonly z: number } {
  const r = Math.hypot(outpost.x, outpost.z);
  if (r < 1e-9) return { x: outpost.x - PIPELINE_INLET_OFFSET_M, z: outpost.z };
  // The other tangent to the ring than the beacon's: (z, −x) / r.
  return {
    x: outpost.x + (outpost.z / r) * PIPELINE_INLET_OFFSET_M,
    z: outpost.z + (-outpost.x / r) * PIPELINE_INLET_OFFSET_M,
  };
}

/** The inlets standing with `ownedZones`: one beside every owned outpost from zone `minZone` outward. */
export function pipelineInlets(
  outposts: readonly Outpost[],
  ownedZones: number,
  minZone: number,
): { readonly x: number; readonly z: number }[] {
  return outposts.filter((o) => o.zone >= minZone && o.zone <= ownedZones).map(pipelineInlet);
}
