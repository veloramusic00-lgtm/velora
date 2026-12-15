import { createMusicError } from '../../errors/musicErrors';
import { RateLimitedScheduler } from '../../metadata/providers/RateLimitedScheduler';
import type { NormalizedRecordingMetadata } from '../../metadata/types/metadata.types';
import { normalizeUnicodeText } from '../../metadata/utils/metadataNormalizer';
import { getOptionalSupabaseClient } from '../../../lib/supabase';

export interface AcoustIdLookupInput {
  fingerprint: string;
  durationSec: number;
  userConsentGranted: boolean;
  clientKey?: string;
  signal?: AbortSignal;
}

export interface AcoustIdMatchResult {
  acoustId: string;
  score: number;
  recordings: Array<{
    mbid: string;
    title: string;
    artistName: string;
    durationSec: number | null;
  }>;
}

export interface AcoustIdAdapterStatus {
  available: boolean;
  requiresClientKey: boolean;
  requiresChromaprintBinary: boolean;
  reason: string;
}

export class AcoustIDProvider {
  private readonly endpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly scheduler: RateLimitedScheduler;

  constructor(options: { endpoint?: string; fetchFn?: typeof fetch; minIntervalMs?: number } = {}) {
    this.endpoint = options.endpoint ?? 'https://api.acoustid.org/v2/lookup';
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
    // Respect AcoustID limit: max 3 requests per second
    this.scheduler = new RateLimitedScheduler({
      providerName: 'AcoustID',
      minIntervalMs: options.minIntervalMs ?? 360,
      backoffBaseMs: 700,
    });
  }

  public getCapabilityStatus(configuredClientKey?: string): AcoustIdAdapterStatus {
    const key = configuredClientKey ?? import.meta.env.VITE_ACOUSTID_CLIENT_KEY;
    if (!key) {
      return {
        available: false,
        requiresClientKey: true,
        requiresChromaprintBinary: true,
        reason:
          'AcoustID lookup requires VITE_ACOUSTID_CLIENT_KEY (or server Edge Function secret ACOUSTID_CLIENT_KEY) plus a Chromaprint fingerprint.',
      };
    }

    return {
      available: true,
      requiresClientKey: false,
      requiresChromaprintBinary: true,
      reason:
        'AcoustID API client key configured. Local browser fingerprinting requires user consent and an explicit Chromaprint fingerprint (fpcalc.wasm not bundled by default).',
    };
  }

