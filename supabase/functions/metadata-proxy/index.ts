import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createTheAudioDBProxy } from './theaudiodb.ts';
import { searchJamendoTracks } from './jamendo.ts';
import { collectProviderStatuses } from './providerStatus.ts';
import { createRateLimiter, getRateLimitClientKey } from '../_shared/rateLimit.ts';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://velora.veloramusic00.workers.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'capacitor://localhost',
  'https://localhost',
];

const metadataLimiter = createRateLimiter({ maxRequests: 60, windowMs: 60_000 });

function getAllowedOrigins(): Set<string> {
  const allowed = new Set(DEFAULT_ALLOWED_ORIGINS);
  const extra = Deno.env.get('ALLOWED_ORIGINS') ?? '';
  for (const raw of extra.split(',')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'capacitor:') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return allowed;
}

function getCorsHeaders(req: Request, allowedOrigins = getAllowedOrigins()): Record<string, string> {
  const origin = req.headers.get('origin');
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins.has(origin)) {
    return { ...baseHeaders, 'Access-Control-Allow-Origin': origin };
  }
  return baseHeaders;
}

const MB_USER_AGENT = 'VELORA/1.0 (https://velora.audio)';
let mbQueue: Promise<void> = Promise.resolve();
let lastMbCallMs = 0;
let cachedSpotifyToken: { value: string; expiresAtMs: number } | null = null;
let inFlightSpotifyToken: Promise<{ token: string | null; status: number }> | null = null;
const theAudioDBProxy = createTheAudioDBProxy({
  getApiKey: () => Deno.env.get('THEAUDIODB_API_KEY'),
});

async function getSpotifyClientToken(
  clientId: string,
  clientSecret: string,
  signal?: AbortSignal,
  forceRefresh = false
): Promise<{ token: string | null; status: number }> {
  if (!forceRefresh && cachedSpotifyToken && cachedSpotifyToken.expiresAtMs > Date.now()) {
    return { token: cachedSpotifyToken.value, status: 200 };
  }
  if (!forceRefresh && inFlightSpotifyToken) {
    return inFlightSpotifyToken;
  }
  const request = (async (): Promise<{ token: string | null; status: number }> => {
    const basic = btoa(`${clientId}:${clientSecret}`);
    const timeout = AbortSignal.timeout(12_000);
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) {
      return { token: null, status: res.status };
    }
    const payload = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!payload.access_token || typeof payload.access_token !== 'string') {
      return { token: null, status: 502 };
    }
    const ttlSec = typeof payload.expires_in === 'number' && payload.expires_in > 60 ? payload.expires_in - 60 : 300;
    cachedSpotifyToken = {
      value: payload.access_token,
      expiresAtMs: Date.now() + ttlSec * 1000,
    };
    return { token: payload.access_token, status: 200 };
  })();

  inFlightSpotifyToken = request;
  try {
    return await request;
  } finally {
    if (inFlightSpotifyToken === request) inFlightSpotifyToken = null;
  }
}

