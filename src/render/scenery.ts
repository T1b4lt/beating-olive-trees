/**
 * Zone scenery on screen (docs/GAME_DESIGN.md § 5.2, data in `world/scenery.ts`): the Z1 well and field walls and
 * the Z2 chapel as one static merged mesh, and the Z4 terrace walls as one instanced mesh refilled round the camera
 * (like the ring walls). The scenery stands from the start, so the zones beyond the gates show what they hold before
 * they are bought.
 */
import {
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { buildChapel, buildWell } from '../assets/buildings.ts';
import { mergeParts } from '../assets/geometry.ts';
import { buildWallSegment } from '../assets/walls.ts';
import { deriveSeed } from '../core/rng.ts';
import type { GroveLayout } from '../world/layout.ts';
import { createTerraceIndex, landmarkYaw, type WallPiece } from '../world/scenery.ts';
import { wallRotation, WALL_SEGMENT_M } from '../world/walls.ts';

/** Terrace walls are drawn within this distance of the camera, and refilled after it moves this far. */
export const TERRACE_DRAW_RADIUS_M = 350;
const REFILL_MOVE_M = 40;

/** Terrace walls are lower than the ring walls (a retaining wall seen from the upper side). */
const TERRACE_HEIGHT_SCALE = 0.6;

/** Options for {@link createScenery}. */
export interface SceneryOptions {
  readonly layout: GroveLayout;
  readonly seed: number;
  /** The shared vertex-coloured material (owned by the caller). */
  readonly material: Material;
  readonly heightAt: (x: number, z: number) => number;
  /** The Z1 field walls (`fieldWalls` in `world/scenery.ts`). */
  readonly fieldWalls: readonly WallPiece[];
}

/** The scenery layer. */
export interface Scenery {
  readonly group: Group;
  /** Refills the terrace walls round the camera (cheap when the camera has not moved far). */
  readonly update: (cameraX: number, cameraZ: number) => void;
  /** Terrace pieces drawn right now. */
  readonly terraceCount: () => number;
  readonly dispose: () => void;
}

/** Creates the zone scenery. Add `group` to the scene. */
export function createScenery(options: SceneryOptions): Scenery {
  const { layout, seed, material, heightAt } = options;
  const group = new Group();
  group.name = 'scenery';
  const geometries: BufferGeometry[] = [];

  // Static pieces: landmarks and field walls, merged.
  const statics: BufferGeometry[] = [];
  for (const landmark of layout.landmarks) {
    const asset =
      landmark.kind === 'chapel'
        ? buildChapel(deriveSeed(seed, 'chapel'))
        : buildWell(deriveSeed(seed, `landmark-well-${landmark.zone}`));
    asset.geometry.rotateY(landmarkYaw(landmark));
    asset.geometry.translate(landmark.x, heightAt(landmark.x, landmark.z), landmark.z);
    statics.push(asset.geometry);
  }
  options.fieldWalls.forEach((wall, i) => {
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
    const pieces = Math.max(1, Math.round(length / WALL_SEGMENT_M));
    for (let k = 0; k < pieces; k++) {
      const t = (k + 0.5) / pieces;
      const x = wall.x1 + (wall.x2 - wall.x1) * t;
      const z = wall.z1 + (wall.z2 - wall.z1) * t;
      const segment = buildWallSegment(deriveSeed(seed, `field-wall-${i}-${k}`));
      segment.scale(length / pieces / WALL_SEGMENT_M, 1, 1);
      // The segment runs along local X; turn it along the wall (radial).
      segment.rotateY(-Math.atan2(wall.z2 - wall.z1, wall.x2 - wall.x1));
      segment.translate(x, heightAt(x, z), z);
      statics.push(segment);
    }
  });
  if (statics.length > 0) {
    const merged = mergeParts(statics);
    geometries.push(merged);
    const mesh = new Mesh(merged, material);
    mesh.name = 'scenery-static';
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Terraces: instanced pieces round the camera.
  const terraces = createTerraceIndex(layout);
  const terraceGeometry = buildWallSegment(deriveSeed(seed, 'terrace'));
  geometries.push(terraceGeometry);
  let mesh = new InstancedMesh(terraceGeometry, material, 1024);
  const setup = (m: InstancedMesh): void => {
    m.name = 'terrace-walls';
    m.count = 0;
    m.frustumCulled = false;
    m.receiveShadow = true;
    group.add(m);
  };
  setup(mesh);
  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const tilt = new Quaternion();
  const scale = new Vector3();
  const euler = new Euler(0, 0, 0, 'YXZ');
  const axisZ = new Vector3(0, 0, 1);
  let filledAt = { x: Infinity, z: Infinity };

  return {
    group,
    update: (cameraX, cameraZ) => {
      if (Math.hypot(cameraX - filledAt.x, cameraZ - filledAt.z) < REFILL_MOVE_M) return;
      filledAt = { x: cameraX, z: cameraZ };
      const pieces: { x: number; z: number; angle: number; length: number }[] = [];
      terraces.forPiecesNear(cameraX, cameraZ, TERRACE_DRAW_RADIUS_M + REFILL_MOVE_M, (p) => pieces.push(p));
      if (pieces.length > mesh.instanceMatrix.count) {
        mesh.removeFromParent();
        mesh.dispose();
        mesh = new InstancedMesh(terraceGeometry, material, Math.ceil(pieces.length * 1.3));
        setup(mesh);
      }
      pieces.forEach((p, i) => {
        // Follow the ground along the arc, like the ring walls.
        const half = p.length / 2;
        const tx = -Math.sin(p.angle);
        const tz = Math.cos(p.angle);
        const h1 = heightAt(p.x - tx * half, p.z - tz * half);
        const h2 = heightAt(p.x + tx * half, p.z + tz * half);
        rotation.setFromEuler(euler.set(0, wallRotation(p.angle), 0));
        rotation.multiply(tilt.setFromAxisAngle(axisZ, Math.atan2(h2 - h1, p.length)));
        matrix.compose(
          position.set(p.x, (h1 + h2) / 2, p.z),
          rotation,
          scale.set(p.length / WALL_SEGMENT_M, TERRACE_HEIGHT_SCALE, 1),
        );
        mesh.setMatrixAt(i, matrix);
      });
      mesh.count = pieces.length;
      mesh.instanceMatrix.needsUpdate = true;
    },
    terraceCount: () => mesh.count,
    dispose: () => {
      group.removeFromParent();
      mesh.dispose();
      for (const geometry of geometries) geometry.dispose();
    },
  };
}
