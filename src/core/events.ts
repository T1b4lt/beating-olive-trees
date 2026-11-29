/**
 * A tiny typed event bus. The simulation emits events (purchases, sales, completions) and the presentation layers
 * (render, UI, audio) listen without the simulation knowing about them.
 */

/** A listener for one event type. */
export type Listener<T> = (payload: T) => void;

/** A typed publish/subscribe channel. `Events` maps each event name to its payload type. */
export interface EventBus<Events extends object> {
  /** Subscribes to an event and returns a function that unsubscribes. */
  on: <K extends keyof Events>(type: K, listener: Listener<Events[K]>) => () => void;
  /** Removes a listener added with `on`. */
  off: <K extends keyof Events>(type: K, listener: Listener<Events[K]>) => void;
  /** Calls every listener of `type`, in subscription order, with `payload`. */
  emit: <K extends keyof Events>(type: K, payload: Events[K]) => void;
  /** Number of listeners for `type` (handy in tests and for leak checks). */
  listenerCount: (type: keyof Events) => number;
  /** Removes every listener. */
  clear: () => void;
}

/** Creates an empty event bus. */
export function createEventBus<Events extends object>(): EventBus<Events> {
  const listeners = new Map<keyof Events, Set<Listener<never>>>();

  const off: EventBus<Events>['off'] = (type, listener) => {
    listeners.get(type)?.delete(listener);
  };

  return {
    on: (type, listener) => {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
      return () => off(type, listener);
    },
    off,
    emit: (type, payload) => {
      const set = listeners.get(type);
      if (!set) return;
      // Copy so listeners can unsubscribe while the event is being delivered.
      for (const listener of [...set]) (listener as Listener<typeof payload>)(payload);
    },
    listenerCount: (type) => listeners.get(type)?.size ?? 0,
    clear: () => listeners.clear(),
  };
}
