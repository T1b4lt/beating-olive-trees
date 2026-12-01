/**
 * Key bindings for the discrete actions of docs/GAME_DESIGN.md § 4: `E` to interact, `M` for the grove map, `Tab`
 * for the statistics, `1`–`9`
 * and the mouse wheel to switch between owned tools. Pure functions, so the mapping and the tool cycling are unit-tested.
 */

/** A discrete action triggered by a key press. */
export type KeyAction =
  | { readonly type: 'interact' }
  | { readonly type: 'map' }
  | { readonly type: 'stats' }
  | { readonly type: 'tool-slot'; readonly slot: number };

/** Number of tool slots on the number keys. */
export const TOOL_SLOTS = 9;

/** The action bound to a key (`KeyboardEvent.code`), or `null`. Slots are 0-based (`Digit1` is slot 0). */
export function actionForKey(code: string): KeyAction | null {
  if (code === 'KeyE') return { type: 'interact' };
  if (code === 'KeyM') return { type: 'map' };
  if (code === 'Tab') return { type: 'stats' };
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
 * The first tool on the number keys. With more than nine tools owned, the slots show the best nine, so the newest
 * tools are always one key away. The shop's key hints and {@link toolForSlot} both use this window.
 */
export function firstSlotTool(highestOwned: number): number {
  return Math.max(0, highestOwned + 1 - TOOL_SLOTS);
}

/** The tool on a number-key slot (0-based), or `null` when that tool is not owned. */
export function toolForSlot(slot: number, highestOwned: number): number | null {
  if (!Number.isInteger(slot) || slot < 0 || slot >= TOOL_SLOTS) return null;
  const tool = firstSlotTool(highestOwned) + slot;
  return tool <= highestOwned ? tool : null;
}

/**
 * The number-key slot (0-based) that holds an owned tool, or `null` when the tool is not owned or has dropped out
 * of the window of the best nine. The inverse of {@link toolForSlot}.
 */
export function slotForTool(tool: number, highestOwned: number): number | null {
  if (!Number.isInteger(tool) || tool < 0 || tool > highestOwned) return null;
  const slot = tool - firstSlotTool(highestOwned);
  return slot >= 0 && slot < TOOL_SLOTS ? slot : null;
}
