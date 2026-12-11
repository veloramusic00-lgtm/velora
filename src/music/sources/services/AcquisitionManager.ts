import type { Track } from '../../../types/velora';
import {
  defaultDownloadManager,
  type DownloadManager,
  type EnqueueDownloadInput,
} from '../../downloads/DownloadManager';
import type { DownloadTaskRecord } from '../../downloads/Download.types';
import { compareQualityVersions } from '../../quality/QualityComparison';
import type { QualityVersionOption } from '../../quality/Quality.types';
import { audiusAudioProvider } from '../providers/AudiusAudioProvider';
import { bandcampProvider } from '../providers/BandcampProvider';
import { internetArchiveAudioProvider } from '../providers/InternetArchiveAudioProvider';
import { jamendoAudioProvider } from '../providers/JamendoAudioProvider';
import { qobuzProvider } from '../providers/QobuzProvider';
import { soundCloudProvider } from '../providers/SoundCloudProvider';
import type { AudioProvider, AudioProviderId, AudioSourceCandidate } from '../types/source.types';

export interface ProviderStatusInfo {
  id: AudioProviderId;
  displayName: string;
  configured: boolean;
  notice: string | null;
  supportsSearch: boolean;
  supportsDownloads: boolean;
}

export interface AcquisitionSearchResponse {
  items: AudioSourceCandidate[];
  providerErrors: Array<{ providerId: AudioProviderId; message: string }>;
}

export class AcquisitionManager {
  private readonly providers: AudioProvider[];
  private readonly downloadManager: DownloadManager;

  constructor(options: { providers?: AudioProvider[]; downloadManager?: DownloadManager } = {}) {
    this.providers = options.providers ?? [
      audiusAudioProvider,
      internetArchiveAudioProvider,
      jamendoAudioProvider,
      bandcampProvider,
      qobuzProvider,
      soundCloudProvider,
    ];
    this.downloadManager = options.downloadManager ?? defaultDownloadManager;
  }

  public listProviderStatuses(): ProviderStatusInfo[] {
    return this.providers.map((provider) => ({
      id: provider.id,
      displayName: provider.displayName,
      configured: provider.isConfigured(),
      notice: provider.getConfigurationNotice?.() ?? null,
      supportsSearch: true,
      supportsDownloads: true,
    }));
  }

  public async searchProviders(params: {
    query: string;
    providerIds?: AudioProviderId[];
    limitPerProvider?: number;
    signal?: AbortSignal;
  }): Promise<AcquisitionSearchResponse> {
    const clean = params.query.trim();
    if (!clean) return { items: [], providerErrors: [] };

    const activeProviders = this.providers.filter((p) => {
      if (params.providerIds && params.providerIds.length > 0) {
        return params.providerIds.includes(p.id);
      }
      return p.isConfigured();
    });

    const limit = params.limitPerProvider ?? 8;
    const settled = await Promise.allSettled(
      activeProviders.map(async (provider) => {
        if (!provider.isConfigured()) {
          throw new Error(
            provider.getConfigurationNotice?.() ??
              `${provider.displayName} requires explicit credentials before querying.`
          );
        }
        return provider.search(clean, limit, params.signal);
      })
    );

    const items: AudioSourceCandidate[] = [];
    const providerErrors: Array<{ providerId: AudioProviderId; message: string }> = [];

    settled.forEach((result, idx) => {
      const provider = activeProviders[idx];
      if (!provider) return;
      if (result.status === 'fulfilled') {
        for (const candidate of result.value) {
          if (candidate.availableVersions && candidate.availableVersions.length > 1) {
            candidate.availableVersions = compareQualityVersions(candidate.availableVersions);
          }
          items.push(candidate);
        }
      } else {
        const msg =
          result.reason && typeof result.reason === 'object' && 'message' in result.reason
            ? String((result.reason as { message: unknown }).message)
            : String(result.reason ?? 'Provider query failed.');
        providerErrors.push({ providerId: provider.id, message: msg });
      }
    });

    return { items, providerErrors };
  }

