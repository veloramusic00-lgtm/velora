import { createMusicError } from '../../errors/musicErrors';
import type { QualityVersionOption } from '../../quality/Quality.types';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

interface SoundCloudTrackRaw {
  id?: number;
  title?: string;
  duration?: number;
  downloadable?: boolean;
  download_url?: string | null;
  stream_url?: string | null;
  artwork_url?: string | null;
  license?: string;
  user?: { username?: string };
}

/**
 * Official SoundCloud API v2 / OAuth 2.1 Adapter.
 * Requires an access token supplied at runtime by an approved OAuth flow.
 * Static VITE_ tokens are intentionally not supported because they become public bundle data.
 */
export class SoundCloudProvider implements AudioProvider {
  public readonly id = 'soundcloud' as const;
  public readonly displayName = 'SoundCloud Official API';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: false,
    losslessAvailability: false,
    hiResAvailability: false,
    albumLookup: false,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: true,
  } as const;
  private readonly fetchFn: typeof fetch;
  private readonly explicitToken?: string;

  constructor(options: { accessToken?: string; fetchFn?: typeof fetch } = {}) {
    this.explicitToken = options.accessToken;
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
  }

  private getToken(): string | undefined {
    return this.explicitToken;
  }

  public isConfigured(): boolean {
    return Boolean(this.getToken());
  }

  public getConfigurationNotice(): string | null {
    if (this.isConfigured()) return null;
    return (
      'Requires an access token from an approved SoundCloud OAuth flow. Static VITE_ access tokens are disabled because client build variables are public. Creator download permissions are still enforced.'
    );
  }

  public async search(
    query: string,
    limit = 6,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const token = this.getToken();
    if (!token) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        this.getConfigurationNotice() ?? 'SoundCloud OAuth token not configured.',
        { provider: this.id, retryable: false }
      );
    }

    const res = await this.fetchFn(
      `https://api.soundcloud.com/tracks?q=${encodeURIComponent(query.trim())}&limit=${Math.min(15, Math.max(1, limit))}&access=playable,preview`,
      {
        headers: { Authorization: `OAuth ${token}` },
        signal,
      }
    );
    if (!res.ok) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        `SoundCloud API returned HTTP ${res.status}.`,
        { provider: this.id, statusCode: res.status }
      );
    }

    const rows = (await res.json()) as SoundCloudTrackRaw[];
    return rows.map((t) => {
      const idStr = String(t.id ?? '');
      const downloadEligible = Boolean(t.downloadable && t.download_url);
      const versions: QualityVersionOption[] = [];
      if (downloadEligible && t.download_url) {
        versions.push({
          id: `sc-dl-${idStr}`,
          formatLabel: 'Original Upload (Creator Download)',
          codec: 'Original',
          sampleRateHz: null,
          bitDepth: null,
          bitrateKbps: null,
          fileSizeBytes: null,
          isLossless: false,
          tier: 'unknown',
          downloadUrl: t.download_url,
          downloadEligible: true,
        });
      }

      return {
        id: `soundcloud:${idStr}`,
        trackId: `sc-${idStr}`,
        providerId: this.id,
        providerLabel: this.displayName,
        sourceType: 'remote-url',
        streamUrl: t.stream_url ?? null,
        downloadUrl: downloadEligible ? t.download_url ?? null : null,
        requiresCors: true,
        title: t.title ?? 'Untitled Track',
        artistName: t.user?.username ?? 'SoundCloud Creator',
        durationSec: typeof t.duration === 'number' ? Math.round(t.duration / 1000) : null,
        artworkUrl: t.artwork_url ? t.artwork_url.replace('-large.', '-t500x500.') : null,
        availableVersions: versions,
        license: {
          ownershipClass: 'licensed-stream',
          licenseName: t.license || 'SoundCloud Creator License',
          downloadEligible,
          offlinePermitted: downloadEligible,
        },
        available: Boolean(t.stream_url),
      };
    });
  }

  public async resolveForTrack(
    _track: Track,
    _signal?: AbortSignal
  ): Promise<AudioSourceCandidate | null> {
    if (!this.isConfigured()) return null;
    return null;
  }
}

export const soundCloudProvider = new SoundCloudProvider();
