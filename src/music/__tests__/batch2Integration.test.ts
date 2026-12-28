import { describe, expect, it, vi } from 'vitest';
import { validateAudioStreamHeaders } from '../../audio/utils/streamValidation';
import { MusicBrainzProvider } from '../metadata/providers/MusicBrainzProvider';
import { DeezerProvider } from '../metadata/providers/ExternalMetadataProviders';
import { MetadataResolver } from '../metadata/services/MetadataResolver';
import { AudioSourceResolver } from '../sources/services/AudioSourceResolver';
import type { AudioProvider, AudioSourceCandidate } from '../sources/types/source.types';
import type { Track } from '../../types/velora';
import {
  createPersonalMusicProxyHandler,
  type PersonalConnectionWithSecret,
  type PersonalMusicStore,
} from '../../../supabase/functions/personal-music-proxy/handler';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const CONN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ENC_KEY = 'batch2-encryption-secret-key-32-bytes!';
const TOKEN_KEY = 'batch2-playback-token-secret-32-bytes!';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'trk-batch2',
    title: 'Harbor Lights',
    artistId: 'art-1',
    artistName: 'Northbound',
    albumId: 'alb-1',
    albumTitle: 'Coastal',
    durationSec: 200,
    artworkUrl: '',
    genreIds: ['ambient'],
    language: 'English',
    releaseYear: 2025,
    waveformPeaks: [],
    sourceKind: 'remote-url',
    isrc: 'USAAA2500001',
    audioMetadata: {
      codec: 'FLAC',
      bitDepth: '16-bit',
      sampleRate: '44.1 kHz',
      bitrate: '900 kbps',
      fileSize: 'Unknown',
      audioSource: 'Test',
      playbackFormat: 'FLAC',
      badges: [],
      isDemonstration: false,
    },
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: 'cand-1',
    trackId: 'trk-batch2',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://api.audius.co/v1/tracks/cand-1/stream?app_name=VELORA',
    requiresCors: true,
    title: 'Harbor Lights',
    artistName: 'Northbound',
    durationSec: 200,
    isrc: 'USAAA2500001',
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

function makeStore() {
  const connections = new Map<string, PersonalConnectionWithSecret>();
  const store: PersonalMusicStore = {
    authenticateBearer: vi.fn(async (token) => {
      if (token === 'jwt-a') return { id: USER_A };
      if (token === 'jwt-b') return { id: USER_B };
      return null;
    }),
    listConnections: vi.fn(async (userId) => [...connections.values()].filter((c) => c.userId === userId)),
    getConnectionById: vi.fn(async (id) => connections.get(id) ?? null),
    getActiveConnectionForUser: vi.fn(
      async (userId, provider) =>
        [...connections.values()].find((c) => c.userId === userId && c.providerKey === provider && c.status === 'connected') ?? null
    ),
    upsertConnection: vi.fn(async (input) => {
      const saved: PersonalConnectionWithSecret = {
        id: CONN_A,
        userId: input.userId,
        providerKey: input.provider,
        accountLabel: input.label,
        status: 'connected',
        updatedAt: '2026-12-28T00:00:00.000Z',
        accessTokenCiphertext: input.ciphertext,
        encryptionKeyVersion: input.keyVersion,
      };
      connections.set(CONN_A, saved);
      return saved;
    }),
    deleteConnection: vi.fn(async (id) => {
      connections.delete(id);
    }),
    getTrackOrAssetOwnership: vi.fn(async () => ({ found: false, ownerUserId: null })),
    getPrivateAudioAsset: vi.fn(async () => null),
    createSignedPrivateAudioUrl: vi.fn(async (bucket, path, ttl) => ({
      signedUrl: `https://project.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=signed`,
      expiresAtMs: Date.now() + ttl * 1000,
    })),
  };
  return { store, connections };
}