  public candidateToPlayableTrack(candidate: AudioSourceCandidate): Track {
    const bestQuality = candidate.quality;
    const isLossless = Boolean(bestQuality?.isLossless);
    const fmt = bestQuality?.format ?? (isLossless ? 'FLAC' : 'MP3');

    return {
      id: candidate.trackId,
      title: candidate.title,
      artistId: `ext-${candidate.providerId}`,
      artistName: candidate.artistName,
      albumId: `ext-album-${candidate.trackId}`,
      albumTitle: candidate.albumTitle ?? `${candidate.providerLabel} Discovery`,
      durationSec: candidate.durationSec ?? 0,
      artworkUrl: candidate.artworkUrl ?? '/artwork/midnight_velvet_session.jpg',
      genreIds: ['open-audio'],
      language: 'Instrumental',
      releaseYear: candidate.releaseYear ? Number(candidate.releaseYear) || 2025 : 2025,
      waveformPeaks: Array.from({ length: 48 }, (_, i) => 0.25 + ((i * 19) % 70) / 100),
      audioMetadata: {
        codec: bestQuality?.codec ?? fmt,
        bitDepth: bestQuality?.bitDepth ? `${bestQuality.bitDepth} bit` : 'Variable',
        sampleRate: bestQuality?.sampleRateHz
          ? `${(bestQuality.sampleRateHz / 1000).toFixed(1)} kHz`
          : '44.1 kHz',
        bitrate: bestQuality?.bitrateKbps ? `${bestQuality.bitrateKbps} kbps` : 'Provider stream',
        fileSize: bestQuality?.fileSizeBytes
          ? `${(bestQuality.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
          : 'Streaming',
        audioSource: candidate.providerLabel,
        playbackFormat: fmt,
        badges: isLossless ? ['Lossless'] : ['MP3'],
        isDemonstration: false,
        notes: candidate.license.licenseName,
        verifiedBySignature: false,
        fileSizeBytes: bestQuality?.fileSizeBytes ?? null,
      },
      sourceKind: 'remote-url',
      audioUrl: candidate.streamUrl,
      externalIdentifier: candidate.trackId,
      isrc: candidate.isrc ?? null,
      musicbrainzRecordingId: candidate.mbRecordingId ?? null,
      licenseName: candidate.license.licenseName,
      licenseUrl: candidate.license.licenseUrl ?? null,
      downloadEligible: candidate.license.downloadEligible,
    };
  }

  public async downloadCandidateVersion(
    candidate: AudioSourceCandidate,
    version?: QualityVersionOption
  ): Promise<DownloadTaskRecord> {
    const selectedUrl = version?.downloadUrl ?? candidate.downloadUrl ?? candidate.streamUrl;
    const downloadPermitted = version
      ? version.downloadEligible
      : candidate.license.downloadEligible;

    const payload: EnqueueDownloadInput = {
      trackId: candidate.trackId,
      title: candidate.title,
      artistName: candidate.artistName,
      artworkUrl: candidate.artworkUrl,
      providerId: candidate.providerId,
      providerLabel: candidate.providerLabel,
      sourceUrl: selectedUrl ?? '',
      storageBucket: candidate.storageBucket ?? null,
      storagePath: candidate.storagePath ?? null,
      expiresAtMs: candidate.expiresAtMs ?? null,
      selectedFormat:
        version?.formatLabel ?? candidate.quality?.format ?? candidate.quality?.codec ?? 'Audio',
      codec: version?.codec ?? candidate.quality?.codec ?? 'Unknown',
      sampleRateHz: version?.sampleRateHz ?? candidate.quality?.sampleRateHz ?? null,
      bitDepth: version?.bitDepth ?? candidate.quality?.bitDepth ?? null,
      durationSec: candidate.durationSec ?? null,
      expectedSizeBytes: version?.fileSizeBytes ?? candidate.quality?.fileSizeBytes ?? null,
      ownershipClass: candidate.license.ownershipClass,
      licenseName: candidate.license.licenseName,
      licenseUrl: candidate.license.licenseUrl ?? null,
      attribution: candidate.license.attribution ?? null,
      downloadEligible: Boolean(downloadPermitted && selectedUrl),
    };

    return this.downloadManager.enqueueDownload(payload);
  }
}

export const defaultAcquisitionManager = new AcquisitionManager();
