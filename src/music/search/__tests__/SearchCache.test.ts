import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchCache } from '../SearchCache';

describe('Nexus search cache', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('serves normalized memory hits immediately and marks expired entries stale for revalidation', async () => {
    vi.useFakeTimers();
    const now = new Date('2026-01-01T00:00:00Z');
    vi.setSystemTime(now);
    const query = `nexus-cache-${now.getTime()}`;
    const entry = {
      candidates: [],
      recordings: [],
      artworkByRecordingId: {},
    };

    await searchCache.put(query, entry);
    const warm = await searchCache.get(`  ${query.toUpperCase()}  `);
    expect(warm?.isStale).toBe(false);

    vi.advanceTimersByTime(21_000);
    const stale = await searchCache.get(query);
    expect(stale?.isStale).toBe(true);

    vi.advanceTimersByTime(100_000);
    expect(await searchCache.get(query)).toBeNull();
  });

  it('invalidates an entry from both memory and persistent storage', async () => {
    const query = `nexus-cache-invalidate-${Date.now()}`;
    await searchCache.put(query, {
      candidates: [],
      recordings: [],
      artworkByRecordingId: {},
    });

    await searchCache.invalidate(query);

    expect(await searchCache.get(query)).toBeNull();
  });
});
