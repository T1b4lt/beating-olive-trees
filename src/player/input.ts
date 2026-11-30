/**
 * Keyboard and mouse state with pointer lock (see docs/GAME_DESIGN.md § 4).
 *
 * Keys are tracked by `KeyboardEvent.code` (physical position), so WASD works on AZERTY and other layouts. Mouse
 * movement is accumulated between frames and only counts while the pointer is locked. Losing focus clears every key,
 * so the player never keeps walking after an alt-tab.
 */
import type { MoveIntent } from './controller.ts';

/** Largest mouse movement taken from a single event, in pixels. Some browsers report spikes when locking. */
const MAX_MOUSE_DELTA_PX = 300;

/** Most key presses remembered between two frames; older ones are dropped. */
const MAX_PENDING_PRESSES = 16;

/** Keys whose default browser action (scrolling, focus moves) is suppressed while playing. */
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']);

/** Live input state. Create one with {@link createInput}. */
export interface Input {
  /** True while the pointer is locked to the canvas (the game has the mouse). */
  readonly isLocked: () => boolean;
  /** True while the key with this `KeyboardEvent.code` is held. */
  readonly isDown: (code: string) => boolean;
  /** True while a mouse button (0 = left) is held. */
  readonly isButtonDown: (button: number) => boolean;
  /** Returns the mouse movement since the last call, in pixels, and resets it. */
  readonly consumeMouseDelta: () => { dx: number; dy: number };
  /** Returns the keys (`KeyboardEvent.code`) pressed since the last call, oldest first, and forgets them. */
  readonly consumePresses: () => string[];
  /** Returns the wheel movement (`deltaY`) since the last call and resets it. */
  readonly consumeWheel: () => number;
  /** The movement intent from the keys currently held. */
  readonly moveIntent: () => MoveIntent;
  /**
   * Asks the browser to lock the pointer. Must be called from a user gesture (a click). Resolves to false when the
   * browser refuses (for example right after the player pressed Esc).
   */
  readonly requestLock: () => Promise<boolean>;
  /** Releases the pointer lock. */
  readonly exitLock: () => void;
  /** Registers a callback for pointer lock changes. Returns an unsubscribe function. */
  readonly onLockChange: (listener: (locked: boolean) => void) => () => void;
  /** Forgets every held key and button and any pending mouse movement. */
  readonly clear: () => void;
  /** Removes every event listener. */
  readonly dispose: () => void;
}

/**
 * Decodes WASD / arrows, Shift, Space and C (the jetpack's descent) into a {@link MoveIntent}. Opposite keys cancel out. Pure, so it is easy to
 * test and reuse.
 */
export function intentFromKeys(isDown: (code: string) => boolean): MoveIntent {
  const axis = (positive: boolean, negative: boolean): number => (positive ? 1 : 0) - (negative ? 1 : 0);
  return {
    forward: axis(isDown('KeyW') || isDown('ArrowUp'), isDown('KeyS') || isDown('ArrowDown')),
    right: axis(isDown('KeyD') || isDown('ArrowRight'), isDown('KeyA') || isDown('ArrowLeft')),
    sprint: isDown('ShiftLeft') || isDown('ShiftRight'),
    jump: isDown('Space'),
    // Not Ctrl: Ctrl+W would close the browser tab while flying forward.
    descend: isDown('KeyC'),
  };
}

/** Clamps one mouse movement sample to ±{@link MAX_MOUSE_DELTA_PX}. */
export function clampMouseDelta(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, -MAX_MOUSE_DELTA_PX), MAX_MOUSE_DELTA_PX);
}

/** How long {@link requestPointerLock} waits for the browser's answer before checking the lock state, in ms. */
export const POINTER_LOCK_TIMEOUT_MS = 1000;

/** The part of `Document` that pointer locking needs (a fake one is used in tests). */
export interface PointerLockDocument extends EventTarget {
  readonly pointerLockElement: Element | null;
}

/** The part of an element that pointer locking needs. */
export interface PointerLockTarget {
  requestPointerLock(): Promise<void> | void;
}

/**
 * Asks the browser to lock the pointer to `element` and resolves to whether it worked. Browsers that return a promise
 * reject it on failure, but older ones return undefined and only fire `pointerlockerror`, so the answer comes from
 * whichever happens first: the promise, `pointerlockchange`, `pointerlockerror`, or a timeout that checks
 * `pointerLockElement`.
 */
