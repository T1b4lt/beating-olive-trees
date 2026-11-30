import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clampMouseDelta,
  intentFromKeys,
  POINTER_LOCK_TIMEOUT_MS,
  requestPointerLock,
  type PointerLockDocument,
  type PointerLockTarget,
} from './input.ts';

const held = (...codes: string[]) => {
  const set = new Set(codes);
  return (code: string) => set.has(code);
};

describe('intentFromKeys', () => {
  it('is idle with no keys', () => {
    expect(intentFromKeys(held())).toEqual({ forward: 0, right: 0, sprint: false, jump: false, descend: false });
  });

  it('maps WASD, arrows, Shift and Space', () => {
    expect(intentFromKeys(held('KeyW', 'KeyD', 'ShiftLeft', 'Space'))).toEqual({
      forward: 1,
      right: 1,
      sprint: true,
      jump: true,
      descend: false,
    });
    expect(intentFromKeys(held('KeyC')).descend).toBe(true);
    expect(intentFromKeys(held('ControlLeft')).descend).toBe(false);
    expect(intentFromKeys(held('ArrowDown', 'ArrowLeft'))).toMatchObject({ forward: -1, right: -1 });
  });

  it('cancels opposite keys', () => {
    expect(intentFromKeys(held('KeyW', 'KeyS', 'KeyA', 'KeyD'))).toMatchObject({ forward: 0, right: 0 });
  });
});

describe('clampMouseDelta', () => {
  it('clamps spikes and drops non-finite values', () => {
    expect(clampMouseDelta(12)).toBe(12);
    expect(clampMouseDelta(5000)).toBe(300);
    expect(clampMouseDelta(-5000)).toBe(-300);
    expect(clampMouseDelta(Number.NaN)).toBe(0);
  });
});

/** A fake document whose lock state the test controls. */
class FakeDocument extends EventTarget implements PointerLockDocument {
  pointerLockElement: Element | null = null;
}

/** A fake canvas; `onRequest` decides what the browser does. */
function fakeTarget(onRequest: (target: PointerLockTarget) => Promise<void> | void): PointerLockTarget {
  const target: PointerLockTarget = { requestPointerLock: () => onRequest(target) };
  return target;
}

describe('requestPointerLock', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resolves true when the lock is granted (event-only browsers)', async () => {
    const doc = new FakeDocument();
    const target = fakeTarget((t) => {
      queueMicrotask(() => {
        doc.pointerLockElement = t as unknown as Element;
        doc.dispatchEvent(new Event('pointerlockchange'));
      });
    });
    await expect(requestPointerLock(target, doc)).resolves.toBe(true);
  });

  it('resolves false on pointerlockerror when the call returns undefined', async () => {
    const doc = new FakeDocument();
    const target = fakeTarget(() => {
      queueMicrotask(() => doc.dispatchEvent(new Event('pointerlockerror')));
    });
    await expect(requestPointerLock(target, doc)).resolves.toBe(false);
  });

  it('resolves false when the promise rejects or the call throws', async () => {
    const doc = new FakeDocument();
    await expect(
      requestPointerLock(
        fakeTarget(() => Promise.reject(new Error('no'))),
        doc,
      ),
    ).resolves.toBe(false);
    const throwing = fakeTarget(() => {
      throw new Error('no');
    });
    await expect(requestPointerLock(throwing, doc)).resolves.toBe(false);
  });

  it('falls back to the lock state after the timeout when no event arrives', async () => {
    vi.useFakeTimers();
    const doc = new FakeDocument();
    const pending = requestPointerLock(
      fakeTarget(() => undefined),
      doc,
    );
    vi.advanceTimersByTime(POINTER_LOCK_TIMEOUT_MS);
    await expect(pending).resolves.toBe(false);
  });

  it('resolves true at once when already locked', async () => {
    const doc = new FakeDocument();
    const target = fakeTarget(() => undefined);
    doc.pointerLockElement = target as unknown as Element;
    await expect(requestPointerLock(target, doc)).resolves.toBe(true);
  });
});
