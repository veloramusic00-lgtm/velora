import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import {
  computeStringSimilarity,
  extractEditionTag,
  normalizeSearchKey,
} from '../../metadata/utils/metadataNormalizer';
import { validateIsrc } from '../../metadata/utils/metadataValidator';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

export interface ProviderSearchResults {
  results: AudioSourceCandidate[];
  providerNotes: string[];
  providerLatencyMs: Record<string, number>;
}

interface SearchRun {
  controller: AbortController;
  promise: Promise<ProviderSearchResults>;
  listeners: Set<(results: AudioSourceCandidate[]) => void>;
  results: AudioSourceCandidate[];
  consumers: number;
}

interface SearchCacheEntry {
  expiresAt: number;
  value: ProviderSearchResults;
}

interface ProviderHealth {
  failures: number;
  unavailableUntil: number;
  latencyMs: number | null;
}

interface CandidateRank {
  exactIdentity: number;
  relevance: number;
  availability: number;
  verifiedQuality: number;
  resolutionSpeed: number;
}

function compareRank(a: CandidateRank, b: CandidateRank): number {
  return (
    b.exactIdentity - a.exactIdentity ||
    b.relevance - a.relevance ||
    b.availability - a.availability ||
    b.verifiedQuality - a.verifiedQuality ||
    b.resolutionSpeed - a.resolutionSpeed
  );
}

const PRIVATE_PROVIDER_IDS = new Set(['qobuz', 'soundcloud', 'bandcamp']);

function recordingVariant(candidate: AudioSourceCandidate): string {
  const title = normalizeSearchKey(candidate.title);
  const variant = title.match(
    /\b(?:live|remix(?:ed)?|acoustic|radio edit|instrumental|demo|karaoke|remaster(?:ed)?|unplugged|alternate mix|extended mix)\b/g
  );
  return [extractEditionTag(candidate.title) ?? '', ...(variant ?? [])].join('|');
}

function sameRecording(a: AudioSourceCandidate, b: AudioSourceCandidate): boolean {
  const aVariant = recordingVariant(a);
  const bVariant = recordingVariant(b);
  if (aVariant !== bVariant) return false;

  const aIsrc = validateIsrc(a.isrc);
  const bIsrc = validateIsrc(b.isrc);
  if (aIsrc.valid && bIsrc.valid && aIsrc.normalized === bIsrc.normalized) {
    return true;
  }
  if (a.mbRecordingId && a.mbRecordingId === b.mbRecordingId) return true;

  const titleSimilarity = computeStringSimilarity(a.title, b.title);
  const artistSimilarity = computeStringSimilarity(a.artistName, b.artistName);
  const durationsMatch =
    a.durationSec == null ||
    b.durationSec == null ||
    Math.abs(a.durationSec - b.durationSec) <= 4;
  return titleSimilarity >= 0.96 && artistSimilarity >= 0.94 && durationsMatch;
}

function rankCandidate(
  query: string,
  candidate: AudioSourceCandidate,
  latencyMs: number | null
): CandidateRank {
  const normalizedQuery = normalizeSearchKey(query);
  const title = normalizeSearchKey(candidate.title);
  const titleAndArtist = normalizeSearchKey(`${candidate.title} ${candidate.artistName}`);
  const queryIsrc = validateIsrc(query);
  const candidateIsrc = validateIsrc(candidate.isrc);
  return {
    exactIdentity:
      queryIsrc.valid &&
      candidateIsrc.valid &&
      queryIsrc.normalized === candidateIsrc.normalized
        ? 1
        : 0,
    relevance: Math.max(
      computeStringSimilarity(normalizedQuery, title),
      computeStringSimilarity(normalizedQuery, titleAndArtist)
    ),
    availability: candidate.available && candidate.streamUrl ? 1 : 0,
    verifiedQuality:
      candidate.quality?.verifiedBySignature && candidate.quality.isLossless
        ? 1 + Math.min(0.1, (candidate.quality.sampleRateHz ?? 0) / 192000)
        : 0,
    resolutionSpeed: latencyMs == null ? 0 : Math.max(0, 1 - latencyMs / 10000),
  };
}

function mergeAndRank(
  query: string,
  candidates: AudioSourceCandidate[],
  latencies: Map<string, number | null>
): AudioSourceCandidate[] {
  const ranked: Array<{ candidate: AudioSourceCandidate; rank: CandidateRank }> = [];
  for (const candidate of candidates) {
    if (!candidate.available || !candidate.streamUrl || !isSafeAudioUrl(candidate.streamUrl)) continue;
    const latency = latencies.get(candidate.providerId) ?? null;
    const rank = rankCandidate(query, candidate, latency);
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
    providerTimeoutMs?: number;
    globalDeadlineMs?: number;
    cacheTtlMs?: number;
  };

  constructor(
    providers: AudioProvider[],
    options: {
      maxConcurrency?: number;
      providerTimeoutMs?: number;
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
    onResults?: (results: AudioSourceCandidate[]) => void
  ): Promise<ProviderSearchResults> {
    const clean = query.trim();
    if (!clean) {
      return Promise.resolve({ results: [], providerNotes: [], providerLatencyMs: {} });
    }
    if (signal?.aborted) {
      return Promise.reject(new DOMException('Search cancelled', 'AbortError'));
    }

    const key = `${normalizeSearchKey(clean)}:${limit}`;
    const configuredProviders = this.providers.filter((provider) => {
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
      onResults?.([...cached.value.results]);
      return Promise.resolve({
        ...cached.value,
        results: [...cached.value.results],
        providerNotes: [...cached.value.providerNotes],
        providerLatencyMs: { ...cached.value.providerLatencyMs },
      });
    }
    if (cached) this.cache.delete(key);

    let run = this.inFlight.get(key);
    if (!run) {
      run = {
        controller: new AbortController(),
        promise: Promise.resolve({ results: [], providerNotes: [], providerLatencyMs: {} }),
        listeners: new Set(),
        results: [],
        consumers: 0,
      };
      this.inFlight.set(key, run);
      const activeRun = run;
      activeRun.promise = this.execute(clean, limit, configuredProviders, activeRun)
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
    run: SearchRun
  ): Promise<ProviderSearchResults> {
    const providerNotes: string[] = [];
    const latencies = new Map<string, number>();
    const allCandidates: AudioSourceCandidate[] = [];
    const providerTimeoutMs = this.options.providerTimeoutMs ?? 5_000;
    const maxConcurrency = Math.max(1, this.options.maxConcurrency ?? 3);
    const availableProviders: AudioProvider[] = [];

    for (const provider of providers) {
      const health = this.health.get(provider.id);
      if (health && health.unavailableUntil > Date.now()) {
        providerNotes.push(`${provider.displayName}: temporarily paused after repeated failures.`);
        continue;
      }
      availableProviders.push(provider);
    }

    for (const provider of this.providers) {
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
      run.results = mergeAndRank(query, allCandidates, latencies);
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
          };
          const startedAt = Date.now();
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
            latencies.set(provider.id, latency);
            health.latencyMs = latency;
            health.failures = 0;
            health.unavailableUntil = 0;
            allCandidates.push(...candidates);
            publish();
          } catch {
            if (!run.controller.signal.aborted || timedOut) {
              health.failures += 1;
              if (health.failures >= 3) {
                health.unavailableUntil = Date.now() + 30_000;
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
    return {
      results: [...run.results],
      providerNotes,
      providerLatencyMs: Object.fromEntries(latencies),
    };
  }
}
