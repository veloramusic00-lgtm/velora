import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ALBUMS, ARTISTS, GENRES, INITIAL_PLAYLISTS, TRACKS } from '../../data/catalog';
import type { Track } from '../../types/velora';
import { ArtworkCache } from '../artwork/cache/ArtworkCache';
import { CoverArtArchiveProvider } from '../artwork/providers/CoverArtArchiveProvider';
import { ArtworkResolver } from '../artwork/services/ArtworkResolver';
import { extractFilenameHints, TrackIdentifier } from '../identification/TrackIdentifier';
import { MetadataCache } from '../metadata/cache/MetadataCache';
import { AcoustIDProvider } from '../metadata/providers/AcoustIDProvider';
import { MusicBrainzProvider } from '../metadata/providers/MusicBrainzProvider';
import { TheAudioDBProvider } from '../metadata/providers/TheAudioDBProvider';
import { ISRCResolver } from '../metadata/services/ISRCResolver';
import { MetadataMerger, scoreMetadataMatch } from '../metadata/services/MetadataMerger';
import { MetadataResolver } from '../metadata/services/MetadataResolver';
import {
  extractEditionTag,
  normalizeUnicodeText,
  transliterateDevanagariToLatin,
} from '../metadata/utils/metadataNormalizer';
import { validateIsrc } from '../metadata/utils/metadataValidator';
import { OfflineDatabase } from '../offline/OfflineDatabase';
import { evaluateOfflineEligibility } from '../offline/OfflineEligibility';
import { OfflineManager } from '../offline/OfflineManager';
import { executeCatalogueSearch } from '../search/MusicSearchEngine';
import { InternetArchiveAudioProvider } from '../sources/providers/InternetArchiveAudioProvider';
import { AudioSourceResolver } from '../sources/services/AudioSourceResolver';
import type { AudioSourceCandidate } from '../sources/types/source.types';

