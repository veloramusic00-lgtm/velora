import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createTheAudioDBProxy } from './theaudiodb.ts';
import { searchJamendoTracks } from './jamendo.ts';

const ALLOWED_ORIGINS = new Set([
  'https://velora.veloramusic00.workers.dev',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'capacitor://localhost',
  'https://localhost',
]);

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : 'https://velora.veloramusic00.workers.dev';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

const MB_USER_AGENT = 'VELORA/1.0 (https://velora.audio)';
let mbQueue: Promise<void> = Promise.resolve();
let lastMbCallMs = 0;
const theAudioDBProxy = createTheAudioDBProxy({
  getApiKey: () => Deno.env.get('THEAUDIODB_API_KEY'),
});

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
  const origin = req.headers.get('origin');
  const corsHeaders = getCorsHeaders(req);

  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse(req, { error: 'Origin not allowed' }, 403);
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed' }, 405);
  }

  try {
    const body = (await req.json()) as {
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
      const params = new URLSearchParams({
        method: body.params?.method ?? 'track.search',
        track: body.params?.track ?? '',
        limit: body.params?.limit ?? '10',
        api_key: apiKey,
        format: 'json',
      });
      const upstream = await fetch(`https://ws.audioscrobbler.com/2.0/?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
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
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'release',
        per_page: body.params?.per_page ?? '10',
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
      const clientId = Deno.env.get('SPOTIFY_CLIENT_ID');
      const clientSecret = Deno.env.get('SPOTIFY_CLIENT_SECRET');
      if (!clientId || !clientSecret) {
        return jsonResponse(req, { error: 'SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET are not configured.' }, 501);
      }
      const tokenUrl = 'https://accounts.spotify.com/api/token';
      const basic = btoa(`${clientId}:${clientSecret}`);
      const tokenResponse = await fetch(tokenUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: 'grant_type=client_credentials',
        signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) {
        return new Response(await tokenResponse.text(), {
          status: tokenResponse.status,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const tokenPayload = await tokenResponse.json() as { access_token?: string };
      if (!tokenPayload.access_token) return jsonResponse(req, { error: 'Spotify did not issue an access token.' }, 502);
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'track',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.spotify.com/v1/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${tokenPayload.access_token}` },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'youtube') {
      const apiKey = Deno.env.get('YOUTUBE_DATA_API_KEY');
      if (!apiKey) return jsonResponse(req, { error: 'YOUTUBE_DATA_API_KEY secret is not configured.' }, 501);
      const params = new URLSearchParams({
        part: 'snippet',
        q: body.params?.q ?? '',
        type: body.params?.type ?? 'video',
        maxResults: body.params?.maxResults ?? '10',
        key: apiKey,
      });
      const upstream = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'applemusic') {
      const token = Deno.env.get('APPLE_MUSIC_DEVELOPER_TOKEN');
      if (!token) return jsonResponse(req, { error: 'APPLE_MUSIC_DEVELOPER_TOKEN secret is not configured.' }, 501);
      const storefront = (Deno.env.get('APPLE_MUSIC_STOREFRONT') ?? 'us').trim();
      const params = new URLSearchParams({
        term: body.params?.term ?? '',
        types: body.params?.types ?? 'songs',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.music.apple.com/v1/catalog/${encodeURIComponent(storefront)}/search?${params}`, {
        headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'deezer') {
      const params = new URLSearchParams({
        q: body.params?.q ?? '',
        limit: body.params?.limit ?? '10',
      });
      const upstream = await fetch(`https://api.deezer.com/search?${params}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'lrclib') {
      const params = new URLSearchParams();
      for (const key of ['artist_name', 'track_name', 'album_name', 'duration', 'q'] as const) {
        if (body.params?.[key]) params.set(key, body.params[key]!);
      }
      const endpoint = body.params?.duration
        ? `https://lrclib.net/api/get?${params}`
        : `https://lrclib.net/api/search?${params}`;
      const upstream = await fetch(endpoint, {
        headers: { Accept: 'application/json', 'User-Agent': 'VELORA/1.0 (https://velora.audio)' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'navidrome' || body.provider === 'subsonic') {
      const baseUrl = Deno.env.get(body.provider === 'navidrome' ? 'NAVIDROME_URL' : 'SUBSONIC_URL');
      const username = Deno.env.get(body.provider === 'navidrome' ? 'NAVIDROME_USERNAME' : 'SUBSONIC_USERNAME');
      const password = Deno.env.get(body.provider === 'navidrome' ? 'NAVIDROME_PASSWORD' : 'SUBSONIC_PASSWORD');
      if (!baseUrl || !username || !password) {
        return jsonResponse(req, { error: `${body.provider.toUpperCase()} credentials and server URL are not configured.` }, 501);
      }
      let base: URL;
      try {
        base = new URL(baseUrl);
        if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid protocol');
      } catch {
        return jsonResponse(req, { error: 'Configured personal music server URL is invalid.' }, 500);
      }
      const params = new URLSearchParams({
        u: username,
        p: password,
        v: '1.16.1',
        c: 'VELORA',
        f: 'json',
        query: body.params?.query ?? '',
        songCount: body.params?.limit ?? '20',
      });
      base.pathname = `${base.pathname.replace(/\/$/, '')}/rest/search3.view`;
      base.search = `?${params}`;
      const upstream = await fetch(base, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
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
