import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED, SAVE_VERSION } from '../config/constants.ts';
import { WORKERS } from '../config/workers.ts';
import { createInitialState } from './state.ts';

describe('createInitialState', () => {
  it('starts a new game with Z0 and the starting gear', () => {
    const state = createInitialState();
    expect(state.version).toBe(SAVE_VERSION);
    expect(state.seed).toBe(DEFAULT_SEED);
    expect(state.coins).toBe(0);
    expect(state.carried).toBe(0);
    expect(state.owned).toMatchObject({ zones: 0, tool: 0, equippedTool: 0, net: 0, carrying: 0, value: 0 });
    expect(state.owned.workers).toEqual(WORKERS.map(() => 0));
    expect(state.completedAt).toBeNull();
  });

  it('accepts a seed and returns independent objects', () => {
    const a = createInitialState({ seed: 7 });
    const b = createInitialState();
    a.owned.workers[0] = 3;
    expect(a.seed).toBe(7);
    expect(b.owned.workers[0]).toBe(0);
  });

  it('survives a JSON round trip unchanged (it is plain data)', () => {
    const state = createInitialState();
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  });
});
