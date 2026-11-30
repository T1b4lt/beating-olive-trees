import { describe, expect, it } from 'vitest';
import { ZONES } from '../config/zones.ts';
import {
  buildLayout,
  chunkOfPoint,
  chunkOfTree,
  ELDER_VARIANTS,
  estimateRings,
  GROVE_VARIANTS,
  LAYOUT_DEFAULTS,
  layoutTransferables,
  outpostSites,
  treeTraits,
  treeX,
  treeZ,
  zoneAtPoint,
  zoneOfTree,
  type GroveLayout,
  type LayoutZone,
  type TreeTraits,
} from './layout.ts';

/** A small grove with the same structure as the real one: Z0, three 7 m zones, then a 10 m zone. */
const SMALL: readonly LayoutZone[] = [
  { trees: 1, spacingM: null },
  { trees: 20, spacingM: 7 },
  { trees: 400, spacingM: 7 },
  { trees: 900, spacingM: 7 },
  { trees: 1_200, spacingM: 10 },
];

const radius = (layout: GroveLayout, id: number): number => Math.hypot(treeX(layout, id), treeZ(layout, id));

describe('buildLayout on a small grove', () => {
  const layout = buildLayout({ seed: 7, zones: SMALL });

  it('places exactly the requested trees per zone in contiguous id ranges', () => {
    expect(layout.treeCount).toBe(2_521);
    expect(Array.from(layout.zoneStarts)).toEqual([0, 1, 21, 421, 1_321, 2_521]);
    for (let id = 0; id < layout.treeCount; id += 13) {
      const zone = zoneOfTree(layout, id);
      expect(id).toBeGreaterThanOrEqual(layout.zoneStarts[zone] ?? -1);
      expect(id).toBeLessThan(layout.zoneStarts[zone + 1] ?? -1);
    }
    expect(() => zoneOfTree(layout, layout.treeCount)).toThrow(RangeError);
  });

  it('puts zone 0 at the hand-placed spot and keeps the base clearing free', () => {
    expect(treeX(layout, 0)).toBeCloseTo(LAYOUT_DEFAULTS.zone0.x);
    expect(treeZ(layout, 0)).toBeCloseTo(LAYOUT_DEFAULTS.zone0.z);
    for (let id = 1; id < layout.treeCount; id++) {
      expect(radius(layout, id)).toBeGreaterThanOrEqual(LAYOUT_DEFAULTS.clearingRadiusM);
    }
  });

  it('gives ids in radial order within each grid and keeps zones apart by the wall lane', () => {
    for (let z = 1; z < SMALL.length; z++) {
      const start = layout.zoneStarts[z] ?? 0;
      const end = layout.zoneStarts[z + 1] ?? 0;
      for (let id = start + 1; id < end; id++) {
        expect(radius(layout, id)).toBeGreaterThanOrEqual(radius(layout, id - 1) - 1e-3);
      }
      const ring = layout.rings[z];
      const previous = layout.rings[z - 1];
      expect(ring?.inner).toBeCloseTo(radius(layout, start), 2);
      expect(ring?.outer).toBeCloseTo(radius(layout, end - 1), 2);
      if (z > 1 && ring && previous) {
        expect(ring.inner - previous.outer).toBeGreaterThanOrEqual(LAYOUT_DEFAULTS.laneM - 1e-3);
        expect(ring.wall).toBeGreaterThan(previous.outer);
        expect(ring.wall).toBeLessThan(ring.inner);
      }
    }
    expect(layout.rings[1]?.wall).toBe(LAYOUT_DEFAULTS.clearingRadiusM);
    expect(layout.outerWall).toBeGreaterThan(layout.rings[4]?.outer ?? Infinity);
  });

  it('keeps the grid spacing: no two trees closer than the spacing minus twice the jitter', () => {
    const minimum = 7 - 2 * Math.SQRT2 * LAYOUT_DEFAULTS.jitterM;
    for (let id = 1; id < 421; id++) {
      for (let other = id + 1; other < 421; other++) {
        const d = Math.hypot(treeX(layout, id) - treeX(layout, other), treeZ(layout, id) - treeZ(layout, other));
        expect(d).toBeGreaterThan(minimum - 1e-3);
      }
    }
  });

  it('builds a consistent chunk index (CSR)', () => {
    const chunks = layout.chunkGrid * layout.chunkGrid;
    expect(layout.chunkOffsets.length).toBe(chunks + 1);
    expect(layout.chunkOffsets[chunks]).toBe(layout.treeCount);
    const seen = new Uint8Array(layout.treeCount);
    for (let c = 0; c < chunks; c++) {
      const start = layout.chunkOffsets[c] ?? 0;
      const end = layout.chunkOffsets[c + 1] ?? 0;
      expect(end).toBeGreaterThanOrEqual(start);
      for (let k = start; k < end; k++) {
        const id = layout.chunkTreeIds[k] ?? 0;
        expect(chunkOfTree(layout, id)).toBe(c);
        if (k > start) expect(id).toBeGreaterThan(layout.chunkTreeIds[k - 1] ?? Infinity);
        seen[id] = (seen[id] ?? 0) + 1;
      }
    }
    expect(seen.every((v) => v === 1)).toBe(true);
    // The grid covers the whole grove with a margin.
    expect(-layout.chunkOrigin).toBeGreaterThan(layout.outerWall);
    expect(chunkOfPoint(layout, 1e9, 1e9)).toBe(chunks - 1);
  });

  it('keeps every outpost clear of trees', () => {
    expect(layout.outposts.map((o) => `${o.zone}${o.dir}`)).toEqual(
      ['3', '4'].flatMap((z) => ['N', 'E', 'S', 'W'].map((d) => z + d)),
    );
    for (const outpost of layout.outposts) {
      const ring = layout.rings[outpost.zone];
      const r = Math.hypot(outpost.x, outpost.z);
      expect(r).toBeGreaterThan(ring?.inner ?? Infinity);
      expect(r).toBeLessThan(ring?.outer ?? -Infinity);
      for (let id = 0; id < layout.treeCount; id++) {
        const d = Math.hypot(treeX(layout, id) - outpost.x, treeZ(layout, id) - outpost.z);
        expect(d).toBeGreaterThanOrEqual(LAYOUT_DEFAULTS.outpostClearanceM);
      }
    }
  });

  it('keeps the landmarks (the Z1 well, the Z2 chapel) clear of trees, in their zones', () => {
    expect(layout.landmarks.map((l) => `${l.kind}${l.zone}`)).toEqual(['well1', 'chapel2']);
    for (const landmark of layout.landmarks) {
      const ring = layout.rings[landmark.zone];
      const r = Math.hypot(landmark.x, landmark.z);
      expect(r).toBeGreaterThan((ring?.wall ?? Infinity) - 1);
      expect(r).toBeLessThan((ring?.outer ?? -Infinity) + 1);
      for (let id = 0; id < layout.treeCount; id++) {
        const d = Math.hypot(treeX(layout, id) - landmark.x, treeZ(layout, id) - landmark.z);
        expect(d).toBeGreaterThanOrEqual(landmark.clearanceM);
      }
    }
    expect(buildLayout({ seed: 7, zones: SMALL.slice(0, 2) }).landmarks.map((l) => l.kind)).toEqual(['well']);
  });

  it('tells which zone a point is in (null in the base and beyond the grove)', () => {
    expect(zoneAtPoint(layout, 0, 0)).toBeNull();
    expect(zoneAtPoint(layout, 0, 29)).toBeNull();
    for (let z = 1; z < SMALL.length; z++) {
      const ring = layout.rings[z];
      if (!ring) continue;
      const mid = (ring.inner + ring.outer) / 2;
      expect(zoneAtPoint(layout, mid, 0)).toBe(z);
      expect(zoneAtPoint(layout, 0, -mid)).toBe(z);
    }
    expect(zoneAtPoint(layout, layout.outerWall + 1, 0)).toBeNull();
  });

  it('transfers its typed arrays without sharing buffers', () => {
    const buffers = layoutTransferables(layout);
    expect(new Set(buffers).size).toBe(4);
  });
});

