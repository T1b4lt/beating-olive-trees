import { describe, expect, it } from 'vitest';
import { createNets, NET_SPREAD_S, netRadius, netSpread, netsShown, rollerPlacement } from './nets.ts';

describe('net rules', () => {
  it('spreads the sheet out with an eased curve', () => {
    expect(netSpread(0)).toBe(0);
    expect(netSpread(NET_SPREAD_S / 2)).toBeGreaterThan(0.5);
    expect(netSpread(NET_SPREAD_S)).toBe(1);
    expect(netSpread(10)).toBe(1);
  });

  it('reaches beyond the canopy, with a floor for small trees', () => {
    expect(netRadius(3)).toBeGreaterThan(3);
    expect(netRadius(0.2)).toBe(1.5);
  });

  it('shows only with nets owned and a tool that uses them without catching by itself', () => {
    expect(netsShown(0, 'vara', true)).toBe(false);
    expect(netsShown(1, 'vara', true)).toBe(true);
    expect(netsShown(2, 'rake', false)).toBe(false);
    expect(netsShown(3, 'trunk-shaker', true)).toBe(true);
    expect(netsShown(3, 'umbrella-shaker', true)).toBe(false);
    expect(netsShown(3, 'straddle', true)).toBe(false);
    expect(netsShown(3, 'tuning-fork', true, 'area')).toBe(false);
    expect(netsShown(3, 'orbital-uplink', true, 'zone')).toBe(false);
  });

  it('puts the rollers on opposite sides at the sheet edge, pulled in while it spreads', () => {
    const a = rollerPlacement(0, 2, 4, 1, 0);
    const b = rollerPlacement(1, 2, 4, 1, 0);
    expect(Math.abs(b.angle - a.angle)).toBeCloseTo(Math.PI);
    expect(a.distance).toBeGreaterThan(4);
    expect(rollerPlacement(0, 2, 4, 0, 0).distance).toBeLessThan(a.distance);
  });
});

describe('createNets', () => {
  it('lays the sheet on the ground under the worked tree and keeps it there', () => {
    const nets = createNets(1, (x) => x * 0.1);
    const tree = { id: 5, x: 10, z: -3, canopyRadius: 3 };
    nets.update({ dtS: 0.016, tier: 3, shown: true, worked: tree });
    for (let i = 0; i < 60; i++) nets.update({ dtS: 0.016, tier: 3, shown: true, worked: null });
    expect(nets.treeId()).toBe(5);
    const [sheet, rollers] = nets.group.children;
    expect(sheet?.visible).toBe(true);
    expect(rollers?.visible).toBe(true);
    nets.update({ dtS: 0.016, tier: 3, shown: false, worked: null });
    expect(sheet?.visible).toBe(false);
    nets.dispose();
  });
});