  public async lookupByFingerprint(
    input: AcoustIdLookupInput
  ): Promise<AcoustIdMatchResult[]> {
    if (!input.userConsentGranted) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Audio fingerprint identification requires explicit user consent before contacting AcoustID.',
        { provider: 'acoustid' }
      );
    }

    const clientKey = input.clientKey ?? import.meta.env.VITE_ACOUSTID_CLIENT_KEY;
    const customFetch = this.fetchFn !== fetch.bind(globalThis);
    if (!clientKey && !customFetch) {
      const supabase = getOptionalSupabaseClient();
      if (supabase) {
        try {
          const { data, error } = await supabase.functions.invoke<{
            status?: string;
            results?: Array<{
              id?: string;
              score?: number;
              recordings?: Array<{ id?: string; title?: string; duration?: number; artists?: Array<{ name?: string }> }>;
            }>;
          }>('metadata-proxy', {
            body: {
              provider: 'acoustid',
              params: { fingerprint: input.fingerprint.trim(), duration: String(Math.round(input.durationSec)) },
            },
            signal: input.signal,
          });
          if (!error && data) {
            return (data.results ?? []).map((item) => ({
              acoustId: item.id ?? '',
              score: typeof item.score === 'number' ? item.score : 0,
              recordings: (item.recordings ?? []).map((rec) => ({
                mbid: rec.id ?? '',
                title: normalizeUnicodeText(rec.title ?? 'Unknown Recording'),
                artistName: (rec.artists ?? []).map((artist) => normalizeUnicodeText(artist.name ?? '')).join(', ') || 'Unknown Artist',
                durationSec: typeof rec.duration === 'number' ? Math.round(rec.duration) : null,
              })),
            }));
          }
        } catch (error) {
          if (input.signal?.aborted) throw error;
        }
      }
    }
    if (!clientKey) {
      throw createMusicError(
        'METADATA_PROVIDER_UNAVAILABLE',
        'AcoustID lookup unavailable: ACOUSTID_CLIENT_KEY / VITE_ACOUSTID_CLIENT_KEY is not configured.',
        { provider: 'acoustid' }
      );
    }

    const fp = input.fingerprint.trim();
    const duration = Math.round(input.durationSec);
    if (!fp || duration <= 0) {
      throw createMusicError(
        'METADATA_NOT_FOUND',
        'Valid Chromaprint fingerprint and positive duration are required for AcoustID lookup.',
        { provider: 'acoustid' }
      );
    }

    return this.scheduler.schedule(async (attemptSignal) => {
      const params = new URLSearchParams({
        client: clientKey,
        meta: 'recordings+releasegroups+compress',
        duration: String(duration),
        fingerprint: fp,
        format: 'json',
      });

      const response = await this.fetchFn(`${this.endpoint}?${params.toString()}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: attemptSignal,
      });

      if (response.status === 429) {
        throw Object.assign(
          createMusicError('METADATA_RATE_LIMITED', 'AcoustID rate limit exceeded.', {
            provider: 'acoustid',
            retryable: true,
            statusCode: 429,
          }),
          { statusCode: 429 }
        );
      }

      if (!response.ok) {
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          `AcoustID returned HTTP ${response.status}.`,
          { provider: 'acoustid', statusCode: response.status }
        );
      }

      const payload = (await response.json()) as {
        status?: string;
        error?: { code?: number; message?: string };
        results?: Array<{
          id?: string;
          score?: number;
          recordings?: Array<{
            id?: string;
            title?: string;
            duration?: number;
            artists?: Array<{ name?: string }>;
          }>;
        }>;
      };

      if (payload.status !== 'ok') {
        if (payload.error?.code === 14) {
          throw Object.assign(
            createMusicError('METADATA_RATE_LIMITED', 'AcoustID rate limit (code 14).', {
              provider: 'acoustid',
              retryable: true,
              statusCode: 429,
            }),
            { statusCode: 429 }
          );
        }
        throw createMusicError(
          'METADATA_PROVIDER_UNAVAILABLE',
          payload.error?.message || 'AcoustID lookup error.',
          { provider: 'acoustid' }
        );
      }

      return (payload.results ?? []).map((item) => ({
        acoustId: item.id ?? '',
        score: typeof item.score === 'number' ? item.score : 0,
        recordings: (item.recordings ?? []).map((rec) => ({
          mbid: rec.id ?? '',
          title: normalizeUnicodeText(rec.title ?? 'Unknown Recording'),
          artistName: (rec.artists ?? []).map((a) => normalizeUnicodeText(a.name ?? '')).join(', ') || 'Unknown Artist',
          durationSec: typeof rec.duration === 'number' ? Math.round(rec.duration) : null,
        })),
      }));
    }, input.signal);
  }
}

export function mapAcoustIdMatchToNormalized(
  match: AcoustIdMatchResult
): NormalizedRecordingMetadata | null {
  const top = match.recordings[0];
  if (!top) return null;
  const nowIso = new Date().toISOString();
  return {
    mbid: top.mbid || undefined,
    title: top.title,
    normalizedTitle: top.title,
    artistName: top.artistName,
    primaryArtist: top.artistName.split(',')[0].trim() || 'Unknown Artist',
    featuredArtists: [],
    artistCredits: [{ name: top.artistName, role: 'primary' }],
    durationSec: top.durationSec,
    isrcs: [],
    genres: [],
    releases: [],
    provider: 'acoustid',
    retrievedAtIso: nowIso,
    provenance: {
      title: {
        field: 'title',
        provider: 'acoustid',
        retrievedAtIso: nowIso,
        originalValue: top.title,
        normalizedValue: top.title,
        verificationStatus: match.score >= 0.85 ? 'high_confidence' : 'probable',
        confidence: match.score,
      },
    },
  };
}

export const acoustIdProvider = new AcoustIDProvider();
