import { describe, expect, it } from 'vitest';
import { createPopAccumulator, popText, POP_INTERVAL_S } from './number-pops.ts';

describe('popText', () => {
  it('shows a plus sign and the short amount', () => {
    expect(popText(12)).toBe('+12');
    expect(popText(1_250_000)).toBe('+1.25 M');
  });
});

describe('createPopAccumulator', () => {
  it('pops the first amount at once, then sums until the interval passes', () => {
    const pops = createPopAccumulator();
    pops.add('olives', 2);
    expect(pops.tick(0.01)).toEqual([{ kind: 'olives', amount: 2 }]);
    pops.add('olives', 3);
    pops.add('olives', 4);
    expect(pops.tick(POP_INTERVAL_S / 2)).toEqual([]);
    expect(pops.tick(POP_INTERVAL_S / 2)).toEqual([{ kind: 'olives', amount: 7 }]);
  });

  it('keeps sums that were not ticked (an overlay was open) and pops them together', () => {
    const pops = createPopAccumulator();
    pops.add('coins', 300);
    pops.add('stored', 40);
    pops.add('coins', 200);
    expect(pops.tick(5)).toEqual([
      { kind: 'stored', amount: 40 },
      { kind: 'coins', amount: 500 },
    ]);
  });

  it('keeps kinds apart and ignores empty or invalid amounts', () => {
    const pops = createPopAccumulator();
    pops.add('coins', 0);
    pops.add('coins', Number.NaN);
    pops.add('stored', -3);
    expect(pops.tick(1)).toEqual([]);
    pops.add('coins', 5);
    pops.add('stored', 6);
    expect(pops.tick(0)).toEqual([
      { kind: 'stored', amount: 6 },
      { kind: 'coins', amount: 5 },
    ]);
  });
});
