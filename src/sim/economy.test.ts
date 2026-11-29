import { describe, expect, it } from 'vitest';
import { createInitialState } from './state.ts';
import {
  canAfford,
  carryCapacity,
  itemAt,
  movementSpeed,
  netMultiplier,
  pricePerOlive,
  toolRate,
  totalWorkerRefund,
  workerPrice,
  workerRefund,
  workerRate,
} from './economy.ts';

describe('economy', () => {
  it('multiplies the base price by every owned value upgrade', () => {
    const state = createInitialState();
    expect(pricePerOlive(state)).toBe(1);
    state.owned.value = 2;
    expect(pricePerOlive(state)).toBe(3);
    state.owned.value = 6;
    expect(pricePerOlive(state)).toBeCloseTo(112.5);
  });

  it('applies nets only to tools from the vara onward', () => {
    const state = createInitialState();
    state.owned.net = 2;
    expect(netMultiplier(state)).toBe(3);
    state.owned.tool = 2;
    expect(toolRate(state, 1)).toBe(10);
    expect(toolRate(state, 2)).toBe(180);
    expect(toolRate(state)).toBe(2); // equipped bare hands
  });

  it('sums worker rates and grows worker prices by 1.15 per unit', () => {
    const state = createInitialState();
    state.owned.workers[0] = 3;
    state.owned.workers[1] = 2;
    expect(workerRate(state)).toBe(3 * 4 + 2 * 120);
    expect(workerPrice(0, 0)).toBe(150);
    expect(workerPrice(0, 1)).toBeCloseTo(172.5);
    expect(workerPrice(0, 10)).toBeCloseTo(150 * 1.15 ** 10);
  });

  it('reads capacity and speed from the current gear', () => {
    const state = createInitialState();
    expect(carryCapacity(state)).toBe(100);
    expect(movementSpeed(state)).toBe(4);
    state.owned.carrying = 10;
    expect(carryCapacity(state)).toBe(Infinity);
  });

  it('checks affordability inclusively', () => {
    const state = createInitialState();
    state.coins = 40;
    expect(canAfford(state, 40)).toBe(true);
    expect(canAfford(state, 40.01)).toBe(false);
  });

  it('throws on out-of-range indices', () => {
    expect(() => itemAt([1, 2], 2)).toThrow(RangeError);
    expect(() => workerPrice(99, 0)).toThrow(RangeError);
  });

  it('refunds half the price paid for the last worker unit', () => {
    expect(workerRefund(0, 0)).toBe(0);
    expect(workerRefund(0, 1)).toBe(75);
    expect(workerRefund(0, 2)).toBeCloseTo(172.5 / 2);
    expect(workerRefund(1, 5)).toBeCloseTo(workerPrice(1, 4) / 2);
    const state = createInitialState();
    expect(totalWorkerRefund(state)).toBe(0);
    state.owned.workers[0] = 2;
    state.owned.workers[1] = 1;
    expect(totalWorkerRefund(state)).toBeCloseTo(75 + 172.5 / 2 + 15_000 / 2);
  });
});
