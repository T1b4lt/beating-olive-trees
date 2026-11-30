import { describe, expect, it } from 'vitest';
import { actionForKey, cycleTool, firstSlotTool, slotForTool, TOOL_SLOTS, toolForSlot, wheelStep } from './bindings.ts';

describe('actionForKey', () => {
  it('maps E to interact and the digit row and numpad to tool slots', () => {
    expect(actionForKey('KeyE')).toEqual({ type: 'interact' });
    expect(actionForKey('KeyM')).toEqual({ type: 'map' });
    expect(actionForKey('Tab')).toEqual({ type: 'stats' });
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

describe('slotForTool', () => {
  it('puts the first nine tools on keys 1-9 while nine or fewer are owned', () => {
    expect(firstSlotTool(3)).toBe(0);
    expect(slotForTool(0, 3)).toBe(0);
    expect(slotForTool(3, 3)).toBe(3);
    expect(slotForTool(4, 3)).toBeNull();
    expect(slotForTool(-1, 3)).toBeNull();
  });

  it('slides with the best nine tools and drops the oldest ones', () => {
    expect(firstSlotTool(14)).toBe(6);
    expect(slotForTool(5, 14)).toBeNull();
    expect(slotForTool(6, 14)).toBe(0);
    expect(slotForTool(14, 14)).toBe(8);
  });

  it('is the inverse of toolForSlot', () => {
    for (const highest of [0, 4, 8, 9, 14]) {
      for (let slot = 0; slot < TOOL_SLOTS; slot++) {
        const tool = toolForSlot(slot, highest);
        if (tool !== null) expect(slotForTool(tool, highest)).toBe(slot);
      }
      for (let tool = 0; tool <= highest; tool++) {
        const slot = slotForTool(tool, highest);
        if (slot !== null) expect(toolForSlot(slot, highest)).toBe(tool);
      }
    }
  });
});
