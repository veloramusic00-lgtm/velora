import { isSafeAudioUrl } from '../../../audio/sources/AudioSourceManager';
import { createMusicError } from '../../errors/musicErrors';
import { RateLimitedScheduler } from '../../metadata/providers/RateLimitedScheduler';
import { normalizeUnicodeText } from '../../metadata/utils/metadataNormalizer';
import type { QualityVersionOption } from '../../quality/Quality.types';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';
import { readPublicProviderConfiguration } from '../../config/providerConfiguration';

interface AudiusArtwork {
  '480x480'?: string;
  '1000x1000'?: string;
  '150x150'?: string;
}

interface AudiusUserRaw {
  name?: string;
  handle?: string;
}

interface AudiusTrackRaw {
  id?: string;
  title?: string;
  duration?: number;
  genre?: string;
  release_date?: string;
  isrc?: string | null;
  is_streamable?: boolean;
  is_downloadable?: boolean;
  downloadable?: boolean;
  has_original_file?: boolean;
  user?: AudiusUserRaw;
  artwork?: AudiusArtwork | null;
  license?: string | null;
}

const AUDIUS_API_BASE = 'https://api.audius.co/v1';

export class AudiusAudioProvider implements AudioProvider {
  public readonly id = 'audius' as const;
  public readonly displayName = 'Audius Open Protocol';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: true,
    losslessAvailability: false,
    hiResAvailability: false,
    albumLookup: false,
    artistLookup: true,
    artwork: true,
    lyrics: false,
    accountAuthentication: false,
  } as const;
  private readonly fetchFn: typeof fetch;
  private readonly scheduler: RateLimitedScheduler;
  private readonly appName: string;

  constructor(options: { fetchFn?: typeof fetch; appName?: string } = {}) {
    this.fetchFn = options.fetchFn ?? fetch.bind(globalThis);
    this.appName =
      options.appName ?? readPublicProviderConfiguration().audiusAppName;
    this.scheduler = new RateLimitedScheduler({
      providerName: 'Audius',
      minIntervalMs: 300,
      backoffBaseMs: 500,
    });
  }

  public isConfigured(): boolean {
    return true;
  }

  public getConfigurationNotice(): string | null {
    return 'Using public Audius REST API (api.audius.co/v1). Downloads require the artist to enable downloadable stems/audio.';
  }

  public async search(
    query: string,
    limit = 8,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const clean = query.trim();
    if (!clean) return [];

    const url = `${AUDIUS_API_BASE}/tracks/search?query=${encodeURIComponent(clean)}&app_name=${encodeURIComponent(this.appName)}`;

    const rows = await this.scheduler.schedule(async (attemptSignal) => {
      const res = await this.fetchFn(url, { signal: attemptSignal });
      if (!res.ok) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          `Audius API returned HTTP ${res.status}.`,
          { provider: this.id, statusCode: res.status, retryable: res.status >= 500 }
        );
      }
      const json = (await res.json()) as { data?: AudiusTrackRaw[] };
      return json.data ?? [];
    }, signal);

    return rows
      .slice(0, Math.min(20, Math.max(1, limit)))
      .filter((t) => Boolean(t.id && t.title))
      .map((t) => this.mapTrack(t));
  }

  public async getTrending(
    genre?: string,
    limit = 12,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate[]> {
    const params = new URLSearchParams({
      app_name: this.appName,
      limit: String(Math.min(25, Math.max(1, limit))),
      time: 'week',
    });
    if (genre && genre.trim()) {
      params.set('genre', genre.trim());
    }
    const url = `${AUDIUS_API_BASE}/tracks/trending?${params.toString()}`;

    const rows = await this.scheduler.schedule(async (attemptSignal) => {
      const res = await this.fetchFn(url, { signal: attemptSignal });
      if (!res.ok) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          `Audius trending feed returned HTTP ${res.status}.`,
          { provider: this.id, statusCode: res.status, retryable: res.status >= 500 }
        );
      }
      const json = (await res.json()) as { data?: AudiusTrackRaw[] };
      return json.data ?? [];
    }, signal);

    return rows
      .slice(0, Math.min(25, Math.max(1, limit)))
      .filter((t) => Boolean(t.id && t.title))
      .map((t) => this.mapTrack(t));
  }

  public async resolveForTrack(
    track: Track,
    signal?: AbortSignal
  ): Promise<AudioSourceCandidate | null> {
    if (!track.id.startsWith('audius-') && !track.externalIdentifier) {
      return null;
    }
    const rawId = (track.externalIdentifier ?? track.id).replace(/^audius-/, '');
    if (!rawId) return null;

    const url = `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(rawId)}?app_name=${encodeURIComponent(this.appName)}`;
    const row = await this.scheduler.schedule(async (attemptSignal) => {
      const res = await this.fetchFn(url, { signal: attemptSignal });
      if (!res.ok) return null;
      const json = (await res.json()) as { data?: AudiusTrackRaw };
      return json.data ?? null;
    }, signal);

    return row ? this.mapTrack(row) : null;
  }

  private mapTrack(t: AudiusTrackRaw): AudioSourceCandidate {
    const trackId = String(t.id ?? '');
    const title = normalizeUnicodeText(t.title ?? 'Untitled Track');
    const artistName = normalizeUnicodeText(t.user?.name ?? t.user?.handle ?? 'Audius Artist');
    const streamEligible = t.is_streamable !== false;
    const downloadEligible = Boolean(t.is_downloadable ?? t.downloadable);

    const rawStreamUrl = streamEligible
      ? `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}/stream?app_name=${encodeURIComponent(this.appName)}`
      : null;
    const rawDownloadUrl = downloadEligible
      ? `${AUDIUS_API_BASE}/tracks/${encodeURIComponent(trackId)}/download?app_name=${encodeURIComponent(this.appName)}`
      : null;
    const streamUrl = rawStreamUrl && isSafeAudioUrl(rawStreamUrl) ? rawStreamUrl : null;
    const downloadUrl = rawDownloadUrl && isSafeAudioUrl(rawDownloadUrl) ? rawDownloadUrl : null;

    const versions: QualityVersionOption[] = [];
    if (downloadUrl) {
      versions.push({
        id: `audius-dl-${trackId}`,
        formatLabel: t.has_original_file
          ? 'Creator-provided original file (format unverified)'
          : 'MP3 download (provider-reported)',
        codec: t.has_original_file ? 'Unknown original codec' : 'MP3',
        sampleRateHz: null,
        bitDepth: null,
        bitrateKbps: null,
        fileSizeBytes: null,
        isLossless: false,
        tier: t.has_original_file ? 'unknown' : 'lossy',
        downloadUrl,
        downloadEligible: true,
        licenseNote: 'Creator-authorized Audius download',
      });
    }
    if (streamUrl) {
      versions.push({
        id: `audius-stream-${trackId}`,
        formatLabel: 'MP3 stream (provider-reported)',
        codec: 'MP3',
        sampleRateHz: null,
        bitDepth: null,
        bitrateKbps: null,
        fileSizeBytes: null,
        isLossless: false,
        tier: 'lossy',
        downloadUrl: null,
        downloadEligible: false,
        licenseNote: 'Streaming endpoint only (artist did not enable downloads)',
      });
    }

    return {
      id: `audius:${trackId}`,
      trackId: `audius-${trackId}`,
      providerId: this.id,
      providerLabel: this.displayName,
      sourceType: 'remote-url',
      streamUrl,
      downloadUrl,
      requiresCors: true,
      mimeType: 'audio/mpeg',
      title,
      artistName,
      releaseYear: t.release_date ? t.release_date.slice(0, 4) : null,
      isrc: t.isrc ?? null,
      durationSec: typeof t.duration === 'number' ? Math.round(t.duration) : null,
      artworkUrl: t.artwork?.['480x480'] ?? t.artwork?.['1000x1000'] ?? t.artwork?.['150x150'] ?? null,
      quality: {
        format: 'MP3',
        codec: 'MP3 (Audius Stream)',
        container: 'MP3',
        isLossless: false,
        sourceType: 'remote-url',
        verifiedBySignature: false,
        seekable: true,
      },
      availableVersions: versions,
      license: {
        ownershipClass: 'licensed-stream',
        licenseName: t.license || (downloadEligible ? 'Creator-authorized Audius download' : 'Audius stream only'),
        licenseUrl: `https://audius.co/tracks/${encodeURIComponent(trackId)}`,
        attribution: `${artistName} on Audius`,
        downloadEligible,
        offlinePermitted: downloadEligible,
      },
      available: Boolean(streamUrl),
      unavailableReason: streamUrl ? undefined : 'Artist restricted streaming for this track on Audius.',
    };
  }
}

export const audiusAudioProvider = new AudiusAudioProvider();
