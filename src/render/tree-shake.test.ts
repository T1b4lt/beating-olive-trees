import { describe, expect, it } from 'vitest';
import { TOOL_MODELS } from '../assets/tools.ts';
import {
  createTreeShakes,
  MAX_SHAKES,
  pushShake,
  SHAKE_FADE_S,
  slotAmplitude,
  TOOL_SHAKE,
  type ShakeSlot,
} from './tree-shake.ts';

const slot = (id: number, untilS: number, amplitude = 0.01): ShakeSlot => ({ id, x: id, z: 0, amplitude, untilS });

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
});

describe('slotAmplitude', () => {
  it('is full until the fade, then eases to zero', () => {
    const s = slot(1, 2, 0.02);
    expect(slotAmplitude(s, 0)).toBe(0.02);
    expect(slotAmplitude(s, 2 - SHAKE_FADE_S / 2)).toBeCloseTo(0.01);
    expect(slotAmplitude(s, 2)).toBe(0);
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
