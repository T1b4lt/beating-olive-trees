/**
 * Rate limits for one-shot sounds. Fast tools and workers can fire hundreds of events a second; each sound plays at
 * most `perSecond` times a second (a token bucket), so the mix never turns into noise and the voice count stays low.
 * Pure: the caller passes the time.
 */

/** A token bucket per sound name. */
export interface Throttle<K extends string> {
  /** Whether `key` may play at `nowS` (and, if so, spends a token). */
  readonly allow: (key: K, nowS: number) => boolean;
}

/**
 * Creates a throttle. `rates` gives each name's sustained plays per second (names not listed use `fallback`); a burst
 * of up to `burst` plays is allowed after a quiet moment.
 */
export function createThrottle<K extends string>(
  rates: Partial<Record<K, number>>,
  fallback = 12,
  burst = 2,
): Throttle<K> {
  const buckets = new Map<K, { tokens: number; atS: number }>();
  return {
    allow: (key, nowS) => {
      const rate = rates[key] ?? fallback;
      const bucket = buckets.get(key) ?? { tokens: burst, atS: nowS };
      bucket.tokens = Math.min(burst, bucket.tokens + Math.max(0, nowS - bucket.atS) * rate);
      bucket.atS = nowS;
      buckets.set(key, bucket);
      if (bucket.tokens < 1) return false;
      bucket.tokens -= 1;
      return true;
    },
  };
}
