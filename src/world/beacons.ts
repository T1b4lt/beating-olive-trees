/**
 * Blink beacons (docs/UPGRADES.md § 4, M7): once bought, a beacon pad stands in the base and next to every owned
 * outpost. `E` on a pad opens the fast-travel list; choosing a target moves the player to that pad at once.
 * Pure geometry on the layout's outposts, so it runs in tests.
 */
import type { Compass, Outpost } from './layout.ts';

/** How close to a pad's centre `E` works, in metres. */
export const BEACON_SPOT_M = 1.6;

/** How far a pad stands from its outpost's centre (beside the hopper, inside the outpost's 6 m clearing). */
export const OUTPOST_BEACON_OFFSET_M = 3.4;

/** A beacon pad: where it is and where it leads. */
export interface BeaconSite {
  /** Shown in the fast-travel list. */
  readonly name: string;
  readonly x: number;
  readonly z: number;
  /** The outpost's zone, or `null` for the base. */
  readonly zone: number | null;
  /** Which way an arriving player faces (three.js yaw: forward is (−sin, −cos)). */
  readonly yaw: number;
}

const COMPASS_NAMES: Readonly<Record<Compass, string>> = { N: 'north', E: 'east', S: 'south', W: 'west' };

/**
 * The pad of an outpost: beside it, a quarter turn clockwise round the base from the hopper, so it never blocks the
 * hopper's ramp (which faces the base).
 */
export function outpostBeacon(outpost: Outpost): { readonly x: number; readonly z: number } {
  const r = Math.hypot(outpost.x, outpost.z);
  if (r < 1e-9) return { x: outpost.x + OUTPOST_BEACON_OFFSET_M, z: outpost.z };
  // Tangent to the ring: (−z, x) / r.
  return {
    x: outpost.x + (-outpost.z / r) * OUTPOST_BEACON_OFFSET_M,
    z: outpost.z + (outpost.x / r) * OUTPOST_BEACON_OFFSET_M,
  };
}

/**
 * Every pad the player can use with `ownedZones`: the base pad first, then the owned outposts' pads by zone and
 * compass order. An arriving player faces away from the base, into the grove (at the base: north, at the cortijo).
 */
export function beaconSites(
  outposts: readonly Outpost[],
  ownedZones: number,
  base: { readonly x: number; readonly z: number },
): BeaconSite[] {
  const sites: BeaconSite[] = [{ name: 'Base (the cortijo)', x: base.x, z: base.z, zone: null, yaw: 0 }];
  const owned = outposts
    .filter((o) => o.zone <= ownedZones)
    .sort((a, b) => a.zone - b.zone || 'NESW'.indexOf(a.dir) - 'NESW'.indexOf(b.dir));
  for (const o of owned) {
    const pad = outpostBeacon(o);
    sites.push({
      name: `Z${o.zone} ${COMPASS_NAMES[o.dir]} outpost`,
      x: pad.x,
      z: pad.z,
      zone: o.zone,
      // Facing outward: forward (−sin yaw, −cos yaw) along (x, z) / r.
      yaw: Math.atan2(-pad.x, -pad.z),
    });
  }
  return sites;
}

/** The index of the pad the point stands on (the nearest within `radius`), or −1. */
export function beaconIndexAt(
  sites: readonly BeaconSite[],
  x: number,
  z: number,
  radius: number = BEACON_SPOT_M,
): number {
  let best = -1;
  let bestDistance = radius;
  sites.forEach((site, i) => {
    const d = Math.hypot(site.x - x, site.z - z);
    if (d <= bestDistance) {
      best = i;
      bestDistance = d;
    }
  });
  return best;
}
