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
 * - `stats`: the statistics overlay (`Tab`). Like the map: the pointer stays locked, world input stops and the
 *   simulation keeps running.
 * - `cinematic`: the ending's camera flight (docs/GAME_DESIGN.md § 10). No input; the game is complete, so the
 *   simulation has nothing left to do. Losing the pointer lock does not interrupt it.
 * - `final`: the final statistics screen and the credits. The pointer is free for its buttons.
 * - `paused`: the pause overlay (Esc, alt-tab, or a refused lock). The simulation stops.
 *
 * Pure transitions, so the pointer-lock dance around the shop is unit-tested.
 */

/** The game's screens. */
export type GameMode =
  'start' | 'playing' | 'shop' | 'resuming' | 'paused' | 'map' | 'travel' | 'stats' | 'cinematic' | 'final';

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
  | 'open-stats'
  | 'close-stats'
  /** The last olive was delivered: the ending's camera flight starts from wherever the player is. */
  | 'start-ending'
  /** The camera flight is over: the player gets the controls back, beside Grandpa's Tree. */
  | 'end-cinematic'
  /** The last olive on Grandpa's Tree was picked: the final statistics screen. */
  | 'show-final'
  | 'quit-to-title'
  /** Debug only (`window.__bot.play()`): play without pointer lock, for scripted runs. */
  | 'force-play';

/** The mode after `event`. Events that do not apply in a mode leave it unchanged. */
export function nextMode(mode: GameMode, event: GameModeEvent): GameMode {
  switch (event) {
    case 'force-play':
      return 'playing';
    case 'lock-gained':
      // A lock while the shop is open (it should not happen) is ignored: the shop decides when to close. The camera
      // flight and the final screen do not take input either.
      return mode === 'shop' || mode === 'cinematic' || mode === 'final' ? mode : 'playing';
    case 'lock-lost':
      // Opening the shop releases the lock on purpose, so the shop stays open. While resuming, a late unlock (the
      // shop's own release landing after the lock was asked back) must not leave the game without input: pause.
      return mode === 'playing' || mode === 'resuming' || mode === 'map' || mode === 'travel' || mode === 'stats'
        ? 'paused'
        : mode;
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
    case 'open-stats':
      return mode === 'playing' ? 'stats' : mode;
    case 'close-stats':
      return mode === 'stats' ? 'playing' : mode;
    case 'start-ending':
      return simRuns(mode) ? 'cinematic' : mode;
    case 'end-cinematic':
      return mode === 'cinematic' ? 'playing' : mode;
    case 'show-final':
      return mode === 'playing' ? 'final' : mode;
    case 'quit-to-title':
      return mode === 'paused' || mode === 'final' ? 'start' : mode;
  }
}

/** Whether the simulation advances in this mode (it stops on the start and pause screens). */
export function simRuns(mode: GameMode): boolean {
  return (
    mode === 'playing' ||
    mode === 'shop' ||
    mode === 'resuming' ||
    mode === 'map' ||
    mode === 'travel' ||
    mode === 'stats'
  );
}

/** Whether the world takes input (movement, look, tools, `E`). */
export function worldInput(mode: GameMode): boolean {
  return mode === 'playing';
}

/** Whether the HUD shows: not on the title screen, during the ending's camera flight or on the final screen. */
export function hudShown(mode: GameMode): boolean {
  return mode !== 'start' && mode !== 'cinematic' && mode !== 'final';
}

/** Which overlay screen to show, if any. */
export function overlayFor(mode: GameMode): 'start' | 'paused' | 'hidden' {
  if (mode === 'start') return 'start';
  return mode === 'paused' ? 'paused' : 'hidden';
}
