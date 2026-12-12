import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MB_USER_AGENT = 'VELORA/1.0 (https://velora.audio)';
let lastMbCallMs = 0;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    const body = (await req.json()) as {
      provider?: 'musicbrainz' | 'acoustid' | 'jamendo';
      path?: string;
      params?: Record<string, string>;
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
        return jsonResponse({ error: 'Invalid or disallowed MusicBrainz API path' }, 400);
      }

      const elapsed = Date.now() - lastMbCallMs;
      if (lastMbCallMs > 0 && elapsed < 1050) {
        await new Promise((r) => setTimeout(r, 1050 - elapsed));
      }
      lastMbCallMs = Date.now();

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
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'acoustid') {
      const clientKey = Deno.env.get('ACOUSTID_CLIENT_KEY');
      if (!clientKey) {
        return jsonResponse(
          { error: 'ACOUSTID_CLIENT_KEY secret is not configured on the Supabase Edge Function.' },
          501
        );
      }
      const fp = body.params?.fingerprint ?? '';
      const duration = body.params?.duration ?? '';
      if (!fp || !duration) {
        return jsonResponse({ error: 'fingerprint and duration are required' }, 400);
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
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    if (body.provider === 'jamendo') {
      const clientId = Deno.env.get('JAMENDO_CLIENT_ID');
      if (!clientId) {
        return jsonResponse(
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
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    return jsonResponse({ error: 'Unsupported provider' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected metadata proxy failure' },
      500
    );
  }
});
