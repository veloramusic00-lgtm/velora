import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';
import { readPublicProviderConfiguration } from '../../config/providerConfiguration';

/**
 * Official Bandcamp OAuth Adapter.
 *
 * Bandcamp does NOT provide an unauthenticated public search or download API.
 * Partner / label OAuth access tokens (client credentials / OAuth2) must be proxied
 * through a backend Edge Function (`VITE_BANDCAMP_PROXY_URL`) or explicit token.
 */
export class BandcampProvider implements AudioProvider {
  public readonly id = 'bandcamp' as const;
  public readonly displayName = 'Bandcamp Official Collection';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: false,
    authorizedDownloads: true,
    losslessAvailability: true,
    hiResAvailability: true,
    albumLookup: true,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: true,
  } as const;
  private readonly fetchFn: typeof fetch;
  private readonly explicitProxyUrl?: string;

  constructor(options: { proxyUrl?: string; fetchFn?: typeof fetch } = {}) {
    this.explicitProxyUrl = options.proxyUrl;
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
  }

  private getProxyUrl(): string | undefined {
    return this.explicitProxyUrl ?? readPublicProviderConfiguration().bandcampProxyUrl ?? undefined;
  }

  public isConfigured(): boolean {
    return Boolean(this.getProxyUrl());
  }

  public getConfigurationNotice(): string | null {
    if (this.isConfigured()) return null;
    return (
      'Requires approved Bandcamp OAuth partner/fan-collection proxy endpoint (VITE_BANDCAMP_PROXY_URL) backed by official Bandcamp client_id/client_secret. Unauthenticated scraping is disabled.'
    );
  }

  public async search(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const proxyUrl = this.getProxyUrl();
    if (!proxyUrl) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        this.getConfigurationNotice() ?? 'Bandcamp OAuth proxy not configured.',
        { provider: this.id, retryable: false }
      );
    }

    const res = await this.fetchFn(
      `${proxyUrl.replace(/\/+$/, '')}/collection?q=${encodeURIComponent(query)}&limit=${limit}`,
      { signal }
    );
    if (!res.ok) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        `Bandcamp proxy returned HTTP ${res.status}.`,
        { provider: this.id, statusCode: res.status }
      );
    }
    const payload = (await res.json()) as { items?: AudioSourceCandidate[] };
    return payload.items ?? [];
  }

  public async resolveForTrack(
    _track: Track,
    _signal?: AbortSignal
  ): Promise<AudioSourceCandidate | null> {
    if (!this.isConfigured()) return null;
    return null;
  }
}

export const bandcampProvider = new BandcampProvider();