describe('buildLayout determinism', () => {
  it('is identical for the same seed and different for another seed', () => {
    const a = buildLayout({ seed: 11, zones: SMALL });
    const b = buildLayout({ seed: 11, zones: SMALL });
    const c = buildLayout({ seed: 12, zones: SMALL });
    expect(Array.from(a.positions)).toEqual(Array.from(b.positions));
    expect(Array.from(a.chunkTreeIds)).toEqual(Array.from(b.chunkTreeIds));
    expect(Array.from(a.positions)).not.toEqual(Array.from(c.positions));
    // Zone 0 is hand-placed, so it does not move with the seed.
    expect(c.positions[0]).toBe(a.positions[0]);
  });

  it('rejects malformed zones', () => {
    expect(() => buildLayout({ seed: 1, zones: [] })).toThrow(RangeError);
    expect(() => buildLayout({ seed: 1, zones: [{ trees: 2, spacingM: null }] })).toThrow(RangeError);
    expect(() =>
      buildLayout({
        seed: 1,
        zones: [
          { trees: 1, spacingM: null },
          { trees: 5, spacingM: null },
        ],
      }),
    ).toThrow(RangeError);
    expect(() =>
      buildLayout({
        seed: 1,
        zones: [
          { trees: 1, spacingM: null },
          { trees: 1.5, spacingM: 7 },
        ],
      }),
    ).toThrow(RangeError);
  });
});