async function waitMusicBrainzTurn(): Promise<void> {
  const nextTurn = mbQueue.then(async () => {
    const elapsed = Date.now() - lastMbCallMs;
    if (lastMbCallMs > 0 && elapsed < 1050) {
      await new Promise((r) => setTimeout(r, 1050 - elapsed));
    }
    lastMbCallMs = Date.now();
  });
  mbQueue = nextTurn.catch(() => {});
  await nextTurn;
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

serve(async (req: Request) => {
  const allowedOrigins = getAllowedOrigins();
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(req, allowedOrigins);

  if (origin && !allowedOrigins.has(origin)) {
    return jsonResponse(req, { error: 'Origin not allowed' }, 403);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  const rl = metadataLimiter.check(getRateLimitClientKey(req));
  if (!rl.allowed) {
    return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
      status: 429,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Retry-After': String(rl.retryAfterSec),
        'Cache-Control': 'no-store',
      },
    });
  }

  try {
    const body = (await req.json()) as {
      action?: 'provider_status';
      providerId?: string;
      provider?:
        | 'musicbrainz'
        | 'acoustid'
        | 'jamendo'
        | 'theaudiodb'
        | 'lastfm'
        | 'discogs'
        | 'spotify'
        | 'youtube'
        | 'applemusic'
        | 'deezer'
        | 'lrclib'
        | 'navidrome'
        | 'subsonic'
        | 'ampache'
        | 'funkwhale'
        | 'mopidy';
      path?: string;
      params?: Record<string, string>;
      endpoint?: string;
    };

    if (body.action === 'provider_status') {
      const requestedId =
        typeof body.providerId === 'string' && /^[a-z0-9-]+$/i.test(body.providerId.trim())
          ? body.providerId.trim().toLowerCase()
          : undefined;
      const providers = await collectProviderStatuses({
        getEnv: (name) => Deno.env.get(name),
        authHeader: req.headers.get('authorization'),
        ...(requestedId ? { providerId: requestedId } : {}),
      });
      return jsonResponse(req, { providers, checkedAtIso: new Date().toISOString() });
    }

    if (body.provider === 'musicbrainz') {
      const path = (body.path ?? '').trim();
      const isAllowedResource = /^\/(recording|release|release-group|artist|isrc|work)\b/i.test(path);
      if (
        !isAllowedResource ||
        path.includes('..') ||
        path.includes('//') ||
        path.includes('\\') ||
        path.includes('@') ||
        path.includes('#')
      ) {
        return jsonResponse(req, { error: 'Invalid or disallowed MusicBrainz API path' }, 400);
      }

      await waitMusicBrainzTurn();

      const targetUrl = `https://musicbrainz.org/ws/2${path}`;
      const upstream = await fetch(targetUrl, {
        headers: {
          'User-Agent': MB_USER_AGENT,
          Accept: 'application/json',
        },
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'acoustid') {
      const clientKey = Deno.env.get('ACOUSTID_CLIENT_KEY');
      if (!clientKey) {
        return jsonResponse(
          req,
          { error: 'ACOUSTID_CLIENT_KEY secret is not configured on the Supabase Edge Function.' },
          501
        );
      }
      const fp = body.params?.fingerprint ?? '';
      const duration = body.params?.duration ?? '';
      if (!fp || !duration) {
        return jsonResponse(req, { error: 'fingerprint and duration are required' }, 400);
      }
      const query = new URLSearchParams({
        client: clientKey,
        meta: 'recordings+releasegroups+compress',
        duration,
        fingerprint: fp,
        format: 'json',
      });
      const upstream = await fetch(`https://api.acoustid.org/v2/lookup?${query.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'theaudiodb') {
      const result = await theAudioDBProxy.handle(body.endpoint, body.params);
      return jsonResponse(req, result.body, result.status);
    }

    if (body.provider === 'jamendo') {
      const clientId = Deno.env.get('JAMENDO_CLIENT_ID');
      if (!clientId) {
        return jsonResponse(
          req,
          { error: 'JAMENDO_CLIENT_ID secret is not configured on the Supabase Edge Function.' },
          501
        );
      }
      const result = await searchJamendoTracks(
        clientId,
        body.params,
        fetch,
        AbortSignal.any([req.signal, AbortSignal.timeout(12_000)])
      );
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'lastfm') {
      const apiKey = Deno.env.get('LASTFM_API_KEY');
      if (!apiKey) return jsonResponse(req, { error: 'LASTFM_API_KEY secret is not configured.' }, 501);
      const allowedMethods = new Set(['track.search', 'track.getInfo', 'artist.search', 'album.search']);
      const method = allowedMethods.has(body.params?.method ?? '') ? body.params!.method! : 'track.search';
      const rawLimit = Number(body.params?.limit ?? '10');
      const limit = String(Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10)));
      const params = new URLSearchParams({
        method,
        limit,
        api_key: apiKey,
        format: 'json',
      });
      if (body.params?.track) params.set('track', body.params.track.trim());
      if (body.params?.artist) params.set('artist', body.params.artist.trim());
      if (body.params?.album) params.set('album', body.params.album.trim());
      if (body.params?.mbid) params.set('mbid', body.params.mbid.trim());
      const upstream = await fetch(`https://ws.audioscrobbler.com/2.0/?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      const rawText = await upstream.text();
      if (upstream.ok) {
        try {
          const parsed = JSON.parse(rawText) as { error?: number; message?: string };
          if (typeof parsed.error === 'number') {
            const isAuth = [4, 9, 10, 14, 15, 26].includes(parsed.error);
            return jsonResponse(req, { error: parsed.message ?? `Last.fm error ${parsed.error}` }, isAuth ? 401 : 502);
          }
        } catch {
          // Pass through raw response below
        }
      }
      return new Response(rawText, {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'discogs') {
      const token = Deno.env.get('DISCOGS_TOKEN');
      if (!token) return jsonResponse(req, { error: 'DISCOGS_TOKEN secret is not configured.' }, 501);
      if (body.params?.id) {
        const id = body.params.id.trim();
        if (!/^\d+$/.test(id)) return jsonResponse(req, { error: 'Invalid Discogs release ID.' }, 400);
        const upstream = await fetch(`https://api.discogs.com/releases/${encodeURIComponent(id)}`, {
          headers: {
            Accept: 'application/json',
            Authorization: `Discogs token=${token}`,
            'User-Agent': 'VELORA/1.0',
          },
          signal: AbortSignal.timeout(12_000),
        });
        if (!upstream.ok) {
          return new Response(await upstream.text(), {
            status: upstream.status,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        const release = await upstream.json() as {
          id?: number;
          title?: string;
          thumb?: string;
          images?: Array<{ resource_url?: string; type?: string }>;
        };
        const cover = release.images?.find((image) => image.type === 'primary')?.resource_url
          ?? release.images?.[0]?.resource_url
          ?? release.thumb;
        return jsonResponse(req, {
          results: [{ id: release.id, title: release.title, cover_image: cover, thumb: release.thumb }],
        });
      }
      const rawPerPage = Number(body.params?.per_page ?? '10');
      const perPage = String(Math.max(1, Math.min(50, Number.isFinite(rawPerPage) ? Math.floor(rawPerPage) : 10)));
      const params = new URLSearchParams({
        q: (body.params?.q ?? '').trim(),
        type: body.params?.type ?? 'release',
        per_page: perPage,
      });
      const upstream = await fetch(`https://api.discogs.com/database/search?${params}`, {
        headers: {
          Accept: 'application/json',
          Authorization: `Discogs token=${token}`,
          'User-Agent': 'VELORA/1.0',
        },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'spotify') {
      const clientId = (Deno.env.get('SPOTIFY_CLIENT_ID') ?? '').trim();
      const clientSecret = (Deno.env.get('SPOTIFY_CLIENT_SECRET') ?? '').trim();
      if (!clientId || !clientSecret) {
        return jsonResponse(
          req,
          { error: 'Incomplete or missing SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET secrets.' },
          501
        );
      }
      let tokenResult = await getSpotifyClientToken(clientId, clientSecret, req.signal);
      if (!tokenResult.token) {
        const mappedStatus =
          tokenResult.status === 400 || tokenResult.status === 401 || tokenResult.status === 403
            ? 401
            : tokenResult.status === 429
              ? 429
              : tokenResult.status >= 500
                ? 503
                : 502;
        return jsonResponse(
          req,
          { error: `Spotify token authentication failed (HTTP ${tokenResult.status}).` },
          mappedStatus
        );
      }
      const rawLimit = Number(body.params?.limit ?? '10');
      const limit = String(Math.max(1, Math.min(50, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10)));
      const allowedTypes = new Set(['track', 'album', 'artist']);
      const type = allowedTypes.has(body.params?.type ?? '') ? body.params!.type! : 'track';
      const params = new URLSearchParams({
        q: (body.params?.q ?? '').trim(),
        type,
        limit,
      });
      let upstream = await fetch(`https://api.spotify.com/v1/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${tokenResult.token}` },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      if (upstream.status === 401) {
        cachedSpotifyToken = null;
        tokenResult = await getSpotifyClientToken(clientId, clientSecret, req.signal, true);
        if (tokenResult.token) {
          upstream = await fetch(`https://api.spotify.com/v1/search?${params}`, {
            headers: { Accept: 'application/json', Authorization: `Bearer ${tokenResult.token}` },
            signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
          });
        }
      }
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'youtube') {
      const apiKey = Deno.env.get('YOUTUBE_DATA_API_KEY');
      if (!apiKey) return jsonResponse(req, { error: 'YOUTUBE_DATA_API_KEY secret is not configured.' }, 501);
      const rawMax = Number(body.params?.maxResults ?? '10');
      const maxResults = String(Math.max(1, Math.min(25, Number.isFinite(rawMax) ? Math.floor(rawMax) : 10)));
      const params = new URLSearchParams({
        part: 'snippet',
        q: (body.params?.q ?? '').trim(),
        type: 'video',
        maxResults,
        key: apiKey,
      });
      const upstream = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'applemusic') {
      const token = Deno.env.get('APPLE_MUSIC_DEVELOPER_TOKEN');
      if (!token) return jsonResponse(req, { error: 'APPLE_MUSIC_DEVELOPER_TOKEN secret is not configured.' }, 501);
      const rawStorefront = (Deno.env.get('APPLE_MUSIC_STOREFRONT') ?? 'us').trim().toLowerCase();
      const storefront = /^[a-z]{2}$/.test(rawStorefront) ? rawStorefront : 'us';
      const rawLimit = Number(body.params?.limit ?? '10');
      const limit = String(Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10)));
      const allowedTypes = new Set(['songs', 'albums', 'artists']);
      const types = allowedTypes.has(body.params?.types ?? '') ? body.params!.types! : 'songs';
      const params = new URLSearchParams({
        term: (body.params?.term ?? '').trim(),
        types,
        limit,
      });
      const upstream = await fetch(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'deezer') {
      const rawLimit = Number(body.params?.limit ?? '10');
      const limit = String(Math.max(1, Math.min(50, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 10)));
      const params = new URLSearchParams({
        q: (body.params?.q ?? '').trim(),
        limit,
      });
      const upstream = await fetch(`https://api.deezer.com/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'lrclib') {
      const params = new URLSearchParams();
      for (const key of ['artist_name', 'track_name', 'album_name', 'q'] as const) {
        if (body.params?.[key]) params.set(key, body.params[key]!.trim());
      }
      const parsedDuration = Number(body.params?.duration);
      const hasValidDuration = Number.isFinite(parsedDuration) && parsedDuration > 0;
      if (hasValidDuration) params.set('duration', String(Math.round(parsedDuration)));
      const useGet = hasValidDuration && Boolean(body.params?.artist_name?.trim() && body.params?.track_name?.trim());
      const endpoint = useGet
        ? `https://lrclib.net/api/get?${params}`
        : `https://lrclib.net/api/search?${params}`;
      const upstream = await fetch(endpoint, {
        headers: { Accept: 'application/json', 'User-Agent': 'VELORA/1.0 (https://velora.audio)' },
        signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'navidrome' || body.provider === 'subsonic') {
      return jsonResponse(
        req,
        {
          error:
            'Shared global personal server credentials are disabled. Use personal-music-proxy with an authenticated per-user encrypted connection.',
        },
        403
      );
    }

    if (body.provider === 'ampache') {
      const baseUrl = Deno.env.get('AMPACHE_URL');
      const username = Deno.env.get('AMPACHE_USERNAME');
      const password = Deno.env.get('AMPACHE_PASSWORD');
      if (!baseUrl || !username || !password) {
        return jsonResponse(req, { error: 'AMPACHE_URL, AMPACHE_USERNAME and AMPACHE_PASSWORD are not configured.' }, 501);
      }
      let base: URL;
      try {
        base = new URL(baseUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Ampache URL is invalid.' }, 500);
      }
      const timestamp = String(Math.floor(Date.now() / 1000));
      const passwordHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(password));
      const passwordHex = [...new Uint8Array(passwordHash)].map((b) => b.toString(16).padStart(2, '0')).join('');
      const authHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${passwordHex}${timestamp}`));
      const auth = [...new Uint8Array(authHash)].map((b) => b.toString(16).padStart(2, '0')).join('');
      base.pathname = `${base.pathname.replace(/\/$/, '')}/server/json.server.php`;
      base.search = '';
      const handshake = await fetch(`${base}?action=handshake&auth=${encodeURIComponent(auth)}&timestamp=${timestamp}&user=${encodeURIComponent(username)}&version=6.6.0&format=json`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      const handshakePayload = await handshake.text();
      let authKey: string | null = null;
      try {
        const parsed = JSON.parse(handshakePayload) as { auth?: string };
        authKey = parsed.auth ?? null;
      } catch {
        authKey = null;
      }
      if (!handshake.ok || !authKey) {
        return new Response(handshakePayload, {
          status: handshake.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const params = new URLSearchParams({
        action: 'search_songs',
        auth: authKey,
        filter: body.params?.query ?? '',
        limit: body.params?.limit ?? '20',
        format: 'json',
      });
      const upstream = await fetch(`${base}?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'funkwhale') {
      const baseUrl = Deno.env.get('FUNKWHALE_URL');
      const token = Deno.env.get('FUNKWHALE_TOKEN');
      if (!baseUrl) return jsonResponse(req, { error: 'FUNKWHALE_URL secret is not configured.' }, 501);
      let base: URL;
      try {
        base = new URL(baseUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Funkwhale URL is invalid.' }, 500);
      }
      base.pathname = `${base.pathname.replace(/\/$/, '')}/api/v1/tracks/`;
      base.search = '';
      const params = new URLSearchParams({
        q: body.params?.query ?? '',
        page_size: body.params?.limit ?? '20',
      });
      const upstream = await fetch(`${base}?${params}`, {
        headers: {
          Accept: 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'mopidy') {
      const rpcUrl = Deno.env.get('MOPIDY_RPC_URL');
      if (!rpcUrl) return jsonResponse(req, { error: 'MOPIDY_RPC_URL secret is not configured.' }, 501);
      let base: URL;
      try {
        base = new URL(rpcUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured Mopidy RPC URL is invalid.' }, 500);
      }
      const upstream = await fetch(base, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'core.library.search',
          params: { query: { any: [body.params?.query ?? ''] } },
        }),
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return jsonResponse(req, { error: 'Unsupported provider' }, 400);
  } catch (err) {
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unexpected metadata proxy failure' },
      500
    );
  }
});
