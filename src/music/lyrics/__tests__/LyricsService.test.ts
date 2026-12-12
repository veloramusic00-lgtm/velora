import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getOptionalSupabaseClient } from '../../../lib/supabase/client';
import { clearLyricsCache, lookupLyrics } from '../LyricsService';
import { getActiveSyncedLineIndex, parseLrc } from '../parseLrc';

vi.mock('../../../lib/supabase/client', () => ({
  getOptionalSupabaseClient: vi.fn(),
}));

const invoke = vi.fn();
const mockClient = { functions: { invoke } };

function setLyricsResponse(lyrics: unknown) {
  invoke.mockResolvedValue({ data: { lyrics }, error: null });
}

describe('LRCLIB lyrics', () => {
  beforeEach(() => {
    clearLyricsCache();
    invoke.mockReset();
    vi.mocked(getOptionalSupabaseClient).mockReturnValue(mockClient as never);
  });

  it('parses valid timestamps, ignores malformed entries, preserves timestamped blank lines, and sorts by time', () => {
    expect(parseLrc([
      '[00:12.50]Later',
      '[00:61.00]Invalid seconds',
      '[bad:stamp]Invalid timestamp',
      '[00:10.2][00:11.05]Earlier',
      '[00:13.00]',
    ].join('\n'))).toEqual([
      { startTimeMs: 10_200, text: 'Earlier' },
      { startTimeMs: 11_050, text: 'Earlier' },
      { startTimeMs: 12_500, text: 'Later' },
      { startTimeMs: 13_000, text: '' },
    ]);
  });

  it('calculates the active line at and between timestamps', () => {
    const lines = parseLrc('[00:02.00]First\n[00:04.25]Second');
    expect(getActiveSyncedLineIndex(lines, 1.99)).toBe(-1);
    expect(getActiveSyncedLineIndex(lines, 2)).toBe(0);
    expect(getActiveSyncedLineIndex(lines, 3.5)).toBe(0);
    expect(getActiveSyncedLineIndex(lines, 4.25)).toBe(1);
    expect(getActiveSyncedLineIndex(lines, Number.NaN)).toBe(-1);
  });

  it('deduplicates concurrent and cached lookups using normalized track metadata', async () => {
    let resolveResponse: ((response: unknown) => void) | undefined;
    invoke.mockImplementation(
      () => new Promise((resolve) => { resolveResponse = resolve; })
    );
    const first = lookupLyrics({
      title: '  Night Drive ',
      artistName: 'Test Artist',
      albumTitle: 'Album',
      durationSec: 180.2,
    });
    const second = lookupLyrics({
      title: 'night   drive',
      artistName: 'test artist',
      albumTitle: 'ALBUM',
      durationSec: 180,
    });
    expect(invoke).toHaveBeenCalledOnce();
    resolveResponse?.({
      data: {
        lyrics: {
          trackName: 'Night Drive',
          artistName: 'Test Artist',
          plainLyrics: 'First line',
          syncedLyrics: '[00:01.00]First line',
        },
      },
      error: null,
    });

    await expect(first).resolves.toMatchObject({ status: 'found', mode: 'synced' });
    await expect(second).resolves.toMatchObject({ status: 'found', mode: 'synced' });
    await lookupLyrics({ title: 'Night Drive', artistName: 'Test Artist', albumTitle: 'Album', durationSec: 180 });
    expect(invoke).toHaveBeenCalledOnce();
  });

  it('returns a cached missing result for a null proxy response', async () => {
    setLyricsResponse(null);
    await expect(lookupLyrics({ title: 'Unknown', artistName: 'Artist' })).resolves.toEqual({
      status: 'missing',
    });
    await lookupLyrics({ title: 'Unknown', artistName: 'Artist' });
    expect(invoke).toHaveBeenCalledOnce();
  });

  it('uses plain lyrics when synchronized lyrics are absent or invalid', async () => {
    setLyricsResponse({
      trackName: 'Quiet Song',
      artistName: 'Artist',
      plainLyrics: 'First line\n\nLast line',
      syncedLyrics: '[broken]No timestamp',
      hasWordSync: true,
    });
    await expect(lookupLyrics({ title: 'Quiet Song', artistName: 'Artist' })).resolves.toMatchObject({
      status: 'found',
      mode: 'plain',
      plainLines: ['First line', '', 'Last line'],
      lyrics: { hasWordSync: false },
    });
  });

  it('returns authentication and rate-limit failures without throwing', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { status: 401 } });
    await expect(lookupLyrics({ title: 'Song', artistName: 'Artist' })).resolves.toEqual({
      status: 'unavailable',
      reason: 'authentication',
    });
    clearLyricsCache();
    invoke.mockResolvedValueOnce({ data: null, error: { status: 429 } });
    await expect(lookupLyrics({ title: 'Song', artistName: 'Artist' })).resolves.toEqual({
      status: 'unavailable',
      reason: 'rate-limited',
    });
  });
});
