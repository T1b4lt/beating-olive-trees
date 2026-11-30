import { describe, expect, it } from 'vitest';
import { WORKERS } from '../config/workers.ts';
import { buildCrew, buildPerson, CREW_KINDS } from './characters.ts';
import { hasInvalidPositions, triangleCount } from './geometry.ts';

describe('characters', () => {
  it.each(['stand', 'pick', 'pole'] as const)('a %s person is about 1.75 m tall and low-poly', (pose) => {
    const person = buildPerson(3, pose);
    expect(hasInvalidPositions(person)).toBe(false);
    expect(triangleCount(person)).toBeLessThan(300);
    expect(person.boundingBox?.max.y).toBeGreaterThan(1.6);
    expect(person.boundingBox?.min.y).toBeGreaterThanOrEqual(-0.01);
  });

  it('has a crew for each real worker type', () => {
    expect(CREW_KINDS).toHaveLength(4);
    expect(WORKERS.slice(0, 4).map((w) => w.id)).toEqual(['A1', 'A2', 'A3', 'A4']);
  });

  it.each(CREW_KINDS)('the %s crew is valid and within budget', (kind) => {
    const crew = buildCrew(kind, 5);
    expect(hasInvalidPositions(crew)).toBe(false);
    expect(triangleCount(crew)).toBeLessThan(5000);
  });
});
