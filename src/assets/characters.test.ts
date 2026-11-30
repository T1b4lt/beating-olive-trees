import { describe, expect, it } from 'vitest';
import { WORKERS } from '../config/workers.ts';
import {
  buildCrew,
  buildDrone,
  buildGhost,
  buildNaniteMist,
  buildPerson,
  CREW_KINDS,
  isMistCrew,
} from './characters.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';

describe('characters', () => {
  it.each(['stand', 'pick', 'pole'] as const)('a %s person is about 1.75 m tall and low-poly', (pose) => {
    const person = buildPerson(3, pose);
    expect(hasInvalidPositions(person)).toBe(false);
    expect(triangleCount(person)).toBeLessThan(300);
    expect(person.boundingBox?.max.y).toBeGreaterThan(1.6);
    expect(person.boundingBox?.min.y).toBeGreaterThanOrEqual(-0.01);
  });

  it('has a crew for each worker type, and only the nanites are a mist', () => {
    expect(CREW_KINDS).toHaveLength(WORKERS.length);
    expect(CREW_KINDS.filter(isMistCrew)).toEqual(['nanite']);
  });

  it('builds small drones and white ghosts', () => {
    const drone = buildDrone(2);
    expect(hasInvalidPositions(drone)).toBe(false);
    expect(triangleCount(drone)).toBeLessThan(200);
    const ghost = buildGhost(4);
    expect(hasInvalidPositions(ghost)).toBe(false);
    expect(ghost.boundingBox?.max.y).toBeGreaterThan(4);
    expect(new Set(ghost.getAttribute('color').array)).toEqual(new Set([1]));
  });

  it('spreads the nanite mist over the canopy', () => {
    const mist = buildNaniteMist(3, 400, 9, 5);
    const p = mist.getAttribute('position');
    expect(p.count).toBe(400);
    for (let i = 0; i < p.count; i++) {
      expect(Math.hypot(p.getX(i), p.getZ(i))).toBeLessThanOrEqual(9);
      expect(p.getY(i)).toBeGreaterThanOrEqual(1.5);
      expect(p.getY(i)).toBeLessThanOrEqual(6.5);
    }
  });

  it.each(CREW_KINDS)('the %s crew is valid and within budget', (kind) => {
    const crew = buildCrew(kind, 5);
    expect(hasInvalidPositions(crew)).toBe(false);
    expect(triangleCount(crew)).toBeLessThan(5000);
  });
});