describe('Batch 2 end-to-end integration workflows', () => {
  it('Workflow B: resolves metadata across providers, deduplicates by ISRC, and tolerates provider failure', async () => {
    const mb = new MusicBrainzProvider({
      minIntervalMs: 1,
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              recordings: [
                {
                  id: '11111111-1111-4111-8111-111111111111',
                  title: 'Harbor Lights',
                  length: 200000,
                  'artist-credit': [{ name: 'Northbound' }],
                  isrcs: ['USAAA2500001'],
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });
    const deezer = new DeezerProvider({
      fetchFn: vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              data: [
                {
                  id: 99,
                  title: 'Harbor Lights',
                  isrc: 'USAAA2500001',
                  duration: 200,
                  artist: { name: 'Northbound' },
                  album: { title: 'Coastal', cover_xl: 'https://cdn.example/cover.jpg' },
                },
              ],
            }),
            { status: 200 }
          )
      ) as typeof fetch,
    });
    const failing = new DeezerProvider({
      fetchFn: vi.fn(async () => new Response('down', { status: 503 })) as typeof fetch,
    });

    const resolver = new MetadataResolver(mb, [deezer, failing]);
    const result = await resolver.identifyTrack({
      title: 'Harbor Lights',
      artist: 'Northbound',
      durationSec: 200,
    });
    expect(result.bestMatch?.recording.mbid).toBe('11111111-1111-4111-8111-111111111111');
    expect(result.candidates).toHaveLength(1);
  });

  it('Workflow C & D: encrypts personal server connection, rejects HTML masquerading as audio, streams 206, and disconnects safely', async () => {
    const { store, connections } = makeStore();
    let returnHtmlError = true;
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/rest/ping.view')) {
        return new Response(JSON.stringify({ 'subsonic-response': { status: 'ok', version: '1.16.1', openSubsonic: true } }), { status: 200 });
      }
      if (url.pathname.endsWith('/rest/getSong.view')) {
        return new Response(JSON.stringify({ 'subsonic-response': { status: 'ok', song: { id: 'song-7' } } }), { status: 200 });
      }
      if (url.pathname.endsWith('/rest/stream.view')) {
        if (returnHtmlError) {
          return new Response('<html>error</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          });
        }
        return new Response(new Uint8Array([0x66, 0x4c, 0x61, 0x43]), {
          status: 206,
          headers: {
            'Content-Type': 'audio/flac',
            'Content-Length': '4',
            'Accept-Ranges': 'bytes',
            'Content-Range': 'bytes 0-3/4096',
          },
        });
      }
      return new Response('not found', { status: 404 });
    });

    const handler = createPersonalMusicProxyHandler({
      store,
      getEnv: (name) =>
        ({
          PERSONAL_MUSIC_ENCRYPTION_KEY: ENC_KEY,
          PLAYBACK_TOKEN_SECRET: TOKEN_KEY,
          SUPABASE_URL: 'https://project.supabase.co',
        })[name],
      fetchFn: mockFetch as typeof fetch,
      maxPostRequestsPerMin: 10,
    });

    const saveRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_connection',
          provider: 'navidrome',
          serverUrl: 'https://vault.example.com',
          username: 'alice',
          password: 'secret-password',
        }),
      })
    );
    expect(saveRes.status).toBe(200);
    expect(connections.get(CONN_A)?.accessTokenCiphertext).not.toContain('secret-password');

    const authRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'authorize_stream',
          provider: 'navidrome',
          trackId: 'song-7',
          connectionId: CONN_A,
        }),
      })
    );
    const { streamUrl } = (await authRes.json()) as { streamUrl: string };

    // HTML error disguised as HTTP 200 must be rejected as 502
    const badStream = await handler(new Request(streamUrl, { method: 'GET', headers: { Range: 'bytes=0-3' } }));
    expect(badStream.status).toBe(502);

    // Valid FLAC 206 partial response succeeds
    returnHtmlError = false;
    const goodStream = await handler(new Request(streamUrl, { method: 'GET', headers: { Range: 'bytes=0-3' } }));
    expect(goodStream.status).toBe(206);
    expect(validateAudioStreamHeaders(goodStream.status, goodStream.headers).ok).toBe(true);

    // Safe disconnect removes connection
    const delRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_connection', connectionId: CONN_A }),
      })
    );
    expect(delRes.status).toBe(200);
    expect(connections.size).toBe(0);
  });

  it('Workflow A & E: rejects unauthorized access and falls back cleanly on failed audio provider', async () => {
    const failingPrimary: AudioProvider = {
      id: 'internet-archive',
      displayName: 'IA',
      isConfigured: () => true,
      search: async () => {
        throw new Error('IA unreachable');
      },
      resolveForTrack: async () => {
        throw new Error('IA unreachable');
      },
    };
    const healthyFallback: AudioProvider = {
      id: 'audius',
      displayName: 'Audius',
      isConfigured: () => true,
      search: async () => [makeCandidate()],
      resolveForTrack: async () => makeCandidate(),
    };

    const resolver = new AudioSourceResolver([failingPrimary, healthyFallback], [failingPrimary, healthyFallback]);
    const outcome = await resolver.resolveTrack(makeTrack());
    expect(outcome.candidate?.providerId).toBe('audius');
    expect(outcome.checkedProviders).toEqual(['offline-store', 'internet-archive', 'audius']);

    const { store } = makeStore();
    const handler = createPersonalMusicProxyHandler({
      store,
      getEnv: (name) =>
        ({
          PERSONAL_MUSIC_ENCRYPTION_KEY: ENC_KEY,
          PLAYBACK_TOKEN_SECRET: TOKEN_KEY,
        })[name],
    });
    const unauth = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_connections' }),
      })
    );
    expect(unauth.status).toBe(401);
  });
});