describe('Phase 03 Metadata Normalization, ISRC, Scoring & MusicBrainz', () => {
  it('cleans filename separators while preserving known acronym punctuation', () => {
    expect(extractFilenameHints('song_name_remastered.flac').title).toBe('song name remastered');
    expect(extractFilenameHints('artist_name_track_01.mp3').title).toBe('artist name track 01');
    expect(extractFilenameHints('AC_DC_Back_In_Black.wav').title).toBe('AC_DC Back In Black');
    expect(extractFilenameHints('01 - Northbound - Quiet Harbor.flac')).toEqual({
      artist: 'Northbound',
      title: 'Quiet Harbor',
    });
  });

  it('normalizes Unicode, Hindi Devanagari transliteration, and distinguishes release editions', () => {
    expect(normalizeUnicodeText('  “Midnight\u2014Confessions”  ')).toBe('"Midnight-Confessions"');
    expect(transliterateDevanagariToLatin('तुम ही हो')).toContain('tum');
    expect(extractEditionTag('Raat Ke Sur (2024 Remastered)')).toBe('Remastered');
    expect(extractEditionTag('Starlit Reverie (Acoustic Version)')).toBe('Acoustic');
    expect(extractEditionTag('Midnight Confessions - Live at Mumbai')).toBe('Live');
  });

  it('validates and normalizes ISO 3901 ISRCs cleanly', () => {
    const valid = validateIsrc('ISRC IN-VLR-26-00123');
    expect(valid.valid).toBe(true);
    expect(valid.normalized).toBe('INVLR2600123');
    expect(valid.countryCode).toBe('IN');
    expect(valid.registrantCode).toBe('VLR');

    const bad = validateIsrc('INVALID-123');
    expect(bad.valid).toBe(false);
    expect(bad.error).toMatch(/ISO 3901/i);
  });

  it('parses MusicBrainz responses, handles 429 retries, caches results, and scores matches honestly', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('rate limited', {
          status: 429,
          headers: { 'Retry-After': '0.01' },
        });
      }
      return new Response(
        JSON.stringify({
          recordings: [
            {
              id: '11111111-1111-4111-8111-111111111111',
              title: 'Tum Hi Ho',
              length: 262000,
              'artist-credit': [
                {
                  name: 'Arijit Singh',
                  artist: {
                    id: '22222222-2222-4222-8222-222222222222',
                    name: 'Arijit Singh',
                  },
                },
              ],
              isrcs: ['INT101300412'],
              releases: [
                {
                  id: '33333333-3333-4333-8333-333333333333',
                  title: 'Aashiqui 2',
                  date: '2013-04-06',
                  country: 'IN',
                  'release-group': {
                    id: '44444444-4444-4444-8444-444444444444',
                    'primary-type': 'Album',
                  },
                },
              ],
            },
            {
              id: '55555555-5555-4555-8555-555555555555',
              title: 'Tum Hi Ho (Live Acoustic)',
              length: 290000,
              'artist-credit': [{ name: 'Arijit Singh' }],
              isrcs: ['INT101300412'],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const provider = new MusicBrainzProvider({
      fetchFn: mockFetch,
      minIntervalMs: 1,
      backoffBaseMs: 5,
    });
    const resolver = new MetadataResolver(provider);
    const outcome = await resolver.identifyTrack({
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Aashiqui 2',
      durationSec: 262,
      isrc: 'IN-T10-13-00412',
    });

    expect(calls).toBe(2); // Initial 429 retried cleanly
    expect(outcome.bestMatch).not.toBeNull();
    expect(outcome.bestMatch?.recording.mbid).toBe('11111111-1111-4111-8111-111111111111');
    expect(outcome.bestMatch?.status).toBe('verified');
    expect(outcome.candidates[1].breakdown.editionPenalty).toBeGreaterThan(0);

    // Second identical search hits MetadataCache without hitting network
    await resolver.identifyTrack({
      title: 'Tum Hi Ho',
      artist: 'Arijit Singh',
      album: 'Aashiqui 2',
      durationSec: 262,
      isrc: 'IN-T10-13-00412',
    });
    expect(calls).toBe(2);
  });

  it('preserves user-supplied metadata fields when merging incoming provider metadata', () => {
    const merger = new MetadataMerger();
    const rec = new MusicBrainzProvider({ minIntervalMs: 1 }).normalizeRecording({
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Provider Title',
      'artist-credit': [{ name: 'Provider Artist' }],
      isrcs: ['INVLR2600099'],
    });

    const scored = scoreMetadataMatch({ title: 'Provider Title', artist: 'Provider Artist' }, rec);
    const merged = merger.mergeWithUserPriority(
      {
        title: 'User Custom Title',
        userSuppliedFields: ['title'],
      },
      rec,
      scored.confidence
    );

    expect(merged.title).toBe('User Custom Title');
    expect(merged.artistName).toBe('Provider Artist');
    expect(merged.provenance.artistName.provider).toBe('musicbrainz');
  });

  it('validates MetadataCache expiration and ISRC duplicate detection across editions', () => {
    const cache = new MetadataCache<string>({ ttlMs: 100, storagePrefix: null });
    cache.set('k1', 'value', 100, 1000);
    expect(cache.get('k1', 1050)).toBe('value');
    expect(cache.get('k1', 1200)).toBeNull();

    const isrcRes = new ISRCResolver();
    const dupes = isrcRes.detectDuplicateByIsrc(
      [
        { id: 'ed1', isrc: 'IN-VLR-26-00001', editionTag: 'Studio' },
        { id: 'ed2', isrc: 'INVLR2600001', editionTag: 'Remastered' },
        { id: 'ed3', isrc: 'USVLR2600999', editionTag: 'Studio' },
      ],
      'INVLR2600001'
    );
    expect(dupes.map((d) => d.id)).toEqual(['ed1', 'ed2']);
  });

  it('enforces explicit user consent and API key checks on AcoustID lookups', async () => {
    const acoust = new AcoustIDProvider();
    await expect(
      acoust.lookupByFingerprint({
        fingerprint: 'AQADtMQy...',
        durationSec: 180,
        userConsentGranted: false,
      })
    ).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });
  });
});

describe('Phase 03 Cover Art Archive & Artwork Caching', () => {
  it('resolves Cover Art Archive thumbnails cleanly and falls back gracefully on 404', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('/release/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')) {
        return new Response(
          JSON.stringify({
            images: [
              {
                id: 901,
                front: true,
                types: ['Front'],
                image: 'https://coverartarchive.org/release/aaa/orig.jpg',
                thumbnails: {
                  '250': 'https://coverartarchive.org/release/aaa/250.jpg',
                  '500': 'https://coverartarchive.org/release/aaa/500.jpg',
                  '1200': 'https://coverartarchive.org/release/aaa/1200.jpg',
                },
              },
              {
                id: 902,
                back: true,
                types: ['Back'],
                image: 'https://coverartarchive.org/release/aaa/back.jpg',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    }) as unknown as typeof fetch;

    const caa = new CoverArtArchiveProvider({ fetchFn: mockFetch, minIntervalMs: 1 });
    const cache = new ArtworkCache({ storagePrefix: null });
    const resolver = new ArtworkResolver(caa, cache);

    const art = await resolver.resolveReleaseArtwork({
      releaseMbid: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    });
    expect(art.isFallback).toBe(false);
    expect(art.thumbUrl).toBe('https://coverartarchive.org/release/aaa/250.jpg');
    expect(art.primaryUrl).toBe('https://coverartarchive.org/release/aaa/500.jpg');
    expect(art.hiResUrl).toBe('https://coverartarchive.org/release/aaa/1200.jpg');
    expect(art.backCover?.originalUrl).toBe('https://coverartarchive.org/release/aaa/back.jpg');

    const missingArt = await resolver.resolveReleaseArtwork({
      releaseMbid: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      fallbackUrl: '/artwork/fallback.jpg',
    });
    expect(missingArt.isFallback).toBe(true);
    expect(missingArt.primaryUrl).toBe('/artwork/fallback.jpg');
  });
});

describe('Phase 03 Multi-Script Ranked Search & Identification', () => {
  const baseTrack: Track = {
    id: 'trk-raat-ke-sur',
    title: 'Raat Ke Sur',
    artistId: 'art-studio',
    artistName: 'Studio Acoustic Ensemble',
    albumId: 'alb-night-sessions',
    albumTitle: 'Night Sessions',
    durationSec: 215,
    trackNumber: 1,
    genreIds: ['acoustic'],
    language: 'Hindi',
    releaseYear: 2024,
    waveformPeaks: [],
    artworkUrl: '/artwork/acoustic-guitar.jpg',
    sourceKind: 'local-file',
    lyrics: [],
    audioMetadata: {
      codec: 'FLAC',
      bitDepth: '24-bit',
      sampleRate: '48 kHz',
      bitrate: '1620 kbps',
      fileSize: '40 MB',
      audioSource: 'Local File',
      playbackFormat: 'FLAC',
      sampleRateHz: 48000,
      bitDepthNum: 24,
      channels: 2,
      isDemonstration: false,
      badges: ['FLAC', 'Lossless', 'High Resolution'],
    },
  };

  const customTracks: Track[] = [
    baseTrack,
    {
      ...baseTrack,
      id: 'trk-tum-hi-ho',
      title: 'Tum Hi Ho (तुम ही हो)',
      artistId: 'art-arijit',
      artistName: 'Arijit Singh',
      albumId: 'alb-aashiqui-2',
      albumTitle: 'Aashiqui 2',
      language: 'Hindi',
      sourceKind: 'local-file',
    },
  ];

  it('ranks exact, combined artist+title, Hindi Devanagari, Romanized Hindi, and typo queries', () => {
    const devanagari = executeCatalogueSearch('तुम ही हो', {
      tracks: customTracks,
      artists: ARTISTS,
      albums: ALBUMS,
      genres: GENRES,
      playlists: INITIAL_PLAYLISTS,
    });
    expect(devanagari.songs[0]?.track.id).toBe('trk-tum-hi-ho');

    const combined = executeCatalogueSearch('tum hi ho arijit', {
      tracks: customTracks,
      artists: ARTISTS,
      albums: ALBUMS,
      genres: GENRES,
      playlists: INITIAL_PLAYLISTS,
    });
    expect(combined.songs[0]?.track.id).toBe('trk-tum-hi-ho');

    const typo = executeCatalogueSearch('raat ke sru', {
      tracks: customTracks,
      artists: ARTISTS,
      albums: ALBUMS,
      genres: GENRES,
      playlists: INITIAL_PLAYLISTS,
    });
    expect(typo.songs.some((r) => r.track.id === 'trk-raat-ke-sur')).toBe(true);

    const empty = executeCatalogueSearch('   ', {
      tracks: customTracks,
      artists: ARTISTS,
      albums: ALBUMS,
      genres: GENRES,
      playlists: INITIAL_PLAYLISTS,
    });
    expect(empty.totalSongsCount).toBe(0);
  });

  it('supports search pagination and AbortSignal cancellation cleanly', () => {
    const controller = new AbortController();
    controller.abort();
    expect(() =>
      executeCatalogueSearch(
        'raat',
        { tracks: customTracks, artists: ARTISTS, albums: ALBUMS, genres: GENRES, playlists: INITIAL_PLAYLISTS },
        { signal: controller.signal }
      )
    ).toThrow();

    const paged = executeCatalogueSearch(
      'a',
      { tracks: customTracks, artists: ARTISTS, albums: ALBUMS, genres: GENRES, playlists: INITIAL_PLAYLISTS },
      { page: 1, pageSize: 1 }
    );
    expect(paged.songs.length).toBeLessThanOrEqual(1);
  });

  it('runs local track header + filename hint identification workflow cleanly', async () => {
    const wavHeader = new ArrayBuffer(44);
    const v = new DataView(wavHeader);
    'RIFF'.split('').forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
    v.setUint32(4, 36 + 48000 * 8, true);
    'WAVEfmt '.split('').forEach((c, i) => v.setUint8(8 + i, c.charCodeAt(0)));
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, 48000, true);
    v.setUint32(28, 192000, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    'data'.split('').forEach((c, i) => v.setUint8(36 + i, c.charCodeAt(0)));
    v.setUint32(40, 48000 * 8, true);

    const file = new File([wavHeader], '02 - Meera Sen - Raat Ke Sur.wav', { type: 'audio/wav' });

    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ recordings: [] }), { status: 200 })
    ) as unknown as typeof fetch;
    const identifier = new TrackIdentifier({
      resolver: new MetadataResolver(new MusicBrainzProvider({ fetchFn: mockFetch, minIntervalMs: 1 })),
    });

    const outcome = await identifier.identifyLocalFile({ file });
    expect(outcome.fileMetadata.format).toBe('WAV');
    expect(outcome.hints.artist).toBe('Meera Sen');
    expect(outcome.hints.title).toBe('Raat Ke Sur');
    expect(outcome.verificationStatus).toBe('unmatched');
  });
});

