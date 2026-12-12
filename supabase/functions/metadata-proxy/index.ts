import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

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

const TADB_BASE_URL = 'https://www.theaudiodb.com/api/v1/json';
const TADB_DEVELOPMENT_KEY = '123';
const TADB_CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const TADB_TIMEOUT_MS = 9000;
const tadbCache = new Map<string, { expiresAtMs: number; body: unknown }>();
const tadbInFlight = new Map<string, Promise<unknown>>();
let tadbQueue: Promise<void> = Promise.resolve();
let lastTadbCallMs = 0;

type TheAudioDBEndpoint =
  | 'search_artist'
  | 'artist_lookup'
  | 'artist_mbid_lookup'
  | 'search_album'
  | 'album_lookup'
  | 'album_mbid_lookup'
  | 'search_track'
  | 'track_lookup'
  | 'tracks_by_album_lookup'
  | 'track_mbid_lookup';

function cleanRequiredText(value: unknown, name: string, maxLength = 200): string {
  if (typeof value !== 'string') {
    throw new Error(`${name} is required`);
  }
  const clean = value.trim();
  if (!clean) throw new Error(`${name} is required`);
  if (clean.length > maxLength) throw new Error(`${name} is too long`);
  if (/[\u0000-\u001f\u007f]/.test(clean)) throw new Error(`${name} contains invalid characters`);
  return clean;
}

function cleanOptionalText(value: unknown, name: string, maxLength = 200): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string') throw new Error(`${name} must be text`);
  const clean = value.trim();
  if (clean.length > maxLength) throw new Error(`${name} is too long`);
  if (/[\u0000-\u001f\u007f]/.test(clean)) throw new Error(`${name} contains invalid characters`);
  return clean;
}

function cleanNumericId(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value.trim())) {
    throw new Error(`Invalid TheAudioDB ${name} ID`);
  }
  return value.trim();
}

function cleanMbid(value: unknown, name: string): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim())
  ) {
    throw new Error(`Invalid MusicBrainz ${name} ID`);
  }
  return value.trim();
}

function buildTheAudioDBUrl(
  endpoint: TheAudioDBEndpoint,
  params: Record<string, unknown> | undefined
): { url: string; cacheKey: string } {
  const p = params ?? {};
  let path = '';
  const query = new URLSearchParams();

  if (endpoint === 'search_artist') {
    const artist = cleanRequiredText(p.artist, 'artist');
    query.set('s', artist);
    path = 'search.php';
  } else if (endpoint === 'artist_lookup') {
    query.set('i', cleanNumericId(p.id, 'artist'));
    path = 'artist.php';
  } else if (endpoint === 'artist_mbid_lookup') {
    query.set('i', cleanMbid(p.mbid, 'artist'));
    path = 'artist-mb.php';
  } else if (endpoint === 'search_album') {
    const artist = cleanOptionalText(p.artist, 'artist');
    const album = cleanOptionalText(p.album, 'album');
    if (!artist && !album) throw new Error('artist or album is required');
    if (artist) query.set('s', artist);
    if (album) query.set('a', album);
    path = 'searchalbum.php';
  } else if (endpoint === 'album_lookup') {
    query.set('i', cleanNumericId(p.id, 'album'));
    path = 'album.php';
  } else if (endpoint === 'album_mbid_lookup') {
    query.set('i', cleanMbid(p.mbid, 'album'));
    path = 'album-mb.php';
  } else if (endpoint === 'search_track') {
    const artist = cleanRequiredText(p.artist, 'artist');
    const track = cleanRequiredText(p.track, 'track');
    query.set('s', artist);
    query.set('t', track);
    path = 'searchtrack.php';
  } else if (endpoint === 'track_lookup') {
    query.set('h', cleanNumericId(p.id, 'track'));
    path = 'track.php';
  } else if (endpoint === 'tracks_by_album_lookup') {
    query.set('m', cleanNumericId(p.album_id, 'album'));
    path = 'track.php';
  } else if (endpoint === 'track_mbid_lookup') {
    query.set('i', cleanMbid(p.mbid, 'recording'));
    path = 'track-mb.php';
  } else {
    throw new Error('Unsupported TheAudioDB endpoint');
  }

  const cacheKey = `${endpoint}:${[...query.entries()].sort().map(([k, v]) => `${k}=${v}`).join('&')}`;
  const url = `${TADB_BASE_URL}/${TADB_DEVELOPMENT_KEY}/${path}?${query.toString()}`;
  return { url, cacheKey };
}

