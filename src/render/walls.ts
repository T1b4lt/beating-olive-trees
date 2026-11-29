/**
 * Ring walls, gates and outposts on screen (docs/GAME_DESIGN.md § 5.3). The geometry comes from `world/walls.ts`;
 * this module only draws it:
 *
 * - wall segments: one `InstancedMesh`, refilled with the segments within {@link WALL_DRAW_RADIUS_M} of the camera
 *   whenever the camera has moved far enough (fog hides the rest), each tilted to follow the ground;
 * - gates: pillars and leaves, all of them (24 gates); a zone's leaves swing open when it is owned;
 * - outposts: a mini hopper with a flag at N, E, S and W of every owned zone from Z3.
 */
import { Euler, Group, InstancedMesh, Matrix4, Quaternion, Vector3, type BufferGeometry, type Material } from 'three';
import { buildGateLeaf, buildGatePillar, buildOutpost, buildWallSegment } from '../assets/walls.ts';
import { deriveSeed } from '../core/rng.ts';
import type { GroveLayout, Outpost } from '../world/layout.ts';
import {
  forSegmentsNear,
  gates,
  GATE_WIDTH_M,
  visibleHalfAngle,
  wallRings,
  wallRotation,
  WALL_SEGMENT_M,
  type Gate,
  type WallRing,
} from '../world/walls.ts';

/** Wall segments are drawn within this distance of the camera. */
export const WALL_DRAW_RADIUS_M = 700;

/** How far the camera moves before the drawn segments are refilled. */
const REFILL_MOVE_M = 40;

/** How far the open gate leaves swing, in radians. */
const OPEN_SWING = Math.PI * 0.55;

/** Options for {@link createWalls}. */
export interface WallsOptions {
  readonly layout: GroveLayout;
  readonly seed: number;
  /** Shared vertex-coloured material. Owned by the caller. */
  readonly material: Material;
  readonly heightAt: (x: number, z: number) => number;
}

/** The walls layer. */
export interface Walls {
  readonly group: Group;
  readonly rings: readonly WallRing[];
  readonly gates: readonly Gate[];
  /** Refills the drawn segments around the camera (cheap when the camera has not moved far). */
  readonly update: (cameraX: number, cameraZ: number) => void;
  /** Opens the gates and shows the outposts of every zone up to `ownedZones`. */
  readonly setOwnedZones: (ownedZones: number) => void;
  /** Segments drawn right now. */
  readonly segmentCount: () => number;
  readonly dispose: () => void;
}

