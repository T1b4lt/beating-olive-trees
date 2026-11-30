import { describe, expect, it } from 'vitest';
import { CARRYING } from './carrying.ts';
import { LAND } from './land.ts';
import { MILESTONES } from './milestones.ts';
import { MOVEMENT } from './movement.ts';
import { NETS } from './nets.ts';
import { detectLanguage, parseLanguage } from './settings.ts';
import { TOOLS } from './tools.ts';
import { AUTO_SELL, VALUES } from './value.ts';
import { WORKERS } from './workers.ts';
import { TOTAL_OLIVES, TOTAL_TREES, ZONES } from './zones.ts';

const sequences = { TOOLS, NETS, CARRYING, MOVEMENT, VALUES, LAND, WORKERS };

describe('zones', () => {
  it('match the totals in the design document', () => {
    expect(TOTAL_TREES).toBe(3_158_421);
    expect(TOTAL_OLIVES).toBe(6_207_705_060_500);
    ZONES.forEach((zone, i) => {
      expect(zone.index).toBe(i);
      expect(zone.id).toBe(`Z${i}`);
    });
  });

  it('fit per-tree olives in a Uint32Array and totals in safe integers', () => {
    for (const zone of ZONES) expect(zone.olivesPerTree).toBeLessThan(2 ** 32);
    expect(Number.isSafeInteger(TOTAL_OLIVES)).toBe(true);
  });
});

describe('item tables', () => {
  it('use unique ids across the whole catalogue', () => {
    const ids = [...Object.values(sequences).flat(), AUTO_SELL].map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it.each(Object.entries(sequences))('%s are sorted by price and unlock zone', (_name, items) => {
    for (let i = 1; i < items.length; i++) {
      const prev = items[i - 1];
      const item = items[i];
      if (!prev || !item) continue;
      expect(item.price).toBeGreaterThan(prev.price);
      expect(item.unlockZone).toBeGreaterThanOrEqual(prev.unlockZone);
      expect(item.unlockZone).toBeLessThan(ZONES.length);
    }
  });

  it('give starting gear for free and charge for everything else', () => {
    expect(TOOLS[0]?.price).toBe(0);
    expect(CARRYING[0]?.price).toBe(0);
    expect(MOVEMENT[0]?.price).toBe(0);
    const paid = [...TOOLS.slice(1), ...NETS, ...CARRYING.slice(1), ...MOVEMENT.slice(1), ...VALUES, ...WORKERS];
    for (const item of paid) expect(item.price).toBeGreaterThan(0);
  });

  it('apply nets to every tool from the vara (T3) onward', () => {
    TOOLS.forEach((tool, i) => expect(tool.usesNets).toBe(i >= 2));
  });

  it('increase tool rates, capacities, speeds and worker rates monotonically', () => {
    const increasing = (values: number[]) => values.every((v, i) => i === 0 || v >= (values[i - 1] ?? 0));
    expect(increasing(TOOLS.map((t) => t.rate))).toBe(true);
    expect(increasing(CARRYING.map((c) => c.capacity))).toBe(true);
    expect(increasing(MOVEMENT.map((m) => m.speedMps))).toBe(true);
    expect(increasing(WORKERS.map((w) => w.rate))).toBe(true);
  });

  it('use multipliers above 1 and land for zones 1–6 in order', () => {
    for (const item of [...NETS, ...VALUES]) expect(item.multiplier).toBeGreaterThan(1);
    LAND.forEach((land, i) => {
      expect(land.zone).toBe(i + 1);
      expect(land.unlockZone).toBe(i);
    });
  });

  it('give the cumulative price multiplier of the design (×112.5)', () => {
    expect(VALUES.reduce((m, v) => m * v.multiplier, 1)).toBeCloseTo(112.5);
  });

  it('lists milestones in increasing order', () => {
    MILESTONES.forEach((m, i) => expect(m.harvested).toBeGreaterThan(MILESTONES[i - 1]?.harvested ?? 0));
  });
});

describe('languages', () => {
  it('picks the first supported browser language', () => {
    expect(detectLanguage(['es-ES', 'en-GB'])).toBe('es');
    expect(detectLanguage(['fr-FR', 'en-US'])).toBe('en');
    expect(detectLanguage(['ES'])).toBe('es');
    expect(detectLanguage(['de'])).toBe('en');
    expect(detectLanguage([])).toBe('en');
  });

  it('parses stored language codes with a fallback', () => {
    expect(parseLanguage('es')).toBe('es');
    expect(parseLanguage('EN')).toBe('en');
    expect(parseLanguage('fr')).toBe('en');
    expect(parseLanguage(undefined, 'es')).toBe('es');
  });
});
