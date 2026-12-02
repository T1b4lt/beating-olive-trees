import { describe, expect, it } from 'vitest';
import { setLanguage } from '../i18n/i18n.ts';
import { edgeMarker, formatDistance, MINIMAP_HALF_M, minimapWindow } from './minimap-view.ts';

describe('minimap view', () => {
  it('is centred on the player', () => {
    expect(minimapWindow(12, -40)).toEqual({ centerX: 12, centerZ: -40, half: MINIMAP_HALF_M });
  });

  it('draws a target inside the rim where it is', () => {
    const view = minimapWindow(0, 0, 100);
    const m = edgeMarker(view, 200, 50, 0, 10);
    expect(m.inside).toBe(true);
    expect(m.u).toBeCloseTo(150);
    expect(m.v).toBeCloseTo(100);
  });

  it('puts a far target on the rim, in its direction', () => {
    const view = minimapWindow(1_000, 0, 100);
    const base = edgeMarker(view, 200, 0, 0, 10); // the base is due west
    expect(base.inside).toBe(false);
    expect(base.u).toBeCloseTo(10);
    expect(base.v).toBeCloseTo(100);
    expect(Math.abs(base.angle)).toBeCloseTo(Math.PI);
    const north = edgeMarker(view, 200, 1_000, -5_000, 10);
    expect(north.v).toBeCloseTo(10);
    expect(north.angle).toBeCloseTo(-Math.PI / 2);
  });

  it('keeps a target just past the rim inset on the rim', () => {
    const view = minimapWindow(0, 0, 100);
    const m = edgeMarker(view, 200, 0, 95, 10);
    expect(m.inside).toBe(false);
    expect(m.v).toBeCloseTo(190);
  });

  it('formats distances in metres, then kilometres', () => {
    setLanguage('en');
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(849.6)).toBe('850 m');
    expect(formatDistance(1_234)).toBe('1.2 km');
    expect(formatDistance(-5)).toBe('0 m');
  });
});
