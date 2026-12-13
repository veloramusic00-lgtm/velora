import { computeFileSha256Hex } from '../../repositories/audioAssets.repository';
import type { QualityBadgeType, Track } from '../../types/velora';
import type { VerifiedTrackAudioProperties } from '../../audio/types/audio.types';
import { artworkResolver } from '../artwork/services/ArtworkResolver';
import {
  duplicateDetector,
  type DuplicateCheckCandidate,
  type DuplicateMatchOutcome,
} from '../duplicates/DuplicateDetector';
import { metadataResolver } from '../metadata/services/MetadataResolver';
import { normalizeFilenameForDisplay } from '../metadata/utils/metadataNormalizer';
import type { MetadataMatchCandidate } from '../metadata/types/metadata.types';
import { audioQualityAnalyzer } from '../quality/AudioQualityAnalyzer';
import type { AudioQualityReport } from '../quality/Quality.types';

export interface ImportedLocalAudioItem {
  track: Track;
  file: File;
  sha256: string | null;
  qualityReport: AudioQualityReport;
  duplicateOutcome: DuplicateMatchOutcome;
  suggestedMatch?: MetadataMatchCandidate | null;
}

const SUPPORTED_IMPORT_EXTENSIONS =
  /\.(flac|wav|wave|aiff|aif|aifc|m4a|mp3|aac|ogg|oga|opus|webm)$/i;

export function isSupportedImportAudioFile(file: File): boolean {
  return (
    file.type.startsWith('audio/') ||
    SUPPORTED_IMPORT_EXTENSIONS.test(file.name)
  );
}

function makeLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `local-${crypto.randomUUID()}`;
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function deriveBadges(report: AudioQualityReport): QualityBadgeType[] {
  const badges: QualityBadgeType[] = [];
  const fmt = report.reportedProperties.format.toUpperCase();
  if (report.verifiedBySignature) {
    if (fmt === 'FLAC') badges.push('FLAC');
    else if (fmt === 'WAV') badges.push('WAV');
    else if (fmt === 'AIFF') badges.push('AIFF');
    else if (fmt === 'ALAC') badges.push('ALAC');
    else if (fmt === 'MP3') badges.push('MP3');
    else if (fmt === 'AAC' || fmt === 'M4A') badges.push('AAC');
    else if (fmt === 'OGG') badges.push('OGG');
    else if (fmt === 'OPUS') badges.push('Opus');
  }

  if (
    report.verifiedBySignature &&
    report.qualityTier === 'hi-res' &&
    !report.suspiciousUpsample
  ) {
    badges.push('High-Res Container');
  }
  if (report.verifiedBySignature && report.isLossless && !badges.includes('Lossless')) {
    badges.push('Lossless');
  }

  return badges;
}

function toVerifiedAudioProperties(
  report: AudioQualityReport,
  fileSizeBytes: number
): VerifiedTrackAudioProperties {
  const properties = report.reportedProperties;
  return {
    format: properties.format,
    codec: properties.codec,
    container: properties.container,
    sampleRateHz: report.verifiedBySignature ? properties.sampleRateHz : null,
    bitDepth: report.verifiedBySignature ? properties.bitDepth : null,
    channels: report.verifiedBySignature ? properties.channels : null,
    bitrateKbps: report.verifiedBySignature ? properties.bitrateKbps : null,
    fileSizeBytes,
    durationSec: report.verifiedBySignature ? properties.durationSec : null,
    sourceType: 'local-file',
    isLossless: report.verifiedBySignature && report.isLossless,
    verifiedBySignature: report.verifiedBySignature,
    seekable: true,
    outputSampleRateHz: null,
    outputBitDepthLabel: 'Unknown',
    isProcessedThroughEq: false,
    notes: report.suspiciousReasons.length
      ? report.suspiciousReasons.join(' ')
      : 'Container and codec signature inspected; source/master provenance cannot be established from file metadata.',
  };
}