describe('TheAudioDB Metadata Provider', () => {
  it('normalizes successful artist, album, track and MusicBrainz lookup responses', async () => {
    const mockFetch = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as { endpoint: string; params: Record<string, string> };
      if (body.endpoint === 'search_artist') {
        return new Response(JSON.stringify({
          artists: [{
            idArtist: '112',
            strArtist: 'Test Artist',
            strCountry: 'India',
            strCountryCode: 'IN',
            strGenre: 'Indian',
            strBiographyEN: 'Test biography',
            strArtistThumb: 'https://example.com/artist.jpg',
            intFormedYear: '2001',
            strMusicBrainzID: '22222222-2222-4222-8222-222222222222',
          }],
        }), { status: 200 });
      }
      if (body.endpoint === 'search_album') {
        return new Response(JSON.stringify({
          album: [{
            idAlbum: '211',
            idArtist: '112',
            strAlbum: 'Test Album',
            strArtist: 'Test Artist',
            intYearReleased: '2024',
            strGenre: 'Indian',
            strMusicBrainzAlbumID: '33333333-3333-4333-8333-333333333333',
            strMusicBrainzAlbumGroupID: '44444444-4444-4444-8444-444444444444',
            strAlbumThumb: 'https://example.com/album.jpg',
          }],
        }), { status: 200 });
      }
      if (body.endpoint === 'search_track') {
        return new Response(JSON.stringify({
          track: [{
            idTrack: '311',
            idAlbum: '211',
            idArtist: '112',
            strTrack: 'Test Track',
            strAlbum: 'Test Album',
            strArtist: 'Test Artist',
            strGenre: 'Indian',
            intDuration: '240000',
            intTrackNumber: '3',
            strMusicBrainzTrackID: '55555555-5555-4555-8555-555555555555',
          }],
        }), { status: 200 });
      }
      if (body.endpoint === 'artist_mbid_lookup') {
        return new Response(JSON.stringify({
          artists: [{ idArtist: '112', strArtist: 'Test Artist', strMusicBrainzID: body.params.mbid }],
        }), { status: 200 });
      }
      if (body.endpoint === 'album_mbid_lookup') {
        return new Response(JSON.stringify({
          album: [{ idAlbum: '211', strAlbum: 'Test Album', strArtist: 'Test Artist', strMusicBrainzAlbumID: body.params.mbid }],
        }), { status: 200 });
      }
      if (body.endpoint === 'track_mbid_lookup') {
        return new Response(JSON.stringify({
          track: [{ idTrack: '311', strTrack: 'Test Track', strArtist: 'Test Artist', strMusicBrainzTrackID: body.params.mbid }],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as unknown as typeof fetch;

    const provider = new TheAudioDBProvider({ fetchFn: mockFetch, minIntervalMs: 1, maxRetries: 0 });
    const artists = await provider.searchArtists('Test Artist');
    expect(artists[0].theAudioDbArtistId).toBe('112');
    expect(artists[0].externalIds.musicbrainz_artist_id).toBe('22222222-2222-4222-8222-222222222222');
    expect(artists[0].provenance.name.provider).toBe('theaudiodb');

    const albums = await provider.searchAlbums('Test Artist', 'Test Album');
    expect(albums[0].theAudioDbAlbumId).toBe('211');
    expect(albums[0].mbid).toBe('33333333-3333-4333-8333-333333333333');

    const tracks = await provider.searchTracks('Test Artist', 'Test Track');
    expect(tracks[0].theAudioDbTrackId).toBe('311');
    expect(tracks[0].durationSec).toBe(240);
    expect(tracks[0].externalIds?.theaudiodb_track_id).toBe('311');

    await expect(provider.lookupArtistByMbid('22222222-2222-4222-8222-222222222222')).resolves.toBeDefined();
    await expect(provider.lookupAlbumByMbid('33333333-3333-4333-8333-333333333333')).resolves.toBeDefined();
    await expect(provider.lookupTrackByMbid('55555555-5555-4555-8555-555555555555')).resolves.toBeDefined();
  });

  it('returns empty results and rejects malformed parameters', async () => {
    const mockFetch = vi.fn(async () => new Response(JSON.stringify({
      artists: null,
      album: null,
      track: null,
    }), { status: 200 })) as unknown as typeof fetch;
    const provider = new TheAudioDBProvider({ fetchFn: mockFetch, minIntervalMs: 1, maxRetries: 0 });

    await expect(provider.searchArtists('')).resolves.toEqual([]);
    await expect(provider.searchAlbums('', '')).resolves.toEqual([]);
    await expect(provider.searchTracks('', '')).resolves.toEqual([]);
    await expect(provider.lookupArtist('not-a-number')).rejects.toMatchObject({ code: 'METADATA_NOT_FOUND' });
    await expect(provider.lookupAlbumByMbid('bad-mbid')).rejects.toMatchObject({ code: 'METADATA_NOT_FOUND' });
  });

  it('caches identical searches and deduplicates concurrent in-flight requests', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return new Response(JSON.stringify({
        artists: [{ idArtist: '112', strArtist: 'Cached Artist' }],
      }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = new TheAudioDBProvider({ fetchFn: mockFetch, minIntervalMs: 1, maxRetries: 0 });

    const [first, second] = await Promise.all([
      provider.searchArtists('Cached Artist'),
      provider.searchArtists('Cached Artist'),
    ]);
    expect(first[0].name).toBe('Cached Artist');
    expect(second[0].name).toBe('Cached Artist');
    expect(calls).toBe(1);

    await provider.searchArtists('Cached Artist');
    expect(calls).toBe(1);
  });

  it('retries upstream 429 responses and reports upstream failures', async () => {
    let calls = 0;
    const retryFetch = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return new Response('rate limited', { status: 429 });
      return new Response(JSON.stringify({
        artists: [{ idArtist: '112', strArtist: 'Recovered Artist' }],
      }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = new TheAudioDBProvider({
      fetchFn: retryFetch,
      minIntervalMs: 1,
      backoffBaseMs: 5,
    });
    await expect(provider.searchArtists('Recovered Artist')).resolves.toHaveLength(1);
    expect(calls).toBe(2);

    const failingFetch = vi.fn(async () => new Response('unavailable', { status: 503 })) as unknown as typeof fetch;
    const failingProvider = new TheAudioDBProvider({
      fetchFn: failingFetch,
      minIntervalMs: 1,
      maxRetries: 0,
    });
    await expect(failingProvider.searchArtists('Unavailable')).rejects.toMatchObject({
      code: 'METADATA_RATE_LIMITED',
    });
  });
});

describe('Phase 03 Audio Providers & Offline Library Eligibility / Integrity', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:velora-offline/1'),
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }
  });

  it('filters Internet Archive results strictly to permitted open/public-domain licenses', async () => {
    const mockFetch = vi.fn(async (url: string) => {
      if (url.includes('advancedsearch.php')) {
        return new Response(
          JSON.stringify({
            response: {
              docs: [
                {
                  identifier: 'pd-symphony-test',
                  title: 'Nocturne Op 9',
                  creator: 'Chopin Archive',
                  licenseurl: 'https://creativecommons.org/publicdomain/mark/1.0/',
                },
                {
                  identifier: 'restricted-all-rights',
                  title: 'Restricted Work',
                  licenseurl: 'https://example.com/all-rights-reserved',
                },
              ],
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          metadata: {
            identifier: 'pd-symphony-test',
            title: 'Nocturne Op 9',
            creator: 'Chopin Archive',
            licenseurl: 'https://creativecommons.org/publicdomain/mark/1.0/',
          },
          files: [
            { name: 'nocturne.flac', length: '185', size: '24000000' },
            { name: 'nocturne.mp3', length: '185', size: '4400000' },
          ],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const ia = new InternetArchiveAudioProvider({ fetchFn: mockFetch, minIntervalMs: 1 });
    const hits = await ia.search('nocturne', 5);
    expect(hits.length).toBe(1);
    expect(hits[0].quality?.format).toBe('FLAC');
    expect(hits[0].license.downloadEligible).toBe(true);
    expect(hits[0].license.ownershipClass).toBe('public-domain');

  });

  it('detects expired signed URLs and unavailable tracks cleanly in AudioSourceResolver', async () => {
    expect(TRACKS.length).toBe(0);
    const assetlessTrack: Track = {
      id: 'trk-source-check',
      title: 'Signed Source Check',
      artistId: 'art-check',
      artistName: 'Test Ensemble',
      albumId: 'alb-check',
      albumTitle: 'Studio Reference',
      durationSec: 180,
      trackNumber: 1,
      genreIds: ['acoustic'],
      language: 'English',
      releaseYear: 2025,
      waveformPeaks: [],
      artworkUrl: '/artwork/studio-vocal-warm.jpg',
      sourceKind: 'supabase-storage',
      lyrics: [],
      audioMetadata: {
        codec: 'FLAC',
        bitDepth: '24-bit',
        sampleRate: '48 kHz',
        bitrate: '1620 kbps',
        fileSize: '42 MB',
        audioSource: 'Supabase Private Storage',
        playbackFormat: 'FLAC',
        sampleRateHz: 48000,
        bitDepthNum: 24,
        channels: 2,
        isDemonstration: false,
        badges: ['FLAC', 'Lossless', 'High Resolution'],
      },
    };
    const resolver = new AudioSourceResolver([]);
    const expiredRes = await resolver.resolveTrack({
      ...assetlessTrack,
      audioUrl: 'https://zbeegacjlvuqgrttutol.supabase.co/storage/v1/object/sign/user-audio/test.flac',
      signedUrlExpiresAt: Date.now() - 5000,
    });
    expect(expiredRes.candidate).toBeNull();
    expect(expiredRes.error?.code).toBe('AUDIO_SOURCE_EXPIRED');

    const missingRes = await resolver.resolveTrack({
      ...assetlessTrack,
      sourceKind: 'unavailable',
    });
    expect(missingRes.error?.code).toBe('AUDIO_SOURCE_UNAVAILABLE');
  });

  it('enforces offline eligibility, handles quota/corrupt errors, and verifies binary downloads', async () => {
    expect(
      evaluateOfflineEligibility({
        trackId: 't-restricted',
        sourceUrl: 'https://cdn.example.com/track.mp3',
        ownershipClass: 'licensed-stream',
        downloadEligible: false,
      }).eligible
    ).toBe(false);

    const db = new OfflineDatabase();
    const manager = new OfflineManager(db);

    const baseCandidate: AudioSourceCandidate = {
      id: 'ia:demo',
      trackId: 'trk-pd-1',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      sourceType: 'remote-url',
      streamUrl: 'https://archive.org/download/pd/test.flac',
      requiresCors: true,
      title: 'Public Domain Etude',
      artistName: 'Archive Ensemble',
      quality: { codec: 'FLAC', format: 'FLAC' },
      license: {
        ownershipClass: 'public-domain',
        licenseName: 'Public Domain / CC0',
        downloadEligible: true,
      },
      available: true,
    };

    // Reject empty/corrupted 0-byte download
    await expect(
      manager.downloadAuthorizedTrack({
        candidate: baseCandidate,
        fetchFn: vi.fn(async () => new Response(new Uint8Array(0), { status: 200 })) as unknown as typeof fetch,
      })
    ).rejects.toMatchObject({ code: 'AUDIO_ASSET_CORRUPTED' });

    // Reject quota overflow cleanly
    vi.spyOn(db, 'getStorageEstimate').mockResolvedValue({
      supported: true,
      usageBytes: 1000,
      quotaBytes: 1005,
    });
    await expect(
      manager.downloadAuthorizedTrack({
        candidate: baseCandidate,
        fetchFn: vi.fn(
          async () => new Response(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]), { status: 200 })
        ) as unknown as typeof fetch,
      })
    ).rejects.toMatchObject({ code: 'OFFLINE_STORAGE_FULL' });

    // Valid download + integrity verification + cleanup
    vi.spyOn(db, 'getStorageEstimate').mockResolvedValue({
      supported: true,
      usageBytes: 0,
      quotaBytes: 10_000_000,
    });
    const saved = await manager.downloadAuthorizedTrack({
      candidate: {
        ...baseCandidate,
        license: { ...baseCandidate.license, attribution: 'Archive Ensemble' },
      },
      fetchFn: vi.fn(
        async () => new Response(new Uint8Array([70, 76, 97, 67, 1, 2, 3, 4]), { status: 200 })
      ) as unknown as typeof fetch,
    });

    expect(saved.fileSizeBytes).toBe(8);
    expect(saved.attribution).toBe('Archive Ensemble');
    const check = await manager.verifyIntegrity('trk-pd-1');
    expect(check.valid).toBe(true);

    await manager.removeOfflineAsset('trk-pd-1');
    expect((await manager.listOfflineAssets()).length).toBe(0);
  });
});
