import { describe, expect, it } from 'vitest';
import { TOTAL_OLIVES } from '../config/zones.ts';
import {
  DAWN_OLIVES,
  isGameComplete,
  lastOliveWaiting,
  pickLastOlive,
  progressionStep,
  timeOfDay,
  zoneProgress,
} from './progression.ts';
import { createTestContext, recordEvents } from './test-utils.ts';

describe('progressionStep', () => {
  it('reports each completed owned zone once', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'zoneCompleted');
    ctx.store.take(0, 500);
    progressionStep(ctx);
    progressionStep(ctx);
    expect(ctx.state.zonesCompleted).toEqual([0]);
    expect(events).toEqual([{ type: 'zoneCompleted', payload: { zone: 0 } }]);
  });

  it('reports milestones once when harvested passes them', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'milestone');
    ctx.state.stats.harvested = 999;
    progressionStep(ctx);
    expect(events).toHaveLength(0);
    ctx.state.stats.harvested = 2e6;
    progressionStep(ctx);
    progressionStep(ctx);
    expect(ctx.state.milestones).toEqual(['harvested-1k', 'harvested-10k', 'harvested-100k', 'harvested-1m']);
    expect(events).toHaveLength(4);
  });

  it('ends the game only when no olive is left and the load is delivered', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'gameCompleted');
    for (let id = 0; id < ctx.store.treeCount; id++) ctx.store.take(id, 1e6);
    ctx.state.owned.zones = 6;
    ctx.state.carried = 1;
    ctx.state.timePlayedS = 3600;
    expect(isGameComplete(ctx)).toBe(false);
    progressionStep(ctx);
    expect(ctx.state.completedAt).toBeNull();
    ctx.state.carried = 0;
    progressionStep(ctx);
    progressionStep(ctx);
    expect(ctx.state.completedAt).toBe(3600);
    expect(events).toEqual([{ type: 'gameCompleted', payload: { timeS: 3600 } }]);
    expect(ctx.state.zonesCompleted).toHaveLength(7);
  });

  it('sells the final storage at completion when the auto-sell contract is owned', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'sold', 'gameCompleted');
    for (let id = 0; id < ctx.store.treeCount; id++) ctx.store.take(id, 1e6);
    ctx.state.owned.zones = 6;
    ctx.state.owned.autoSell = true;
    ctx.state.storage = 40;
    progressionStep(ctx);
    expect(ctx.state.storage).toBe(0);
    expect(ctx.state.coins).toBe(40);
    expect(ctx.state.stats.earned).toBe(40);
    expect(events.map((e) => e.type)).toEqual(['sold', 'gameCompleted']);
  });

  it('leaves the final storage for a manual sale without the auto-sell contract', () => {
    const ctx = createTestContext();
    for (let id = 0; id < ctx.store.treeCount; id++) ctx.store.take(id, 1e6);
    ctx.state.owned.zones = 6;
    ctx.state.storage = 40;
    progressionStep(ctx);
    expect(ctx.state.completedAt).not.toBeNull();
    expect(ctx.state.storage).toBe(40);
  });
});

describe('zoneProgress', () => {
  it('goes from 0 to 1 as the zone empties', () => {
    const ctx = createTestContext();
    expect(zoneProgress(ctx.store, 0, 500)).toBe(0);
    ctx.store.take(0, 250);
    expect(zoneProgress(ctx.store, 0, 500)).toBe(0.5);
    expect(zoneProgress(ctx.store, 0, 0)).toBe(1);
  });
});

describe('pickLastOlive', () => {
  it('is refused before the end of the game', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'lastOlivePicked');
    expect(lastOliveWaiting(ctx.state)).toBe(false);
    expect(pickLastOlive(ctx)).toBe(false);
    expect(ctx.state.lastOlivePicked).toBe(false);
    expect(events).toHaveLength(0);
  });

  it('marks the final action once after the end, without touching the counters', () => {
    const ctx = createTestContext();
    const events = recordEvents(ctx, 'lastOlivePicked');
    for (let id = 0; id < ctx.store.treeCount; id++) ctx.store.take(id, 1e6);
    ctx.state.owned.zones = 6;
    ctx.state.timePlayedS = 4_000;
    progressionStep(ctx);
    const harvested = ctx.state.stats.harvested;
    expect(lastOliveWaiting(ctx.state)).toBe(true);
    expect(pickLastOlive(ctx)).toBe(true);
    expect(pickLastOlive(ctx)).toBe(false);
    expect(lastOliveWaiting(ctx.state)).toBe(false);
    expect(ctx.state.stats.harvested).toBe(harvested);
    expect(ctx.store.totalRemaining()).toBe(0);
    expect(events).toEqual([{ type: 'lastOlivePicked', payload: { timeS: 4_000 } }]);
  });
});

describe('timeOfDay', () => {
  it('runs from dawn to sunset on a log scale', () => {
    const total = 1e12;
    expect(timeOfDay(0, total)).toBe(0);
    expect(timeOfDay(total, total)).toBe(1);
    expect(timeOfDay(1e3, total)).toBeLessThan(timeOfDay(1e4, total));
    expect(timeOfDay(1e6, total)).toBeLessThan(timeOfDay(1e7, total));
    expect(timeOfDay(5, 0)).toBe(0);
  });

  it("holds the dawn until Grandpa's Tree is harvested", () => {
    expect(DAWN_OLIVES).toBe(500);
    expect(timeOfDay(1, TOTAL_OLIVES)).toBe(0);
    expect(timeOfDay(DAWN_OLIVES, TOTAL_OLIVES)).toBe(0);
    expect(timeOfDay(DAWN_OLIVES * 4, TOTAL_OLIVES)).toBeGreaterThan(0);
  });

  it('reaches midday in Zone 3, about halfway through the game', () => {
    // Z3 runs from 5.06 M to 205 M olives harvested (docs/ECONOMY.md § 3: bought at 19:15, Z4 at 31:27).
    expect(timeOfDay(5.06e6, TOTAL_OLIVES)).toBeLessThan(0.5);
    expect(timeOfDay(205e6, TOTAL_OLIVES)).toBeGreaterThan(0.5);
  });

  it('is the plain log curve without a dawn hold', () => {
    expect(timeOfDay(1e6, 1e12, 0)).toBeCloseTo(0.5, 2);
  });
});
