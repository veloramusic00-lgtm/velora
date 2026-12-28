import { describe, expect, it } from 'vitest';
import { createRateLimiter, getRateLimitClientKey } from './rateLimit';

describe('Edge Function rate limiter', () => {
  it('enforces maxRequests within the sliding window and recovers after expiry', () => {
    const limiter = createRateLimiter({ maxRequests: 2, windowMs: 10_000 });
    const t0 = 1_700_000_000_000;

    expect(limiter.check('user:a', t0)).toEqual({ allowed: true, remaining: 1, retryAfterSec: 0 });
    expect(limiter.check('user:a', t0 + 1_000)).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });

    const blocked = limiter.check('user:a', t0 + 2_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThan(0);

    // Independent key is unaffected
    expect(limiter.check('user:b', t0 + 2_000).allowed).toBe(true);

    // After window slides past first timestamp
    expect(limiter.check('user:a', t0 + 10_001).allowed).toBe(true);
  });

  it('derives stable rate limit keys preferring authenticated user ID', () => {
    const req = new Request('https://example.com', {
      headers: { 'x-forwarded-for': '203.0.113.5, 10.0.0.1' },
    });
    expect(getRateLimitClientKey(req, 'user-123')).toBe('user:user-123');
    expect(getRateLimitClientKey(req, null)).toBe('ip:203.0.113.5');
  });
});
