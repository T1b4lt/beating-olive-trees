import { describe, expect, it, vi } from 'vitest';
import { createEventBus } from './events.ts';

type TestEvents = {
  sold: { coins: number };
  reset: undefined;
};

describe('createEventBus', () => {
  it('delivers payloads to listeners of the same type', () => {
    const bus = createEventBus<TestEvents>();
    const sold = vi.fn();
    const reset = vi.fn();
    bus.on('sold', sold);
    bus.on('reset', reset);
    bus.emit('sold', { coins: 5 });
    expect(sold).toHaveBeenCalledWith({ coins: 5 });
    expect(reset).not.toHaveBeenCalled();
  });

  it('calls listeners in subscription order', () => {
    const bus = createEventBus<TestEvents>();
    const order: number[] = [];
    bus.on('reset', () => order.push(1));
    bus.on('reset', () => order.push(2));
    bus.emit('reset', undefined);
    expect(order).toEqual([1, 2]);
  });

  it('unsubscribes with the returned function or off()', () => {
    const bus = createEventBus<TestEvents>();
    const a = vi.fn();
    const b = vi.fn();
    const unsubscribe = bus.on('sold', a);
    bus.on('sold', b);
    unsubscribe();
    bus.off('sold', b);
    bus.emit('sold', { coins: 1 });
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    expect(bus.listenerCount('sold')).toBe(0);
  });

  it('lets a listener unsubscribe itself during delivery', () => {
    const bus = createEventBus<TestEvents>();
    const later = vi.fn();
    const unsubscribe = bus.on('reset', () => unsubscribe());
    bus.on('reset', later);
    bus.emit('reset', undefined);
    expect(later).toHaveBeenCalledTimes(1);
    expect(bus.listenerCount('reset')).toBe(1);
  });

  it('does nothing when there are no listeners, and clear() removes all', () => {
    const bus = createEventBus<TestEvents>();
    expect(() => bus.emit('reset', undefined)).not.toThrow();
    bus.on('reset', vi.fn());
    bus.clear();
    expect(bus.listenerCount('reset')).toBe(0);
  });
});
