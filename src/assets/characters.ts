/**
 * Characters and worker crews (docs/ART_DIRECTION.md § 4 "Vehicles, characters and effects", docs/UPGRADES.md § 5):
 * blocky people (boxes, a capsule head and a straw hat) and the merged groups that stand for each worker type at
 * the tree they work on. Every crew is built around a tree's trunk at the origin (ground at y = 0), so the renderer
 * only moves and turns one mesh per crew. Units are metres.
 */
import { BoxGeometry, CapsuleGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import { mulberry32, randomRange } from '../core/rng.ts';
import { mergeParts, part, segment, shade } from './geometry.ts';
import { PALETTE, SUPPORT_COLORS } from './palette.ts';
import { buildFarmTrailer, buildShakerTractor, buildStraddleHarvester } from './vehicles.ts';

/** What a person is doing (changes the arms). */
export type PersonPose = 'stand' | 'pick' | 'pole';

/** The worker types drawn in Phase 5 (A1–A4). */
export type CrewKind = 'labourer' | 'crew' | 'mechanised' | 'convoy';

/** The crew of each worker index (A1 … A4); robots, drones and nanites arrive in Phase 6. */
export const CREW_KINDS: readonly CrewKind[] = ['labourer', 'crew', 'mechanised', 'convoy'];

/** A blocky person standing at the origin, facing +Z, about 1.75 m tall. */
export function buildPerson(seed: number, pose: PersonPose): BufferGeometry {
  const rng = mulberry32(seed);
  const shirt = rng() < 0.5 ? SUPPORT_COLORS.shirtWhite : SUPPORT_COLORS.shirtCheck;
  const skin = shade(SUPPORT_COLORS.skin, randomRange(rng, 0.8, 1.05));
  const parts: BufferGeometry[] = [
    // Legs, body, head and the straw hat.
    part(new BoxGeometry(0.14, 0.8, 0.16), SUPPORT_COLORS.trousers, { position: [-0.1, 0.4, 0] }),
    part(new BoxGeometry(0.14, 0.8, 0.16), SUPPORT_COLORS.trousers, { position: [0.1, 0.4, 0] }),
    part(new BoxGeometry(0.42, 0.6, 0.24), shirt, { position: [0, 1.1, 0] }),
    part(new CapsuleGeometry(0.11, 0.08, 2, 6), skin, { position: [0, 1.56, 0] }),
    part(new CylinderGeometry(0.24, 0.26, 0.03, 8), SUPPORT_COLORS.strawHat, { position: [0, 1.68, 0] }),
    part(new CylinderGeometry(0.11, 0.13, 0.1, 8), SUPPORT_COLORS.strawHat, { position: [0, 1.73, 0] }),
  ];
  for (const side of [-1, 1]) {
    const shoulder: [number, number, number] = [side * 0.27, 1.32, 0];
    // Picking reaches one arm up; a pole holds both arms forward and up.
    const hand: [number, number, number] =
      pose === 'stand'
        ? [side * 0.3, 0.78, 0.05]
        : pose === 'pick' && side > 0
          ? [0.25, 1.95, 0.25]
          : [side * 0.12, 1.45, 0.45];
    parts.push(segment(shoulder, hand, 0.06, 0.05, 4, shirt));
  }
  return mergeParts(parts);
}

/** Moves and turns a part (mutates it): rotate around Y by `yaw`, then translate. */
function placed(geometry: BufferGeometry, x: number, y: number, z: number, yaw = 0): BufferGeometry {
  geometry.rotateY(yaw);
  geometry.translate(x, y, z);
  return geometry;
}

/** A wooden ladder leaning on the trunk from +Z, its foot `foot` metres out. */
function ladder(foot: number, height: number): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    parts.push(segment([side * 0.22, 0, foot], [side * 0.18, height, 0.35], 0.03, 0.03, 4, SUPPORT_COLORS.wood));
  }
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const z = foot + (0.35 - foot) * t;
    parts.push(segment([-0.2, height * t, z], [0.2, height * t, z], 0.02, 0.02, 3, SUPPORT_COLORS.woodLight));
  }
  return parts;
}

/** A flat net sheet on the ground around the trunk (a square, for the crews). */
function groundNet(size: number, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  return part(new BoxGeometry(size, 0.02, size), shade(PALETTE.net, randomRange(rng, 0.85, 1)), {
    position: [0, 0.02, 0],
    rotation: [0, randomRange(rng, 0, Math.PI), 0],
  });
}

/** A long pole held by a crew member (from the hands into the canopy). */
function crewPole(x: number, z: number, yaw: number): BufferGeometry {
  const pole = segment([0, 1.45, 0.45], [0, 4.2, 2.4], 0.025, 0.018, 5, SUPPORT_COLORS.woodLight);
  return placed(pole, x, 0, z, yaw);
}

/** The worker group of a kind, around a trunk at the origin. */
export function buildCrew(kind: CrewKind, seed: number): BufferGeometry {
  const rng = mulberry32(seed);
  const parts: BufferGeometry[] = [];
  switch (kind) {
    case 'labourer': {
      // A day labourer up a ladder, picking, and a wicker basket at its foot.
      parts.push(...ladder(1.3, 2.4));
      parts.push(placed(buildPerson(seed + 1, 'pick'), 0, 1.1, 0.95, Math.PI));
      parts.push(
        part(new CylinderGeometry(0.28, 0.22, 0.35, 8), SUPPORT_COLORS.strawHat, { position: [0.7, 0.18, 1.4] }),
      );
      break;
    }
    case 'crew': {
      // Four people with poles round the tree, on a net.
      parts.push(groundNet(7, seed + 2));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + randomRange(rng, -0.3, 0.3);
        const r = 2.6;
        const x = Math.sin(a) * r;
        const z = Math.cos(a) * r;
        // Facing the trunk: local +Z towards the origin.
        const yaw = a + Math.PI;
        parts.push(placed(buildPerson(seed + 3 + i, 'pole'), x, 0, z, yaw));
        parts.push(crewPole(x, z, yaw));
      }
      break;
    }
    case 'mechanised': {
      // A tractor whose shaker clamps the trunk (its clamp head sits 2.3 m right and 1 m ahead of the tractor), and
      // a trailer beside it.
      parts.push(placed(buildShakerTractor(seed + 4), -2.3, 0, -1.0));
      parts.push(placed(buildFarmTrailer(seed + 5), -4.6, 0, -1.5));
      parts.push(groundNet(6, seed + 6));
      break;
    }
    case 'convoy': {
      // A straddle harvester over the row, and two shaker tractors working the trees beside it.
      parts.push(placed(buildStraddleHarvester(seed + 7), 0, 0, 0));
      parts.push(placed(buildShakerTractor(seed + 8), 4.5, 0, -6, 0));
      parts.push(placed(buildShakerTractor(seed + 9), -4.5, 0, 7, Math.PI));
      parts.push(placed(buildFarmTrailer(seed + 10), 6.5, 0, 2, 0));
      break;
    }
  }
  return mergeParts(parts);
}
