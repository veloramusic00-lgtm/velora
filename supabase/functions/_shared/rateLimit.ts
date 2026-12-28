export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

export interface SlidingWindowLimiter {
  check(key: string, nowMs?: number): RateLimitDecision;
  reset(): void;
}

/**
 * Lightweight in-memory sliding-window rate limiter suitable for Edge Functions.
 * Bounds memory usage by evicting expired buckets when the map grows past maxEntries.
 */
export function createRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
  maxEntries?: number;
}): SlidingWindowLimiter {
  const maxRequests = Math.max(1, Math.floor(options.maxRequests));
  const windowMs = Math.max(1000, Math.floor(options.windowMs));
  const maxEntries = Math.max(64, Math.floor(options.maxEntries ?? 2000));
  const buckets = new Map<string, number[]>();

  function prune(nowMs: number): void {
    const cutoff = nowMs - windowMs;
    for (const [key, timestamps] of buckets) {
      const fresh = timestamps.filter((ts) => ts > cutoff);
      if (fresh.length === 0) buckets.delete(key);
      else buckets.set(key, fresh);
    }
    while (buckets.size > maxEntries) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }

  return {
    check(rawKey: string, nowMs = Date.now()): RateLimitDecision {
      const key = rawKey.trim().slice(0, 160) || 'anonymous';
      if (buckets.size > maxEntries) {
        prune(nowMs);
      }
      const cutoff = nowMs - windowMs;
      const existing = (buckets.get(key) ?? []).filter((ts) => ts > cutoff);

      if (existing.length >= maxRequests) {
        const oldest = existing[0] ?? nowMs;
        const retryAfterMs = Math.max(1000, windowMs - (nowMs - oldest));
        buckets.set(key, existing);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSec: Math.ceil(retryAfterMs / 1000),
        };
      }

      existing.push(nowMs);
      buckets.set(key, existing);
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.length),
        retryAfterSec: 0,
      };
    },

    reset(): void {
      buckets.clear();
    },
  };
}

export function getRateLimitClientKey(req: Request, userId?: string | null): string {
  if (userId) return `user:${userId}`;
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  const realIp = req.headers.get('x-real-ip')?.trim();
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  return `ip:${cfIp || realIp || forwarded || 'unknown'}`;
}
