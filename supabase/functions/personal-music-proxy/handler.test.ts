import { describe, expect, it, vi } from 'vitest';
import {
  createPersonalMusicProxyHandler,
  type PersonalConnectionWithSecret,
  type PersonalMusicStore,
} from './handler';
import {
  decryptPersonalCredentials,
  encryptPersonalCredentials,
  signPlaybackToken,
  validatePersonalServerUrl,
  validateRangeHeader,
  validateSupabaseSignedStoragePath,
  validateTrackId,
  verifyPlaybackToken,
} from './security';

const USER_A = '11111111-1111-4111-8111-111111111111';
const USER_B = '22222222-2222-4222-8222-222222222222';
const CONN_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ASSET_A = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ASSET_B = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ENC_KEY = 'test-personal-music-encryption-key-32-bytes!';
const TOKEN_KEY = 'test-playback-token-signing-secret-32-bytes!';
const ALLOWED_ORIGIN = 'https://velora.veloramusic00.workers.dev';

function createEnv(overrides: Record<string, string | undefined> = {}) {
  const vars: Record<string, string | undefined> = {
    PERSONAL_MUSIC_ENCRYPTION_KEY: ENC_KEY,
    PLAYBACK_TOKEN_SECRET: TOKEN_KEY,
    SUPABASE_URL: 'https://project.supabase.co',
    ...overrides,
  };
  return (name: string) => vars[name];
}

function createInMemoryStore() {
  const connections = new Map<string, PersonalConnectionWithSecret>();
  const ownership = new Map<string, { found: boolean; ownerUserId: string | null }>();
  const privateAssets = new Map<
    string,
    {
      id: string;
      ownerUserId: string | null;
      storageBucket: string | null;
      storagePath: string | null;
      availabilityStatus: string;
    }
  >();

  const tokens: Record<string, string> = {
    'jwt-user-a': USER_A,
    'jwt-user-b': USER_B,
  };

  const store: PersonalMusicStore = {
    authenticateBearer: vi.fn(async (token) => {
      const id = tokens[token];
      return id ? { id } : null;
    }),
    listConnections: vi.fn(async (userId) =>
      [...connections.values()].filter((c) => c.userId === userId)
    ),
    getConnectionById: vi.fn(async (id) => connections.get(id) ?? null),
    getActiveConnectionForUser: vi.fn(
      async (userId, provider) =>
        [...connections.values()].find(
          (c) => c.userId === userId && c.providerKey === provider && c.status === 'connected'
        ) ?? null
    ),
    upsertConnection: vi.fn(async (input) => {
      const existing = [...connections.values()].find(
        (c) =>
          c.userId === input.userId &&
          c.providerKey === input.provider &&
          c.accountLabel === input.label
      );
      const id = existing?.id ?? CONN_A;
      const saved: PersonalConnectionWithSecret = {
        id,
        userId: input.userId,
        providerKey: input.provider,
        accountLabel: input.label,
        status: 'connected',
        updatedAt: '2026-12-15T00:00:00.000Z',
        accessTokenCiphertext: input.ciphertext,
        encryptionKeyVersion: input.keyVersion,
      };
      connections.set(id, saved);
      return saved;
    }),
    deleteConnection: vi.fn(async (id) => {
      connections.delete(id);
    }),
    getTrackOrAssetOwnership: vi.fn(async ({ provider, trackId }) => {
      return ownership.get(`${provider}:${trackId}`) ?? { found: false, ownerUserId: null };
    }),
    getPrivateAudioAsset: vi.fn(async (assetId) => privateAssets.get(assetId) ?? null),
    createSignedPrivateAudioUrl: vi.fn(async (bucket, storagePath, expiresInSec) => ({
      signedUrl: `https://project.supabase.co/storage/v1/object/sign/${bucket}/${storagePath}?token=sig`,
      expiresAtMs: Date.now() + expiresInSec * 1000,
    })),
  };

  return { store, connections, ownership, privateAssets };
}

