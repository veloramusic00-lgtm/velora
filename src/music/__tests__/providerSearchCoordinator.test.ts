import { describe, expect, it, vi } from 'vitest';
import type { AudioProvider, AudioSourceCandidate } from '../sources/types/source.types';
import { ProviderSearchCoordinator } from '../sources/services/ProviderSearchCoordinator';
import { getSearchTelemetrySnapshot } from '../search/SearchTelemetry';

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

  it('starts every eligible provider concurrently and reports provider timings and health', async () => {
    const ids: AudioProvider['id'][] = [
      'audius',
      'internet-archive',
      'jamendo',
      'bandcamp',
    ];
    const searches = ids.map((id) =>
      vi.fn(async () => [makeCandidate(`${id}-result`, 'Night Drive', id)])
    );
    const providers = ids.map((id, index) => makeProvider(id, searches[index]!));
    const coordinator = new ProviderSearchCoordinator(providers, {
      globalDeadlineMs: 1_000,
    });

    const result = await coordinator.search('Night Drive');

    expect(searches.every((search) => search.mock.calls.length === 1)).toBe(true);
    expect(Object.keys(result.metrics.providerStartLatencyMs)).toHaveLength(providers.length);
    expect(result.metrics.mergeLatencyMs).toBeGreaterThanOrEqual(0);
    expect(coordinator.getProviderHealthSnapshot()).toHaveLength(providers.length);
    expect(
      coordinator.getProviderHealthSnapshot().every((health) => health.successRate === 1)
    ).toBe(true);
    expect(
      getSearchTelemetrySnapshot().some((sample) => sample.name === 'provider_response_ms')
    ).toBe(true);
  });

  it('keeps exact relevance ahead of advertised audio quality', async () => {
    const provider = makeProvider('audius', async () => [
      makeCandidate('exact', 'Night Drive', 'audius'),
      makeCandidate('near-match-hires', 'Night Drive Remix', 'audius', {
        codec: 'FLAC',
        isLossless: true,
        verifiedBySignature: true,
        sampleRateHz: 192000,
        bitDepth: 24,
      }),
    ]);
    const coordinator = new ProviderSearchCoordinator([provider]);

    const result = await coordinator.search('Night Drive');

    expect(result.results[0]?.id).toBe('exact');
  });

  it('keeps clean and explicit recordings distinct', async () => {
    const provider = makeProvider('audius', async () => [
      makeCandidate('clean', 'Night Drive (Clean)', 'audius'),
      makeCandidate('explicit', 'Night Drive (Explicit)', 'internet-archive'),
    ]);
    const coordinator = new ProviderSearchCoordinator([provider]);

    const result = await coordinator.search('Night Drive');

    expect(result.results.map((candidate) => candidate.id)).toEqual(['clean', 'explicit']);
  });
});
