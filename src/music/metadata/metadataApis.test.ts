import { describe, expect, it, vi } from 'vitest';
import { nexusProviderRegistry } from '../sources/nexusProviderRegistry';
import { DeezerProvider, LastFmProvider } from './providers/ExternalMetadataProviders';
import { MusicBrainzProvider } from './providers/MusicBrainzProvider';
import { MetadataResolver } from './services/MetadataResolver';

describe('Phase 3 metadata API hardening', () => {
  it('never registers metadata-only providers as audio playback providers', () => {
    const audioProviderIds = new Set(nexusProviderRegistry.list().map((item) => item.provider.id));
    for (const metadataOnly of [
      'musicbrainz',
      'theaudiodb',
      'lastfm',
      'discogs',
      'deezer',
      'spotify',
      'applemusic',
      'youtube',
      'coverartarchive',
      'lrclib',
    ]) {
      expect(audioProviderIds.has(metadataOnly as never)).toBe(false);
    }
  });

  it('surfaces Last.fm HTTP 200 API error payloads as provider failures', async () => {
    const lastfm = new LastFmProvider({
      fetchFn: vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 10, message: 'Invalid API key' }), {
            status: 200,
          })
      ) as typeof fetch,
    });
    await expect(lastfm.search('Track')).rejects.toMatchObject({
      code: 'METADATA_PROVIDER_UNAVAILABLE',
      message: 'Invalid API key',
    });
  });

  it('preserves ISRC from Deezer responses and deduplicates cross-provider results by ISRC', async () => {
    const deezer = new DeezerProvider({
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                {
                  id: 1001,
                  title: 'Shared Track',
                  isrc: 'USAAA1200001',
                  duration: 200,
                  artist: { name: 'Shared Artist' },
                  album: { title: 'Shared Album', cover_xl: 'https://example.com/dz-xl.jpg' },
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });

    const dzResults = await deezer.search('Shared Track');
    expect(dzResults[0].primaryIsrc).toBe('USAAA1200001');
    expect(dzResults[0].provider).toBe('deezer');

    const mb = new MusicBrainzProvider({
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              recordings: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  title: 'Shared Track',
                  length: 200000,
                  'artist-credit': [{ name: 'Shared Artist' }],
                  isrcs: ['USAAA1200001'],
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
      minIntervalMs: 1,
    });

    const resolver = new MetadataResolver(mb, [deezer]);
    const outcome = await resolver.identifyTrack({
      title: 'Shared Track',
      artist: 'Shared Artist',
      durationSec: 200,
    });
    expect(outcome.candidates).toHaveLength(1);
    expect(outcome.bestMatch?.recording.primaryIsrc).toBe('USAAA1200001');
  });
});
