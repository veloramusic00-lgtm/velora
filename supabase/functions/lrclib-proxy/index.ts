import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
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

const lrclibLimiter = createRateLimiter({ maxRequests: 30, windowMs: 60_000 });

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

function cors(req: Request): { allowed: boolean; headers: Record<string, string> } {
  const origin = req.headers.get('origin');
  const allowedOrigins = getAllowedOrigins();
  const baseHeaders: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (!origin) return { allowed: true, headers: baseHeaders };
  if (!allowedOrigins.has(origin)) return { allowed: false, headers: baseHeaders };
  return {
    allowed: true,
    headers: { ...baseHeaders, 'Access-Control-Allow-Origin': origin },
  };
}

serve(async (req) => {
  const { allowed, headers } = cors(req);
  if (!allowed) {
    return new Response(JSON.stringify({ error: 'Origin not allowed' }), {
      status: 403,
      headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const rl = lrclibLimiter.check(getRateLimitClientKey(req));
  if (!rl.allowed) {
    return new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
      status: 429,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'Retry-After': String(rl.retryAfterSec),
        'Cache-Control': 'no-store',
      },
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
    if (typeof body.track_name === 'string' && body.track_name.trim()) params.set('track_name', body.track_name.trim());
    if (typeof body.artist_name === 'string' && body.artist_name.trim()) params.set('artist_name', body.artist_name.trim());
    if (typeof body.album_name === 'string' && body.album_name.trim()) params.set('album_name', body.album_name.trim());
    if (!params.get('track_name') && !params.get('artist_name')) {
      return new Response(JSON.stringify({ error: 'track_name or artist_name is required' }), {
        status: 400,
        headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }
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