describe('outposts and estimated rings', () => {
  it('match the ring formula of GAME_DESIGN § 5.1 within a few metres', () => {
    const rings = estimateRings({ seed: 1, zones: ZONES });
    const expected = [0, 35, 86, 364, 1_570, 4_250, 9_040];
    rings.forEach((ring, z) => {
      if (z > 0) expect(Math.abs(ring.outer - (expected[z] ?? 0))).toBeLessThan(15);
    });
  });

  it('puts four outposts per zone from Z3 on the axes', () => {
    const sites = outpostSites({ seed: 1, zones: ZONES });
    expect(sites).toHaveLength(16);
    const north = sites.find((s) => s.zone === 5 && s.dir === 'N');
    expect(north?.x).toBe(0);
    expect(north?.z).toBeLessThan(0);
  });
});

describe('treeTraits', () => {
  it('is deterministic, in range, and gives Elder trees their 2.5–3× scale', () => {
    const out: TreeTraits = { elder: false, variant: 0, angle: 0, scale: 1 };
    const seen = new Set<number>();
    for (let id = 1; id < 500; id++) {
      const t = treeTraits(3, id, 2, out);
      expect(t.elder).toBe(false);
      expect(t.variant).toBeGreaterThanOrEqual(0);
      expect(t.variant).toBeLessThan(GROVE_VARIANTS);
      expect(t.scale).toBeGreaterThanOrEqual(0.9);
      expect(t.scale).toBeLessThanOrEqual(1.15);
      seen.add(t.variant);
      const elder = treeTraits(3, id, 6, { ...out });
      expect(elder.elder).toBe(true);
      expect(elder.variant).toBeLessThan(ELDER_VARIANTS);
      expect(elder.scale).toBeGreaterThanOrEqual(2.5);
      expect(elder.scale).toBeLessThanOrEqual(3);
    }
    expect(seen.size).toBe(GROVE_VARIANTS);
    expect(treeTraits(3, 42, 2, { ...out })).toEqual(treeTraits(3, 42, 2, { ...out }));
  });
});

describe('buildLayout on the real grove', () => {
  const layout = buildLayout({ seed: 20_241_101, zones: ZONES });

  it('has the exact tree counts of GAME_DESIGN § 5.1', () => {
    expect(layout.treeCount).toBe(3_158_421);
    ZONES.forEach((zone, z) => {
      expect((layout.zoneStarts[z + 1] ?? 0) - (layout.zoneStarts[z] ?? 0)).toBe(zone.trees);
    });
    expect(layout.chunkOffsets[layout.chunkGrid ** 2]).toBe(layout.treeCount);
  });

  it('reaches about 9 km, with Z6 on the 10 m grid beyond Z5', () => {
    expect(layout.outerWall).toBeGreaterThan(8_900);
    expect(layout.outerWall).toBeLessThan(9_200);
    const z5 = layout.rings[5];
    const z6 = layout.rings[6];
    expect(z6?.inner).toBeGreaterThan(z5?.outer ?? Infinity);
    for (let id = 1; id < layout.treeCount; id += 997) {
      expect(radius(layout, id)).toBeGreaterThanOrEqual(LAYOUT_DEFAULTS.clearingRadiusM);
    }
  });
});
