import { createRateLimiter, getRateLimitClientKey } from '../_shared/rateLimit.ts';
import { validateAudioStreamHeaders } from '../../../src/audio/utils/streamValidation.ts';
import {
  buildAllowedOrigins,
  decryptPersonalCredentials,
  encryptPersonalCredentials,
  isValidPersonalProvider,
  isValidUuid,
  resolveCorsHeaders,
  signPlaybackToken,
  validatePersonalServerUrl,
  validateRangeHeader,
  validateSupabaseSignedStoragePath,
  validateTrackId,
  verifyPlaybackToken,
  type PersonalProviderId,
} from './security.ts';

export interface PersonalConnectionRecord {
  id: string;
  userId: string;
  providerKey: PersonalProviderId;
  accountLabel: string;
  status: 'pending' | 'connected' | 'expired' | 'revoked' | 'error';
  updatedAt: string;
}

export interface PersonalConnectionWithSecret extends PersonalConnectionRecord {
  accessTokenCiphertext: string;
  encryptionKeyVersion: string;
}

export interface PersonalMusicStore {
  authenticateBearer(bearerToken: string): Promise<{ id: string } | null>;
  listConnections(userId: string): Promise<PersonalConnectionRecord[]>;
  getConnectionById(connectionId: string): Promise<PersonalConnectionWithSecret | null>;
  getActiveConnectionForUser(
    userId: string,
    provider: PersonalProviderId
  ): Promise<PersonalConnectionWithSecret | null>;
  upsertConnection(input: {
    userId: string;
    provider: PersonalProviderId;
    label: string;
    ciphertext: string;
    keyVersion: string;
  }): Promise<PersonalConnectionRecord>;
  deleteConnection(connectionId: string): Promise<void>;
  getTrackOrAssetOwnership(params: {
    provider: PersonalProviderId;
    trackId: string;
  }): Promise<{ found: boolean; ownerUserId: string | null }>;
  getPrivateAudioAsset(assetId: string): Promise<{
    id: string;
    ownerUserId: string | null;
    storageBucket: string | null;
    storagePath: string | null;
    availabilityStatus: string;
  } | null>;
  createSignedPrivateAudioUrl(
    bucket: string,
    storagePath: string,
    expiresInSec: number
  ): Promise<{ signedUrl: string; expiresAtMs: number }>;
}

export interface PersonalMusicProxyOptions {
  store: PersonalMusicStore;
  getEnv: (name: string) => string | undefined;
  fetchFn?: typeof fetch;
  nowMs?: () => number;
  maxPostRequestsPerMin?: number;
  maxStreamRequestsPerMin?: number;
}

