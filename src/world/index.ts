/**
 * The grove as data: deterministic layout, per-tree olive store and spatial queries. No rendering.
 *
 * The layout (Phase 4) places all 3.16 M trees in radial id order with a 64 m chunk index; the per-tree store tracks
 * olives, zone aggregates and dirty chunks; the spatial index answers ray, radius and cone queries on the chunks;
 * the walls module describes the ring walls, gates and their colliders. `layout.worker.ts` is not exported: it is
 * loaded as a worker.
 *
 * See docs/ARCHITECTURE.md for the module layout and dependency rules.
 */
export * from './aggregate-tree-store.ts';
export * from './memory-tree-store.ts';
export * from './spatial.ts';
export * from './tree-store.ts';
export * from './layout.ts';
export * from './walls.ts';
export * from './work-sites.ts';
