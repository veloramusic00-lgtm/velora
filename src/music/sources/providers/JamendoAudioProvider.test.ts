import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { JamendoAudioProvider } from './JamendoAudioProvider';

const getOptionalSupabaseClient = vi.hoisted(() => vi.fn());

vi.mock('../../../lib/supabase', () => ({
  getOptionalSupabaseClient,
}));

function proxyResponse(results: unknown[], status = 200): Response {
  return new Response(JSON.stringify({ results }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('JamendoAudioProvider', () => {
  beforeEach(() => {
    getOptionalSupabaseClient.mockReturnValue(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the Supabase metadata proxy and reports FLAC conservatively with licensing metadata', async () => {
    const fetchFn = vi.fn(async () =>
      proxyResponse([
        {
          id: 'flac-track',
          name: 'Verified by proxy request',
          artist_name: 'Open Artist',
          duration: 123,
          album_image: 'https://images.example/cover.jpg',
          audio: 'https://audio.example/stream?format=flac',
          audiodownload: 'https://audio.example/download?format=flac',
          audiodownload_allowed: true,
          license_ccurl: 'https://creativecommons.org/licenses/by/4.0/',
          _veloraAudioFormat: 'flac',
          _veloraDownloadFormat: 'flac',
        },
        {
          id: 'restricted-track',
          audio: 'https://audio.example/restricted?format=flac',
          audiodownload: 'https://audio.example/not-permitted?format=flac',
          audiodownload_allowed: false,
          _veloraAudioFormat: 'flac',
          _veloraDownloadFormat: 'flac',
        },
      ])
    );
    const provider = new JamendoAudioProvider({ fetchFn: fetchFn as typeof fetch });

    const [permitted, restricted] = await provider.search('  open artist  ', 4);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://velora.invalid/metadata-proxy',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          provider: 'jamendo',
          params: { search: 'open artist', limit: '4' },
        }),
      })
    );
    expect(permitted).toMatchObject({
      streamUrl: 'https://audio.example/stream?format=flac',
      downloadUrl: 'https://audio.example/download?format=flac',
      title: 'Verified by proxy request',
      artistName: 'Open Artist',
      durationSec: 123,
      artworkUrl: 'https://images.example/cover.jpg',
      quality: { format: 'FLAC', isLossless: false, verifiedBySignature: false },
      license: {
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
        attribution: 'Open Artist via Jamendo',
        downloadEligible: true,
      },
    });
    expect(permitted.quality?.codec).toContain('unverified');
    expect(permitted.availableVersions?.[0]).toMatchObject({
      formatLabel: expect.stringContaining('FLAC download'),
      isLossless: false,
      downloadEligible: true,
    });
    expect(restricted.downloadUrl).toBeNull();
    expect(restricted.license.downloadEligible).toBe(false);
    expect(restricted.availableVersions?.every((version) => !version.downloadEligible)).toBe(true);
  });

  it('labels MP3 fallback as lossy, never FLAC or lossless', async () => {
    const provider = new JamendoAudioProvider({
      fetchFn: vi.fn(async () =>
        proxyResponse([
          {
            id: 'mp3-track',
            audio: 'https://audio.example/stream?format=mp32',
            _veloraAudioFormat: 'mp32',
          },
        ])
      ) as typeof fetch,
    });

    const [candidate] = await provider.search('fallback');

    expect(candidate.quality).toMatchObject({
      format: 'MP3',
      isLossless: false,
      verifiedBySignature: false,
    });
    expect(candidate.availableVersions?.[0]).toMatchObject({
      codec: 'MP3',
      tier: 'lossy',
      isLossless: false,
    });
  });

  it('surfaces proxy failures and propagates cancellation', async () => {
    const unavailable = new JamendoAudioProvider({
      fetchFn: vi.fn(async () => proxyResponse([], 503)) as typeof fetch,
    });
    await expect(unavailable.search('down')).rejects.toMatchObject({
      code: 'AUDIO_SOURCE_UNAVAILABLE',
    });

    const controller = new AbortController();
    controller.abort();
    const cancelled = new JamendoAudioProvider({
      fetchFn: vi.fn(async (_url, options) => {
        if (options?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        return proxyResponse([]);
      }) as typeof fetch,
    });
    await expect(cancelled.search('cancel', 5, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('fails clearly when neither the Supabase client nor a proxy test transport is configured', async () => {
    const provider = new JamendoAudioProvider();

    expect(provider.isConfigured()).toBe(false);
    await expect(provider.search('unconfigured')).rejects.toMatchObject({
      code: 'AUDIO_SOURCE_UNAUTHORIZED',
    });
  });

  it('uses the existing authenticated Supabase client for proxy requests', async () => {
    const invoke = vi.fn().mockResolvedValue({
      data: { results: [] },
      error: null,
    });
    getOptionalSupabaseClient.mockReturnValue({ functions: { invoke } });
    const provider = new JamendoAudioProvider();

    await expect(provider.search('proxy-only')).resolves.toEqual([]);

    expect(invoke).toHaveBeenCalledWith(
      'metadata-proxy',
      expect.objectContaining({
        body: { provider: 'jamendo', params: { search: 'proxy-only', limit: '6' } },
      })
    );
  });
});
