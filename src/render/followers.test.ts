import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import { CARRYING } from '../config/carrying.ts';
import {
  CARRIERS,
  carrierFor,
  createFollowers,
  createTrail,
  followerSegments,
  heapScale,
  TRAIL_LENGTH_M,
  TRAIL_SPACING_M,
  trailPush,
  trailSample,
} from './followers.ts';

describe('carriers', () => {
  it('draws nothing for the worn gear and a follower from the wheelbarrow on', () => {
    expect(CARRIERS).toHaveLength(CARRYING.length);
    expect(carrierFor(0)).toBeNull();
    expect(carrierFor(3)).toBeNull();
    expect(carrierFor(4)).toBe('wheelbarrow');
    expect(carrierFor(5)).toBe('mule');
    expect(carrierFor(6)).toBe('tractor-trailer');
    expect(carrierFor(7)).toBe('truck');
    expect(carrierFor(8)).toBe('road-train');
    expect(carrierFor(99)).toBeNull();
  });
});

describe('trail', () => {
  it('starts as a straight line behind the player', () => {
    const trail = createTrail(0, 0, 0, 10); // facing north (−Z): behind is +Z
    const p = trailSample(trail, 0, 0, 4);
    expect(p.x).toBeCloseTo(0);
    expect(p.z).toBeCloseTo(4);
  });

  it('drops breadcrumbs as the player moves and trims the old ones', () => {
    const trail = createTrail(0, 0, 0, 1);
    const before = trail.xs.length;
    trailPush(trail, 0, -0.1);
    expect(trail.xs).toHaveLength(before); // too close
    for (let z = 0; z > -200; z -= 0.5) trailPush(trail, 0, z);
    expect(trail.xs.length).toBeLessThanOrEqual(Math.ceil(TRAIL_LENGTH_M / TRAIL_SPACING_M) + 2);
  });

  it('samples along the path round a corner, and stops at its oldest point', () => {
    const trail = { xs: [10, 10, 0], zs: [10, 0, 0] }; // walked from (10, 10) to (10, 0), then west to (0, 0)
    expect(trailSample(trail, 0, 0, 5)).toEqual({ x: 5, z: 0 });
    const round = trailSample(trail, 0, 0, 13);
    expect(round.x).toBeCloseTo(10);
    expect(round.z).toBeCloseTo(3);
    expect(trailSample(trail, 0, 0, 100)).toEqual({ x: 10, z: 10 });
  });

  it('chains cars behind each other, facing along the path', () => {
    const trail = createTrail(0, 0, 0, 40);
    const cars = followerSegments(trail, 0, 0, [6, 6], 2, 1);
    expect(cars).toHaveLength(2);
    expect(cars[0]?.z).toBeCloseTo(5); // 2 m gap + half of 6 m
    expect(cars[1]?.z).toBeCloseTo(12); // 2 + 6 + 1 + 3
    // Facing the player (north, −Z): yaw π.
    expect(Math.abs(cars[0]?.yaw ?? 0)).toBeCloseTo(Math.PI);
  });
});

describe('heapScale', () => {
  it('hides an empty heap and grows to full size', () => {
    expect(heapScale(0)).toBe(0);
    expect(heapScale(0.5)).toBeGreaterThan(0.35);
    expect(heapScale(1)).toBe(1);
    expect(heapScale(5)).toBe(1);
  });
});

describe('createFollowers', () => {
  it('shows the carrier of the carrying gear and hides it while hovering', () => {
    const followers = createFollowers(1, new MeshStandardMaterial(), () => 0);
    followers.reset(0, 0, 0);
    const frame = { x: 0, z: 0, yaw: 0, carrying: 8, fill: 0.5, visible: true };
    followers.update(frame);
    expect(followers.kind()).toBe('road-train');
    expect(followers.group.children).toHaveLength(3);
    followers.update({ ...frame, carrying: 4 });
    expect(followers.kind()).toBe('wheelbarrow');
    // The wheelbarrow is in front (north).
    expect(followers.group.children[0]?.position.z).toBeLessThan(0);
    followers.update({ ...frame, visible: false });
    expect(followers.group.children).toHaveLength(0);
    followers.dispose();
  });
});
