import { describe, expect, it } from 'vitest';
import { SourceHealthTracker } from './sourceHealthTracker';

describe('SourceHealthTracker', () => {
  it('opens cooldown with exponential backoff after 3 consecutive failures and recovers after expiry or success', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    const t0 = 1_000_000;

    tracker.recordFailure('audius', 'timeout', t0);
    tracker.recordFailure('audius', 'timeout', t0 + 100);
    expect(tracker.isInCooldown('audius', t0 + 200)).toBe(false);

    tracker.recordFailure('audius', '503', t0 + 300);
    expect(tracker.isInCooldown('audius', t0 + 10_000)).toBe(true);
    expect(tracker.isInCooldown('audius', t0 + 31_000)).toBe(false);

    // A 4th consecutive failure doubles cooldown to 60s
    const fourth = tracker.recordFailure('audius', '503', t0 + 32_000);
    expect(fourth.cooldownUntilMs).toBe(t0 + 32_000 + 60_000);

    // Recovery resets consecutive failures and clears cooldown
    const recovered = tracker.recordSuccess('audius', 140, t0 + 40_000);
    expect(recovered.consecutiveFailures).toBe(0);
    expect(recovered.cooldownUntilMs).toBe(0);
    expect(recovered.lastLatencyMs).toBe(140);
    expect(tracker.isInCooldown('audius', t0 + 40_000)).toBe(false);
  });

  it('resets records cleanly per provider or globally', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    tracker.recordSuccess('audius', 100);
    tracker.recordSuccess('internet-archive', 220);

    tracker.reset('audius');
    expect(tracker.getSnapshot().map((r) => r.providerId)).toEqual(['internet-archive']);

    tracker.reset();
    expect(tracker.getSnapshot()).toEqual([]);
  });
});
