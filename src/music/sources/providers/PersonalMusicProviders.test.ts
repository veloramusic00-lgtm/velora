import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../../../types/velora';
import { NavidromeProvider } from './PersonalMusicProviders';

function makeTrack(id: string): Track {
  return {
    id,
    title: 'Personal FLAC',
    artistId: 'art-1',
    artistName: 'Alice',
    albumId: 'alb-1',
    albumTitle: 'Home Vault',
    durationSec: 180,
    artworkUrl: '',
    genreIds: [],
    language: 'English',
    releaseYear: 2025,
    waveformPeaks: [],
    sourceKind: 'remote-url',
    providerId: 'navidrome',
    audioMetadata: {
      codec: 'FLAC',
      bitDepth: '16-bit',
      sampleRate: '44.1 kHz',
      bitrate: '900 kbps',
      fileSize: 'Unknown',
      audioSource: 'Navidrome Server',
      playbackFormat: 'FLAC',
      badges: [],
      isDemonstration: false,
    },
  };
}

describe('PersonalMusicProviders browser playback authorization', () => {
  it('authorizes and refreshes short-lived playback tokens through personal-music-proxy', async () => {
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      expect(url).toBe('/functions/v1/personal-music-proxy');
      const body = JSON.parse(String(init?.body ?? '{}')) as { action: string; trackId?: string };
      if (body.action === 'authorize_stream') {
        return new Response(
          JSON.stringify({
            streamUrl: 'https://project.supabase.co/functions/v1/personal-music-proxy?token=short-lived',
            expiresAtMs: Date.now() + 300_000,
            connectionId: 'conn-1',
          }),
          { status: 200 }
        );
      }
      if (body.action === 'search') {
        return new Response(
          JSON.stringify({
            songs: [
              {
                id: 's1',
                title: 'Vault Track',
                artist: 'Alice',
                album: 'Archive',
                duration: 200,
                suffix: 'flac',
                bitRate: 1000,
                streamUrl: 'https://project.supabase.co/functions/v1/personal-music-proxy?token=search-tok',
                expiresAtMs: Date.now() + 300_000,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response(JSON.stringify({ error: 'unexpected' }), { status: 400 });
    });

    const provider = new NavidromeProvider({ fetchFn: mockFetch as typeof fetch });
    const results = await provider.search('Vault');
    expect(results).toHaveLength(1);
    expect(results[0].streamUrl).toContain('token=search-tok');
    expect(results[0].expiresAtMs).toBeGreaterThan(Date.now());

    const resolved = await provider.resolveForTrack(makeTrack('navidrome-s1'));
    expect(resolved?.streamUrl).toContain('token=short-lived');

    const refreshed = await provider.refreshAuthorization(results[0]);
    expect(refreshed.streamUrl).toContain('token=short-lived');
    expect(refreshed.available).toBe(true);
  });

  it('rejects unauthenticated or forbidden responses with AUDIO_SOURCE_UNAUTHORIZED', async () => {
    const provider = new NavidromeProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 })) as typeof fetch,
    });
    await expect(provider.search('Vault')).rejects.toMatchObject({
      code: 'AUDIO_SOURCE_UNAUTHORIZED',
    });
  });

  it('does not report configured without an active user server connection', () => {
    const provider = new NavidromeProvider();
    expect(provider.isConfigured()).toBe(false);
  });
});
