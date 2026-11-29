import { describe, expect, it } from 'vitest';
import { actionForKey, cycleTool, toolForSlot, wheelStep } from './bindings.ts';

describe('actionForKey', () => {
  it('maps E to interact and the digit row and numpad to tool slots', () => {
    expect(actionForKey('KeyE')).toEqual({ type: 'interact' });
    expect(actionForKey('Digit1')).toEqual({ type: 'tool-slot', slot: 0 });
    expect(actionForKey('Digit9')).toEqual({ type: 'tool-slot', slot: 8 });
    expect(actionForKey('Numpad3')).toEqual({ type: 'tool-slot', slot: 2 });
  });

  it('ignores other keys', () => {
    expect(actionForKey('Digit0')).toBeNull();
    expect(actionForKey('KeyW')).toBeNull();
    expect(actionForKey('Escape')).toBeNull();
  });
});

describe('wheelStep', () => {
  it('turns wheel deltas into a direction', () => {
    expect(wheelStep(120)).toBe(1);
    expect(wheelStep(-3)).toBe(-1);
    expect(wheelStep(0)).toBe(0);
    expect(wheelStep(Number.NaN)).toBe(0);
  });
});

describe('cycleTool', () => {
  it('wraps around the owned tools', () => {
    expect(cycleTool(0, 2, 1)).toBe(1);
    expect(cycleTool(2, 2, 1)).toBe(0);
    expect(cycleTool(0, 2, -1)).toBe(2);
    expect(cycleTool(0, 0, 1)).toBe(0);
  });
});

describe('toolForSlot', () => {
  it('maps slots to owned tools only', () => {
    expect(toolForSlot(0, 1)).toBe(0);
    expect(toolForSlot(1, 1)).toBe(1);
    expect(toolForSlot(2, 1)).toBeNull();
    expect(toolForSlot(-1, 1)).toBeNull();
    expect(toolForSlot(9, 14)).toBeNull();
  });

  it('shows the best nine tools when more are owned', () => {
    expect(toolForSlot(0, 14)).toBe(6);
    expect(toolForSlot(8, 14)).toBe(14);
  });
});
