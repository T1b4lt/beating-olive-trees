import { describe, expect, it } from 'vitest';
import { canopyColor, mapAvailable, mapToWorld, mapWindow, MAP_ZOOMS, worldToMap } from './grove-map-view.ts';

describe('grove map view', () => {
  it('opens from Zone 3', () => {
    expect(mapAvailable(2)).toBe(false);
    expect(mapAvailable(3)).toBe(true);
  });

  it('shows the whole grove at zoom 1 and follows the player inside the grove when zoomed', () => {
    expect(mapWindow(1, 500, 500, 9_000)).toEqual({ centerX: 0, centerZ: 0, half: 9_000 });
    expect(mapWindow(4, 500, -200, 9_000)).toEqual({ centerX: 500, centerZ: -200, half: 2_250 });
    expect(mapWindow(4, 8_900, 0, 9_000).centerX).toBe(6_750);
    expect(MAP_ZOOMS[0]).toBe(1);
  });

  it('maps world points to pixels and back, with north up', () => {
    const w = mapWindow(2, 100, 200, 8_000);
    const p = worldToMap(w, 800, 100, 200);
    expect(p.u).toBeCloseTo(400);
    expect(p.v).toBeCloseTo(400);
    const north = worldToMap(w, 800, 100, -1_000);
    expect(north.v).toBeLessThan(400);
    const back = mapToWorld(w, 800, 123, 456);
    const again = worldToMap(w, 800, back.x, back.z);
    expect(again.u).toBeCloseTo(123);
    expect(again.v).toBeCloseTo(456);
  });

  it('colours the canopy from harvested to loaded', () => {
    const loaded = canopyColor(1);
    const bare = canopyColor(0);
    expect(loaded[1]).toBeLessThan(bare[1]);
    expect(canopyColor(null)).not.toEqual(bare);
    expect(canopyColor(2)).toEqual(loaded);
  });
});
