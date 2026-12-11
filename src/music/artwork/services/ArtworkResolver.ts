import { ArtworkCache, artworkCache } from '../cache/ArtworkCache';
import {
  coverArtArchiveProvider,
  type CoverArtArchiveProvider,
} from '../providers/CoverArtArchiveProvider';
import type { ResolvedArtworkRecord } from '../types/artwork.types';

const DEFAULT_FALLBACK_ARTWORK = '/artwork/vocal-crimson-blue.jpg';

export interface ArtworkLookupParams {
  releaseMbid?: string | null;
  releaseGroupMbid?: string | null;
  recordingMbid?: string | null;
  fallbackUrl?: string | null;
  signal?: AbortSignal;
}

export class ArtworkResolver {
  private readonly caa: CoverArtArchiveProvider;
  private readonly cache: ArtworkCache;

  constructor(
    provider: CoverArtArchiveProvider = coverArtArchiveProvider,
    cache: ArtworkCache = artworkCache
  ) {
    this.caa = provider;
    this.cache = cache;
  }

  public buildFallbackRecord(params: ArtworkLookupParams): ResolvedArtworkRecord {
    const safeFallback = params.fallbackUrl || DEFAULT_FALLBACK_ARTWORK;
    const now = new Date().toISOString();
    return {
      cacheKey: `fallback:${params.releaseMbid ?? params.releaseGroupMbid ?? params.recordingMbid ?? safeFallback}`,
      releaseMbid: params.releaseMbid ?? null,
      releaseGroupMbid: params.releaseGroupMbid ?? null,
      recordingMbid: params.recordingMbid ?? null,
      primaryUrl: safeFallback,
      thumbUrl: safeFallback,
      hiResUrl: safeFallback,
      frontCover: null,
      backCover: null,
      booklets: [],
      sourceProvider: 'catalog-fallback',
      attribution: 'VELORA Local Curated Artwork',
      retrievedAtIso: now,
      expiresAtIso: new Date(Date.now() + 1000 * 60 * 60).toISOString(),
      isFallback: true,
    };
  }

  public async resolveReleaseArtwork(
    params: ArtworkLookupParams
  ): Promise<ResolvedArtworkRecord> {
    const key = params.releaseMbid
      ? `rel:${params.releaseMbid}`
      : params.releaseGroupMbid
        ? `rg:${params.releaseGroupMbid}`
        : null;

    if (!key) {
      return this.buildFallbackRecord(params);
    }

    return this.cache.getOrFetch(key, async () => {
      try {
        if (params.releaseMbid) {
          const releaseMatch = await this.caa.fetchByReleaseMbid(
            params.releaseMbid,
            params.recordingMbid,
            params.signal
          );
          if (releaseMatch) return releaseMatch;
        }

        if (params.releaseGroupMbid) {
          const rgMatch = await this.caa.fetchByReleaseGroupMbid(
            params.releaseGroupMbid,
            params.recordingMbid,
            params.signal
          );
          if (rgMatch) return rgMatch;
        }
      } catch {
        // Fallback gracefully without throwing or corrupting UI rendering
      }

      return this.buildFallbackRecord(params);
    });
  }
}

export const artworkResolver = new ArtworkResolver();