export function requestPointerLock(
  element: PointerLockTarget,
  doc: PointerLockDocument,
  timeoutMs = POINTER_LOCK_TIMEOUT_MS,
): Promise<boolean> {
  if (doc.pointerLockElement === element) return Promise.resolve(true);
  return new Promise((resolve) => {
    let settled = false;
    const isLocked = (): boolean => doc.pointerLockElement === element;
    const settle = (locked: boolean): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      doc.removeEventListener('pointerlockchange', onChange);
      doc.removeEventListener('pointerlockerror', onError);
      resolve(locked);
    };
    const onChange = (): void => settle(isLocked());
    const onError = (): void => settle(false);
    const timer = setTimeout(() => settle(isLocked()), timeoutMs);
    doc.addEventListener('pointerlockchange', onChange);
    doc.addEventListener('pointerlockerror', onError);
    try {
      const result = element.requestPointerLock();
      if (result)
        result.then(
          () => settle(isLocked()),
          () => settle(false),
        );
    } catch {
      settle(false);
    }
  });
}

/** Attaches input listeners to `win`, with `element` (the canvas) as the pointer-lock target. */
export function createInput(element: HTMLElement, win: Window = window): Input {
  const doc = win.document;
  const keys = new Set<string>();
  const buttons = new Set<number>();
  const lockListeners = new Set<(locked: boolean) => void>();
  let dx = 0;
  let dy = 0;
  let wheel = 0;
  let presses: string[] = [];

  const isLocked = (): boolean => doc.pointerLockElement === element;

  const clear = (): void => {
    keys.clear();
    buttons.clear();
    dx = 0;
    dy = 0;
    wheel = 0;
    presses = [];
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (!isLocked()) return;
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    keys.add(event.code);
    if (!event.repeat && presses.length < MAX_PENDING_PRESSES) presses.push(event.code);
  };
  const onWheel = (event: WheelEvent): void => {
    if (isLocked() && Number.isFinite(event.deltaY)) wheel += event.deltaY;
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    keys.delete(event.code);
  };
  const onMouseMove = (event: MouseEvent): void => {
    if (!isLocked()) return;
    dx += clampMouseDelta(event.movementX);
    dy += clampMouseDelta(event.movementY);
  };
  const onMouseDown = (event: MouseEvent): void => {
    if (isLocked()) buttons.add(event.button);
  };
  const onMouseUp = (event: MouseEvent): void => {
    buttons.delete(event.button);
  };
  const onLockChange = (): void => {
    const locked = isLocked();
    if (!locked) clear();
    for (const listener of lockListeners) listener(locked);
  };
  const onVisibility = (): void => {
    if (doc.hidden) clear();
  };

  win.addEventListener('keydown', onKeyDown);
  win.addEventListener('keyup', onKeyUp);
  win.addEventListener('mousemove', onMouseMove);
  win.addEventListener('mousedown', onMouseDown);
  win.addEventListener('mouseup', onMouseUp);
  win.addEventListener('wheel', onWheel, { passive: true });
  win.addEventListener('blur', clear);
  doc.addEventListener('visibilitychange', onVisibility);
  doc.addEventListener('pointerlockchange', onLockChange);

  return {
    isLocked,
    isDown: (code) => keys.has(code),
    isButtonDown: (button) => buttons.has(button),
    consumeMouseDelta: () => {
      const delta = { dx, dy };
      dx = 0;
      dy = 0;
      return delta;
    },
    consumePresses: () => {
      const pending = presses;
      presses = [];
      return pending;
    },
    consumeWheel: () => {
      const delta = wheel;
      wheel = 0;
      return delta;
    },
    moveIntent: () => intentFromKeys((code) => keys.has(code)),
    requestLock: () => requestPointerLock(element, doc),
    exitLock: () => {
      if (isLocked()) doc.exitPointerLock();
    },
    onLockChange: (listener) => {
      lockListeners.add(listener);
      return () => lockListeners.delete(listener);
    },
    clear,
    dispose: () => {
      win.removeEventListener('keydown', onKeyDown);
      win.removeEventListener('keyup', onKeyUp);
      win.removeEventListener('mousemove', onMouseMove);
      win.removeEventListener('mousedown', onMouseDown);
      win.removeEventListener('mouseup', onMouseUp);
      win.removeEventListener('wheel', onWheel);
      win.removeEventListener('blur', clear);
      doc.removeEventListener('visibilitychange', onVisibility);
      doc.removeEventListener('pointerlockchange', onLockChange);
      lockListeners.clear();
      clear();
    },
  };
}
