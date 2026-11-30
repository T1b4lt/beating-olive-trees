import { describe, expect, it } from 'vitest';
import type { Outpost } from './layout.ts';
import { beaconIndexAt, beaconSites, OUTPOST_BEACON_OFFSET_M, outpostBeacon } from './beacons.ts';

const OUTPOSTS: Outpost[] = [
  { zone: 3, dir: 'N', x: 0, z: -230 },
  { zone: 3, dir: 'E', x: 230, z: 0 },
  { zone: 4, dir: 'W', x: -970, z: 0 },
  { zone: 3, dir: 'S', x: 0, z: 230 },
  { zone: 3, dir: 'W', x: -230, z: 0 },
  { zone: 4, dir: 'N', x: 0, z: -970 },
];
const BASE = { x: -5, z: 9 };

describe('outpostBeacon', () => {
  it('stands beside the outpost, on the ring, at the offset', () => {
    for (const o of OUTPOSTS) {
      const pad = outpostBeacon(o);
      expect(Math.hypot(pad.x - o.x, pad.z - o.z)).toBeCloseTo(OUTPOST_BEACON_OFFSET_M);
      // Tangent: about as far from the base as the outpost.
      expect(Math.hypot(pad.x, pad.z) - Math.hypot(o.x, o.z)).toBeLessThan(0.1);
    }
  });
});

describe('beaconSites', () => {
  it('lists the base, then the owned outposts by zone and compass order', () => {
    expect(beaconSites(OUTPOSTS, 2, BASE).map((s) => s.name)).toEqual(['Base (the cortijo)']);
    const sites = beaconSites(OUTPOSTS, 4, BASE);
    expect(sites.map((s) => s.name)).toEqual([
      'Base (the cortijo)',
      'Z3 north outpost',
      'Z3 east outpost',
      'Z3 south outpost',
      'Z3 west outpost',
      'Z4 north outpost',
      'Z4 west outpost',
    ]);
    expect(sites[0]).toMatchObject({ x: BASE.x, z: BASE.z, zone: null });
  });

  it('turns an arriving player away from the base', () => {
    for (const site of beaconSites(OUTPOSTS, 4, BASE).slice(1)) {
      const forward = { x: -Math.sin(site.yaw), z: -Math.cos(site.yaw) };
      expect(forward.x * site.x + forward.z * site.z).toBeGreaterThan(0);
    }
  });
});

describe('beaconIndexAt', () => {
  it('finds the pad under the player, or none', () => {
    const sites = beaconSites(OUTPOSTS, 4, BASE);
    expect(beaconIndexAt(sites, BASE.x + 0.5, BASE.z)).toBe(0);
    const east = sites[2];
    expect(beaconIndexAt(sites, east?.x ?? 0, east?.z ?? 0)).toBe(2);
    expect(beaconIndexAt(sites, 50, 50)).toBe(-1);
  });
});
