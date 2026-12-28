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

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGINS.has(origin)
      ? origin
      : 'https://velora.veloramusic00.workers.dev',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

serve(async (req) => {
  const headers = cors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }
  try {
    const body = await req.json() as {
      track_name?: string;
      artist_name?: string;
      album_name?: string;
      duration?: number;
    };
    const params = new URLSearchParams();
    if (body.track_name) params.set('track_name', body.track_name);
    if (body.artist_name) params.set('artist_name', body.artist_name);
    if (body.album_name) params.set('album_name', body.album_name);
    if (Number.isFinite(body.duration) && (body.duration ?? 0) > 0) {
      params.set('duration', String(Math.round(body.duration!)));
    }
    const exact = body.track_name && body.artist_name && body.duration;
    const url = exact
      ? `https://lrclib.net/api/get?${params}`
      : `https://lrclib.net/api/search?${params}`;
    const upstream = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'VELORA/1.0 (https://velora.audio)' },
      signal: AbortSignal.any([req.signal, AbortSignal.timeout(12_000)]),
    });
    const text = await upstream.text();
    let payload: unknown;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    return new Response(JSON.stringify({
      lyrics: upstream.status === 404 ? null : payload,
    }), {
      status: upstream.status === 404 ? 200 : upstream.status,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : 'LRCLIB proxy failure',
    }), {
      status: 500,
      headers: { ...headers, 'Content-Type': 'application/json' },
    });
  }
});
