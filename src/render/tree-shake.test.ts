import { describe, expect, it } from 'vitest';
import { TOOL_MODELS } from '../assets/tools.ts';
import {
  createTreeShakes,
  KICK_DECAY_S,
  MAX_SHAKES,
  pushShake,
  SHAKE_FADE_S,
  SHAKE_PRIORITY,
  SHAKE_TIME_WRAP_S,
  shakePhaseTime,
  slotAmplitude,
  TOOL_SHAKE,
  type ShakeSlot,
} from './tree-shake.ts';

const slot = (id: number, untilS: number, amplitude = 0.01, priority: number = SHAKE_PRIORITY.player): ShakeSlot => ({
  id,
  x: id,
  z: 0,
  amplitude,
  untilS,
  priority,
});
const crew = (id: number, untilS: number): ShakeSlot => slot(id, untilS, 0.01, SHAKE_PRIORITY.crew);

describe('pushShake', () => {
  it('adds new trees, refreshes trees already shaking and drops finished shakes', () => {
    let slots = pushShake([], slot(1, 1), 0);
    slots = pushShake(slots, slot(2, 1), 0);
    slots = pushShake(slots, slot(1, 2, 0.005), 0.5);
    expect(slots).toHaveLength(2);
    expect(slots[0]).toMatchObject({ id: 1, untilS: 2, amplitude: 0.01 });
    slots = pushShake(slots, slot(3, 3), 1.5); // tree 2 has finished
    expect(slots.map((s) => s.id)).toEqual([1, 3]);
  });

  it('replaces the shake closest to its end when every slot is taken', () => {
    let slots: ShakeSlot[] = [];
    for (let i = 0; i < 3; i++) slots = pushShake(slots, slot(i, 5 + i), 0, 3);
    slots = pushShake(slots, slot(9, 10), 0, 3);
    expect(slots.map((s) => s.id).sort()).toEqual([1, 2, 9]);
  });

  it('never lets a crew shake evict a player shake, but lets the player evict crews first', () => {
    let slots: ShakeSlot[] = [];
    slots = pushShake(slots, slot(1, 1), 0, 3);
    slots = pushShake(slots, crew(2, 9), 0, 3);
    slots = pushShake(slots, slot(3, 2), 0, 3);
    // Full: another crew may only replace the crew shake, never the player's (even ones ending sooner).
    slots = pushShake(slots, crew(4, 5), 0, 3);
    expect(slots.map((s) => s.id).sort()).toEqual([1, 3, 4]);
    // A player shake replaces the crew shake although the player shakes end sooner.
    slots = pushShake(slots, slot(5, 3), 0, 3);
    expect(slots.map((s) => s.id).sort()).toEqual([1, 3, 5]);
    // All player shakes now: a crew shake is dropped.
    slots = pushShake(slots, crew(6, 9), 0, 3);
    expect(slots.map((s) => s.id).sort()).toEqual([1, 3, 5]);
  });

  it('keeps 6 player targets swaying with 4 crews shaking every frame', () => {
    let slots: ShakeSlot[] = [];
    for (let frame = 0; frame < 10; frame++) {
      const now = frame * 0.016;
      for (let id = 100; id < 104; id++) slots = pushShake(slots, crew(id, now + 0.5), now);
      for (let id = 1; id <= 6; id++) slots = pushShake(slots, slot(id, now + 0.5), now);
    }
    expect(slots.map((s) => s.id).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('raises the priority of a crew tree the player starts working on', () => {
    let slots = pushShake([], crew(1, 1), 0, 1);
    slots = pushShake(slots, slot(1, 1), 0, 1);
    slots = pushShake(slots, crew(2, 5), 0, 1);
    expect(slots).toEqual([expect.objectContaining({ id: 1, priority: SHAKE_PRIORITY.player })]);
  });
});

describe('shakePhaseTime', () => {
  it('wraps where both sway waves are back at the same phase, so the sway does not pop', () => {
    const before = SHAKE_TIME_WRAP_S - 0.001;
    const after = SHAKE_TIME_WRAP_S + 0.001;
    expect(shakePhaseTime(after)).toBeLessThan(shakePhaseTime(before));
    for (const k of [41, 33]) {
      const phase = (t: number): number => Math.sin(shakePhaseTime(t) * k);
      expect(phase(after)).toBeCloseTo(Math.sin(after * k), 6);
      expect(phase(before)).toBeCloseTo(Math.sin(before * k), 6);
      // Continuous across the wrap: the step is what 2 ms of sway moves, not a jump.
      expect(Math.abs(phase(after) - phase(before))).toBeLessThan(0.002 * k + 1e-6);
    }
  });
});

describe('slotAmplitude', () => {
  it('is full until the fade, then eases to zero', () => {
    const s = slot(1, 2, 0.02);
    expect(slotAmplitude(s, 0)).toBe(0.02);
    expect(slotAmplitude(s, 2 - SHAKE_FADE_S / 2)).toBeCloseTo(0.01);
    expect(slotAmplitude(s, 2)).toBe(0);
  });

  it('adds a hit kick on top of the sway that dies away', () => {
    const s: ShakeSlot = { ...slot(1, 2, 0.01), kick: 0.03, kickAtS: 0.5 };
    expect(slotAmplitude(s, 0.4)).toBe(0.01);
    expect(slotAmplitude(s, 0.5)).toBeCloseTo(0.04);
    expect(slotAmplitude(s, 0.5 + KICK_DECAY_S)).toBeCloseTo(0.01 + 0.03 / Math.E);
    expect(slotAmplitude(s, 1.5)).toBeCloseTo(0.01, 4);
  });

  it('keeps the last kick when the sway is refreshed, and takes a new one', () => {
    const kicked = pushShake([], { ...slot(1, 1), kick: 0.02, kickAtS: 0.1 }, 0.1);
    const refreshed = pushShake(kicked, slot(1, 2), 0.2);
    expect(refreshed[0]?.kick).toBe(0.02);
    expect(refreshed[0]?.untilS).toBe(2);
    const again = pushShake(refreshed, { ...slot(1, 1), kick: 0.05, kickAtS: 0.3 }, 0.3);
    expect(again[0]?.kick).toBe(0.05);
    expect(again[0]?.kickAtS).toBe(0.3);
  });
});

describe('kick', () => {
  it('jolts a tree, alone or on top of its sway', () => {
    const shakes = createTreeShakes();
    shakes.kick(7, 1, 2, 0.04);
    shakes.update(0);
    expect(shakes.uniforms.treeShakes.value[0]?.z).toBeCloseTo(0.04);
    shakes.update(1);
    expect(shakes.active()).toBe(0);
    shakes.kick(7, 1, 2, 0);
    expect(shakes.active()).toBe(0);
  });
});

describe('createTreeShakes', () => {
  it('writes the live shakes into the uniforms and clears them when they end', () => {
    const shakes = createTreeShakes();
    shakes.shake(7, 3, -4, 0.03, 0.2);
    shakes.update(0.1);
    expect(shakes.active()).toBe(1);
    expect(shakes.uniforms.treeShakes.value[0]?.toArray()).toEqual([3, -4, 0.03, 0]);
    expect(shakes.uniforms.treeShakes.value).toHaveLength(MAX_SHAKES);
    shakes.update(1);
    expect(shakes.active()).toBe(0);
    expect(shakes.uniforms.treeShakes.value[0]?.z).toBe(0);
  });

  it('shakes harder with the heavier tools', () => {
    for (const model of TOOL_MODELS) expect(TOOL_SHAKE[model]).toBeGreaterThan(0);
    expect(TOOL_SHAKE['trunk-shaker']).toBeGreaterThan(TOOL_SHAKE.vara);
    expect(TOOL_SHAKE.vara).toBeGreaterThan(TOOL_SHAKE.hands);
  });
});
