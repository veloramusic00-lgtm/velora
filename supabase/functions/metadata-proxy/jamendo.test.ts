import { describe, expect, it, vi } from 'vitest';
import { searchJamendoTracks } from './jamendo';

describe('Jamendo metadata proxy', () => {
  it('requests FLAC for streams and downloads, then fills unavailable tracks from MP3 fallback', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                id: 'flac',
                name: 'FLAC stream',
                audio: 'https://audio.example/flac?format=flac',
                audiodownload: 'https://audio.example/flac-download?format=flac',
                audiodownload_allowed: true,
                license_ccurl: 'https://creativecommons.org/licenses/by/4.0/',
              },
              {
                id: 'fallback',
                name: 'Fallback stream',
                audio: '',
                audiodownload: '',
                audiodownload_allowed: true,
                artist_name: 'Fallback Artist',
              },
              {
                id: 'denied',
                name: 'Download denied',
                audio: 'https://audio.example/denied?format=flac',
                audiodownload: '',
                audiodownload_allowed: false,
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            results: [
              {
                id: 'flac',
                audio: 'https://audio.example/flac?format=mp32',
              },
              {
                id: 'fallback',
                audio: 'https://audio.example/fallback?format=mp32',
                audiodownload: 'https://audio.example/fallback-download?format=mp32',
                audiodownload_allowed: true,
              },
              {
                id: 'denied',
                audio: 'https://audio.example/denied?format=mp32',
                audiodownload: 'https://audio.example/denied-download?format=mp32',
                audiodownload_allowed: false,
              },
            ],
          }),
          { status: 200 }
        )
      );

    const result = await searchJamendoTracks(
      'server-only-id',
      { search: '  open tracks ', limit: '7' },
      fetchFn as typeof fetch
    );
    const body = result.body as {
      results: Array<Record<string, unknown> & { id: string }>;
    };
    const [flac, fallback, denied] = body.results;

    const primaryUrl = new URL(fetchFn.mock.calls[0][0] as string);
    expect(primaryUrl.searchParams.get('client_id')).toBe('server-only-id');
    expect(primaryUrl.searchParams.get('search')).toBe('open tracks');
    expect(primaryUrl.searchParams.get('limit')).toBe('7');
    expect(primaryUrl.searchParams.get('audioformat')).toBe('flac');
    expect(primaryUrl.searchParams.get('audiodlformat')).toBe('flac');
    const fallbackUrl = new URL(fetchFn.mock.calls[1][0] as string);
    expect(fallbackUrl.searchParams.get('audioformat')).toBe('mp32');
    expect(fallbackUrl.searchParams.get('audiodlformat')).toBe('mp32');
    expect(flac).toMatchObject({
      _veloraAudioFormat: 'flac',
      _veloraDownloadFormat: 'flac',
      license_ccurl: 'https://creativecommons.org/licenses/by/4.0/',
    });
    expect(fallback).toMatchObject({
      artist_name: 'Fallback Artist',
      audio: 'https://audio.example/fallback?format=mp32',
      audiodownload: 'https://audio.example/fallback-download?format=mp32',
      _veloraAudioFormat: 'mp32',
      _veloraDownloadFormat: 'mp32',
    });
    expect(denied).toMatchObject({
      audio: 'https://audio.example/denied?format=flac',
      audiodownload_allowed: false,
      _veloraAudioFormat: 'flac',
    });
    expect(denied).not.toHaveProperty('_veloraDownloadFormat');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('returns MP3 results when the FLAC request is rejected', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('unsupported', { status: 400 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ results: [{ id: 'mp3', audio: 'https://audio.example/a' }] }), {
          status: 200,
        })
      );

    const result = await searchJamendoTracks('server-id', {}, fetchFn as typeof fetch);
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      results: [{ id: 'mp3', _veloraAudioFormat: 'mp32' }],
    });
  });

  it('does not make a fallback call when Jamendo returns an empty search', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }));
    const result = await searchJamendoTracks('server-id', {}, fetchFn as typeof fetch);

    expect(result.body).toEqual({ results: [] });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('rejects HTTP 200 failed Jamendo API envelopes and strips non-HTTPS audio URLs', async () => {
    const failedFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            headers: { status: 'failed', code: 5, error_message: 'Invalid client_id' },
            results: [],
          }),
          { status: 200 }
        )
    );
    const failed = await searchJamendoTracks('bad-id', { search: 'ambient' }, failedFetch as typeof fetch);
    expect(failed.status).toBe(401);
    expect(failed.body).toEqual({ error: 'Invalid client_id' });

    const mixedFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            results: [
              {
                id: 'insecure',
                audio: 'http://audio.example/insecure?format=flac',
                audiodownload: 'http://audio.example/insecure-dl?format=flac',
                audiodownload_allowed: true,
              },
            ],
          }),
          { status: 200 }
        )
    );
    const mixed = await searchJamendoTracks('ok-id', { search: 'ambient' }, mixedFetch as typeof fetch);
    const body = mixed.body as { results: Array<Record<string, unknown>> };
    expect(body.results[0].audio).toBeUndefined();
    expect(body.results[0].audiodownload).toBeUndefined();
  });
});
