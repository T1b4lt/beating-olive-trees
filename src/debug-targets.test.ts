import { describe, expect, it } from 'vitest';
import { lookDirection } from './player/interaction.ts';
import { findTarget, OUTPOST_SPOT_M, teleportTargets } from './debug-targets.ts';
import { buildLayout, zoneAtPoint } from './world/layout.ts';

const layout = buildLayout({
  seed: 4,
  zones: [
    { trees: 1, spacingM: null },
    { trees: 20, spacingM: 7 },
    { trees: 400, spacingM: 7 },
    { trees: 900, spacingM: 7 },
    { trees: 1_000, spacingM: 10 },
  ],
});
const targets = teleportTargets(layout);

describe('teleportTargets', () => {
  it('lists the base, every zone and every outpost', () => {
    expect(targets[0]?.name).toBe('Base');
    expect(targets.filter((t) => t.name.includes('outpost'))).toHaveLength(layout.outposts.length);
    expect(targets.length).toBe(1 + 4 + layout.outposts.length);
  });

  it('puts each zone target inside its zone', () => {
    for (let zone = 1; zone <= 4; zone++) {
      const t = findTarget(targets, `Z${zone}`);
      expect(t, `Z${zone}`).toBeDefined();
      if (t) expect(zoneAtPoint(layout, t.x, t.z)).toBe(zone);
    }
  });

  it('puts outpost targets inside the deposit spot, facing the outpost', () => {
    for (const o of layout.outposts) {
      const t = findTarget(targets, `Z${o.zone} outpost ${o.dir}`);
      if (!t) throw new Error('missing outpost target');
      expect(Math.hypot(t.x - o.x, t.z - o.z)).toBeLessThan(OUTPOST_SPOT_M);
      const look = lookDirection(t.yaw, 0);
      expect(look.x * (o.x - t.x) + look.z * (o.z - t.z)).toBeGreaterThan(0);
    }
  });

  it('finds targets by full name or by zone id, and nothing for unknown names', () => {
    expect(findTarget(targets, 'Base')).toBe(targets[0]);
    expect(findTarget(targets, 'Z3')?.name).toBe('Z3 The Farmhouse Estate');
    expect(findTarget(targets, 'Z9')).toBeUndefined();
  });
});
