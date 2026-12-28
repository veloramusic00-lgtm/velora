import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import {
  computeStringSimilarity,
  extractEditionTag,
  normalizeSearchKey,
} from '../../metadata/utils/metadataNormalizer';
import { validateIsrc } from '../../metadata/utils/metadataValidator';
import { recordSearchMetric } from '../../search/SearchTelemetry';
import type { AcquisitionQualityMode } from '../../quality/Quality.types';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

export interface ProviderSearchResults {
  results: AudioSourceCandidate[];
  providerNotes: string[];
  providerLatencyMs: Record<string, number>;
  metrics: {
    cacheHit: boolean;
    totalLatencyMs: number;
    firstResultLatencyMs: number | null;
    providerStartLatencyMs: Record<string, number>;
    mergeLatencyMs: number;
  };
}

interface SearchRun {
  controller: AbortController;
  promise: Promise<ProviderSearchResults>;
  listeners: Set<(results: AudioSourceCandidate[]) => void>;
  results: AudioSourceCandidate[];
  consumers: number;
  startedAtMs: number;
  firstResultLatencyMs: number | null;
  mergeLatencyMs: number;
}

interface SearchCacheEntry {
  expiresAt: number;
  value: ProviderSearchResults;
}

interface ProviderHealth {
  failures: number;
  unavailableUntil: number;
  latencyMs: number | null;
  latencySamples: number[];
  reliabilityScore: number;
  timeoutCount: number;
  rateLimitCount: number;
  errorCount: number;
  successCount: number;
}

interface CandidateRank {
  exactIdentity: number;
  exactMatch: number;
  titleRelevance: number;
  artistRelevance: number;
  albumRelevance: number;
  availability: number;
  metadataCompleteness: number;
  providerReliability: number;
  resolutionSpeed: number;
}

function compareRank(a: CandidateRank, b: CandidateRank): number {
  return (
    b.exactIdentity - a.exactIdentity ||
    b.exactMatch - a.exactMatch ||
    b.titleRelevance - a.titleRelevance ||
    b.artistRelevance - a.artistRelevance ||
    b.albumRelevance - a.albumRelevance ||
    b.availability - a.availability ||
    b.metadataCompleteness - a.metadataCompleteness ||
    b.providerReliability - a.providerReliability ||
    b.resolutionSpeed - a.resolutionSpeed
  );
}

const PRIVATE_PROVIDER_IDS = new Set(['qobuz', 'soundcloud', 'bandcamp']);

function recordingVariant(candidate: AudioSourceCandidate): string {
  const title = normalizeSearchKey(candidate.title);
  const variant = title.match(
    /\b(?:live|remix(?:ed)?|acoustic|radio edit|instrumental|demo|karaoke|remaster(?:ed)?(?: \d{4})?|unplugged|alternate mix|extended mix|clean|explicit|sped up|slowed|reverb|mono|stereo)\b/g
  );
  return [extractEditionTag(candidate.title) ?? '', ...(variant ?? [])].join('|');
}

function recordingIdentityConfidence(
  a: AudioSourceCandidate,
  b: AudioSourceCandidate
): number {
  const aVariant = recordingVariant(a);
  const bVariant = recordingVariant(b);
  if (aVariant !== bVariant) return 0;

  const aIsrc = validateIsrc(a.isrc);
  const bIsrc = validateIsrc(b.isrc);
  if (aIsrc.valid && bIsrc.valid && aIsrc.normalized === bIsrc.normalized) {
    return 1;
  }
  if (a.mbRecordingId && a.mbRecordingId === b.mbRecordingId) return 1;

  const titleSimilarity = computeStringSimilarity(a.title, b.title);
  const artistSimilarity = computeStringSimilarity(a.artistName, b.artistName);
  if (titleSimilarity < 0.96 || artistSimilarity < 0.94) return 0;
  const metadataConfidence = (titleSimilarity + artistSimilarity) / 2;
  if (a.durationSec == null || b.durationSec == null) {
    return 0.9 + metadataConfidence * 0.1;
  }
  const durationDifference = Math.abs(a.durationSec - b.durationSec);
  if (durationDifference > 4) return 0;
  const durationConfidence = 1 - durationDifference / 4;
  return 0.89 + metadataConfidence * 0.1 + durationConfidence * 0.01;
}

