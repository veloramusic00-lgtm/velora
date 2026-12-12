import { describe, expect, it, vi } from 'vitest';
import { createTheAudioDBProxy } from './theaudiodb';

const request = { endpoint: 'search_artist', params: { artist: 'Test Artist' } };

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

describe('TheAudioDB Edge Function proxy', () => {
  it('requires an explicitly configured server secret and accepts the development key only as that secret', async () => {
    const fetchFn = vi.fn();
    const missingSecret = createTheAudioDBProxy({ getApiKey: () => undefined, fetchFn });
    const missingResult = await missingSecret.handle(request.endpoint, request.params);

    expect(missingResult).toMatchObject({
      status: 501,
      body: { error: expect.stringContaining('THEAUDIODB_API_KEY') },
    });
    expect(fetchFn).not.toHaveBeenCalled();

    const configuredFetch = vi.fn(async (_url: string | URL | Request) => jsonResponse({ artists: [] }));
    const configuredDevelopmentSecret = createTheAudioDBProxy({
      getApiKey: () => '123',
      fetchFn: configuredFetch,
      minIntervalMs: 0,
    });
    await configuredDevelopmentSecret.handle(request.endpoint, request.params);
    expect(configuredFetch.mock.calls[0][0]).toContain('/123/search.php');
  });

  it('retries 429 and 503 responses with Retry-After and bounded exponential backoff', async () => {
    const delays: number[] = [];
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(new Response('slow down', { status: 429, headers: { 'Retry-After': '1' } }))
      .mockResolvedValueOnce(new Response('unavailable', { status: 503 }))
      .mockResolvedValueOnce(jsonResponse({ artists: [] }));
    const proxy = createTheAudioDBProxy({
      getApiKey: () => '123',
      fetchFn,
      minIntervalMs: 0,
      backoffBaseMs: 10,
      sleep: async (ms) => {
        delays.push(ms);
      },
    });

    await expect(proxy.handle(request.endpoint, request.params)).resolves.toMatchObject({
      status: 200,
      body: { artists: [] },
    });
    expect(delays).toEqual([1000, 20]);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(fetchFn.mock.calls[0][0]).toContain('/123/search.php');
  });

  it('retries transient network failures and clears failed in-flight requests', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('network unavailable'))
      .mockResolvedValueOnce(jsonResponse({ artists: [] }));
    const proxy = createTheAudioDBProxy({
      getApiKey: () => 'private-server-secret',
      fetchFn,
      minIntervalMs: 0,
      backoffBaseMs: 0,
      sleep: async () => {},
    });

    await expect(proxy.handle(request.endpoint, request.params)).resolves.toMatchObject({ status: 200 });
    await expect(proxy.handle(request.endpoint, request.params)).resolves.toMatchObject({ status: 200 });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('rejects invalid endpoints and parameters before making an upstream request', async () => {
    const fetchFn = vi.fn();
    const proxy = createTheAudioDBProxy({ getApiKey: () => '123', fetchFn });

    await expect(proxy.handle('not-an-endpoint', {})).resolves.toMatchObject({ status: 400 });
    await expect(proxy.handle('artist_lookup', { id: '1/../../2' })).resolves.toMatchObject({
      status: 400,
      body: { error: expect.stringContaining('Invalid TheAudioDB artist ID') },
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent requests, expires cached results, and evicts old entries at its size bound', async () => {
    let nowMs = 1000;
    let releaseResponse: (() => void) | undefined;
    let blockFirstRequest = true;
    const fetchFn = vi.fn(async (url: string | URL | Request) => {
      if (blockFirstRequest && String(url).includes('First+Artist')) {
        blockFirstRequest = false;
        await new Promise<void>((resolve) => {
          releaseResponse = resolve;
        });
      }
      return jsonResponse({ url: String(url) });
    });
    const proxy = createTheAudioDBProxy({
      getApiKey: () => '123',
      fetchFn,
      now: () => nowMs,
      minIntervalMs: 0,
      cacheTtlMs: 10,
      maxCacheEntries: 1,
    });

    const first = proxy.handle(request.endpoint, { artist: 'First Artist' });
    const concurrent = proxy.handle(request.endpoint, { artist: 'First Artist' });
    await vi.waitFor(() => expect(fetchFn).toHaveBeenCalledTimes(1));
    releaseResponse?.();
    await Promise.all([first, concurrent]);

    await proxy.handle(request.endpoint, { artist: 'First Artist' });
    expect(fetchFn).toHaveBeenCalledTimes(1);

    await proxy.handle(request.endpoint, { artist: 'Second Artist' });
    await proxy.handle(request.endpoint, { artist: 'First Artist' });
    expect(fetchFn).toHaveBeenCalledTimes(3);

    nowMs += 11;
    await proxy.handle(request.endpoint, { artist: 'First Artist' });
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });
});