describe('personal-music-proxy security helpers', () => {
  it('validates personal server URLs and blocks SSRF targets', () => {
    expect(validatePersonalServerUrl('https://music.example.com').hostname).toBe(
      'music.example.com'
    );
    expect(() => validatePersonalServerUrl('http://music.example.com')).toThrow(/HTTPS/i);
    expect(() => validatePersonalServerUrl('https://user:pass@music.example.com')).toThrow(
      /credentials/i
    );
    expect(() => validatePersonalServerUrl('https://localhost:4533')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://127.0.0.1')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://169.254.169.254')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://10.0.0.5')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://172.16.0.1')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://192.168.1.10')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://[::1]')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://2130706433')).toThrow(/not permitted/i);
    expect(() => validatePersonalServerUrl('https://metadata.google.internal')).toThrow(
      /not permitted/i
    );
  });

  it('validates track identifiers, range headers, and Supabase storage paths', () => {
    expect(validateTrackId('track-123_abc.flac')).toBe('track-123_abc.flac');
    expect(validateTrackId('../secret')).toBeNull();
    expect(validateTrackId('id&admin=1')).toBeNull();
    expect(validateTrackId('')).toBeNull();

    expect(validateRangeHeader('bytes=0-1023')).toBe('bytes=0-1023');
    expect(validateRangeHeader('bytes=1024-')).toBe('bytes=1024-');
    expect(validateRangeHeader('items=0-5')).toBeNull();

    expect(validateSupabaseSignedStoragePath(`${USER_A}/song.flac`, USER_A)).toBe(true);
    expect(validateSupabaseSignedStoragePath(`${USER_B}/song.flac`, USER_A)).toBe(false);
    expect(validateSupabaseSignedStoragePath(`${USER_A}/../${USER_B}/song.flac`, USER_A)).toBe(false);
  });

  it('encrypts credentials with AES-GCM bound to AAD and rejects cross-user decryption', async () => {
    const ciphertext = await encryptPersonalCredentials(
      { serverUrl: 'https://music.example.com', username: 'alice', password: 'secret-password' },
      ENC_KEY,
      `${USER_A}:navidrome`
    );
    expect(ciphertext).toMatch(/^v1\./);
    expect(ciphertext).not.toContain('secret-password');
    expect(ciphertext).not.toContain('music.example.com');

    const decrypted = await decryptPersonalCredentials(
      ciphertext,
      ENC_KEY,
      `${USER_A}:navidrome`
    );
    expect(decrypted.username).toBe('alice');

    await expect(
      decryptPersonalCredentials(ciphertext, ENC_KEY, `${USER_B}:navidrome`)
    ).rejects.toThrow();
  });

  it('signs and verifies short-lived playback tokens and rejects expired or tampered tokens', async () => {
    const now = 1_700_000_000_000;
    const { token } = await signPlaybackToken(
      { sub: USER_A, cid: CONN_A, prv: 'navidrome', tid: 'song-1' },
      TOKEN_KEY,
      120,
      now
    );

    const valid = await verifyPlaybackToken(token, TOKEN_KEY, now + 60_000);
    expect(valid.valid).toBe(true);

    const expired = await verifyPlaybackToken(token, TOKEN_KEY, now + 121_000);
    expect(expired).toEqual({ valid: false, reason: 'expired' });

    const tampered = await verifyPlaybackToken(`${token}x`, TOKEN_KEY, now + 1_000);
    expect(tampered).toEqual({ valid: false, reason: 'invalid' });
  });
});

describe('personal-music-proxy handler', () => {
  it('blocks disallowed CORS origins and allows approved origins without wildcard', async () => {
    const { store } = createInMemoryStore();
    const handler = createPersonalMusicProxyHandler({ store, getEnv: createEnv() });

    const blocked = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'OPTIONS',
        headers: { Origin: 'https://evil.example' },
      })
    );
    expect(blocked.status).toBe(403);
    expect(blocked.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const allowed = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'OPTIONS',
        headers: { Origin: ALLOWED_ORIGIN },
      })
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(allowed.headers.get('Vary')).toBe('Origin');
  });

  it('rejects unauthenticated GET and POST requests', async () => {
    const { store } = createInMemoryStore();
    const handler = createPersonalMusicProxyHandler({ store, getEnv: createEnv() });

    const getRes = await handler(
      new Request(
        'https://project.supabase.co/functions/v1/personal-music-proxy?provider=navidrome&id=song-1'
      )
    );
    expect(getRes.status).toBe(401);

    const postRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_connections' }),
      })
    );
    expect(postRes.status).toBe(401);

    const badJwt = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer forged-token',
        },
        body: JSON.stringify({ action: 'list_connections' }),
      })
    );
    expect(badJwt.status).toBe(401);
  });

  it('saves encrypted user connection, searches, authorizes stream, and preserves Range 206 playback', async () => {
    const { store, connections } = createInMemoryStore();
    let now = 1_700_000_000_000;
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/rest/ping.view')) {
        return new Response(JSON.stringify({ 'subsonic-response': { status: 'ok' } }), {
          status: 200,
        });
      }
      if (url.pathname.endsWith('/rest/search3.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              searchResult3: {
                song: [
                  {
                    id: 'song-42',
                    title: 'Lossless Test',
                    artist: 'Artist A',
                    album: 'Album A',
                    duration: 210,
                    suffix: 'flac',
                    bitRate: 1411,
                  },
                ],
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.pathname.endsWith('/rest/getSong.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': { status: 'ok', song: { id: 'song-42' } },
          }),
          { status: 200 }
        );
      }
      if (url.pathname.endsWith('/rest/stream.view')) {
        const range = (init?.headers as Record<string, string> | undefined)?.Range;
        if (range === 'bytes=0-3') {
          return new Response(new Uint8Array([0x66, 0x4c, 0x61, 0x43]), {
            status: 206,
            headers: {
              'Content-Type': 'audio/flac',
              'Content-Length': '4',
              'Accept-Ranges': 'bytes',
              'Content-Range': 'bytes 0-3/1000',
            },
          });
        }
      }
      return new Response('Not found', { status: 404 });
    });

    const handler = createPersonalMusicProxyHandler({
      store,
      getEnv: createEnv(),
      fetchFn: mockFetch as typeof fetch,
      nowMs: () => now,
    });

    const saveRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer jwt-user-a',
          Origin: ALLOWED_ORIGIN,
        },
        body: JSON.stringify({
          action: 'save_connection',
          provider: 'navidrome',
          serverUrl: 'https://music.example.com',
          username: 'alice',
          password: 'super-secret-password',
          label: 'Alice Home',
        }),
      })
    );
    expect(saveRes.status).toBe(200);
    const saved = connections.get(CONN_A)!;
    expect(saved.accessTokenCiphertext).not.toContain('super-secret-password');

    const listRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_connections' }),
      })
    );
    const listBody = await listRes.text();
    expect(listBody).not.toContain('super-secret-password');
    expect(listBody).not.toContain('music.example.com');

    const authRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'authorize_stream',
          provider: 'navidrome',
          trackId: 'song-42',
          connectionId: CONN_A,
        }),
      })
    );
    expect(authRes.status).toBe(200);
    const authPayload = (await authRes.json()) as { streamUrl: string; token: string };
    expect(authPayload.streamUrl).toContain('token=');

    const streamRes = await handler(
      new Request(authPayload.streamUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-3', Origin: ALLOWED_ORIGIN },
      })
    );
    expect(streamRes.status).toBe(206);
    expect(streamRes.headers.get('Content-Range')).toBe('bytes 0-3/1000');
    expect(streamRes.headers.get('Accept-Ranges')).toBe('bytes');
    expect(streamRes.headers.get('Content-Type')).toBe('audio/flac');

    // Cross-user access denied
    const crossConn = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-b', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'authorize_stream',
          provider: 'navidrome',
          trackId: 'song-42',
          connectionId: CONN_A,
        }),
      })
    );
    expect(crossConn.status).toBe(403);

    const crossDelete = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-b', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete_connection',
          connectionId: CONN_A,
        }),
      })
    );
    expect(crossDelete.status).toBe(403);

    // Expired playback token denied
    now += 301_000;
    const expiredRes = await handler(
      new Request(authPayload.streamUrl, { method: 'GET' })
    );
    expect(expiredRes.status).toBe(401);
  });

  it('blocks SSRF URLs on save_connection and redirects to private hosts on stream', async () => {
    const { store, connections } = createInMemoryStore();
    const handler = createPersonalMusicProxyHandler({ store, getEnv: createEnv() });

    const ssrfSave = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save_connection',
          provider: 'navidrome',
          serverUrl: 'https://169.254.169.254/latest/meta-data',
          username: 'alice',
          password: 'pw',
        }),
      })
    );
    expect(ssrfSave.status).toBe(400);

    const ciphertext = await encryptPersonalCredentials(
      { serverUrl: 'https://music.example.com', username: 'alice', password: 'pw' },
      ENC_KEY,
      `${USER_A}:navidrome`
    );
    connections.set(CONN_A, {
      id: CONN_A,
      userId: USER_A,
      providerKey: 'navidrome',
      accountLabel: 'Alice',
      status: 'connected',
      updatedAt: '2026-12-15T00:00:00.000Z',
      accessTokenCiphertext: ciphertext,
      encryptionKeyVersion: 'v1',
    });

    const redirectHandler = createPersonalMusicProxyHandler({
      store,
      getEnv: createEnv(),
      fetchFn: vi.fn(
        async () =>
          new Response(null, {
            status: 302,
            headers: { Location: 'https://127.0.0.1/internal' },
          })
      ) as typeof fetch,
    });

    const redirectRes = await redirectHandler(
      new Request(
        'https://project.supabase.co/functions/v1/personal-music-proxy?provider=navidrome&id=song-1',
        { headers: { Authorization: 'Bearer jwt-user-a' } }
      )
    );
    expect(redirectRes.status).toBe(502);
  });

  it('enforces Supabase private storage ownership on authorize_supabase_audio', async () => {
    const { store, privateAssets } = createInMemoryStore();
    privateAssets.set(ASSET_A, {
      id: ASSET_A,
      ownerUserId: USER_A,
      storageBucket: 'user-audio',
      storagePath: `${USER_A}/track.flac`,
      availabilityStatus: 'available',
    });
    privateAssets.set(ASSET_B, {
      id: ASSET_B,
      ownerUserId: USER_B,
      storageBucket: 'user-audio',
      storagePath: `${USER_B}/track.flac`,
      availabilityStatus: 'available',
    });

    const handler = createPersonalMusicProxyHandler({ store, getEnv: createEnv() });

    const ownerRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'authorize_supabase_audio', assetId: ASSET_A }),
      })
    );
    expect(ownerRes.status).toBe(200);

    const crossRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'authorize_supabase_audio', assetId: ASSET_B }),
      })
    );
    expect(crossRes.status).toBe(403);
  });

  it('supports test_connection, capability detection, and artist/album browsing for owning user', async () => {
    const { store, connections } = createInMemoryStore();
    const ciphertext = await encryptPersonalCredentials(
      { serverUrl: 'https://music.example.com', username: 'alice', password: 'pw' },
      ENC_KEY,
      `${USER_A}:navidrome`
    );
    connections.set(CONN_A, {
      id: CONN_A,
      userId: USER_A,
      providerKey: 'navidrome',
      accountLabel: 'Alice Vault',
      status: 'connected',
      updatedAt: '2026-12-28T00:00:00.000Z',
      accessTokenCiphertext: ciphertext,
      encryptionKeyVersion: 'v1',
    });

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith('/rest/ping.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              version: '1.16.1',
              type: 'navidrome',
              serverVersion: '0.55.0',
              openSubsonic: true,
            },
          }),
          { status: 200 }
        );
      }
      if (url.pathname.endsWith('/rest/getArtists.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              artists: {
                index: [{ name: 'A', artist: [{ id: 'art-1', name: 'Alice Band', albumCount: 2 }] }],
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.pathname.endsWith('/rest/getAlbumList2.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              albumList2: {
                album: [{ id: 'alb-1', name: 'Studio Master', artist: 'Alice Band', year: 2025, songCount: 1 }],
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.pathname.endsWith('/rest/getAlbum.view')) {
        return new Response(
          JSON.stringify({
            'subsonic-response': {
              status: 'ok',
              album: {
                id: 'alb-1',
                name: 'Studio Master',
                artist: 'Alice Band',
                year: 2025,
                song: [{ id: 'trk-1', title: 'Opening', artist: 'Alice Band', duration: 185, suffix: 'flac', bitRate: 1411 }],
              },
            },
          }),
          { status: 200 }
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const handler = createPersonalMusicProxyHandler({
      store,
      getEnv: createEnv(),
      fetchFn: mockFetch as typeof fetch,
    });

    const testRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'test_connection', provider: 'navidrome', connectionId: CONN_A }),
      })
    );
    expect(testRes.status).toBe(200);
    expect(await testRes.json()).toMatchObject({
      connected: true,
      serverType: 'navidrome',
      serverVersion: '0.55.0',
      openSubsonic: true,
    });

    const artistsRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_artists', provider: 'navidrome', connectionId: CONN_A }),
      })
    );
    expect(artistsRes.status).toBe(200);
    expect((await artistsRes.json() as { artists: Array<{ name: string }> }).artists[0].name).toBe('Alice Band');

    const albumsRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_albums', provider: 'navidrome', connectionId: CONN_A, type: 'newest' }),
      })
    );
    expect(albumsRes.status).toBe(200);
    expect((await albumsRes.json() as { albums: Array<{ title: string }> }).albums[0].title).toBe('Studio Master');

    const albumRes = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'get_album', provider: 'navidrome', connectionId: CONN_A, albumId: 'alb-1' }),
      })
    );
    expect(albumRes.status).toBe(200);
    const albumData = (await albumRes.json()) as { album: { tracks: Array<{ streamUrl: string }> } };
    expect(albumData.album.tracks[0].streamUrl).toContain('token=');

    // Cross-user browse rejected
    const crossBrowse = await handler(
      new Request('https://project.supabase.co/functions/v1/personal-music-proxy', {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-user-b', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'list_artists', provider: 'navidrome', connectionId: CONN_A }),
      })
    );
    expect(crossBrowse.status).toBe(403);
  });
});
