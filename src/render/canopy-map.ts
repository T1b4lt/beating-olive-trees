/**
 * The canopy progress map (docs/ARCHITECTURE.md § 5.4): a world-space grid of 2048² texels (9 m each) over the whole
 * grove, two bytes per texel: `G` is how much of the texel is covered by canopy and `R` is `G` times the trees'
 * remaining fraction (premultiplied, so linear filtering stays correct at the edges of the grove). The terrain
 * shader draws faux canopy blobs from it beyond the mid-LOD trees, and the grove map draws it from above.
 *
 * Every tree is splatted bilinearly onto the four texel centres around it. When a chunk of the store changes, only
 * the texels its trees touch are recomputed, from the trees of that chunk and its neighbours. Pure TypeScript (no
 * three.js); `terrain.ts` wraps the bytes in a texture.
 */
import { type GroveLayout } from '../world/layout.ts';

/** Texels per side. */
export const CANOPY_MAP_SIZE = 2048;

/** Side of a texel, in metres (2048 × 9 m = 18.4 km, the whole grove with a margin). */
export const CANOPY_TEXEL_M = 9;

/** Splat weight that counts as full cover (about two trees per texel in Z1–Z5, one in Z6). */
const FULL_COVER_WEIGHT = 0.5;

/** A rectangle of texels, inclusive. */
export interface TexelRect {
  readonly i0: number;
  readonly j0: number;
  readonly i1: number;
  readonly j1: number;
}

/** The map data. */
export interface CanopyMap {
  readonly size: number;
  readonly texel: number;
  /** World coordinate of the map's corner on both axes. */
  readonly origin: number;
  /** `size² × 2` bytes, row-major from (origin, origin): `[R, G]` per texel. */
  readonly data: Uint8Array;
  /** Recomputes every texel (startup, or after loading a save). */
  readonly rebuild: () => void;
  /** Recomputes the texels touched by the trees of these chunks. */
  readonly refreshChunks: (chunks: Iterable<number>) => void;
  /** The texels the trees of a chunk can touch. */
  readonly chunkRect: (chunk: number) => TexelRect;
  /** Recomputes a rectangle of texels from every tree that splats into it. */
  readonly refreshRect: (rect: TexelRect) => void;
  /** The rectangles written since the last call (for partial texture uploads), and clears them. */
  readonly takeDirty: () => TexelRect[];
  /** The remaining fraction at a world point, or `null` where there is no canopy (for the grove map). */
  readonly sample: (x: number, z: number) => number | null;
}

/** Options for {@link createCanopyMap}. */
export interface CanopyMapOptions {
  readonly layout: GroveLayout;
  /** A tree's remaining fraction in [0, 1]. */
  readonly fraction: (id: number) => number;
  readonly size?: number;
  readonly texel?: number;
}

/** Most separate dirty rectangles kept before they are merged into one. */
const MAX_DIRTY_RECTS = 48;

