/**
 * Grove benchmarks (docs/ARCHITECTURE.md § 5): layout build time and memory, store creation, the spatial queries
 * on the full 3.16 M-tree layout, and the CPU cost of the streaming work (a tree chunk, a terrain tile, the canopy
 * map). Run with `just bench`. Numbers are for the machine it runs on; the design target is a radius query of
 * r = 1.5 km in Zone 6 in ≤ 2 ms.
 */
import { ZONES } from '../src/config/zones.ts';
import { chunkOfTree, buildLayout, layoutBytes, type GroveLayout } from '../src/world/layout.ts';
import { createMemoryTreeStore } from '../src/world/memory-tree-store.ts';
import { createGroveIndex, type TreeBounds } from '../src/world/spatial.ts';
import { createCanopyMap } from '../src/render/canopy-map.ts';
import { createCanopyRefresher } from '../src/render/canopy-refresh.ts';
import { buildTerrainTile, createHeightField } from '../src/render/terrain.ts';
import { createTreeCatalog } from '../src/render/tree-catalog.ts';
import { writeTreeMatrix } from '../src/render/trees.ts';

/** Runs `fn` `runs` times and returns the median and worst time, in milliseconds. */
function time(runs: number, fn: () => unknown): { median: number; worst: number } {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    fn();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { median: samples[Math.floor(runs / 2)] ?? 0, worst: samples[runs - 1] ?? 0 };
}

const ms = (value: number): string => `${value.toFixed(2)} ms`;
const mb = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;

const builds = Array.from({ length: 3 }, (_, i) => {
  const start = performance.now();
  const layout = buildLayout({ seed: 20_241_101 + i, zones: ZONES });
  return { layout, ms: performance.now() - start };
});
const layout: GroveLayout = builds[0]?.layout ?? buildLayout({ seed: 1, zones: ZONES });
console.log(`Layout build: ${builds.map((b) => ms(b.ms)).join(', ')} (${layout.treeCount.toLocaleString()} trees)`);

const storeStart = performance.now();
const store = createMemoryTreeStore(ZONES, {
  chunkCount: layout.chunkGrid ** 2,
  chunkOf: (id) => chunkOfTree(layout, id),
});
const storeMs = performance.now() - storeStart;
const storeBytes = store.treeCount * 4 + store.chunkCount * 5;
console.log(`Store creation: ${ms(storeMs)}`);
console.log(
  `World data: layout ${mb(layoutBytes(layout))} + store ${mb(storeBytes)} = ${mb(layoutBytes(layout) + storeBytes)}`,
);

const bounds: TreeBounds = {
  id: 0,
  x: 0,
  z: 0,
  baseY: 0,
  height: 4,
  canopyRadius: 2.2,
  canopyBottom: 1.5,
  trunkRadius: 0.3,
};
const index = createGroveIndex({
  layout,
  boundsOf: (id) => ({ ...bounds, id, x: layout.positions[id * 2] ?? 0, z: layout.positions[id * 2 + 1] ?? 0 }),
  maxCanopyRadius: 7,
  olives: { chunkLiveTrees: store.chunkLiveTrees, hasOlives: (id) => store.remaining(id) > 0 },
});

const z6 = layout.rings[6];
const mid6 = z6 ? (z6.inner + z6.outer) / 2 : 6_000;
const report = (label: string, fn: () => number, unit = 'trees'): void => {
  let found = 0;
  const t = time(25, () => (found = fn()));
  console.log(`${label.padEnd(44)} median ${ms(t.median)}, worst ${ms(t.worst)} (${found.toLocaleString()} ${unit})`);
};
report('Radius r = 1.5 km, Z6 middle', () => index.treesInRadius(mid6, 0, 1_500).length);
report(
  'Radius r = 1.5 km, Z6 middle, with olives',
  () => index.treesInRadius(mid6, 0, 1_500, { withOlives: true }).length,
);
report('Radius r = 1.5 km, Z5/Z6 edge, with olives', () => {
  const edge = layout.rings[6]?.wall ?? 4_250;
  return index.treesInRadius(0, edge, 1_500, { withOlives: true }).length;
});
report('Radius r = 30 m, Z5', () => index.treesInRadius(0, 3_000, 30).length);
report(
  'Cone 30° × 150 m, Z5',
  () => index.treesInCone({ x: 0, y: 1.7, z: 3_000 }, { x: 0, y: 0, z: -1 }, Math.PI / 12, 150).length,
);
report('Nearest 200 trees, Z5', () => index.nearestTrees(0, 3_000, 200, 300).length);
report('Raycast 10 m, Z5', () => (index.raycast({ x: 0, y: 1.7, z: 3_000 }, { x: 0, y: 0.2, z: -0.98 }, 10) ? 1 : 0));
report('Raycast 2 km, Z6', () => (index.raycast({ x: mid6, y: 2, z: 0 }, { x: -1, y: 0, z: 0 }, 2_000) ? 1 : 0));

