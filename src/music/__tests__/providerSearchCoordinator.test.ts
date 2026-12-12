import { describe, expect, it, vi } from 'vitest';
import type { AudioProvider, AudioSourceCandidate } from '../sources/types/source.types';
import { ProviderSearchCoordinator } from '../sources/services/ProviderSearchCoordinator';

function makeCandidate(
  id: string,
  title: string,
  providerId: AudioSourceCandidate['providerId'],
  quality?: AudioSourceCandidate['quality']
): AudioSourceCandidate {
  return {
    id,
    trackId: id,
    providerId,
    providerLabel: providerId,
    sourceType: 'remote-url',
    streamUrl: `https://audio.example/${id}.mp3`,
    requiresCors: true,
    title,
    artistName: 'Test Artist',
    durationSec: 180,
    quality,
    license: {
      ownershipClass: 'open-license',
      licenseName: 'Authorized stream',
      downloadEligible: false,
    },
    available: true,
  };
}

function makeProvider(
  id: AudioProvider['id'],
  search: AudioProvider['search']
): AudioProvider {
  return {
    id,
    displayName: id,
    isConfigured: () => true,
    search,
    resolveForTrack: async () => null,
  };
}

describe('ProviderSearchCoordinator', () => {
  it('searches providers concurrently, publishes early results, deduplicates in-flight work, and caches public results', async () => {
    let releaseSlowProvider: ((value: AudioSourceCandidate[]) => void) | undefined;
    const slowSearch = vi.fn(
      () =>
        new Promise<AudioSourceCandidate[]>((resolve) => {
          releaseSlowProvider = resolve;
        })
    );
    const fastSearch = vi.fn(async () => [
      makeCandidate('fast', 'Night Drive', 'audius'),
    ]);
    const coordinator = new ProviderSearchCoordinator(
      [
        makeProvider('audius', slowSearch),
        makeProvider('internet-archive', fastSearch),
      ],
      { maxConcurrency: 2, providerTimeoutMs: 1_000, globalDeadlineMs: 2_000 }
    );
    const updates: AudioSourceCandidate[][] = [];
    const first = coordinator.search('Night Drive Test Artist', 6, undefined, (results) => {
      updates.push(results);
    });
    const second = coordinator.search('Night Drive Test Artist');

    await vi.waitFor(() => {
      expect(fastSearch).toHaveBeenCalledOnce();
      expect(slowSearch).toHaveBeenCalledOnce();
      expect(updates.some((results) => results.some((item) => item.id === 'fast'))).toBe(true);
    });

    releaseSlowProvider?.([makeCandidate('slow', 'Night Drive', 'audius')]);
    const [firstResult, secondResult] = await Promise.all([first, second]);
    expect(firstResult.results).toHaveLength(1);
    expect(firstResult.results[0].id).toBe('fast');
    expect(secondResult.results).toHaveLength(1);

    await coordinator.search('Night Drive Test Artist');
    expect(fastSearch).toHaveBeenCalledOnce();
    expect(slowSearch).toHaveBeenCalledOnce();
  });

  it('keeps alternate versions separate and prevents quality from outranking relevance', async () => {
    const provider = makeProvider(
      'audius',
      async () => [
        makeCandidate('studio', 'Night Drive', 'audius'),
        makeCandidate('live', 'Night Drive (Live)', 'audius', {
          codec: 'FLAC',
          isLossless: true,
          verifiedBySignature: true,
          sampleRateHz: 192000,
        }),
      ]
    );
    const coordinator = new ProviderSearchCoordinator([provider]);

    const result = await coordinator.search('Night Drive');

    expect(result.results.map((item) => item.id)).toEqual(['studio', 'live']);
  });

  it('returns partial results when a provider ignores its timeout signal', async () => {
    const hangingProvider = makeProvider(
      'audius',
      () => new Promise<AudioSourceCandidate[]>(() => {})
    );
    const coordinator = new ProviderSearchCoordinator([hangingProvider], {
      providerTimeoutMs: 10,
      globalDeadlineMs: 100,
    });

    const result = await coordinator.search('Night Drive');

    expect(result.results).toEqual([]);
    expect(result.providerNotes).toContain('audius: timed out.');
  });
});
