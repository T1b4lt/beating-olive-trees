/**
 * The grove as data: deterministic layout, per-tree olive store and spatial queries. No rendering.
 *
 * Phase 1 provides the `TreeStore` interface and two in-memory stores. Phase 3 adds the registry of the trees placed
 * around the base and a ray query on them; the full layout and chunked spatial queries arrive in Phase 4.
 *
 * See docs/ARCHITECTURE.md for the module layout and dependency rules.
 */
export * from './aggregate-tree-store.ts';
export * from './memory-tree-store.ts';
export * from './spatial.ts';
export * from './tree-registry.ts';
export * from './tree-store.ts';
