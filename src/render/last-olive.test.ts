import { describe, expect, it } from 'vitest';
import { BufferGeometry } from 'three';
import type { OliveSlot } from '../assets/olive-slots.ts';
import { EYE_HEIGHT_M } from '../config/player.ts';
import {
  canPickLastOlive,
  LANDING_DISTANCE_M,
  landingEye,
  lastOliveSpot,
  PICK_REACH_M,
  type LastOliveTree,
} from './last-olive.ts';

const tree: LastOliveTree = { x: 10, y: 0, z: -5, angle: 0, scale: 1, geometry: new BufferGeometry() };

const slot = (x: number, y: number, z: number, nx: number, nz: number): OliveSlot => ({
  x,
  y,
  z,
  nx,
  ny: 0,
  nz,
});

describe('lastOliveSpot', () => {
  it('picks a slot within hand height that faces the courtyard', () => {
    const slots = [
      slot(0, 2, -1.5, 0, -1), // faces away
      slot(0, 4.5, 1.5, 0, 1), // too high
      slot(0, 1.9, 1.5, 0, 1), // the one
      slot(1.5, 2, 0, 1, 0), // faces sideways
    ];
    const spot = lastOliveSpot(tree, slots, { x: 0, z: 3 });
    expect(spot?.position).toEqual({ x: 10, y: 1.9, z: -3.5 });
    expect(spot?.outward.z).toBeCloseTo(1);
  });

  it('turns and scales the slots with the tree', () => {
    const turned: LastOliveTree = { ...tree, angle: Math.PI / 2, scale: 2 };
    const spot = lastOliveSpot(turned, [slot(0, 1, 1, 0, 1)], { x: 1, z: 0 });
    // Local +Z turned a quarter round +Y is world +X.
    expect(spot?.position.x).toBeCloseTo(12);
    expect(spot?.position.y).toBeCloseTo(2);
    expect(spot?.position.z).toBeCloseTo(-5);
    expect(spot?.outward.x).toBeCloseTo(1);
  });

  it('falls back to the lowest slot, and to nothing without slots', () => {
    const spot = lastOliveSpot(tree, [slot(0, 5, 1, 0, 1), slot(0, 4, -1, 0, -1)], { x: 0, z: 1 });
    expect(spot?.position.y).toBe(4);
    expect(lastOliveSpot(tree, [], { x: 0, z: 1 })).toBeNull();
  });
});

describe('landingEye', () => {
  it('stands the player out from the olive, looking at it', () => {
    const spot = { position: { x: 1, y: 2, z: 0 }, outward: { x: 0, z: 1 } };
    const eye = landingEye(spot, () => 0.5);
    expect(eye.position).toEqual({ x: 1, y: 0.5 + EYE_HEIGHT_M, z: LANDING_DISTANCE_M });
    expect(eye.target).toEqual(spot.position);
    expect(canPickLastOlive(eye.position, { x: 0, y: 0, z: -1 }, spot.position)).toBe(true);
  });
});

describe('canPickLastOlive', () => {
  const eye = { x: 0, y: 1.7, z: 0 };
  it('needs the olive within reach and under the crosshair', () => {
    expect(canPickLastOlive(eye, { x: 0, y: 0, z: -1 }, { x: 0, y: 1.7, z: -1.5 })).toBe(true);
    expect(canPickLastOlive(eye, { x: 1, y: 0, z: 0 }, { x: 0, y: 1.7, z: -1.5 })).toBe(false);
    expect(canPickLastOlive(eye, { x: 0, y: 0, z: -1 }, { x: 0, y: 1.7, z: -(PICK_REACH_M + 0.1) })).toBe(false);
    expect(canPickLastOlive(eye, { x: 0, y: 0, z: -1 }, eye)).toBe(true);
  });
});