// Empty a 1.5 km disc in Z6 to see the "has olives" chunk skip at work.
const disc = Array.from(index.treesInRadius(mid6, 0, 1_500));
for (const id of disc) store.take(id, store.remaining(id));
store.drainDirtyChunks();
report(
  'Radius r = 1.5 km, Z6, after emptying it',
  () => index.treesInRadius(mid6, 0, 1_500, { withOlives: true }).length,
);

// Streaming costs on the CPU (what the per-frame budgets pay for).
const heightAt = createHeightField(layout.seed);
const catalog = createTreeCatalog(layout, heightAt);
const z5 = layout.rings[5];
const chunkIds = (() => {
  const x = z5 ? (z5.inner + z5.outer) / 2 : 3_000;
  const c =
    Math.floor((x - layout.chunkOrigin) / layout.chunkSize) +
    Math.floor(-layout.chunkOrigin / layout.chunkSize) * layout.chunkGrid;
  return Array.from(layout.chunkTreeIds.subarray(layout.chunkOffsets[c] ?? 0, layout.chunkOffsets[c + 1] ?? 0));
})();
const matrices = new Float32Array(chunkIds.length * 16);
report(`Tree chunk build (Z5, ${chunkIds.length} trees)`, () => {
  chunkIds.forEach((id, i) => {
    const p = catalog.placementOf(id);
    writeTreeMatrix(matrices, i * 16, p.x, p.y, p.z, p.angle, p.scale);
  });
  return chunkIds.length;
});
report(
  'Terrain tile build (128 m, 32 × 32)',
  () => {
    buildTerrainTile(layout.seed, { x0: 2_000, z0: 512, size: 128 }).dispose();
    return 1;
  },
  'tile',
);
const canopyStore = createMemoryTreeStore(ZONES, {
  chunkCount: layout.chunkGrid ** 2,
  chunkOf: (id) => chunkOfTree(layout, id),
});
const canopy = createCanopyMap({ layout, fraction: (id) => (canopyStore.remaining(id) > 0 ? 1 : 0) });
const canopyStart = performance.now();
canopy.rebuild();
console.log(
  `Canopy map rebuild (2048², all trees): ${ms(performance.now() - canopyStart)}, ${mb(canopy.data.byteLength)}`,
);
const dirtyChunks = Array.from({ length: 16 }, (_, i) => chunkOfTree(layout, (layout.zoneStarts[5] ?? 0) + i * 5_000));
report(
  'Canopy map refresh, 16 dirty chunks',
  () => {
    canopy.refreshChunks(dirtyChunks);
    canopy.takeDirty();
    return dirtyChunks.length;
  },
  'chunks',
);
// A worst-case backlog: every chunk of Z6 emptied at once, then caught up in 1.5 ms frame steps (as in the game).
const refresher = createCanopyRefresher({ canopy, layout, texel: canopy.texel, origin: canopy.origin });
const z6Start = layout.zoneStarts[6] ?? 0;
canopyStore.takeFromFrontier(z6Start, canopyStore.treeCount, canopyStore.zoneRemaining(6));
refresher.markChunks(canopyStore.drainDirtyChunks());
const backlog = refresher.pendingBlocks();
let frames = 0;
let worstStep = 0;
const backlogStart = performance.now();
while (refresher.pendingBlocks() > 0) {
  const start = performance.now();
  refresher.step(1.5);
  worstStep = Math.max(worstStep, performance.now() - start);
  frames++;
}
console.log(
  `Canopy backlog, all of Z6 emptied: ${backlog} blocks in ${frames} frame steps of 1.5 ms ` +
    `(${ms(performance.now() - backlogStart)} total, worst step ${ms(worstStep)})`,
);
canopy.takeDirty();
catalog.dispose();
