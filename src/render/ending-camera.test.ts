import { describe, expect, it } from 'vitest';
import {
  aerialPose,
  ENDING_FLIGHT_S,
  ENDING_HOLD_S,
  ENDING_RISE_S,
  endingCameraAt,
  endingPhase,
  heightBlend,
  lookAngles,
  orbit,
  smootherstep,
  type EndingFlight,
} from './ending-camera.ts';

const ground = (x: number): number => (x > 1_000 ? 40 : 0);

const flight: EndingFlight = {
  start: { position: { x: 100, y: 1.7, z: 50 }, target: { x: 100, y: 1.7, z: 20 } },
  aerial: aerialPose(9_000, 250),
  landing: { position: { x: 0, y: 1.7, z: 2 }, target: { x: 0, y: 2, z: 0.8 } },
  heightAt: ground,
};

describe('ending camera flight', () => {
  it('rises, holds and comes down in order', () => {
    expect(endingPhase(0)).toBe('rise');
    expect(endingPhase(ENDING_RISE_S)).toBe('hold');
    expect(endingPhase(ENDING_RISE_S + ENDING_HOLD_S)).toBe('descent');
    expect(endingPhase(ENDING_FLIGHT_S)).toBe('done');
    expect(ENDING_RISE_S).toBe(10);
  });

  it("starts at the player's eyes and ends at the landing", () => {
    expect(endingCameraAt(flight, 0)).toEqual(flight.start);
    const end = endingCameraAt(flight, ENDING_FLIGHT_S - 1e-9);
    expect(end.position.x).toBeCloseTo(flight.landing.position.x, 3);
    expect(end.position.y).toBeCloseTo(flight.landing.position.y, 3);
    expect(end.position.z).toBeCloseTo(flight.landing.position.z, 3);
    expect(endingCameraAt(flight, ENDING_FLIGHT_S + 5)).toEqual(flight.landing);
  });

  it('reaches the aerial view at the end of the rise, then drifts round the grove', () => {
    const top = endingCameraAt(flight, ENDING_RISE_S);
    expect(top.position.x).toBeCloseTo(flight.aerial.position.x, 3);
    expect(top.position.y).toBeCloseTo(flight.aerial.position.y, 3);
    const later = endingCameraAt(flight, ENDING_RISE_S + ENDING_HOLD_S - 1e-9);
    expect(Math.hypot(later.position.x, later.position.z)).toBeCloseTo(
      Math.hypot(flight.aerial.position.x, flight.aerial.position.z),
      3,
    );
    expect(later.position.x).not.toBeCloseTo(top.position.x, 0);
  });

  it('first goes straight up out of the head, without a jump', () => {
    const a = endingCameraAt(flight, 1);
    expect(a.position.x).toBeCloseTo(100, 3);
    expect(a.position.z).toBeCloseTo(50, 3);
    expect(a.position.y).toBeGreaterThan(1.7);
    let previous = 1.7;
    for (let t = 0.1; t < ENDING_RISE_S; t += 0.1) {
      const y = endingCameraAt(flight, t).position.y;
      expect(y).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = y;
    }
  });

  it('looks over the grove towards the sunset from high above it', () => {
    const pose = aerialPose(9_000, 250);
    expect(pose.position.y).toBeGreaterThan(5_000);
    // The camera stands opposite the sun (east-north-east of the centre for a sun in the west-south-west).
    expect(pose.position.x).toBeGreaterThan(0);
    expect(pose.target.x).toBeLessThan(0);
    const { pitch } = lookAngles(pose.position, pose.target);
    expect(pitch).toBeLessThan(-0.3);
    expect(pitch).toBeGreaterThan(-1);
  });
});

describe('helpers', () => {
  it('eases with smootherstep', () => {
    expect(smootherstep(-1)).toBe(0);
    expect(smootherstep(0.5)).toBe(0.5);
    expect(smootherstep(2)).toBe(1);
  });

  it('blends heights geometrically', () => {
    expect(heightBlend(2, 2_000, 0)).toBe(2);
    expect(heightBlend(2, 2_000, 1)).toBeCloseTo(2_000);
    expect(heightBlend(2, 2_000, 0.5)).toBeCloseTo(Math.sqrt(4_000));
    expect(heightBlend(0, 100, 0)).toBe(1);
  });

  it('orbits round the origin', () => {
    const turned = orbit({ position: { x: 10, y: 5, z: 0 }, target: { x: 0, y: 0, z: 0 } }, Math.PI / 2);
    expect(turned.position.x).toBeCloseTo(0);
    expect(turned.position.z).toBeCloseTo(10);
    expect(turned.position.y).toBe(5);
  });

  it('gives the controller angles towards a point', () => {
    // Yaw 0 looks along -Z; pitch is positive upwards.
    const ahead = lookAngles({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: -5 });
    expect(ahead.yaw).toBeCloseTo(0);
    expect(ahead.pitch).toBeCloseTo(0);
    expect(lookAngles({ x: 0, y: 0, z: 0 }, { x: 0, y: 5, z: -5 }).pitch).toBeCloseTo(Math.PI / 4);
    expect(lookAngles({ x: 0, y: 0, z: 0 }, { x: -5, y: 0, z: 0 }).yaw).toBeCloseTo(Math.PI / 2);
  });
});
