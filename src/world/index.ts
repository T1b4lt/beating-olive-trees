/**
 * The grove as data: deterministic layout, per-tree olive store and spatial queries. No rendering.
 *
 * Phase 1 provides the `TreeStore` interface and two in-memory stores; the layout and spatial queries arrive in
 * Phase 4. See docs/ARCHITECTURE.md for the module layout and dependency rules.
 */
export * from './aggregate-tree-store.ts';
export * from './memory-tree-store.ts';
export * from './tree-store.ts';
