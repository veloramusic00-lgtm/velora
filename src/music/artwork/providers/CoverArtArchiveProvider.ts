import { createMusicError } from '../../errors/musicErrors';
import { RateLimitedScheduler } from '../../metadata/providers/RateLimitedScheduler';
import { isSafeHttpImageOrApiUrl, isValidMbid } from '../../metadata/utils/metadataValidator';
import type { ArtworkImageVariant, ArtworkRole, ResolvedArtworkRecord } from '../types/artwork.types';

interface CaaImageRaw {
  id?: string | number;
  front?: boolean;
  back?: boolean;
  types?: string[];
  image?: string;
  comment?: string;
  thumbnails?: {
    '250'?: string;
    '500'?: string;
    '1200'?: string;
    small?: string;
    large?: string;
  };
}

interface CaaIndexRaw {
  release?: string;
  images?: CaaImageRaw[];
}

export interface CoverArtArchiveConfig {
  baseUrl?: string;
  fetchFn?: typeof fetch;
  minIntervalMs?: number;
  cacheTtlMs?: number;
}

function classifyRole(img: CaaImageRaw): ArtworkRole {
  if (img.front) return 'front';
  if (img.back) return 'back';
  const types = (img.types ?? []).map((t) => t.toLowerCase());
  if (types.includes('booklet')) return 'booklet';
  if (types.includes('front')) return 'front';
  if (types.includes('back')) return 'back';
  return 'other';
}

function mapVariant(img: CaaImageRaw): ArtworkImageVariant | null {
  const orig = isSafeHttpImageOrApiUrl(img.image) ? img.image : null;
  if (!orig) return null;

  const t250 = img.thumbnails?.['250'] ?? img.thumbnails?.small;
  const t500 = img.thumbnails?.['500'] ?? img.thumbnails?.large;
  const t1200 = img.thumbnails?.['1200'];

  return {
    id: String(img.id ?? Math.random().toString(36).slice(2, 9)),
    role: classifyRole(img),
    originalUrl: orig,
    thumb250Url: isSafeHttpImageOrApiUrl(t250) ? t250 : null,
    thumb500Url: isSafeHttpImageOrApiUrl(t500) ? t500 : null,
    thumb1200Url: isSafeHttpImageOrApiUrl(t1200) ? t1200 : null,
    comment: img.comment || undefined,
  };
}

export class CoverArtArchiveProvider {
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly scheduler: RateLimitedScheduler;
  private readonly cacheTtlMs: number;

  constructor(config: CoverArtArchiveConfig = {}) {
    this.baseUrl = (config.baseUrl ?? 'https://coverartarchive.org').replace(/\/$/, '');
    this.fetchFn = config.fetchFn ?? fetch.bind(globalThis);
    this.scheduler = new RateLimitedScheduler({
      providerName: 'CoverArtArchive',
      minIntervalMs: config.minIntervalMs ?? 350,
      backoffBaseMs: 500,
    });
    this.cacheTtlMs = config.cacheTtlMs ?? 1000 * 60 * 60 * 24; // 24 hours
  }

  public async fetchByReleaseMbid(
    releaseMbid: string,
    recordingMbid?: string | null,
    signal?: AbortSignal
  ): Promise<ResolvedArtworkRecord | null> {
    if (!isValidMbid(releaseMbid)) return null;
    const url = `${this.baseUrl}/release/${encodeURIComponent(releaseMbid)}`;
    return this.fetchIndex(url, { releaseMbid, recordingMbid }, signal);
  }

  public async fetchByReleaseGroupMbid(
    releaseGroupMbid: string,
    recordingMbid?: string | null,
    signal?: AbortSignal
  ): Promise<ResolvedArtworkRecord | null> {
    if (!isValidMbid(releaseGroupMbid)) return null;
    const url = `${this.baseUrl}/release-group/${encodeURIComponent(releaseGroupMbid)}`;
    return this.fetchIndex(url, { releaseGroupMbid, recordingMbid }, signal);
  }

  private async fetchIndex(
    indexUrl: string,
    ids: { releaseMbid?: string | null; releaseGroupMbid?: string | null; recordingMbid?: string | null },
    signal?: AbortSignal
  ): Promise<ResolvedArtworkRecord | null> {
    return this.scheduler.schedule(async (attemptSignal) => {
      let response: Response;
      try {
        response = await this.fetchFn(indexUrl, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: attemptSignal,
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err;
        throw createMusicError(
          'ARTWORK_PROVIDER_UNAVAILABLE',
          'Unable to reach Cover Art Archive service.',
          {
            provider: 'coverartarchive',
            retryable: true,
            detail: err instanceof Error ? err.message : undefined,
          }
        );
      }

      if (response.status === 404) {
        return null;
      }

      if (response.status === 503 || response.status === 429) {
        throw Object.assign(
          createMusicError('ARTWORK_PROVIDER_UNAVAILABLE', 'Cover Art Archive temporarily busy.', {
            provider: 'coverartarchive',
            retryable: true,
            statusCode: response.status,
          }),
          { statusCode: response.status }
        );
      }

      if (!response.ok) {
        throw createMusicError(
          'ARTWORK_PROVIDER_UNAVAILABLE',
          `Cover Art Archive returned HTTP ${response.status}.`,
          {
            provider: 'coverartarchive',
            statusCode: response.status,
          }
        );
      }

      let raw: CaaIndexRaw;
      try {
        raw = (await response.json()) as CaaIndexRaw;
      } catch {
        return null;
      }

      const variants = (raw.images ?? [])
        .map(mapVariant)
        .filter((v): v is ArtworkImageVariant => v !== null);

      if (variants.length === 0) return null;

      const front = variants.find((v) => v.role === 'front') ?? variants[0];
      const back = variants.find((v) => v.role === 'back') ?? null;
      const booklets = variants.filter((v) => v.role === 'booklet');
      const now = Date.now();

      return {
        cacheKey: ids.releaseMbid
          ? `rel:${ids.releaseMbid}`
          : `rg:${ids.releaseGroupMbid ?? 'unknown'}`,
        releaseMbid: ids.releaseMbid ?? null,
        releaseGroupMbid: ids.releaseGroupMbid ?? null,
        recordingMbid: ids.recordingMbid ?? null,
        primaryUrl: front.thumb500Url ?? front.originalUrl,
        thumbUrl: front.thumb250Url ?? front.thumb500Url ?? front.originalUrl,
        hiResUrl: front.thumb1200Url ?? front.originalUrl,
        frontCover: front,
        backCover: back,
        booklets,
        sourceProvider: 'coverartarchive',
        sourceIndexUrl: indexUrl,
        attribution: 'Cover Art Archive (MusicBrainz & Internet Archive)',
        retrievedAtIso: new Date(now).toISOString(),
        expiresAtIso: new Date(now + this.cacheTtlMs).toISOString(),
        isFallback: false,
      };
    }, signal);
  }
}

export const coverArtArchiveProvider = new CoverArtArchiveProvider();
