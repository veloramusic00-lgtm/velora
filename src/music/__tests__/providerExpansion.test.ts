import { describe, expect, it, vi } from 'vitest';
import { DeezerProvider } from '../metadata/providers/DeezerProvider';
import { DiscogsProvider } from '../metadata/providers/DiscogsProvider';
import { LastFmProvider } from '../metadata/providers/LastFmProvider';
import { SpotifyMetadataProvider } from '../metadata/providers/SpotifyProvider';
import { YouTubeDataProvider } from '../metadata/providers/YouTubeDataProvider';
import { AppleMusicProvider } from '../metadata/providers/AppleMusicProvider';
import { BrowserFingerprintGenerator } from '../identification/BrowserFingerprintGenerator';
import { NavidromeProvider } from '../sources/providers/NavidromeProvider';
import { AmpacheProvider } from '../sources/providers/AmpacheProvider';

describe('VELORA external provider expansion', () => {
  it('normalizes Last.fm, Discogs, Spotify, YouTube, Apple Music and Deezer responses', async () => {
    const lastfm = new LastFmProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        results: { trackmatches: { track: [{ name: 'Test Track', artist: 'Test Artist', mbid: 'aabbcc', duration: '240000' }] } },
      }), { status: 200 })),
    });
    expect((await lastfm.search('Test', 5))[0]).toMatchObject({
      title: 'Test Track',
      artistName: 'Test Artist',
      durationSec: 240,
      provider: 'lastfm',
    });

    const discogs = new DiscogsProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        results: [{ id: 123, title: 'Test Artist - Test Album', cover_image: 'https://example.com/cover.jpg' }],
      }), { status: 200 })),
    });
    expect((await discogs.search('Test', 5))[0]).toMatchObject({
      title: 'Test Album',
      artistName: 'Test Artist',
      provider: 'discogs',
    });

    const spotify = new SpotifyMetadataProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        tracks: { items: [{ id: 'sp1', name: 'Spotify Track', duration_ms: 180000, artists: [{ name: 'Spotify Artist' }], album: { name: 'Spotify Album', images: [{ url: 'https://example.com/sp.jpg' }] }, external_ids: { isrc: 'USAAA1200001' } }] },
      }), { status: 200 })),
    });
    expect((await spotify.search('Test', 5))[0]).toMatchObject({
      title: 'Spotify Track',
      artistName: 'Spotify Artist',
      primaryIsrc: 'USAAA1200001',
      provider: 'spotify',
    });

    const youtube = new YouTubeDataProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        items: [{ id: { videoId: 'yt1' }, snippet: { title: 'YouTube Result', channelTitle: 'Channel', thumbnails: { high: { url: 'https://example.com/yt.jpg' } } } }],
      }), { status: 200 })),
    });
    expect((await youtube.search('Test', 5))[0]).toMatchObject({
      title: 'YouTube Result',
      provider: 'youtube',
    });

    const apple = new AppleMusicProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        results: { songs: { data: [{ id: 'am1', attributes: { name: 'Apple Track', artistName: 'Apple Artist', albumName: 'Apple Album', isrc: 'USAAA1200002', durationInMillis: 200000, artwork: { url: 'https://example.com/{w}x{h}.jpg' } } }] } },
      }), { status: 200 })),
    });
    expect((await apple.search('Test', 5))[0]).toMatchObject({
      title: 'Apple Track',
      provider: 'applemusic',
    });

    const deezer = new DeezerProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        data: [{ id: 44, title: 'Deezer Track', duration: 210, artist: { name: 'Deezer Artist' }, album: { title: 'Deezer Album', cover_medium: 'https://example.com/dz.jpg' } }],
      }), { status: 200 })),
    });
    expect((await deezer.search('Test', 5))[0]).toMatchObject({
      title: 'Deezer Track',
      durationSec: 210,
      provider: 'deezer',
    });
  });

  it('reports missing server credentials and does not invent a playable stream', async () => {
    const navidrome = new NavidromeProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'NAVIDROME secrets missing' }), { status: 501 })),
    });
    await expect(navidrome.search('Test')).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });

    const ampache = new AmpacheProvider({
      fetchFn: vi.fn(async () => new Response(JSON.stringify({ error: 'AMPACHE secrets missing' }), { status: 501 })),
    });
    await expect(ampache.search('Test')).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });
  });

  it('returns cancellation and never fabricates browser Chromaprint fingerprints', async () => {
    const generator = new BrowserFingerprintGenerator();
    expect(generator.getStatus().available).toBe(false);
    await expect(generator.generate(new File([], 'track.mp3'), true)).rejects.toThrow(/not bundled/i);
  });
});
