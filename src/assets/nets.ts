/**
 * Catching nets (docs/UPGRADES.md § 2, docs/ART_DIRECTION.md § 2 "Net (green mesh)"): the sheet spread under the
 * tree the player works on, and the small roller machines of the mechanical net rollers (N3).
 *
 * The sheet is a flat ring of unit outer radius in the XZ plane (y = 0) with a hole for the trunk, split into
 * sectors and rings so its vertices can follow the ground when it is laid under a tree (`render/nets.ts` scales it
 * and sets each vertex's height). Units are metres.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, type ColorRepresentation } from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { mergeParts, mix, part, segment, shade } from './geometry.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';

/** Sectors and rings of the net sheet. */
export const NET_SECTORS = 16;
export const NET_RINGS = 3;

/** Radius of the hole for the trunk, as a fraction of the outer radius. */
export const NET_HOLE = 0.1;

/** The colour of each net tier (1 = jute sheets, 2 = nylon mesh, 3 = nylon with rollers). */
export function netColor(tier: number): ColorRepresentation {
  return tier <= 1 ? SUPPORT_COLORS.jute : PALETTE.net;
}

/**
 * The net sheet: a flat ring (outer radius 1, inner {@link NET_HOLE}), facing up, with a faint checker of two shades
 * so the mesh reads as fabric. Non-indexed with `position`, `normal` and `color`.
 */
export function buildNetSheet(tier: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const base = shade(netColor(tier), randomRange(rng, 0.95, 1.05));
  const dark = mix(base, '#000000', 0.18);
  const positions: number[] = [];
  const colors: number[] = [];
  const radius = (ring: number): number => NET_HOLE + ((1 - NET_HOLE) * ring) / NET_RINGS;
  const point = (ring: number, sector: number): [number, number, number] => {
    const a = (sector / NET_SECTORS) * Math.PI * 2;
    const r = radius(ring);
    return [Math.cos(a) * r, 0, Math.sin(a) * r];
  };
  for (let ring = 0; ring < NET_RINGS; ring++) {
    for (let sector = 0; sector < NET_SECTORS; sector++) {
      const a = point(ring, sector);
      const b = point(ring, sector + 1);
      const c = point(ring + 1, sector + 1);
      const d = point(ring + 1, sector);
      const color = (ring + sector) % 2 === 0 ? base : dark;
      // Two triangles, counter-clockwise seen from above (+Y).
      for (const v of [a, b, c, a, c, d]) {
        positions.push(...v);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A net roller machine (N3): a small motor box on two wheels and a roller drum that winds the net (local +Z out). */
export function buildNetRoller(seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const body = shade(SUPPORT_COLORS.motorOrange, randomRange(rng, 0.9, 1.05));
  const parts: BufferGeometry[] = [
    part(new BoxGeometry(0.5, 0.35, 0.45), body, { position: [0, 0.35, -0.2] }),
    part(new CylinderGeometry(0.12, 0.12, 1.4, 8), PALETTE.net, {
      position: [0, 0.18, 0.2],
      rotation: [0, 0, Math.PI / 2],
    }),
    segment([0, 0.52, -0.2], [0, 0.75, -0.35], 0.02, 0.02, 4, SUPPORT_COLORS.rubber),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      part(new CylinderGeometry(0.15, 0.15, 0.08, 8), SUPPORT_COLORS.rubber, {
        position: [side * 0.3, 0.15, -0.2],
        rotation: [0, 0, Math.PI / 2],
      }),
    );
  }
  return mergeParts(parts);
}
