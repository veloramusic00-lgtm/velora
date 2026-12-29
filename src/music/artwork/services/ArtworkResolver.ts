import { ArtworkCache, artworkCache } from '../cache/ArtworkCache';
import {
  coverArtArchiveProvider,
  type CoverArtArchiveProvider,
} from '../providers/CoverArtArchiveProvider';
import type { ResolvedArtworkRecord } from '../types/artwork.types';
import { discogsArtworkProvider, type DiscogsArtworkProvider } from '../providers/DiscogsArtworkProvider';
import { TheAudioDBProvider } from '../../metadata/providers/TheAudioDBProvider';

const DEFAULT_FALLBACK_ARTWORK = '';

export interface ArtworkLookupParams {
  releaseMbid?: string | null;
  releaseGroupMbid?: string | null;
  recordingMbid?: string | null;
  fallbackUrl?: string | null;
  discogsId?: string | number | null;
  artistName?: string | null;
  albumTitle?: string | null;
  signal?: AbortSignal;
}

export class ArtworkResolver {
  private readonly caa: CoverArtArchiveProvider;
  private readonly discogs: DiscogsArtworkProvider;
  private readonly theAudioDb: TheAudioDBProvider;
  private readonly cache: ArtworkCache;

  constructor(
    provider: CoverArtArchiveProvider = coverArtArchiveProvider,
    cache: ArtworkCache = artworkCache,
    discogs: DiscogsArtworkProvider = discogsArtworkProvider,
    theAudioDb: TheAudioDBProvider = new TheAudioDBProvider()
  ) {
    this.caa = provider;
    this.cache = cache;
    this.discogs = discogs;
    this.theAudioDb = theAudioDb;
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
      attribution: safeFallback ? 'Verified release artwork' : 'No verified artwork available',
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
        : params.discogsId
          ? `discogs:${params.discogsId}`
          : null;

    if (!key) {
      if (params.artistName && params.albumTitle) {
        try {
          const album = (await this.theAudioDb.searchAlbums(params.artistName, params.albumTitle, 1, params.signal))[0];
          if (album?.artworkUrl) {
            const now = Date.now();
            return {
              cacheKey: `tadb:${album.theAudioDbAlbumId}`,
              recordingMbid: params.recordingMbid ?? null,
              primaryUrl: album.artworkUrl,
              thumbUrl: album.artworkUrl,
              hiResUrl: album.artworkUrl,
              frontCover: {
                id: `tadb-${album.theAudioDbAlbumId}`,
                role: 'front',
                originalUrl: album.artworkUrl,
                thumb250Url: album.artworkUrl,
                thumb500Url: album.artworkUrl,
                thumb1200Url: album.artworkUrl,
              },
              backCover: null,
              booklets: [],
              sourceProvider: 'theaudiodb',
              attribution: 'TheAudioDB artwork; review provider and image licences',
              retrievedAtIso: new Date(now).toISOString(),
              expiresAtIso: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
              isFallback: false,
            };
          }
        } catch {
          // Continue to the fallback artwork below.
        }
      }
      return this.buildFallbackRecord(params);
    }

    return this.cache.getOrFetch(key, async () => {
      try {
        if (params.discogsId) {
          const discogsMatch = await this.discogs.fetchByDiscogsId(
            String(params.discogsId),
            params.signal
          );
          if (discogsMatch) return discogsMatch;
        }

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