function sameRecording(a: AudioSourceCandidate, b: AudioSourceCandidate): boolean {
  return recordingIdentityConfidence(a, b) >= 0.95;
}

function rankCandidate(
  query: string,
  candidate: AudioSourceCandidate,
  latencyMs: number | null,
  providerReliability: number
): CandidateRank {
  const normalizedQuery = normalizeSearchKey(query);
  const title = normalizeSearchKey(candidate.title);
  const artist = normalizeSearchKey(candidate.artistName);
  const album = normalizeSearchKey(candidate.albumTitle ?? '');
  const titleAndArtist = normalizeSearchKey(`${candidate.title} ${candidate.artistName}`);
  const artistAndTitle = normalizeSearchKey(`${candidate.artistName} ${candidate.title}`);
  const queryIsrc = validateIsrc(query);
  const candidateIsrc = validateIsrc(candidate.isrc);
  return {
    exactIdentity:
      queryIsrc.valid &&
      candidateIsrc.valid &&
      queryIsrc.normalized === candidateIsrc.normalized
        ? 1
        : 0,
    exactMatch: Number(
      normalizedQuery === title ||
        normalizedQuery === titleAndArtist ||
        normalizedQuery === artistAndTitle
    ),
    titleRelevance: computeStringSimilarity(normalizedQuery, title),
    artistRelevance: computeStringSimilarity(normalizedQuery, artist),
    albumRelevance: computeStringSimilarity(normalizedQuery, album),
    // Audio quality is a playback choice, not a search relevance signal.
    availability: candidate.available && candidate.streamUrl ? 1 : 0,
    metadataCompleteness: Number(Boolean(candidate.artistName)) + Number(Boolean(candidate.albumTitle)),
    providerReliability,
    resolutionSpeed: latencyMs == null ? 0 : Math.max(0, 1 - latencyMs / 10000),
  };
}

function mergeAndRank(
  query: string,
  candidates: AudioSourceCandidate[],
  latencies: Map<string, number | null>,
  health: Map<string, ProviderHealth>,
  qualityMode: AcquisitionQualityMode
): AudioSourceCandidate[] {
  const ranked: Array<{ candidate: AudioSourceCandidate; rank: CandidateRank }> = [];
  for (const candidate of candidates) {
    if (!candidate.available || !candidate.streamUrl || !isSafeAudioUrl(candidate.streamUrl)) continue;
    const verifiedLossless =
      candidate.quality?.verifiedBySignature === true && candidate.quality.isLossless === true;
    const verifiedHiRes =
      verifiedLossless &&
      ((candidate.quality?.sampleRateHz ?? 0) >= 88200 ||
        ((candidate.quality?.bitDepth ?? 0) >= 24 && (candidate.quality?.sampleRateHz ?? 0) >= 48000));
    if (qualityMode === 'lossless-priority' && !verifiedLossless) continue;
    if (qualityMode === 'hi-res-priority' && !verifiedHiRes) continue;

    const latency = latencies.get(candidate.providerId) ?? null;
    const providerReliability = health.get(candidate.providerId)?.reliabilityScore ?? 0.75;
    const rank = rankCandidate(query, candidate, latency, providerReliability);
    const duplicateIndex = ranked.findIndex(({ candidate: existing }) =>
      sameRecording(existing, candidate)
    );
    if (duplicateIndex < 0) {
      ranked.push({ candidate, rank });
    } else if (compareRank(rank, ranked[duplicateIndex].rank) < 0) {
      ranked[duplicateIndex] = { candidate, rank };
    }
  }
  return ranked
    .sort(
      (a, b) =>
        compareRank(a.rank, b.rank) ||
        a.candidate.title.localeCompare(b.candidate.title) ||
        a.candidate.providerId.localeCompare(b.candidate.providerId)
    )
    .map(({ candidate }) => candidate);
}

