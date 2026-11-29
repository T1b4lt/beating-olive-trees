/**
 * The olive: geometry and colour variants (docs/ART_DIRECTION.md § 4).
 *
 * An olive is an icosahedron (detail 1) stretched into a 1 : 1 : 1.25 ellipsoid. Real olives are about 1.2 cm across
 * the short axis; the game shows them at ×3 so they read from a few metres away. Each tree mixes ripe, veraison and
 * green olives by a seeded ratio.
 */
import { IcosahedronGeometry, OctahedronGeometry, type BufferGeometry, type ColorRepresentation } from 'three';
import { mulberry32 } from '../core/rng.ts';
import { part } from './geometry.ts';
import { PALETTE } from './palette.ts';

/** Real olive radius (short axis), in metres. */
export const OLIVE_RADIUS_M = 0.012;

/** Display scale applied to olives so they are readable in first person. */
export const OLIVE_DISPLAY_SCALE = 3;

/** Ripeness variants. */
export type OliveVariant = 'ripe' | 'veraison' | 'green';

/** Colour of each variant (sRGB hex). */
export const OLIVE_COLORS: Readonly<Record<OliveVariant, string>> = {
  ripe: PALETTE.oliveRipe,
  veraison: PALETTE.oliveVeraison,
  green: PALETTE.oliveGreen,
};

/** Options for {@link buildOliveGeometry}. */
export interface OliveGeometryOptions {
  /** Short-axis radius in metres. Defaults to the real radius times the display scale. */
  readonly radius?: number;
  /**
   * Icosahedron detail: 1 (80 triangles, default) or 0 (20 triangles, for olives in crates), or `'far'`: an
   * octahedron (8 triangles) for the olives on trees beyond the nearest few, a pixel or two on screen.
   */
  readonly detail?: 0 | 1 | 'far';
  /** Vertex colour. White (default) lets an instance colour or material colour show through. */
  readonly color?: ColorRepresentation;
}

/** Builds one olive, centred on the origin, long axis along Z. */
export function buildOliveGeometry(options: OliveGeometryOptions = {}): BufferGeometry {
  const radius = options.radius ?? OLIVE_RADIUS_M * OLIVE_DISPLAY_SCALE;
  const detail = options.detail ?? 1;
  const shape = detail === 'far' ? new OctahedronGeometry(1) : new IcosahedronGeometry(1, detail);
  return part(shape, options.color ?? '#FFFFFF', {
    scale: [radius, radius, radius * 1.25],
  });
}

/** Share of each variant on one tree; the three values sum to 1. */
export type OliveMix = Readonly<Record<OliveVariant, number>>;

/**
 * Seeded ripeness mix for a tree. `darkSkew` in [0, 1] shifts the mix towards ripe olives (Zone 5 trees skew dark).
 */
export function oliveMix(seed: number, darkSkew = 0): OliveMix {
  const rng = mulberry32(seed);
  const skew = Math.min(Math.max(darkSkew, 0), 1);
  const ripe = (0.3 + 0.3 * rng()) * (1 - skew) + skew;
  const veraison = (0.15 + 0.25 * rng()) * (1 - skew);
  const green = (0.1 + 0.3 * rng()) * (1 - skew);
  const total = ripe + veraison + green;
  return { ripe: ripe / total, veraison: veraison / total, green: green / total };
}

/** Picks a variant from a mix with a uniform value `u` in [0, 1). */
export function pickOliveVariant(mix: OliveMix, u: number): OliveVariant {
  if (u < mix.ripe) return 'ripe';
  if (u < mix.ripe + mix.veraison) return 'veraison';
  return 'green';
}