/** Creates the map (empty: call `rebuild()` once). */
export function createCanopyMap(options: CanopyMapOptions): CanopyMap {
  const { layout, fraction } = options;
  const size = options.size ?? CANOPY_MAP_SIZE;
  const texel = options.texel ?? CANOPY_TEXEL_M;
  const origin = -(size * texel) / 2;
  const data = new Uint8Array(size * size * 2);
  let dirty: TexelRect[] = [];
  const { chunkOffsets, chunkTreeIds, chunkGrid, chunkSize, chunkOrigin, positions } = layout;

  const clampTexel = (v: number): number => Math.min(size - 1, Math.max(0, v));
  const chunkCell = (v: number): number =>
    Math.min(chunkGrid - 1, Math.max(0, Math.floor((v - chunkOrigin) / chunkSize)));

  /** Recomputes a texel rectangle from every tree that splats into it. */
  const recompute = (rect: TexelRect): void => {
    const { i0, j0, i1, j1 } = rect;
    const w = i1 - i0 + 1;
    const h = j1 - j0 + 1;
    if (w <= 0 || h <= 0) return;
    const weight = new Float32Array(w * h);
    const sum = new Float32Array(w * h);
    // Trees whose splat reaches the rectangle lie within one texel of it.
    const x0 = origin + (i0 - 0.5) * texel;
    const x1 = origin + (i1 + 1.5) * texel;
    const z0 = origin + (j0 - 0.5) * texel;
    const z1 = origin + (j1 + 1.5) * texel;
    for (let cz = chunkCell(z0); cz <= chunkCell(z1); cz++) {
      for (let cx = chunkCell(x0); cx <= chunkCell(x1); cx++) {
        const chunk = cz * chunkGrid + cx;
        for (let k = chunkOffsets[chunk] ?? 0, end = chunkOffsets[chunk + 1] ?? 0; k < end; k++) {
          const id = chunkTreeIds[k] ?? 0;
          if (id === 0) continue; // Grandpa's Tree is in the base, not in the grove
          const u = ((positions[id * 2] ?? 0) - origin) / texel - 0.5;
          const v = ((positions[id * 2 + 1] ?? 0) - origin) / texel - 0.5;
          const iu = Math.floor(u);
          const iv = Math.floor(v);
          if (iu + 1 < i0 || iu > i1 || iv + 1 < j0 || iv > j1) continue;
          const fu = u - iu;
          const fv = v - iv;
          const f = fraction(id);
          for (let dv = 0; dv <= 1; dv++) {
            const j = iv + dv - j0;
            if (j < 0 || j >= h) continue;
            const wv = dv === 0 ? 1 - fv : fv;
            for (let du = 0; du <= 1; du++) {
              const i = iu + du - i0;
              if (i < 0 || i >= w) continue;
              const wt = wv * (du === 0 ? 1 - fu : fu);
              weight[j * w + i] = (weight[j * w + i] ?? 0) + wt;
              sum[j * w + i] = (sum[j * w + i] ?? 0) + wt * f;
            }
          }
        }
      }
    }
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const wt = weight[j * w + i] ?? 0;
        const cover = Math.min(1, wt / FULL_COVER_WEIGHT);
        const g = Math.round(cover * 255);
        const r = wt > 0 ? Math.round((g * (sum[j * w + i] ?? 0)) / wt) : 0;
        const at = ((j0 + j) * size + (i0 + i)) * 2;
        data[at] = r;
        data[at + 1] = g;
      }
    }
    dirty.push(rect);
    if (dirty.length > MAX_DIRTY_RECTS) dirty = [merge(dirty)];
  };

  const rebuild = (): void => {
    const block = 64;
    for (let j = 0; j < size; j += block) {
      for (let i = 0; i < size; i += block) {
        recompute({ i0: i, j0: j, i1: Math.min(size - 1, i + block - 1), j1: Math.min(size - 1, j + block - 1) });
      }
    }
    dirty = [{ i0: 0, j0: 0, i1: size - 1, j1: size - 1 }];
  };

  const chunkRect = (chunk: number): TexelRect => {
    const cx = chunk % chunkGrid;
    const cz = Math.floor(chunk / chunkGrid);
    const minX = chunkOrigin + cx * chunkSize;
    const minZ = chunkOrigin + cz * chunkSize;
    return {
      i0: clampTexel(Math.floor((minX - origin) / texel - 0.5)),
      j0: clampTexel(Math.floor((minZ - origin) / texel - 0.5)),
      i1: clampTexel(Math.floor((minX + chunkSize - origin) / texel - 0.5) + 1),
      j1: clampTexel(Math.floor((minZ + chunkSize - origin) / texel - 0.5) + 1),
    };
  };

  const refreshChunks = (chunks: Iterable<number>): void => {
    for (const chunk of chunks) recompute(chunkRect(chunk));
  };

  return {
    size,
    texel,
    origin,
    data,
    rebuild,
    refreshChunks,
    chunkRect,
    refreshRect: (rect) =>
      recompute({ i0: clampTexel(rect.i0), j0: clampTexel(rect.j0), i1: clampTexel(rect.i1), j1: clampTexel(rect.j1) }),
    takeDirty: () => {
      const taken = dirty;
      dirty = [];
      return taken;
    },
    sample: (x, z) => {
      const i = Math.floor((x - origin) / texel);
      const j = Math.floor((z - origin) / texel);
      if (i < 0 || j < 0 || i >= size || j >= size) return null;
      const at = (j * size + i) * 2;
      const g = data[at + 1] ?? 0;
      return g === 0 ? null : (data[at] ?? 0) / g;
    },
  };
}

/** The bounding rectangle of several rectangles. */
export function merge(rects: readonly TexelRect[]): TexelRect {
  return rects.reduce((a, b) => ({
    i0: Math.min(a.i0, b.i0),
    j0: Math.min(a.j0, b.j0),
    i1: Math.max(a.i1, b.i1),
    j1: Math.max(a.j1, b.j1),
  }));
}

/**
 * How many texels differ between two maps' data (either byte of a texel). Debug and tests use it to compare the live
 * map with one rebuilt from scratch: 0 means the live map matches the store.
 */
export function countMismatchedTexels(a: Uint8Array, b: Uint8Array): number {
  if (a.length !== b.length) throw new RangeError('Canopy maps of different sizes');
  let count = 0;
  for (let at = 0; at < a.length; at += 2) if (a[at] !== b[at] || a[at + 1] !== b[at + 1]) count++;
  return count;
}

/** Share of the map above which one full texture upload is cheaper than a row-by-row partial one. */
export const FULL_UPLOAD_SHARE = 0.25;

/**
 * How to upload the dirty rectangles: `'full'` when they cover at least `FULL_UPLOAD_SHARE` of the map (one
 * `texSubImage2D` instead of one per row), else the rectangles themselves.
 */
export function uploadPlan(rects: readonly TexelRect[], size: number): 'full' | readonly TexelRect[] {
  const area = rects.reduce((sum, r) => sum + (r.i1 - r.i0 + 1) * (r.j1 - r.j0 + 1), 0);
  return area >= size * size * FULL_UPLOAD_SHARE ? 'full' : rects;
}