export class ProviderSearchCoordinator {
  private readonly cache = new Map<string, SearchCacheEntry>();
  private readonly inFlight = new Map<string, SearchRun>();
  private readonly health = new Map<string, ProviderHealth>();
  private readonly providers: AudioProvider[];
  private readonly options: {
    maxConcurrency?: number;
    providerTimeoutMs?: number | Partial<Record<AudioProvider['id'], number>>;
    globalDeadlineMs?: number;
    cacheTtlMs?: number;
  };

  constructor(
    providers: AudioProvider[],
    options: {
      maxConcurrency?: number;
      providerTimeoutMs?: number | Partial<Record<AudioProvider['id'], number>>;
      globalDeadlineMs?: number;
      cacheTtlMs?: number;
    } = {}
  ) {
    this.providers = providers;
    this.options = options;
  }

  public search(
    query: string,
    limit = 6,
    signal?: AbortSignal,
    onResults?: (results: AudioSourceCandidate[]) => void,
    qualityMode: AcquisitionQualityMode = 'best-available',
    providerIds?: string[],
    providerEligibility?: (provider: AudioProvider) => boolean
  ): Promise<ProviderSearchResults> {
    const dispatchStartedAt = performance.now();
    const clean = query.trim();
    if (!clean) {
      return Promise.resolve({
        results: [],
        providerNotes: [],
        providerLatencyMs: {},
        metrics: {
          cacheHit: false,
          totalLatencyMs: 0,
          firstResultLatencyMs: null,
          providerStartLatencyMs: {},
          mergeLatencyMs: 0,
        },
      });
    }
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Search cancelled', 'AbortError'));
    }

    const requestStartedAtMs = Date.now();
    recordSearchMetric('query_dispatch_ms', performance.now() - dispatchStartedAt);
    const selectedProviders = this.providers.filter(
      (provider) =>
        (!providerIds || providerIds.includes(provider.id)) &&
        (!providerEligibility || providerEligibility(provider))
    );
    const providerScope = providerIds ? [...providerIds].sort().join(',') : 'all';
    const key = `${normalizeSearchKey(clean)}:${limit}:${qualityMode}:${providerScope}`;
    const configuredProviders = selectedProviders.filter((provider) => {
      try {
        return provider.isConfigured();
      } catch {
        return false;
      }
    });
    const canCache = configuredProviders.every(
      (provider) => !PRIVATE_PROVIDER_IDS.has(provider.id)
    );
    const cached = canCache ? this.cache.get(key) : undefined;
    if (cached && cached.expiresAt > Date.now()) {
      this.cache.delete(key);
      this.cache.set(key, cached);
      onResults?.([...cached.value.results]);
      return Promise.resolve({
        ...cached.value,
        results: [...cached.value.results],
        providerNotes: [...cached.value.providerNotes],
        providerLatencyMs: { ...cached.value.providerLatencyMs },
        metrics: {
          cacheHit: true,
          totalLatencyMs: Date.now() - requestStartedAtMs,
          firstResultLatencyMs: cached.value.results.length > 0 ? 0 : null,
          providerStartLatencyMs: { ...cached.value.metrics.providerStartLatencyMs },
          mergeLatencyMs: cached.value.metrics.mergeLatencyMs,
        },
      });
    }
    if (cached) {
      this.cache.delete(key);
      if (Date.now() - cached.expiresAt <= (this.options.cacheTtlMs ?? 20_000) * 5) {
        onResults?.([...cached.value.results]);
      }
    }

