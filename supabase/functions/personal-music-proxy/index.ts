import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';

function cors(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') ?? '';
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, range',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
  };
}

serve(async (req) => {
  const headers = cors(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers });

  const url = new URL(req.url);
  const provider = url.searchParams.get('provider');
  const trackId = url.searchParams.get('id');
  if (!trackId || (provider !== 'navidrome' && provider !== 'subsonic')) {
    return new Response('Unsupported personal music stream', { status: 400, headers });
  }

  const baseUrl = Deno.env.get(provider === 'navidrome' ? 'NAVIDROME_URL' : 'SUBSONIC_URL');
  const username = Deno.env.get(provider === 'navidrome' ? 'NAVIDROME_USERNAME' : 'SUBSONIC_USERNAME');
  const password = Deno.env.get(provider === 'navidrome' ? 'NAVIDROME_PASSWORD' : 'SUBSONIC_PASSWORD');
  if (!baseUrl || !username || !password) {
    return new Response(`${provider} server credentials are not configured`, { status: 501, headers });
  }

  let base: URL;
  try {
    base = new URL(baseUrl);
  } catch {
    return new Response('Invalid personal music server URL', { status: 500, headers });
  }
  const params = new URLSearchParams({
    u: username,
    p: password,
    v: '1.16.1',
    c: 'VELORA',
    id: trackId,
  });
  base.pathname = `${base.pathname.replace(/\/$/, '')}/rest/stream.view`;
  base.search = `?${params}`;

  const upstream = await fetch(base, {
    headers: req.headers.has('range') ? { Range: req.headers.get('range')! } : {},
    signal: AbortSignal.timeout(30_000),
  });
  const responseHeaders = new Headers(headers);
  for (const name of ['content-type', 'content-length', 'accept-ranges', 'content-range', 'etag', 'last-modified']) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
});
