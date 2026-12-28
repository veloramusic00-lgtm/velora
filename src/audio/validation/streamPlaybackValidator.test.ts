import { describe, expect, it, vi } from 'vitest';
import { validateStreamAccessibility } from './streamPlaybackValidator';

describe('validateStreamAccessibility', () => {
  it('verifies HTTP 206 Range-capable audio streams', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(new Uint8Array([0x66, 0x4c]), {
          status: 206,
          headers: {
            'content-type': 'audio/flac',
            'accept-ranges': 'bytes',
            'content-range': 'bytes 0-1/1000000',
            'content-length': '2',
          },
        })
    );
    const res = await validateStreamAccessibility('https://archive.example/song.flac', { fetchFn });
    expect(res.accessible).toBe(true);
    expect(res.httpStatus).toBe(206);
    expect(res.acceptRanges).toBe(true);
    expect(res.errorKind).toBe('none');
  });

  it('handles HTTP 200 without Range support', async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(new Uint8Array([1, 2]), {
          status: 200,
          headers: { 'content-type': 'audio/mpeg' },
        })
    );
    const res = await validateStreamAccessibility('https://stream.example/song.mp3', { fetchFn });
    expect(res.accessible).toBe(true);
    expect(res.acceptRanges).toBe(false);
  });

  it('classifies HTTP 403, 404, 500, HTML error pages, and CORS/network errors accurately', async () => {
    expect(
      (await validateStreamAccessibility('https://s.example/a', {
        fetchFn: async () => new Response('Forbidden', { status: 403 }),
      })).errorKind
    ).toBe('http-401-403');

    expect(
      (await validateStreamAccessibility('https://s.example/b', {
        fetchFn: async () => new Response('Missing', { status: 404 }),
      })).errorKind
    ).toBe('http-404');

    expect(
      (await validateStreamAccessibility('https://s.example/c', {
        fetchFn: async () => new Response('Error', { status: 500 }),
      })).errorKind
    ).toBe('http-5xx');

    expect(
      (await validateStreamAccessibility('https://s.example/d', {
        fetchFn: async () => new Response('<html></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      })).errorKind
    ).toBe('not-audio');

    expect(
      (await validateStreamAccessibility('https://s.example/e', {
        fetchFn: async () => {
          throw new TypeError('Failed to fetch (CORS)');
        },
      })).errorKind
    ).toBe('cors-or-network');
  });

  it('handles buffering timeouts and unsafe URLs', async () => {
    expect((await validateStreamAccessibility('file:///etc/passwd')).errorKind).toBe('unsafe-url');

    const timedOut = await validateStreamAccessibility('https://slow.example/audio.flac', {
      timeoutMs: 500,
      fetchFn: (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    });
    expect(timedOut.accessible).toBe(false);
    expect(timedOut.errorKind).toBe('timeout');
  });
});