    let run = this.inFlight.get(key);
    if (!run) {
      run = {
        controller: new AbortController(),
        promise: Promise.resolve({
          results: [],
          providerNotes: [],
          providerLatencyMs: {},
          metrics: {
            cacheHit: false,
            totalLatencyMs: 0,
            firstResultLatencyMs: null,
            providerStartLatencyMs: {},
            mergeLatencyMs: 0,
          },
        }),
        listeners: new Set(),
        results: [],
        consumers: 0,
        startedAtMs: requestStartedAtMs,
        firstResultLatencyMs: null,
        mergeLatencyMs: 0,
      };
      this.inFlight.set(key, run);
      const activeRun = run;
      activeRun.promise = this.execute(clean, limit, configuredProviders, selectedProviders, activeRun, qualityMode)
        .then((value) => {
          const providerFailed = value.providerNotes.some((note) =>
            /temporarily paused|timed out|search unavailable|global search deadline/i.test(note)
          );
          if (canCache && !providerFailed && !activeRun.controller.signal.aborted) {
            this.cache.set(key, {
              expiresAt: Date.now() + (this.options.cacheTtlMs ?? 20_000),
              value,
            });
            while (this.cache.size > 100) {
              const oldestKey = this.cache.keys().next().value;
              if (!oldestKey) break;
              this.cache.delete(oldestKey);
            }
          }
          return value;
        })
        .finally(() => {
          if (this.inFlight.get(key) === activeRun) this.inFlight.delete(key);
          activeRun.listeners.clear();
        });
    }

