/**
 * Key bindings for the discrete actions of docs/GAME_DESIGN.md § 4: `E` to interact, `1`–`9` and the mouse wheel to
 * switch between owned tools. Pure functions, so the mapping and the tool cycling are unit-tested.
 */

/** A discrete action triggered by a key press. */
export type KeyAction = { readonly type: 'interact' } | { readonly type: 'tool-slot'; readonly slot: number };

/** Number of tool slots on the number keys. */
export const TOOL_SLOTS = 9;

/** The action bound to a key (`KeyboardEvent.code`), or `null`. Slots are 0-based (`Digit1` is slot 0). */
export function actionForKey(code: string): KeyAction | null {
  if (code === 'KeyE') return { type: 'interact' };
  const match = /^(?:Digit|Numpad)([1-9])$/.exec(code);
  if (match?.[1]) return { type: 'tool-slot', slot: Number(match[1]) - 1 };
  return null;
}

/** Direction of a wheel movement: +1 (towards better tools) when scrolling down, −1 up, 0 for no movement. */
export function wheelStep(deltaY: number): -1 | 0 | 1 {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  return deltaY > 0 ? 1 : -1;
}

/**
 * The tool index after stepping `step` through the owned tools `0 … highestOwned`, wrapping around at both ends.
 */
export function cycleTool(current: number, highestOwned: number, step: number): number {
  const count = Math.max(highestOwned, 0) + 1;
  return (((current + step) % count) + count) % count;
}

/**
 * The tool on a number-key slot, or `null` when that tool is not owned. With more than nine tools owned, the slots
 * show the best nine, so the newest tools are always one key away.
 */
export function toolForSlot(slot: number, highestOwned: number): number | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TOOL_SLOTS) return null;
  const first = Math.max(0, highestOwned + 1 - TOOL_SLOTS);
  const tool = first + slot;
  return tool <= highestOwned ? tool : null;
}
