import type { Track } from '../../../types/velora';
import {
  defaultDownloadManager,
  type DownloadManager,
  type EnqueueDownloadInput,
} from '../../downloads/DownloadManager';
import type { DownloadTaskRecord } from '../../downloads/Download.types';
import { compareQualityVersions } from '../../quality/QualityComparison';
import type { AcquisitionQualityMode } from '../../quality/Quality.types';
import type { QualityVersionOption } from '../../quality/Quality.types';
import { audiusAudioProvider } from '../providers/AudiusAudioProvider';
import { bandcampProvider } from '../providers/BandcampProvider';
import { internetArchiveAudioProvider } from '../providers/InternetArchiveAudioProvider';
import { jamendoAudioProvider } from '../providers/JamendoAudioProvider';
import { qobuzProvider } from '../providers/QobuzProvider';
import { soundCloudProvider } from '../providers/SoundCloudProvider';
import type { AudioProvider, AudioProviderId, AudioSourceCandidate } from '../types/source.types';
import { ProviderSearchCoordinator } from './ProviderSearchCoordinator';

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
  qualityNotice: string | null;
  metrics: {
    cacheHit: boolean;
    totalLatencyMs: number;
    firstResultLatencyMs: number | null;
  };
  providerLatencyMs: Record<string, number>;
}

export class AcquisitionManager {
  private readonly providers: AudioProvider[];
  private readonly downloadManager: DownloadManager;
  private readonly searchCoordinator: ProviderSearchCoordinator;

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
    this.searchCoordinator = new ProviderSearchCoordinator(this.providers);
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
    qualityMode?: AcquisitionQualityMode;
    onResults?: (items: AudioSourceCandidate[]) => void;
  }): Promise<AcquisitionSearchResponse> {
    const clean = params.query.trim();
    const result = await this.searchCoordinator.search(
      clean,
      params.limitPerProvider ?? 8,
      params.signal,
      params.onResults,
      params.qualityMode ?? 'best-available',
      params.providerIds?.length ? params.providerIds : undefined
    );
    const providerErrors: AcquisitionSearchResponse['providerErrors'] = [];
    const qualityNotes: string[] = [];
    for (const note of result.providerNotes) {
      const provider = this.providers.find((item) => note.startsWith(`${item.displayName}:`));
      if (provider) {
        providerErrors.push({
          providerId: provider.id,
          message: note.slice(provider.displayName.length + 1).trim(),
        });
      } else {
        qualityNotes.push(note);
      }
    }

    return {
      items: result.results.map((candidate) => ({
        ...candidate,
        availableVersions: candidate.availableVersions
          ? compareQualityVersions(candidate.availableVersions)
          : undefined,
      })),
      providerErrors,
      qualityNotice: qualityNotes.length > 0 ? qualityNotes.join(' ') : null,
      metrics: result.metrics,
      providerLatencyMs: result.providerLatencyMs,
    };
  }

  public candidateToPlayableTrack(candidate: AudioSourceCandidate): Track {
    const bestQuality = candidate.quality;
    const hasVerifiedQuality = bestQuality?.verifiedBySignature === true;
    const isVerifiedLossless = hasVerifiedQuality && bestQuality?.isLossless === true;
    const reportedFormat = bestQuality?.format ?? bestQuality?.container ?? 'Unknown';
    const metadataEvidence = hasVerifiedQuality
      ? 'Container signature inspected; source/master provenance is not established.'
      : 'Provider-advertised properties; source bytes have not been inspected.';
    const badges: Track['audioMetadata']['badges'] = [];
    if (hasVerifiedQuality) {
      const normalizedFormat = reportedFormat.toUpperCase();
      if (normalizedFormat.includes('FLAC')) badges.push('FLAC');
      else if (normalizedFormat.includes('WAVE')) badges.push('WAV');
      else if (normalizedFormat.includes('AIFF')) badges.push('AIFF');
      else if (normalizedFormat.includes('ALAC')) badges.push('ALAC');
      else if (normalizedFormat.includes('MP3')) badges.push('MP3');
      else if (normalizedFormat.includes('AAC') || normalizedFormat.includes('M4A')) badges.push('AAC');
      else if (normalizedFormat.includes('OGG')) badges.push('OGG');
      else if (normalizedFormat.includes('OPUS')) badges.push('Opus');
      if (isVerifiedLossless) badges.push('Lossless');
      if (
        isVerifiedLossless &&
        ((bestQuality?.sampleRateHz ?? 0) >= 88200 || (bestQuality?.bitDepth ?? 0) >= 24)
      ) {
        badges.push('High-Res Container');
      }
    }

    return {
      id: candidate.trackId,
      providerId: candidate.providerId,
      ownershipClass: candidate.license.ownershipClass,
      title: candidate.title,
      artistId: `ext-${candidate.providerId}`,
      artistName: candidate.artistName,
      albumId: `ext-album-${candidate.trackId}`,
      albumTitle: candidate.albumTitle ?? `${candidate.providerLabel} Discovery`,
      durationSec: candidate.durationSec ?? 0,
      artworkUrl: candidate.artworkUrl ?? '',
      genreIds: [],
      language: 'Unknown',
      releaseYear: candidate.releaseYear ? Number(candidate.releaseYear) || 0 : 0,
      waveformPeaks: [],
      audioMetadata: {
        codec: bestQuality?.codec
          ? `${bestQuality.codec}${hasVerifiedQuality ? '' : ' (provider-reported)'}`
          : 'Unknown',
        bitDepth: bestQuality?.bitDepth
          ? `${bestQuality.bitDepth} bit${hasVerifiedQuality ? '' : ' (provider-reported)'}`
          : 'Unknown',
        sampleRate: bestQuality?.sampleRateHz
          ? `${bestQuality.sampleRateHz} Hz${hasVerifiedQuality ? '' : ' (provider-reported)'}`
          : 'Unknown',
        bitrate: bestQuality?.bitrateKbps
          ? `${bestQuality.bitrateKbps} kbps${hasVerifiedQuality ? '' : ' (provider-reported)'}`
          : 'Unknown',
        fileSize: bestQuality?.fileSizeBytes
          ? `${(bestQuality.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`
          : 'Unknown',
        audioSource: candidate.providerLabel,
        playbackFormat:
          reportedFormat === 'Unknown'
            ? reportedFormat
            : `${reportedFormat}${hasVerifiedQuality ? '' : ' (provider-reported)'}`,
        badges,
        isDemonstration: false,
        notes: `${candidate.license.licenseName}. ${metadataEvidence}`,
        verifiedBySignature: hasVerifiedQuality,
        fileSizeBytes: bestQuality?.fileSizeBytes ?? null,
      },
      sourceKind: 'remote-url',
      audioUrl: candidate.streamUrl,
      externalIdentifier:
        candidate.providerId === 'internet-archive' && candidate.id.startsWith('ia:')
          ? candidate.id.split(':')[1] ?? candidate.trackId
          : candidate.trackId,
      signedUrlExpiresAt: candidate.expiresAtMs ?? null,
      storageBucket: candidate.storageBucket ?? null,
      storagePath: candidate.storagePath ?? null,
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
    const downloadPermitted =
      candidate.license.ownershipClass === 'user-owned' ||
      (version ? version.downloadEligible : candidate.license.downloadEligible);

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
      expectedSizeBytes:
        candidate.providerId === 'supabase-storage'
          ? (version?.fileSizeBytes ?? candidate.quality?.fileSizeBytes ?? null)
          : null,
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
