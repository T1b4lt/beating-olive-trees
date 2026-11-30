/**
 * Debug teleport targets (docs/DEVELOPMENT.md, `?debug`): the base, the middle of every zone and every outpost, so
 * any part of the 9 km grove is one click (or one `__bot.teleportTo('Z5')`) away. Pure.
 */
import { EN } from './i18n/messages.en.ts';
import { SPAWN } from './render/base-layout.ts';
import type { GroveLayout } from './world/layout.ts';

/** Radius of an outpost's deposit spot, in metres (`E` deposits within it). */
export const OUTPOST_SPOT_M = 3;

/** A named debug teleport target. */
export interface TeleportTarget {
  readonly name: string;
  readonly x: number;
  readonly z: number;
  /** Yaw to face on arrival (0 looks north, towards −Z). */
  readonly yaw: number;
}

/** The yaw that looks from (`x`, `z`) towards (`tx`, `tz`). */
function yawTowards(x: number, z: number, tx: number, tz: number): number {
  return Math.atan2(-(tx - x), -(tz - z));
}

/** The debug teleport targets of a layout: the base, one per zone (`Z3 The Farmhouse Estate`) and one per outpost. */
export function teleportTargets(layout: GroveLayout): TeleportTarget[] {
  const targets: TeleportTarget[] = [{ name: 'Base', x: SPAWN.x, z: SPAWN.z, yaw: SPAWN.yaw }];
  layout.rings.forEach((ring, zone) => {
    if (zone === 0) return;
    // The middle of the ring, a little east of the south gate, looking outward (south).
    const r = (ring.inner + ring.outer) / 2;
    const a = Math.PI / 2 - Math.min(0.2, 6 / r);
    // Debug tools stay in English, whatever the game language.
    const zones: Readonly<Record<string, string | undefined>> = EN.zones;
    const name = `Z${zone} ${zones[`Z${zone}`] ?? ''}`.trim();
    targets.push({ name, x: Math.cos(a) * r, z: Math.sin(a) * r, yaw: Math.PI });
  });
  for (const o of layout.outposts) {
    // Inside the deposit spot, on the side towards the base, facing the outpost.
    const r = Math.hypot(o.x, o.z);
    const k = (r - (OUTPOST_SPOT_M - 0.5)) / r;
    const x = o.x * k;
    const z = o.z * k;
    targets.push({ name: `Z${o.zone} outpost ${o.dir}`, x, z, yaw: yawTowards(x, z, o.x, o.z) });
  }
  return targets;
}

/** The target called `name`, or the first whose name starts with `name` as a word (`'Z5'`). */
export function findTarget(targets: readonly TeleportTarget[], name: string): TeleportTarget | undefined {
  return targets.find((t) => t.name === name) ?? targets.find((t) => t.name.split(' ')[0] === name);
}
