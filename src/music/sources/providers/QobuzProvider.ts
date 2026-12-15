import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';
import { readPublicProviderConfiguration } from '../../config/providerConfiguration';

/**
 * Official Qobuz Hi-Res Partner API Adapter.
 *
 * Qobuz requires a commercial/partner app_id, secret request signing (app_secret),
 * and user X-User-Auth-Token routed through a secure backend proxy.
 */
export class QobuzProvider implements AudioProvider {
  public readonly id = 'qobuz' as const;
  public readonly displayName = 'Qobuz Studio / Hi-Res';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: false,
    losslessAvailability: true,
    hiResAvailability: true,
    albumLookup: true,
    artistLookup: true,
    artwork: true,
    lyrics: true,
    accountAuthentication: true,
  } as const;
  private readonly fetchFn: typeof fetch;
  private readonly explicitProxyUrl?: string;

  constructor(options: { proxyUrl?: string; fetchFn?: typeof fetch } = {}) {
    this.explicitProxyUrl = options.proxyUrl;
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
  }

  private getProxyUrl(): string | undefined {
    return this.explicitProxyUrl ?? readPublicProviderConfiguration().qobuzProxyUrl ?? undefined;
  }

  public isConfigured(): boolean {
    return Boolean(this.getProxyUrl());
  }

  public getConfigurationNotice(): string | null {
    if (this.isConfigured()) return null;
    return (
      'Requires Qobuz Partner API proxy (VITE_QOBUZ_PROXY_URL) with licensed app_id, server-side signature secret, and user X-User-Auth-Token.'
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
        this.getConfigurationNotice() ?? 'Qobuz partner credentials are not configured.',
        { provider: this.id, retryable: false }
      );
    }

    const res = await this.fetchFn(
      `${proxyUrl.replace(/\/+$/, '')}/search?query=${encodeURIComponent(query)}&limit=${limit}`,
      { signal }
    );
    if (!res.ok) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        `Qobuz partner proxy returned HTTP ${res.status}.`,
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

export const qobuzProvider = new QobuzProvider();
