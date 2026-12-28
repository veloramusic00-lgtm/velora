import { describe, expect, it, vi } from 'vitest';
import { collectProviderStatuses } from './providerStatus';

function makeEnv(vars: Record<string, string>) {
  return (name: string) => vars[name];
}

describe('collectProviderStatuses', () => {
  it('reports missing credentials and incomplete credentials accurately', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const statuses = await collectProviderStatuses({
      getEnv: makeEnv({
        SPOTIFY_CLIENT_ID: 'only-id-no-secret',
        BANDCAMP_PROXY_URL: 'https://bc.example.com',
      }),
      fetchFn: fetchFn as typeof fetch,
    });
    const byId = new Map(statuses.map((s) => [s.id, s]));

    expect(byId.get('lastfm')?.state).toBe('missing');
    expect(byId.get('theaudiodb')?.state).toBe('missing');
    expect(byId.get('jamendo')?.state).toBe('missing');
    expect(byId.get('spotify')?.state).toBe('invalid');
    expect(byId.get('spotify')?.message).toContain('SPOTIFY_CLIENT_SECRET');
    expect(byId.get('bandcamp')?.state).toBe('invalid');
    expect(byId.get('supabase-storage')?.state).toBe('missing');
    expect(byId.get('navidrome')?.state).toBe('missing');
    expect(byId.get('subsonic')?.state).toBe('missing');
  });

  it('detects invalid Last.fm and Jamendo credentials even when upstream returns HTTP 200', async () => {
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('audioscrobbler.com')) {
        return new Response(
          JSON.stringify({ error: 10, message: 'Invalid API key - You must be granted a valid key by last.fm' }),
          { status: 200 }
        );
      }
      if (url.includes('api.jamendo.com')) {
        return new Response(
          JSON.stringify({ headers: { status: 'failed', code: 5, error_message: 'Invalid client_id' } }),
          { status: 200 }
        );
      }
      if (url.includes('supabase.example/auth/v1/health')) {
        return new Response('unavailable', { status: 503 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const statuses = await collectProviderStatuses({
      getEnv: makeEnv({
        LASTFM_API_KEY: 'bad-lastfm-key',
        JAMENDO_CLIENT_ID: 'bad-jamendo-id',
        SUPABASE_URL: 'https://supabase.example',
        SUPABASE_ANON_KEY: 'anon-key',
      }),
      fetchFn: fetchFn as typeof fetch,
    });
    const byId = new Map(statuses.map((s) => [s.id, s]));

    expect(byId.get('lastfm')?.state).toBe('invalid');
    expect(byId.get('lastfm')?.message).toContain('Invalid API key');
    expect(byId.get('jamendo')?.state).toBe('invalid');
    expect(byId.get('jamendo')?.message).toContain('Invalid client_id');
    expect(byId.get('supabase-storage')?.state).toBe('unavailable');
  });

  it('marks valid verified credentials as connected/authenticated and checks Cover Art Archive', async () => {
    const fetchFn = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('accounts.spotify.com/api/token')) {
        return new Response(JSON.stringify({ access_token: 'tok-123' }), { status: 200 });
      }
      if (url.includes('api.jamendo.com')) {
        return new Response(JSON.stringify({ headers: { status: 'success', code: 0 }, results: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ results: [] }), { status: 200 });
    });

    const statuses = await collectProviderStatuses({
      getEnv: makeEnv({
        LASTFM_API_KEY: 'valid-key',
        JAMENDO_CLIENT_ID: 'valid-id',
        SPOTIFY_CLIENT_ID: 'sp-id',
        SPOTIFY_CLIENT_SECRET: 'sp-secret',
        SUPABASE_URL: 'https://supabase.example',
        SUPABASE_ANON_KEY: 'anon-key',
      }),
      fetchFn: fetchFn as typeof fetch,
    });
    const byId = new Map(statuses.map((s) => [s.id, s]));

    expect(byId.get('lastfm')?.state).toBe('connected');
    expect(byId.get('jamendo')?.state).toBe('connected');
    expect(byId.get('spotify')?.state).toBe('authenticated');
    expect(byId.get('coverartarchive')?.state).toBe('connected');
    expect(byId.get('supabase-storage')?.state).toBe('connected');
  });

  it('classifies Spotify HTTP 400, 401, 429, 503, and timeout failures accurately', async () => {
    const checkWith = async (fn: typeof fetch) => {
      const statuses = await collectProviderStatuses({
        getEnv: makeEnv({ SPOTIFY_CLIENT_ID: 'sp-id', SPOTIFY_CLIENT_SECRET: 'sp-secret' }),
        fetchFn: fn,
      });
      return statuses.find((s) => s.id === 'spotify')?.state;
    };

    expect(await checkWith(async () => new Response('bad', { status: 400 }))).toBe('invalid');
    expect(await checkWith(async () => new Response('unauth', { status: 401 }))).toBe('invalid');
    expect(await checkWith(async () => new Response('limit', { status: 429 }))).toBe('rate-limited');
    expect(await checkWith(async () => new Response('down', { status: 503 }))).toBe('unavailable');
    expect(await checkWith(async () => { throw new Error('timeout'); })).toBe('unavailable');
  });

  it('supports single-provider filtering and stamps checkedAtIso / lastSuccessAtIso', async () => {
    const statuses = await collectProviderStatuses({
      getEnv: makeEnv({ SPOTIFY_CLIENT_ID: 'sp-id', SPOTIFY_CLIENT_SECRET: 'sp-secret' }),
      providerId: 'spotify',
      fetchFn: async () => new Response(JSON.stringify({ access_token: 'tok' }), { status: 200 }),
    });
    expect(statuses.length).toBe(1);
    expect(statuses[0].id).toBe('spotify');
    expect(statuses[0].state).toBe('authenticated');
    expect(statuses[0].checkedAtIso).toBeTruthy();
    expect(statuses[0].lastSuccessAtIso).toBe(statuses[0].checkedAtIso);
  });
});