function json(
  headers: Record<string, string>,
  payload: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function extractBearerToken(req: Request): string | null {
  const auth = req.headers.get('authorization');
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

function buildSubsonicUrl(
  baseUrl: URL,
  endpoint: string,
  username: string,
  password: string,
  extraParams: Record<string, string>
): URL {
  const target = new URL(baseUrl.toString());
  const basePath = target.pathname.replace(/\/+$/, '');
  target.pathname = `${basePath}/rest/${endpoint}`;
  const params = new URLSearchParams({
    u: username,
    p: password,
    v: '1.16.1',
    c: 'VELORA',
    ...extraParams,
  });
  target.search = `?${params.toString()}`;
  return target;
}

async function safeUpstreamFetch(
  targetUrl: URL,
  init: RequestInit,
  fetchFn: typeof fetch
): Promise<Response> {
  validatePersonalServerUrl(targetUrl.origin);
  let currentUrl = targetUrl;
  for (let hop = 0; hop < 2; hop += 1) {
    const response = await fetchFn(currentUrl.toString(), {
      ...init,
      redirect: 'manual',
    });
    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.has('location')
    ) {
      const location = response.headers.get('location')!;
      const nextUrl = new URL(location, currentUrl);
      validatePersonalServerUrl(nextUrl.origin);
      if (nextUrl.origin !== currentUrl.origin) {
        throw new Error('Blocked cross-origin redirect from personal music server.');
      }
      currentUrl = nextUrl;
      continue;
    }
    return response;
  }
  throw new Error('Too many redirects from personal music server.');
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSubsonicPayload(payload: unknown): {
  ok: boolean;
  errorMessage?: string;
  root: Record<string, unknown> | null;
} {
  if (!record(payload)) {
    return { ok: false, errorMessage: 'Invalid response from personal music server.', root: null };
  }
  const sub = record(payload['subsonic-response']) ? payload['subsonic-response'] : payload;
  if (!record(sub)) {
    return { ok: false, errorMessage: 'Invalid Subsonic payload.', root: null };
  }
  if (sub.status === 'failed') {
    const errObj = record(sub.error) ? sub.error : null;
    const msg =
      errObj && typeof errObj.message === 'string'
        ? errObj.message
        : 'Personal music server rejected the request.';
    return { ok: false, errorMessage: msg, root: sub };
  }
  return { ok: true, root: sub };
}

function combineSignals(reqSignal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  return reqSignal ? AbortSignal.any([reqSignal, timeout]) : timeout;
}

export function createPersonalMusicProxyHandler(options: PersonalMusicProxyOptions) {
  const fetchFn = options.fetchFn ?? fetch;
  const nowMs = options.nowMs ?? Date.now;
  const postLimiter = createRateLimiter({
    maxRequests: options.maxPostRequestsPerMin ?? 60,
    windowMs: 60_000,
  });
  const streamLimiter = createRateLimiter({
    maxRequests: options.maxStreamRequestsPerMin ?? 120,
    windowMs: 60_000,
  });

  function getEncryptionSecret(): string | null {
    const key =
      options.getEnv('PERSONAL_MUSIC_ENCRYPTION_KEY')?.trim() ||
      options.getEnv('VELORA_TOKEN_ENCRYPTION_KEY')?.trim() ||
      '';
    return key.length >= 16 ? key : null;
  }

  function getPlaybackSecret(): string | null {
    const secret =
      options.getEnv('PLAYBACK_TOKEN_SECRET')?.trim() ||
      options.getEnv('PERSONAL_MUSIC_ENCRYPTION_KEY')?.trim() ||
      options.getEnv('VELORA_TOKEN_ENCRYPTION_KEY')?.trim() ||
      '';
    return secret.length >= 16 ? secret : null;
  }

  async function resolveOwnedConnection(
    userId: string,
    provider: PersonalProviderId,
    connectionId: string | undefined,
    headers: Record<string, string>
  ): Promise<
    | { ok: true; connection: PersonalConnectionWithSecret }
    | { ok: false; response: Response }
  > {
    if (connectionId !== undefined) {
      if (!isValidUuid(connectionId)) {
        return { ok: false, response: json(headers, { error: 'Invalid connection identifier.' }, 400) };
      }
      const connection = await options.store.getConnectionById(connectionId);
      if (!connection) {
        return { ok: false, response: json(headers, { error: 'Personal server connection not found.' }, 404) };
      }
      if (connection.userId !== userId) {
        return { ok: false, response: json(headers, { error: 'Access denied for this server connection.' }, 403) };
      }
      if (connection.providerKey !== provider) {
        return { ok: false, response: json(headers, { error: 'Connection provider mismatch.' }, 400) };
      }
      if (connection.status !== 'connected') {
        return { ok: false, response: json(headers, { error: 'Personal server connection is not active.' }, 403) };
      }
      return { ok: true, connection };
    }

    const active = await options.store.getActiveConnectionForUser(userId, provider);
    if (!active) {
      return {
        ok: false,
        response: json(
          headers,
          { error: `No connected ${provider} account found for the current user.` },
          404
        ),
      };
    }
    return { ok: true, connection: active };
  }

  async function assertTrackOwnership(
    userId: string,
    provider: PersonalProviderId,
    trackId: string,
    headers: Record<string, string>
  ): Promise<Response | null> {
    const ownership = await options.store.getTrackOrAssetOwnership({ provider, trackId });
    if (ownership.found && ownership.ownerUserId && ownership.ownerUserId !== userId) {
      return json(headers, { error: 'Access denied for the requested track.' }, 403);
    }
    return null;
  }

  async function verifyTrackOnServer(
    baseUrl: URL,
    username: string,
    password: string,
    trackId: string,
    signal: AbortSignal
  ): Promise<boolean> {
    const getSongUrl = buildSubsonicUrl(baseUrl, 'getSong.view', username, password, {
      id: trackId,
      f: 'json',
    });
    const upstream = await safeUpstreamFetch(
      getSongUrl,
      { headers: { Accept: 'application/json' }, signal },
      fetchFn
    );
    if (!upstream.ok) return false;
    const payload = await upstream.json().catch(() => null);
    const parsed = parseSubsonicPayload(payload);
    return parsed.ok && record(parsed.root?.song);
  }

  function buildProxyStreamUrl(req: Request, token: string): string {
    const publicOrigin = options.getEnv('SUPABASE_URL')?.trim();
    if (publicOrigin) {
      return `${publicOrigin.replace(/\/+$/, '')}/functions/v1/personal-music-proxy?token=${encodeURIComponent(token)}`;
    }
    const reqUrl = new URL(req.url);
    return `${reqUrl.origin}${reqUrl.pathname}?token=${encodeURIComponent(token)}`;
  }

  return async function handlePersonalMusicProxy(req: Request): Promise<Response> {
    const allowedOrigins = buildAllowedOrigins(options.getEnv('ALLOWED_ORIGINS'));
    const cors = resolveCorsHeaders(req, allowedOrigins);
    if (!cors.allowed) {
      return json(cors.headers, { error: 'Origin not allowed' }, 403);
    }
    const headers = cors.headers;

    if (req.method === 'OPTIONS') {
      return new Response('ok', { headers });
    }

    if (req.method === 'POST') {
      const bearer = extractBearerToken(req);
      if (!bearer) {
        return json(headers, { error: 'Authentication required.' }, 401);
      }
      const user = await options.store.authenticateBearer(bearer);
      if (!user) {
        return json(headers, { error: 'Invalid or expired user session.' }, 401);
      }

      const rl = postLimiter.check(getRateLimitClientKey(req, user.id), nowMs());
      if (!rl.allowed) {
        return json(
          { ...headers, 'Retry-After': String(rl.retryAfterSec) },
          { error: 'Rate limit exceeded. Please try again shortly.' },
          429
        );
      }

      let body: Record<string, unknown>;
      try {
        const parsed = await req.json();
        if (!record(parsed)) throw new Error('Invalid body');
        body = parsed;
      } catch {
        return json(headers, { error: 'Invalid JSON request body.' }, 400);
      }

      const action = typeof body.action === 'string' ? body.action : 'search';

      if (action === 'list_connections') {
        const connections = await options.store.listConnections(user.id);
        return json(headers, {
          connections: connections.map((c) => ({
            id: c.id,
            provider: c.providerKey,
            label: c.accountLabel,
            status: c.status,
            updatedAt: c.updatedAt,
          })),
        });
      }

      if (action === 'delete_connection') {
        if (!isValidUuid(body.connectionId)) {
          return json(headers, { error: 'Valid connectionId is required.' }, 400);
        }
        const existing = await options.store.getConnectionById(body.connectionId);
        if (!existing) {
          return json(headers, { error: 'Personal server connection not found.' }, 404);
        }
        if (existing.userId !== user.id) {
          return json(headers, { error: 'Access denied for this server connection.' }, 403);
        }
        await options.store.deleteConnection(existing.id);
        return json(headers, { ok: true });
      }

      if (action === 'save_connection') {
        const encSecret = getEncryptionSecret();
        if (!encSecret) {
          return json(headers, { error: 'Personal server credential encryption is not configured.' }, 503);
        }
        if (!isValidPersonalProvider(body.provider)) {
          return json(headers, { error: 'Unsupported personal music provider.' }, 400);
        }
        const rawServerUrl = typeof body.serverUrl === 'string' ? body.serverUrl.trim() : '';
        const username = typeof body.username === 'string' ? body.username.trim() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        const labelInput = typeof body.label === 'string' ? body.label.trim() : '';

        if (!username || !password) {
          return json(headers, { error: 'Server username and password are required.' }, 400);
        }

        let validatedUrl: URL;
        try {
          validatedUrl = validatePersonalServerUrl(rawServerUrl);
        } catch (err) {
          return json(
            headers,
            { error: err instanceof Error ? err.message : 'Invalid personal server URL.' },
            400
          );
        }

        try {
          const pingUrl = buildSubsonicUrl(validatedUrl, 'ping.view', username, password, {
            f: 'json',
          });
          const pingRes = await safeUpstreamFetch(
            pingUrl,
            {
              headers: { Accept: 'application/json' },
              signal: combineSignals(req.signal, 10_000),
            },
            fetchFn
          );
          if (pingRes.status === 401 || pingRes.status === 403) {
            return json(headers, { error: 'Personal server rejected the supplied credentials.' }, 401);
          }
          if (!pingRes.ok) {
            return json(
              headers,
              { error: `Personal server ping failed with HTTP ${pingRes.status}.` },
              502
            );
          }
          const pingBody = await pingRes.json().catch(() => null);
          const parsedPing = parseSubsonicPayload(pingBody);
          if (!parsedPing.ok) {
            return json(
              headers,
              { error: parsedPing.errorMessage ?? 'Personal server rejected credentials.' },
              401
            );
          }
        } catch (err) {
          return json(
            headers,
            {
              error:
                err instanceof Error
                  ? err.message
                  : 'Unable to reach personal music server.',
            },
            502
          );
        }

        const label = (labelInput || validatedUrl.hostname).slice(0, 80);
        // Upsert account first to obtain deterministic accountId for AAD binding, or store under account_id
        // If we create/update the account record first with empty/placeholder ciphertext then update, or use deterministic AAD = userId:provider:label:
        // Wait: nexus_provider_credentials references account_id; bind AAD to `${user.id}:${body.provider}:${label}`.
        const ciphertext = await encryptPersonalCredentials(
          { serverUrl: validatedUrl.toString().replace(/\/+$/, ''), username, password },
          encSecret,
          `${user.id}:${body.provider}`
        );
        const saved = await options.store.upsertConnection({
          userId: user.id,
          provider: body.provider,
          label,
          ciphertext,
          keyVersion: 'v1',
        });

        return json(headers, {
          connection: {
            id: saved.id,
            provider: saved.providerKey,
            label: saved.accountLabel,
            status: saved.status,
            updatedAt: saved.updatedAt,
          },
        });
      }

      if (action === 'authorize_supabase_audio') {
        const assetId = typeof body.assetId === 'string' ? body.assetId.trim() : '';
        if (!isValidUuid(assetId)) {
          return json(headers, { error: 'Valid audio assetId is required.' }, 400);
        }
        const asset = await options.store.getPrivateAudioAsset(assetId);
        if (!asset) {
          return json(headers, { error: 'Audio asset not found.' }, 404);
        }
        if (asset.ownerUserId !== user.id) {
          return json(headers, { error: 'Access denied for this private audio asset.' }, 403);
        }
        if (asset.availabilityStatus !== 'available') {
          return json(headers, { error: 'Audio asset is unavailable.' }, 409);
        }
        const bucket = asset.storageBucket || 'user-audio';
        if (bucket !== 'user-audio' || !asset.storagePath || !validateSupabaseSignedStoragePath(asset.storagePath, user.id)) {
          return json(headers, { error: 'Invalid private storage path for owner.' }, 403);
        }
        const signed = await options.store.createSignedPrivateAudioUrl(bucket, asset.storagePath, 300);
        return json(headers, signed);
      }

      if (
        action === 'test_connection' ||
        action === 'list_artists' ||
        action === 'get_artist' ||
        action === 'list_albums' ||
        action === 'get_album'
      ) {
        const encSecret = getEncryptionSecret();
        const playbackSecret = getPlaybackSecret();
        if (!encSecret || !playbackSecret) {
          return json(headers, { error: 'Personal music proxy secrets are not configured.' }, 503);
        }
        const provider = body.provider;
        if (!isValidPersonalProvider(provider)) {
          return json(headers, { error: 'Unsupported personal music provider.' }, 400);
        }
        const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : undefined;
        const resolvedConn = await resolveOwnedConnection(user.id, provider, connectionId, headers);
        if (!resolvedConn.ok) return resolvedConn.response;

        let creds;
        let validatedServerUrl: URL;
        try {
          creds = await decryptPersonalCredentials(
            resolvedConn.connection.accessTokenCiphertext,
            encSecret,
            `${user.id}:${provider}`
          );
          validatedServerUrl = validatePersonalServerUrl(creds.serverUrl);
        } catch (err) {
          return json(
            headers,
            { error: err instanceof Error ? err.message : 'Unable to decrypt personal server credentials.' },
            500
          );
        }

        if (action === 'test_connection') {
          try {
            const pingUrl = buildSubsonicUrl(validatedServerUrl, 'ping.view', creds.username, creds.password, {
              f: 'json',
            });
            const upstream = await safeUpstreamFetch(
              pingUrl,
              { headers: { Accept: 'application/json' }, signal: combineSignals(req.signal, 10_000) },
              fetchFn
            );
            const raw = await upstream.json().catch(() => null);
            const parsed = parseSubsonicPayload(raw);
            if (!upstream.ok || !parsed.ok || !parsed.root) {
              return json(
                headers,
                {
                  connected: false,
                  error: parsed.errorMessage ?? `Server returned HTTP ${upstream.status}.`,
                },
                upstream.status === 401 || upstream.status === 403 ? 401 : 502
              );
            }
            return json(headers, {
              connected: true,
              connectionId: resolvedConn.connection.id,
              provider,
              serverType: typeof parsed.root.type === 'string' ? parsed.root.type : provider,
              apiVersion: typeof parsed.root.version === 'string' ? parsed.root.version : '1.16.1',
              serverVersion: typeof parsed.root.serverVersion === 'string' ? parsed.root.serverVersion : null,
              openSubsonic: parsed.root.openSubsonic === true,
            });
          } catch (err) {
            return json(
              headers,
              {
                connected: false,
                error: err instanceof Error ? err.message : 'Personal music server is unreachable.',
              },
              502
            );
          }
        }

        if (action === 'list_artists') {
          const artistsUrl = buildSubsonicUrl(validatedServerUrl, 'getArtists.view', creds.username, creds.password, {
            f: 'json',
          });
          const upstream = await safeUpstreamFetch(
            artistsUrl,
            { headers: { Accept: 'application/json' }, signal: combineSignals(req.signal, 12_000) },
            fetchFn
          );
          const raw = await upstream.json().catch(() => null);
          const parsed = parseSubsonicPayload(raw);
          if (!upstream.ok || !parsed.ok || !parsed.root) {
            return json(headers, { error: parsed.errorMessage ?? 'Unable to load artists.' }, 502);
          }
          const artistsRoot = record(parsed.root.artists) ? parsed.root.artists : null;
          const indexes = artistsRoot && Array.isArray(artistsRoot.index) ? artistsRoot.index : [];
          const artists: Array<{ id: string; name: string; albumCount: number }> = [];
          for (const idx of indexes) {
            if (!record(idx) || !Array.isArray(idx.artist)) continue;
            for (const item of idx.artist) {
              if (!record(item)) continue;
              const id = validateTrackId(item.id);
              if (!id) continue;
              artists.push({
                id,
                name: typeof item.name === 'string' ? item.name : 'Unknown Artist',
                albumCount: typeof item.albumCount === 'number' ? item.albumCount : 0,
              });
            }
          }
          return json(headers, { provider, connectionId: resolvedConn.connection.id, artists });
        }

        if (action === 'get_artist') {
          const artistId = validateTrackId(body.artistId ?? body.id);
          if (!artistId) return json(headers, { error: 'Valid artistId is required.' }, 400);
          const url = buildSubsonicUrl(validatedServerUrl, 'getArtist.view', creds.username, creds.password, {
            f: 'json',
            id: artistId,
          });
          const upstream = await safeUpstreamFetch(
            url,
            { headers: { Accept: 'application/json' }, signal: combineSignals(req.signal, 12_000) },
            fetchFn
          );
          const raw = await upstream.json().catch(() => null);
          const parsed = parseSubsonicPayload(raw);
          if (!upstream.ok || !parsed.ok || !parsed.root || !record(parsed.root.artist)) {
            return json(headers, { error: parsed.errorMessage ?? 'Artist not found.' }, 404);
          }
          const artist = parsed.root.artist;
          const albumsRaw = Array.isArray(artist.album) ? artist.album : [];
          return json(headers, {
            provider,
            connectionId: resolvedConn.connection.id,
            artist: {
              id: artistId,
              name: typeof artist.name === 'string' ? artist.name : 'Unknown Artist',
              albumCount: typeof artist.albumCount === 'number' ? artist.albumCount : albumsRaw.length,
              albums: albumsRaw.flatMap((a) => {
                if (!record(a)) return [];
                const albumId = validateTrackId(a.id);
                if (!albumId) return [];
                return [{
                  id: albumId,
                  title: typeof a.name === 'string' ? a.name : 'Untitled Album',
                  year: typeof a.year === 'number' ? a.year : null,
                  songCount: typeof a.songCount === 'number' ? a.songCount : 0,
                }];
              }),
            },
          });
        }

        if (action === 'list_albums') {
          const allowedTypes = new Set(['newest', 'alphabeticalByName', 'alphabeticalByArtist', 'recent', 'random', 'frequent']);
          const type = typeof body.type === 'string' && allowedTypes.has(body.type) ? body.type : 'newest';
          const rawSize = Number(body.limit ?? 20);
          const size = String(Math.max(1, Math.min(50, Number.isFinite(rawSize) ? Math.floor(rawSize) : 20)));
          const rawOffset = Number(body.offset ?? 0);
          const offset = String(Math.max(0, Math.min(10000, Number.isFinite(rawOffset) ? Math.floor(rawOffset) : 0)));
          const url = buildSubsonicUrl(validatedServerUrl, 'getAlbumList2.view', creds.username, creds.password, {
            f: 'json',
            type,
            size,
            offset,
          });
          const upstream = await safeUpstreamFetch(
            url,
            { headers: { Accept: 'application/json' }, signal: combineSignals(req.signal, 12_000) },
            fetchFn
          );
          const raw = await upstream.json().catch(() => null);
          const parsed = parseSubsonicPayload(raw);
          if (!upstream.ok || !parsed.ok || !parsed.root) {
            return json(headers, { error: parsed.errorMessage ?? 'Unable to load albums.' }, 502);
          }
          const albumList = record(parsed.root.albumList2) ? parsed.root.albumList2 : null;
          const rows = albumList && Array.isArray(albumList.album) ? albumList.album : [];
          return json(headers, {
            provider,
            connectionId: resolvedConn.connection.id,
            albums: rows.flatMap((a) => {
              if (!record(a)) return [];
              const albumId = validateTrackId(a.id);
              if (!albumId) return [];
              return [{
                id: albumId,
                title: typeof a.name === 'string' ? a.name : 'Untitled Album',
                artist: typeof a.artist === 'string' ? a.artist : 'Unknown Artist',
                year: typeof a.year === 'number' ? a.year : null,
                songCount: typeof a.songCount === 'number' ? a.songCount : 0,
              }];
            }),
          });
        }

        // action === 'get_album'
        const albumId = validateTrackId(body.albumId ?? body.id);
        if (!albumId) return json(headers, { error: 'Valid albumId is required.' }, 400);
        const url = buildSubsonicUrl(validatedServerUrl, 'getAlbum.view', creds.username, creds.password, {
          f: 'json',
          id: albumId,
        });
        const upstream = await safeUpstreamFetch(
          url,
          { headers: { Accept: 'application/json' }, signal: combineSignals(req.signal, 12_000) },
          fetchFn
        );
        const raw = await upstream.json().catch(() => null);
        const parsed = parseSubsonicPayload(raw);
        if (!upstream.ok || !parsed.ok || !parsed.root || !record(parsed.root.album)) {
          return json(headers, { error: parsed.errorMessage ?? 'Album not found.' }, 404);
        }
        const album = parsed.root.album;
        const songsRaw = Array.isArray(album.song) ? album.song : [];
        const tracks = [];
        for (const item of songsRaw) {
          if (!record(item)) continue;
          const trackId = validateTrackId(item.id);
          if (!trackId) continue;
          const ownership = await options.store.getTrackOrAssetOwnership({ provider, trackId });
          if (ownership.found && ownership.ownerUserId && ownership.ownerUserId !== user.id) {
            continue;
          }
          const signed = await signPlaybackToken(
            {
              sub: user.id,
              cid: resolvedConn.connection.id,
              prv: provider,
              tid: trackId,
            },
            playbackSecret,
            300,
            nowMs()
          );
          tracks.push({
            id: trackId,
            title: typeof item.title === 'string' ? item.title : 'Untitled Track',
            artist: typeof item.artist === 'string' ? item.artist : 'Unknown Artist',
            album: typeof album.name === 'string' ? album.name : null,
            duration: typeof item.duration === 'number' ? item.duration : null,
            suffix: typeof item.suffix === 'string' ? item.suffix : null,
            bitRate: typeof item.bitRate === 'number' ? item.bitRate : null,
            streamUrl: buildProxyStreamUrl(req, signed.token),
            expiresAtMs: signed.expiresAtMs,
          });
        }
        return json(headers, {
          provider,
          connectionId: resolvedConn.connection.id,
          album: {
            id: albumId,
            title: typeof album.name === 'string' ? album.name : 'Untitled Album',
            artist: typeof album.artist === 'string' ? album.artist : 'Unknown Artist',
            year: typeof album.year === 'number' ? album.year : null,
            tracks,
          },
        });
      }

      if (action === 'search' || action === 'authorize_stream') {
        const encSecret = getEncryptionSecret();
        const playbackSecret = getPlaybackSecret();
        if (!encSecret || !playbackSecret) {
          return json(headers, { error: 'Personal music proxy secrets are not configured.' }, 503);
        }

        const provider = body.provider;
        if (!isValidPersonalProvider(provider)) {
          return json(headers, { error: 'Unsupported personal music provider.' }, 400);
        }

        const connectionId = typeof body.connectionId === 'string' ? body.connectionId.trim() : undefined;
        const resolvedConn = await resolveOwnedConnection(user.id, provider, connectionId, headers);
        if (!resolvedConn.ok) return resolvedConn.response;

        let creds;
        let validatedServerUrl: URL;
        try {
          creds = await decryptPersonalCredentials(
            resolvedConn.connection.accessTokenCiphertext,
            encSecret,
            `${user.id}:${provider}`
          );
          validatedServerUrl = validatePersonalServerUrl(creds.serverUrl);
        } catch (err) {
          return json(
            headers,
            { error: err instanceof Error ? err.message : 'Unable to decrypt personal server credentials.' },
            500
          );
        }

        if (action === 'authorize_stream') {
          const trackId = validateTrackId(body.trackId ?? body.id);
          if (!trackId) {
            return json(headers, { error: 'Valid trackId is required.' }, 400);
          }

          const ownershipErr = await assertTrackOwnership(user.id, provider, trackId, headers);
          if (ownershipErr) return ownershipErr;

          const existsOnUserServer = await verifyTrackOnServer(
            validatedServerUrl,
            creds.username,
            creds.password,
            trackId,
            combineSignals(req.signal, 10_000)
          );
          if (!existsOnUserServer) {
            return json(
              headers,
              { error: 'Requested track was not found on your connected personal server.' },
              404
            );
          }

          const signed = await signPlaybackToken(
            {
              sub: user.id,
              cid: resolvedConn.connection.id,
              prv: provider,
              tid: trackId,
            },
            playbackSecret,
            300,
            nowMs()
          );

          return json(headers, {
            token: signed.token,
            expiresAtMs: signed.expiresAtMs,
            connectionId: resolvedConn.connection.id,
            streamUrl: buildProxyStreamUrl(req, signed.token),
          });
        }

        // action === 'search'
        const rawQuery = typeof body.query === 'string' ? body.query.trim() : '';
        const rawLimit = Number(body.limit ?? 20);
        const limit = Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 20));
        const searchUrl = buildSubsonicUrl(validatedServerUrl, 'search3.view', creds.username, creds.password, {
          f: 'json',
          query: rawQuery,
          songCount: String(limit),
        });
        const upstream = await safeUpstreamFetch(
          searchUrl,
          {
            headers: { Accept: 'application/json' },
            signal: combineSignals(req.signal, 12_000),
          },
          fetchFn
        );
        if (!upstream.ok) {
          return json(
            headers,
            { error: `Personal music server returned HTTP ${upstream.status}.` },
            upstream.status >= 500 ? 502 : upstream.status
          );
        }
        const rawPayload = await upstream.json().catch(() => null);
        const parsed = parseSubsonicPayload(rawPayload);
        if (!parsed.ok || !parsed.root) {
          return json(headers, { error: parsed.errorMessage ?? 'Personal music search failed.' }, 502);
        }

        const searchResult = record(parsed.root.searchResult3) ? parsed.root.searchResult3 : null;
        const songs = searchResult && Array.isArray(searchResult.song) ? searchResult.song : [];
        const sanitizedSongs = [];
        for (const item of songs) {
          if (!record(item)) continue;
          const trackId = validateTrackId(item.id);
          if (!trackId) continue;
          const ownership = await options.store.getTrackOrAssetOwnership({ provider, trackId });
          if (ownership.found && ownership.ownerUserId && ownership.ownerUserId !== user.id) {
            continue;
          }
          const signed = await signPlaybackToken(
            {
              sub: user.id,
              cid: resolvedConn.connection.id,
              prv: provider,
              tid: trackId,
            },
            playbackSecret,
            300,
            nowMs()
          );
          sanitizedSongs.push({
            id: trackId,
            title: typeof item.title === 'string' ? item.title : 'Untitled Track',
            artist: typeof item.artist === 'string' ? item.artist : 'Unknown Artist',
            album: typeof item.album === 'string' ? item.album : null,
            duration: typeof item.duration === 'number' ? item.duration : null,
            suffix: typeof item.suffix === 'string' ? item.suffix : null,
            bitRate: typeof item.bitRate === 'number' ? item.bitRate : null,
            connectionId: resolvedConn.connection.id,
            streamUrl: buildProxyStreamUrl(req, signed.token),
            expiresAtMs: signed.expiresAtMs,
          });
        }

        return json(headers, {
          provider,
          connectionId: resolvedConn.connection.id,
          songs: sanitizedSongs,
        });
      }

      return json(headers, { error: 'Unsupported personal music proxy action.' }, 400);
    }

    if (req.method !== 'GET') {
      return json(headers, { error: 'Method not allowed' }, 405);
    }

    // GET: stream audio using either short-lived playback token (?token=...) OR authenticated Bearer JWT + provider + id
    const encSecret = getEncryptionSecret();
    const playbackSecret = getPlaybackSecret();
    if (!encSecret || !playbackSecret) {
      return json(headers, { error: 'Personal music proxy secrets are not configured.' }, 503);
    }

    const reqUrl = new URL(req.url);
    const queryToken = reqUrl.searchParams.get('token')?.trim();
    const queryProvider = reqUrl.searchParams.get('provider')?.trim();
    const queryTrackId = reqUrl.searchParams.get('id')?.trim();
    const queryConnectionId = reqUrl.searchParams.get('connectionId')?.trim();

    let userId: string;
    let provider: PersonalProviderId;
    let trackId: string;
    let connectionId: string | undefined;

    if (queryToken) {
      const verified = await verifyPlaybackToken(queryToken, playbackSecret, nowMs());
      if (!verified.valid) {
        return json(
          headers,
          {
            error:
              verified.reason === 'expired'
                ? 'Playback authorization token has expired.'
                : 'Invalid playback authorization token.',
          },
          401
        );
      }
      if (queryProvider && queryProvider !== verified.claims.prv) {
        return json(headers, { error: 'Playback token provider mismatch.' }, 403);
      }
      if (queryTrackId && queryTrackId !== verified.claims.tid) {
        return json(headers, { error: 'Playback token track mismatch.' }, 403);
      }
      if (queryConnectionId && queryConnectionId !== verified.claims.cid) {
        return json(headers, { error: 'Playback token connection mismatch.' }, 403);
      }
      userId = verified.claims.sub;
      provider = verified.claims.prv;
      trackId = verified.claims.tid;
      connectionId = verified.claims.cid;
    } else {
      const bearer = extractBearerToken(req);
      if (!bearer) {
        return json(headers, { error: 'Authentication or playback token is required.' }, 401);
      }
      const user = await options.store.authenticateBearer(bearer);
      if (!user) {
        return json(headers, { error: 'Invalid or expired user session.' }, 401);
      }

      const rl = postLimiter.check(getRateLimitClientKey(req, user.id), nowMs());
      if (!rl.allowed) {
        return json(
          { ...headers, 'Retry-After': String(rl.retryAfterSec) },
          { error: 'Rate limit exceeded. Please try again shortly.' },
          429
        );
      }
      if (!isValidPersonalProvider(queryProvider)) {
        return json(headers, { error: 'Unsupported personal music provider.' }, 400);
      }
      const validTrackId = validateTrackId(queryTrackId);
      if (!validTrackId) {
        return json(headers, { error: 'Invalid track identifier.' }, 400);
      }
      userId = user.id;
      provider = queryProvider;
      trackId = validTrackId;
      connectionId = queryConnectionId;
    }

    const streamRl = streamLimiter.check(getRateLimitClientKey(req, userId), nowMs());
    if (!streamRl.allowed) {
      return json(
        { ...headers, 'Retry-After': String(streamRl.retryAfterSec) },
        { error: 'Stream request rate limit exceeded.' },
        429
      );
    }

    const resolvedConn = await resolveOwnedConnection(userId, provider, connectionId, headers);
    if (!resolvedConn.ok) return resolvedConn.response;

    const ownershipErr = await assertTrackOwnership(userId, provider, trackId, headers);
    if (ownershipErr) return ownershipErr;

    let creds;
    let validatedServerUrl: URL;
    try {
      creds = await decryptPersonalCredentials(
        resolvedConn.connection.accessTokenCiphertext,
        encSecret,
        `${userId}:${provider}`
      );
      validatedServerUrl = validatePersonalServerUrl(creds.serverUrl);
    } catch (err) {
      return json(
        headers,
        { error: err instanceof Error ? err.message : 'Unable to resolve personal server connection.' },
        500
      );
    }

    const streamUrl = buildSubsonicUrl(validatedServerUrl, 'stream.view', creds.username, creds.password, {
      id: trackId,
    });

    const upstreamHeaders: Record<string, string> = {};
    const rawRange = req.headers.get('range');
    if (rawRange !== null) {
      const validRange = validateRangeHeader(rawRange);
      if (!validRange) {
        return json(headers, { error: 'Invalid HTTP Range header.' }, 400);
      }
      upstreamHeaders.Range = validRange;
    }
    for (const passthrough of ['if-range', 'if-none-match', 'if-modified-since']) {
      const value = req.headers.get(passthrough);
      if (value) upstreamHeaders[passthrough] = value;
    }

    let upstream: Response;
    try {
      upstream = await safeUpstreamFetch(
        streamUrl,
        {
          headers: upstreamHeaders,
          signal: combineSignals(req.signal, 30_000),
        },
        fetchFn
      );
    } catch (err) {
      return json(
        headers,
        { error: err instanceof Error ? err.message : 'Upstream personal music stream failed.' },
        502
      );
    }

    if (upstream.status === 200 || upstream.status === 206) {
      const streamCheck = validateAudioStreamHeaders(upstream.status, upstream.headers);
      if (!streamCheck.ok) {
        return json(
          headers,
          { error: streamCheck.reason ?? 'Personal music server did not return a valid audio stream.' },
          502
        );
      }
    }

    const responseHeaders = new Headers(headers);
    responseHeaders.set('Cache-Control', 'private, no-store');
    for (const name of [
      'content-type',
      'content-length',
      'accept-ranges',
      'content-range',
      'etag',
      'last-modified',
    ]) {
      const value = upstream.headers.get(name);
      if (value) responseHeaders.set(name, value);
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  };
}