    return this.attach(run, signal, onResults);
  }

  public getProviderHealthSnapshot(): Array<{
    providerId: string;
    averageLatencyMs: number | null;
    p95LatencyMs: number | null;
    successRate: number;
    timeoutCount: number;
    rateLimitCount: number;
    errorCount: number;
    circuitOpen: boolean;
  }> {
    return [...this.health.entries()].map(([providerId, health]) => {
      const sorted = [...health.latencySamples].sort((a, b) => a - b);
      return {
        providerId,
        averageLatencyMs:
          sorted.length > 0
            ? Math.round(sorted.reduce((sum, latency) => sum + latency, 0) / sorted.length)
            : null,
        p95LatencyMs:
          sorted.length > 0
            ? sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]
            : null,
        successRate:
          health.errorCount + health.successCount > 0
            ? health.successCount / (health.errorCount + health.successCount)
            : 1,
        timeoutCount: health.timeoutCount,
        rateLimitCount: health.rateLimitCount,
        errorCount: health.errorCount,
        circuitOpen: health.unavailableUntil > Date.now(),
      };
    });
  }

  public invalidateCache(query?: string): void {
    if (query === undefined) {
      this.cache.clear();
      return;
    }
    const normalizedQuery = normalizeSearchKey(query.trim());
    for (const key of this.cache.keys()) {
      if (key.startsWith(`${normalizedQuery}:`)) this.cache.delete(key);
    }
  }

  private attach(
    run: SearchRun,
    signal?: AbortSignal,
    listener?: (results: AudioSourceCandidate[]) => void
  ): Promise<ProviderSearchResults> {
    run.consumers += 1;
    const publish = listener
      ? (results: AudioSourceCandidate[]) => listener([...results])
      : null;
    if (publish) {
      run.listeners.add(publish);
      if (run.results.length > 0) publish(run.results);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      const release = () => {
        if (settled) return;
        settled = true;
        if (publish) run.listeners.delete(publish);
        signal?.removeEventListener('abort', handleAbort);
        run.consumers -= 1;
        if (run.consumers === 0 && !run.controller.signal.aborted) {
          run.controller.abort();
        }
      };
      const handleAbort = () => {
        release();
        reject(new DOMException('Search cancelled', 'AbortError'));
      };

      signal?.addEventListener('abort', handleAbort, { once: true });
      run.promise.then(
        (value) => {
          if (settled) return;
          release();
          resolve({
            ...value,
            results: [...value.results],
            providerNotes: [...value.providerNotes],
            providerLatencyMs: { ...value.providerLatencyMs },
            metrics: { ...value.metrics },
          });
        },
        (error: unknown) => {
          if (settled) return;
          release();
          reject(error);
        }
      );
      if (signal?.aborted) handleAbort();
    });
  }

  private async execute(
    query: string,
    limit: number,
    providers: AudioProvider[],
    selectedProviders: AudioProvider[],
    run: SearchRun,
    qualityMode: AcquisitionQualityMode
  ): Promise<ProviderSearchResults> {
    const providerNotes: string[] = [];
    const latencies = new Map<string, number>();
    const providerStartLatencyMs: Record<string, number> = {};
    const allCandidates: AudioSourceCandidate[] = [];
    const defaultProviderTimeoutMs =
      typeof this.options.providerTimeoutMs === 'number'
        ? this.options.providerTimeoutMs
        : 5_000;
    const configuredConcurrency = Math.max(1, this.options.maxConcurrency ?? 6);
    const connection = (
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as Navigator & {
            connection?: { effectiveType?: string; saveData?: boolean };
          }).connection
    );
    const constrainedNetwork =
      connection?.saveData === true ||
      connection?.effectiveType === 'slow-2g' ||
      connection?.effectiveType === '2g';
    const availableProviders: AudioProvider[] = [];

    for (const provider of providers) {
      const health = this.health.get(provider.id);
      if (health && health.unavailableUntil > Date.now()) {
        providerNotes.push(`${provider.displayName}: temporarily paused after repeated failures.`);
        continue;
      }
      availableProviders.push(provider);
    }

    const maxConcurrency = constrainedNetwork
      ? Math.min(2, configuredConcurrency)
      : availableProviders.some((provider) => {
            const health = this.health.get(provider.id);
            return health && health.reliabilityScore < 0.5;
          })
        ? Math.min(3, configuredConcurrency)
        : configuredConcurrency;

    for (const provider of selectedProviders) {
      if (!providers.includes(provider)) {
        try {
          if (!provider.isConfigured()) {
            const notice = provider.getConfigurationNotice?.();
            if (notice) providerNotes.push(`${provider.displayName}: not configured.`);
          }
        } catch {
          providerNotes.push(`${provider.displayName}: configuration check failed.`);
        }
      }
    }

    const publish = () => {
      const mergeStartedAt = Date.now();
      run.results = mergeAndRank(query, allCandidates, latencies, this.health, qualityMode);
      run.mergeLatencyMs = Date.now() - mergeStartedAt;
      recordSearchMetric('result_merge_and_rank_ms', run.mergeLatencyMs);
      if (run.results.length > 0 && run.firstResultLatencyMs === null) {
        run.firstResultLatencyMs = Date.now() - run.startedAtMs;
        recordSearchMetric('first_external_result_ms', run.firstResultLatencyMs);
      }
      for (const listener of run.listeners) listener([...run.results]);
    };

    let nextProviderIndex = 0;
    let deadlineReached = false;
    const globalTimer = setTimeout(() => {
      deadlineReached = true;
      run.controller.abort();
    }, this.options.globalDeadlineMs ?? 9_000);
    const workers = Array.from(
      { length: Math.min(maxConcurrency, availableProviders.length) },
      async () => {
        while (!run.controller.signal.aborted) {
          const provider = availableProviders[nextProviderIndex++];
          if (!provider) return;
          const health = this.health.get(provider.id) ?? {
            failures: 0,
            unavailableUntil: 0,
            latencyMs: null,
            latencySamples: [],
            reliabilityScore: 0.75,
            timeoutCount: 0,
            rateLimitCount: 0,
            errorCount: 0,
            successCount: 0,
          };
          const startedAt = Date.now();
          providerStartLatencyMs[provider.id] = startedAt - run.startedAtMs;
          recordSearchMetric('provider_dispatch_delay_ms', startedAt - run.startedAtMs, provider.id);
          const providerTimeoutMs =
            typeof this.options.providerTimeoutMs === 'object'
              ? this.options.providerTimeoutMs[provider.id] ?? defaultProviderTimeoutMs
              : defaultProviderTimeoutMs;
          const providerController = new AbortController();
          const abortFromRun = () => providerController.abort();
          run.controller.signal.addEventListener('abort', abortFromRun, { once: true });
          let timedOut = false;
          let abortHandler: (() => void) | null = null;
          const abortPromise = new Promise<never>((_resolve, reject) => {
            abortHandler = () =>
              reject(new DOMException('Provider request cancelled', 'AbortError'));
            providerController.signal.addEventListener('abort', abortHandler, { once: true });
          });
          let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
          const timeoutPromise = new Promise<never>((_resolve, reject) => {
            timeoutHandle = setTimeout(() => {
              timedOut = true;
              providerController.abort();
              reject(new Error('Provider request timed out'));
            }, providerTimeoutMs);
          });

          try {
            const candidates = await Promise.race([
              provider.search(query, limit, providerController.signal),
              timeoutPromise,
              abortPromise,
            ]);
            const latency = Date.now() - startedAt;
            recordSearchMetric('provider_response_ms', latency, provider.id);
            latencies.set(provider.id, latency);
            health.latencyMs = latency;
            health.latencySamples.push(latency);
            if (health.latencySamples.length > 20) health.latencySamples.shift();
            health.successCount += 1;
            health.failures = 0;
            health.unavailableUntil = 0;
            health.reliabilityScore = Math.min(1, health.reliabilityScore * 0.8 + 0.2);
            allCandidates.push(...candidates);
            publish();
          } catch (error) {
            if (!run.controller.signal.aborted || timedOut) {
              recordSearchMetric(
                timedOut ? 'provider_timeout_ms' : 'provider_failure_ms',
                Date.now() - startedAt,
                provider.id
              );
              health.failures += 1;
              health.errorCount += 1;
              if (timedOut) health.timeoutCount += 1;
              if (
                typeof error === 'object' &&
                error !== null &&
                'statusCode' in error &&
                error.statusCode === 429
              ) {
                health.rateLimitCount += 1;
              }
              health.reliabilityScore *= 0.75;
              if (health.failures >= 3) {
                const backoffMs = Math.min(
                  5 * 60_000,
                  30_000 * 2 ** Math.min(health.errorCount - 3, 4)
                );
                health.unavailableUntil = Date.now() + backoffMs;
                health.failures = 0;
              }
              providerNotes.push(
                `${provider.displayName}: ${timedOut ? 'timed out' : 'search unavailable'}.`
              );
            }
          } finally {
            if (timeoutHandle) clearTimeout(timeoutHandle);
            if (abortHandler) {
              providerController.signal.removeEventListener('abort', abortHandler);
            }
            run.controller.signal.removeEventListener('abort', abortFromRun);
            this.health.set(provider.id, health);
          }
        }
      }
    );

    try {
      await Promise.all(workers);
    } finally {
      clearTimeout(globalTimer);
    }

    if (deadlineReached) providerNotes.push('Provider search stopped at the global search deadline.');
    publish();
    if (run.results.length === 0 && qualityMode === 'lossless-priority') {
      providerNotes.push('No playable source with verified lossless file-signature evidence was found.');
    } else if (run.results.length === 0 && qualityMode === 'hi-res-priority') {
      providerNotes.push('No playable source with verified hi-res lossless file-signature evidence was found.');
    }
    recordSearchMetric('external_search_total_ms', Date.now() - run.startedAtMs);
    return {
      results: [...run.results],
      providerNotes,
      providerLatencyMs: Object.fromEntries(latencies),
      metrics: {
        cacheHit: false,
        totalLatencyMs: Date.now() - run.startedAtMs,
        firstResultLatencyMs: run.firstResultLatencyMs,
        providerStartLatencyMs,
        mergeLatencyMs: run.mergeLatencyMs,
      },
    };
  }
}
