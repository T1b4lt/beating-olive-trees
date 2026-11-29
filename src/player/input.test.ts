import { describe, expect, it } from 'vitest';
import { clampMouseDelta, intentFromKeys } from './input.ts';

const held = (...codes: string[]) => {
  const set = new Set(codes);
  return (code: string) => set.has(code);
};

describe('intentFromKeys', () => {
  it('is idle with no keys', () => {
    expect(intentFromKeys(held())).toEqual({ forward: 0, right: 0, sprint: false, jump: false });
  });

  it('maps WASD, arrows, Shift and Space', () => {
    expect(intentFromKeys(held('KeyW', 'KeyD', 'ShiftLeft', 'Space'))).toEqual({
      forward: 1,
      right: 1,
      sprint: true,
      jump: true,
    });
    expect(intentFromKeys(held('ArrowDown', 'ArrowLeft'))).toMatchObject({ forward: -1, right: -1 });
  });

  it('cancels opposite keys', () => {
    expect(intentFromKeys(held('KeyW', 'KeyS', 'KeyA', 'KeyD'))).toMatchObject({ forward: 0, right: 0 });
  });
});

describe('clampMouseDelta', () => {
  it('clamps spikes and drops non-finite values', () => {
    expect(clampMouseDelta(12)).toBe(12);
    expect(clampMouseDelta(5000)).toBe(300);
    expect(clampMouseDelta(-5000)).toBe(-300);
    expect(clampMouseDelta(Number.NaN)).toBe(0);
  });
});
