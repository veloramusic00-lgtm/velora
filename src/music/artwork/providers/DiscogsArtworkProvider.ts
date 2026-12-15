import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { isSafeHttpImageOrApiUrl } from '../../metadata/utils/metadataValidator';
import type { ResolvedArtworkRecord } from '../types/artwork.types';

interface DiscogsArtworkConfig {
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

export class DiscogsArtworkProvider {
  private readonly fetchFn?: typeof fetch;
  private readonly timeoutMs: number;

  constructor(config: DiscogsArtworkConfig = {}) {
    this.fetchFn = config.fetchFn;
    this.timeoutMs = config.timeoutMs ?? 12_000;
  }

  public async fetchByDiscogsId(
    discogsId: string,
    signal?: AbortSignal
  ): Promise<ResolvedArtworkRecord | null> {
    const numericId = Number(discogsId);
    if (!Number.isInteger(numericId) || numericId <= 0) return null;
    const timeout = AbortSignal.timeout(this.timeoutMs);
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let payload: unknown;
    if (this.fetchFn) {
      const response = await this.fetchFn('/functions/v1/metadata-proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ provider: 'discogs', params: { id: String(numericId), type: 'release', per_page: '10' } }),
        signal: combined,
      });
      if (!response.ok) return null;
      payload = await response.json();
    } else {
      const client = getOptionalSupabaseClient();
      if (!client) return null;
      const { data, error } = await client.functions.invoke('metadata-proxy', {
        body: { provider: 'discogs', params: { id: String(numericId), type: 'release', per_page: '10' } },
        signal: combined,
      });
      if (error) return null;
      payload = data;
    }

    const root = payload as { results?: Array<{ id?: number; cover_image?: string; thumb?: string }> } | null;
    const match = root?.results?.find((item) => item.id === numericId)
      ?? root?.results?.[0];
    const url = isSafeHttpImageOrApiUrl(match?.cover_image)
      ? match!.cover_image!
      : isSafeHttpImageOrApiUrl(match?.thumb)
        ? match!.thumb!
        : null;
    if (!url) return null;
    const now = new Date();
    return {
      cacheKey: `discogs:${numericId}`,
      primaryUrl: url,
      thumbUrl: url,
      hiResUrl: url,
      frontCover: {
        id: `discogs-${numericId}`,
        role: 'front',
        originalUrl: url,
        thumb250Url: url,
        thumb500Url: url,
        thumb1200Url: url,
      },
      backCover: null,
      booklets: [],
      sourceProvider: 'discogs',
      sourceIndexUrl: `https://www.discogs.com/release/${numericId}`,
      attribution: 'Discogs release artwork; review the release artwork copyright before reuse',
      retrievedAtIso: now.toISOString(),
      expiresAtIso: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      isFallback: false,
    };
  }
}

export const discogsArtworkProvider = new DiscogsArtworkProvider();
