import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createTheAudioDBProxy } from './theaudiodb.ts';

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
      provider?: 'musicbrainz' | 'acoustid' | 'jamendo' | 'theaudiodb';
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
