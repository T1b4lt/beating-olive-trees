/**
 * Which screen the game is on, and what each one allows (docs/ARCHITECTURE.md § 3):
 *
 * - `start`: the click-to-play screen. Nothing runs.
 * - `playing`: the pointer is locked; the world takes input and the simulation runs.
 * - `shop`: the shop overlay is open and the pointer is free. World input stops, but the simulation keeps running.
 * - `resuming`: the shop just closed and the game is asking for the pointer lock back. The simulation runs.
 * - `map`: the grove map (`M`) covers the screen. The pointer stays locked (the map needs no clicks), world input
 *   stops and the simulation keeps running, like in the shop.
 * - `travel`: the fast-travel list of the blink beacons (`E` on a beacon pad). Like the map: the pointer stays locked,
 *   world input stops and the simulation keeps running.
 * - `paused`: the pause overlay (Esc, alt-tab, or a refused lock). The simulation stops.
 *
 * Pure transitions, so the pointer-lock dance around the shop is unit-tested.
 */

/** The game's screens. */
export type GameMode = 'start' | 'playing' | 'shop' | 'resuming' | 'paused' | 'map' | 'travel';

/** What can happen. */
export type GameModeEvent =
  | 'lock-gained'
  | 'lock-lost'
  | 'lock-failed'
  | 'open-shop'
  | 'close-shop'
  | 'open-map'
  | 'close-map'
  | 'open-travel'
  | 'close-travel'
  | 'quit-to-title'
  /** Debug only (`window.__bot.play()`): play without pointer lock, for scripted runs. */
  | 'force-play';

/** The mode after `event`. Events that do not apply in a mode leave it unchanged. */
export function nextMode(mode: GameMode, event: GameModeEvent): GameMode {
  switch (event) {
    case 'force-play':
      return 'playing';
    case 'lock-gained':
      // A lock while the shop is open (it should not happen) is ignored: the shop decides when to close.
      return mode === 'shop' ? 'shop' : 'playing';
    case 'lock-lost':
      // Opening the shop releases the lock on purpose, so the shop stays open. While resuming, a late unlock (the
      // shop's own release landing after the lock was asked back) must not leave the game without input: pause.
      return mode === 'playing' || mode === 'resuming' || mode === 'map' || mode === 'travel' ? 'paused' : mode;
    case 'lock-failed':
      return mode === 'resuming' || mode === 'playing' ? 'paused' : mode;
    case 'open-shop':
      return mode === 'playing' ? 'shop' : mode;
    case 'close-shop':
      return mode === 'shop' ? 'resuming' : mode;
    case 'open-map':
      return mode === 'playing' ? 'map' : mode;
    case 'close-map':
      return mode === 'map' ? 'playing' : mode;
    case 'open-travel':
      return mode === 'playing' ? 'travel' : mode;
    case 'close-travel':
      return mode === 'travel' ? 'playing' : mode;
    case 'quit-to-title':
      return mode === 'paused' ? 'start' : mode;
  }
}

/** Whether the simulation advances in this mode (it stops on the start and pause screens). */
export function simRuns(mode: GameMode): boolean {
  return mode === 'playing' || mode === 'shop' || mode === 'resuming' || mode === 'map' || mode === 'travel';
}

/** Whether the world takes input (movement, look, tools, `E`). */
export function worldInput(mode: GameMode): boolean {
  return mode === 'playing';
}

/** Which overlay screen to show, if any. */
export function overlayFor(mode: GameMode): 'start' | 'paused' | 'hidden' {
  if (mode === 'start') return 'start';
  return mode === 'paused' ? 'paused' : 'hidden';
}