/** Creates the walls, gates and outposts. Add `group` to the scene. */
export function createWalls(options: WallsOptions): Walls {
  const { layout, material, heightAt } = options;
  const group = new Group();
  group.name = 'walls';
  const rings = wallRings(layout);
  const allGates = gates(layout);
  const geometries: BufferGeometry[] = [
    buildWallSegment(deriveSeed(options.seed, 'wall')),
    buildGatePillar(deriveSeed(options.seed, 'gate-pillar')),
    buildGateLeaf(deriveSeed(options.seed, 'gate-leaf')),
    buildOutpost(deriveSeed(options.seed, 'outpost')),
  ];
  const [segmentGeometry, pillarGeometry, leafGeometry, outpostGeometry] = geometries as [
    BufferGeometry,
    BufferGeometry,
    BufferGeometry,
    BufferGeometry,
  ];

  let segments = new InstancedMesh(segmentGeometry, material, 2048);
  const setupSegments = (mesh: InstancedMesh): void => {
    mesh.name = 'wall-segments';
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  setupSegments(segments);
  const pillars = new InstancedMesh(pillarGeometry, material, Math.max(1, allGates.length * 2));
  pillars.name = 'gate-pillars';
  pillars.receiveShadow = true;
  pillars.castShadow = true;
  const leaves = new InstancedMesh(leafGeometry, material, Math.max(1, allGates.length * 2));
  leaves.name = 'gate-leaves';
  leaves.castShadow = true;
  const outposts = new InstancedMesh(outpostGeometry, material, Math.max(1, layout.outposts.length));
  outposts.name = 'outposts';
  outposts.castShadow = true;
  outposts.receiveShadow = true;
  outposts.count = 0;
  group.add(pillars, leaves, outposts);

  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3(1, 1, 1);
  const euler = new Euler(0, 0, 0, 'YXZ');

  // Pillars stand at both sides of every gate opening.
  allGates.forEach((gate, g) => {
    for (const side of [-1, 1]) {
      const along = (side * (GATE_WIDTH_M / 2 + 0.1)) / gate.radius;
      const x = Math.cos(gate.angle + along) * gate.radius;
      const z = Math.sin(gate.angle + along) * gate.radius;
      rotation.setFromEuler(euler.set(0, wallRotation(gate.angle), 0));
      matrix.compose(position.set(x, heightAt(x, z), z), rotation, scale.set(1, 1, 1));
      pillars.setMatrixAt(g * 2 + (side < 0 ? 0 : 1), matrix);
    }
  });
  pillars.instanceMatrix.needsUpdate = true;
  pillars.computeBoundingSphere();

  const placeLeaves = (ownedZones: number): void => {
    allGates.forEach((gate, g) => {
      const open = gate.zone <= ownedZones;
      for (const side of [-1, 1]) {
        // The hinge sits next to the pillar; the leaf extends towards the middle of the opening.
        const along = (side * (GATE_WIDTH_M / 2 - 0.2)) / gate.radius;
        const x = Math.cos(gate.angle + along) * gate.radius;
        const z = Math.sin(gate.angle + along) * gate.radius;
        // Local +X along the wall points the same way as `side` grows; mirror the left leaf.
        const yaw = wallRotation(gate.angle) + (side > 0 ? Math.PI : 0) + (open ? side * OPEN_SWING : 0);
        rotation.setFromEuler(euler.set(0, yaw, 0));
        matrix.compose(position.set(x, heightAt(x, z), z), rotation, scale.set(1, 1, 1));
        leaves.setMatrixAt(g * 2 + (side < 0 ? 0 : 1), matrix);
      }
    });
    leaves.instanceMatrix.needsUpdate = true;
    leaves.computeBoundingSphere();
  };

  const placeOutposts = (ownedZones: number): void => {
    const shown: Outpost[] = layout.outposts.filter((o) => o.zone <= ownedZones);
    shown.forEach((o, i) => {
      // The ramp faces the base.
      rotation.setFromEuler(euler.set(0, Math.atan2(-o.x, -o.z), 0));
      matrix.compose(position.set(o.x, heightAt(o.x, o.z), o.z), rotation, scale.set(1, 1, 1));
      outposts.setMatrixAt(i, matrix);
    });
    outposts.count = shown.length;
    outposts.instanceMatrix.needsUpdate = true;
    if (shown.length > 0) outposts.computeBoundingSphere();
  };

  let filledAt = { x: Infinity, z: Infinity };
  const update = (cameraX: number, cameraZ: number): void => {
    if (Math.hypot(cameraX - filledAt.x, cameraZ - filledAt.z) < REFILL_MOVE_M) return;
    filledAt = { x: cameraX, z: cameraZ };
    const r = Math.hypot(cameraX, cameraZ);
    const angle = Math.atan2(cameraZ, cameraX);
    const placed: { x: number; z: number; angle: number; length: number }[] = [];
    for (const ring of rings) {
      const half = visibleHalfAngle(r, ring.radius, WALL_DRAW_RADIUS_M + REFILL_MOVE_M);
      if (half <= 0) continue;
      forSegmentsNear(ring, angle, half, (s) =>
        placed.push({
          x: Math.cos(s.angle) * ring.radius,
          z: Math.sin(s.angle) * ring.radius,
          angle: s.angle,
          length: s.length,
        }),
      );
    }
    if (placed.length > segments.instanceMatrix.count) {
      segments.removeFromParent();
      segments.dispose();
      segments = new InstancedMesh(segmentGeometry, material, Math.ceil(placed.length * 1.3));
      setupSegments(segments);
    }
    placed.forEach((s, i) => {
      // Follow the ground: the segment's ends set its height and tilt.
      const half = s.length / 2;
      const tx = -Math.sin(s.angle);
      const tz = Math.cos(s.angle);
      const h1 = heightAt(s.x - tx * half, s.z - tz * half);
      const h2 = heightAt(s.x + tx * half, s.z + tz * half);
      rotation.setFromEuler(euler.set(0, wallRotation(s.angle), 0));
      const tilt = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.atan2(h2 - h1, s.length));
      rotation.multiply(tilt);
      matrix.compose(position.set(s.x, (h1 + h2) / 2, s.z), rotation, scale.set(s.length / WALL_SEGMENT_M, 1, 1));
      segments.setMatrixAt(i, matrix);
    });
    segments.count = placed.length;
    segments.instanceMatrix.needsUpdate = true;
  };

  const setOwnedZones = (ownedZones: number): void => {
    placeLeaves(ownedZones);
    placeOutposts(ownedZones);
  };
  setOwnedZones(0);

  return {
    group,
    rings,
    gates: allGates,
    update,
    setOwnedZones,
    segmentCount: () => segments.count,
    dispose: () => {
      group.removeFromParent();
      for (const mesh of [segments, pillars, leaves, outposts]) mesh.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