export class LocalImporterService {
  public async importFiles(params: {
    files: File[];
    existingTracks: Track[];
    existingSha256ByTrackId?: Map<string, string>;
    enrichOnlineMetadata?: boolean;
  }): Promise<{
    imported: ImportedLocalAudioItem[];
    skippedUnsupported: Array<{ fileName: string; reason: string }>;
  }> {
    const existingPool: DuplicateCheckCandidate[] = params.existingTracks.map((t) => ({
      id: t.id,
      sha256: params.existingSha256ByTrackId?.get(t.id) ?? null,
      isrc: t.isrc ?? null,
      musicbrainzRecordingId: t.musicbrainzRecordingId ?? null,
      title: t.title,
      artistName: t.artistName,
      durationSec: t.durationSec,
      editionTag: t.editionTag ?? null,
      codec: t.audioMetadata.codec,
      sampleRateHz: t.audioMetadata.sampleRateHz ?? null,
      bitDepth: t.audioMetadata.bitDepthNum ?? null,
    }));

    const imported: ImportedLocalAudioItem[] = [];
    const skippedUnsupported: Array<{ fileName: string; reason: string }> = [];

    for (const file of params.files) {
      if (!isSupportedImportAudioFile(file) || file.size <= 0) {
        skippedUnsupported.push({
          fileName: file.name,
          reason: file.size <= 0 ? 'Empty 0-byte file.' : 'Unsupported container or non-audio file.',
        });
        continue;
      }

      const [qualityReport, sha256] = await Promise.all([
        audioQualityAnalyzer.analyzeFile(file),
        computeFileSha256Hex(file),
      ]);

      const cleanBaseTitle = normalizeFilenameForDisplay(file.name);
      const rawTags = qualityReport.embeddedTags;
      const title = rawTags.title || cleanBaseTitle || 'Local Audio File';
      const artistName = rawTags.artist || 'Local Audio File';
      const albumTitle = rawTags.album || 'Local Device Library';
      const durationSec = qualityReport.verifiedProperties.durationSec ?? 0;

      const trackId = makeLocalId();
      const incomingCandidate: DuplicateCheckCandidate = {
        id: trackId,
        sha256,
        isrc: rawTags.isrc ?? null,
        title,
        artistName,
        durationSec,
        codec: qualityReport.verifiedBySignature
          ? qualityReport.reportedProperties.codec
          : 'Unknown',
        sampleRateHz: qualityReport.verifiedBySignature
          ? qualityReport.reportedProperties.sampleRateHz
          : null,
        bitDepth: qualityReport.verifiedBySignature
          ? qualityReport.reportedProperties.bitDepth
          : null,
      };

      const duplicateOutcome = duplicateDetector.inspectCandidate(
        incomingCandidate,
        existingPool
      );

      let suggestedMatch: MetadataMatchCandidate | null = null;
      let resolvedArtworkUrl = rawTags.embeddedArtworkDataUrl ?? '';

      if (params.enrichOnlineMetadata) {
        try {
          const outcome = await metadataResolver.identifyTrack({
            title,
            artist: artistName !== 'Local Audio File' ? artistName : undefined,
            isrc: rawTags.isrc,
            durationSec: durationSec > 0 ? durationSec : undefined,
          });
          suggestedMatch = outcome.bestMatch;
          const releaseMbid = suggestedMatch?.recording.primaryRelease?.mbid;
          if (!rawTags.embeddedArtworkDataUrl && releaseMbid) {
            const art = await artworkResolver.resolveReleaseArtwork({
              releaseMbid,
              fallbackUrl: resolvedArtworkUrl,
            });
            if (!art.isFallback && art.primaryUrl) {
              resolvedArtworkUrl = art.primaryUrl;
            }
          }
        } catch {
          // Never fail local import when offline or MusicBrainz unavailable
        }
      }

      const objectUrl =
        typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
          ? URL.createObjectURL(file)
          : undefined;

      const srHz = qualityReport.verifiedBySignature
        ? qualityReport.reportedProperties.sampleRateHz
        : null;
      const bdNum = qualityReport.verifiedBySignature
        ? qualityReport.reportedProperties.bitDepth
        : null;
      const brKbps = qualityReport.verifiedBySignature
        ? qualityReport.reportedProperties.bitrateKbps
        : null;

      const track: Track = {
        id: trackId,
        title,
        artistId: 'local-artist',
        artistName,
        albumId: 'local-album',
        albumTitle,
        durationSec,
        artworkUrl: resolvedArtworkUrl,
        genreIds: ['local'],
        language: 'Unknown',
        releaseYear: rawTags.year ? Number(rawTags.year.slice(0, 4)) || 0 : 0,
        trackNumber: rawTags.trackNumber,
        waveformPeaks: [],
        audioMetadata: {
          codec: qualityReport.verifiedBySignature
            ? qualityReport.reportedProperties.codec
            : 'Unknown',
          bitDepth:
            qualityReport.verifiedBySignature && bdNum ? `${bdNum} bit` : 'Unknown',
          sampleRate:
            qualityReport.verifiedBySignature && srHz
              ? `${(srHz / 1000).toFixed(1)} kHz`
              : 'Unknown',
          bitrate:
            qualityReport.verifiedBySignature && brKbps ? `${brKbps} kbps` : 'Unknown',
          fileSize: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
          audioSource: qualityReport.verifiedBySignature
            ? 'Local Device File (Container Signature Inspected)'
            : 'Local Device File (Source Format Unverified)',
          playbackFormat: qualityReport.reportedProperties.container,
          badges: deriveBadges(qualityReport),
          isDemonstration: false,
          notes: qualityReport.suspiciousUpsample
            ? qualityReport.suspiciousReasons.join(' ')
            : qualityReport.qualityLabel,
          channels: qualityReport.reportedProperties.channels,
          sampleRateHz: srHz,
          bitDepthNum: bdNum,
          verifiedBySignature: qualityReport.verifiedBySignature,
          fileSizeBytes: file.size,
        },
        audioProperties: toVerifiedAudioProperties(qualityReport, file.size),
        sourceKind: 'local-file',
        localFile: file,
        localObjectUrl: objectUrl,
        isrc: rawTags.isrc ?? null,
        musicbrainzRecordingId: suggestedMatch?.recording.mbid ?? null,
        metadataStatus: rawTags.title ? 'probable' : 'unmatched',
        metadataConfidence: suggestedMatch?.confidence ?? null,
        licenseName: 'User Owned Local File',
        downloadEligible: false,
      };

      existingPool.push(incomingCandidate);
      imported.push({
        track,
        file,
        sha256,
        qualityReport,
        duplicateOutcome,
        suggestedMatch,
      });
    }

    return { imported, skippedUnsupported };
  }
}

export const localImporterService = new LocalImporterService();