async function waitTheAudioDBTurn(): Promise<void> {
  const nextTurn = tadbQueue.then(async () => {
    const elapsed = Date.now() - lastTadbCallMs;
    if (lastTadbCallMs > 0 && elapsed < 1000) {
      await new Promise((resolve) => setTimeout(resolve, 1000 - elapsed));
    }
    lastTadbCallMs = Date.now();
  });
  tadbQueue = nextTurn.catch(() => {});
  await nextTurn;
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
      provider?: 'musicbrainz' | 'acoustid' | 'jamendo' | 'theaudiodb';
      path?: string;
      params?: Record<string, string>;
      endpoint?: TheAudioDBEndpoint;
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
      let target: { url: string; cacheKey: string };
      try {
        if (!body.endpoint) throw new Error('endpoint is required');
        target = buildTheAudioDBUrl(body.endpoint, body.params);
      } catch (err) {
        return jsonResponse(
          req,
          { error: err instanceof Error ? err.message : 'Invalid TheAudioDB request' },
          400
        );
      }

      const now = Date.now();
      const cached = tadbCache.get(target.cacheKey);
      if (cached && cached.expiresAtMs > now) {
        return jsonResponse(req, cached.body);
      }
      if (cached) tadbCache.delete(target.cacheKey);

      let pending = tadbInFlight.get(target.cacheKey);
      if (!pending) {
        pending = (async () => {
          await waitTheAudioDBTurn();
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), TADB_TIMEOUT_MS);
          try {
            const upstream = await fetch(target.url, {
              method: 'GET',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            });
            const text = await upstream.text();
            if (!upstream.ok) {
              throw Object.assign(new Error(`TheAudioDB returned HTTP ${upstream.status}.`), {
                statusCode: upstream.status,
              });
            }
            let payload: unknown;
            try {
              payload = JSON.parse(text);
            } catch {
              throw new Error('Received malformed JSON payload from TheAudioDB.');
            }
            tadbCache.set(target.cacheKey, {
              expiresAtMs: Date.now() + TADB_CACHE_TTL_MS,
              body: payload,
            });
            return payload;
          } finally {
            clearTimeout(timeout);
          }
        })();
        tadbInFlight.set(target.cacheKey, pending);
      }

      try {
        const payload = await pending;
        return jsonResponse(req, payload);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return jsonResponse(req, { error: 'TheAudioDB request timed out.' }, 504);
        }
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err
            ? Number((err as { statusCode?: unknown }).statusCode)
            : 502;
        return jsonResponse(
          req,
          { error: err instanceof Error ? err.message : 'TheAudioDB upstream failure.' },
          statusCode === 429 || statusCode === 503 ? statusCode : 502
        );
      } finally {
        tadbInFlight.delete(target.cacheKey);
      }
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
      const search = (body.params?.search ?? '').trim();
      const rawLimit = Number(body.params?.limit ?? '10');
      const limit = String(Math.max(1, Math.min(25, Number.isFinite(rawLimit) ? rawLimit : 10)));
      const query = new URLSearchParams({
        client_id: clientId,
        format: 'json',
        limit,
        search,
        audioformat: 'mp32',
        include: 'licenses',
      });
      const upstream = await fetch(`https://api.jamendo.com/v3.0/tracks/?${query.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const text = await upstream.text();
      return new Response(text, {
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
