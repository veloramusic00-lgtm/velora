import { computeFileSha256Hex } from '../../repositories/audioAssets.repository';
import { createMusicError, type MusicInfrastructureError } from '../errors/musicErrors';
import { detectAudioFormatAndHeader } from '../quality/AudioFormatDetector';
import { extractEmbeddedTagsFromBuffer } from '../quality/AudioTechnicalMetadata';
import { validateLosslessAudio } from '../quality/LosslessValidator';
import { classifyAudioQuality } from '../quality/QualityClassifier';
import type { AudioQualityReport } from '../quality/Quality.types';

export interface IntegrityVerificationInput {
  blob: Blob;
  fileNameHint: string;
  expectedSizeBytes?: number | null;
  expectedSha256?: string | null;
  expectedFormat?: string;
}

export interface IntegrityVerificationOutcome {
  valid: boolean;
  sha256: string | null;
  actualSizeBytes: number;
  qualityReport: AudioQualityReport | null;
  error?: MusicInfrastructureError;
}

export class DownloadValidator {
  public async verifyDownloadedBlob(
    input: IntegrityVerificationInput
  ): Promise<IntegrityVerificationOutcome> {
    const { blob, fileNameHint, expectedSizeBytes, expectedSha256 } = input;

    // 1. Check non-empty size
    if (!blob || blob.size <= 0) {
      return {
        valid: false,
        sha256: null,
        actualSizeBytes: 0,
        qualityReport: null,
        error: createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          'Downloaded file is empty (0 bytes) and was rejected.'
        ),
      };
    }

    // 2. Check exact size when provider specified content-length / expected size
    if (expectedSizeBytes && expectedSizeBytes > 0 && blob.size !== expectedSizeBytes) {
      return {
        valid: false,
        sha256: null,
        actualSizeBytes: blob.size,
        qualityReport: null,
        error: createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          `Incomplete or mismatched download size (expected ${expectedSizeBytes} bytes, received ${blob.size} bytes).`
        ),
      };
    }

    // 3. Reject HTML error payloads returned with HTTP 200 by misconfigured mirrors/CDNs
    const headBuf = await blob.slice(0, 64).arrayBuffer();
    const headText = new TextDecoder('utf-8').decode(headBuf).trimStart().toLowerCase();
    if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
      return {
        valid: false,
        sha256: null,
        actualSizeBytes: blob.size,
        qualityReport: null,
        error: createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          'Server returned an HTML error page instead of an audio stream.'
        ),
      };
    }

    // 4. Compute SHA-256 & compare against expected provider hash if supplied
    const sha256 = await computeFileSha256Hex(blob);
    if (expectedSha256 && sha256 && expectedSha256.toLowerCase() !== sha256.toLowerCase()) {
      return {
        valid: false,
        sha256,
        actualSizeBytes: blob.size,
        qualityReport: null,
        error: createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          'SHA-256 checksum mismatch after download; corrupted payload discarded.'
        ),
      };
    }

    // 5. Inspect binary audio signature & build quality report
    const safeFile = new File([blob], fileNameHint, {
      type: blob.type || 'application/octet-stream',
    });
    const { parsed, headerBuffer } = await detectAudioFormatAndHeader(safeFile);
    if (!parsed.verifiedBySignature) {
      return {
        valid: false,
        sha256,
        actualSizeBytes: blob.size,
        qualityReport: null,
        error: createMusicError(
          'AUDIO_ASSET_CORRUPTED',
          `Unrecognized or corrupt audio header inside downloaded file (${fileNameHint}).`
        ),
      };
    }

    const { tags, bitrateMode } = extractEmbeddedTagsFromBuffer(headerBuffer);
    const losslessCheck = validateLosslessAudio(fileNameHint, parsed, headerBuffer);
    const classification = classifyAudioQuality({
      isLossless: losslessCheck.isVerifiedLosslessContainer,
      verifiedBySignature: parsed.verifiedBySignature,
      sampleRateHz: parsed.sampleRateHz,
      bitDepth: parsed.bitDepth,
      suspiciousUpsample: losslessCheck.suspiciousUpsample,
      bitrateKbps: parsed.bitrateKbps,
      codec: parsed.codec,
    });

    const qualityReport: AudioQualityReport = {
      reportedProperties: {
        format: parsed.format,
        codec: parsed.codec,
        container: parsed.container,
        sampleRateHz: parsed.sampleRateHz,
        bitDepth: parsed.bitDepth,
        channels: parsed.channels,
        bitrateKbps: parsed.bitrateKbps,
        durationSec: parsed.durationSec,
        fileSizeBytes: blob.size,
      },
      verifiedProperties: {
        format: parsed.format,
        codec: parsed.codec,
        container: parsed.container,
        ...(parsed.sampleRateHz ? { sampleRateHz: parsed.sampleRateHz } : {}),
        ...(parsed.bitDepth ? { bitDepth: parsed.bitDepth } : {}),
        ...(parsed.channels ? { channels: parsed.channels } : {}),
        fileSizeBytes: blob.size,
      },
      estimatedProperties: parsed.bitrateKbps ? { bitrateKbps: parsed.bitrateKbps } : {},
      compressionType: classification.compressionType,
      qualityTier: classification.qualityTier,
      bitrateMode,
      encoder: tags.encoder,
      isLossless: losslessCheck.isVerifiedLosslessContainer,
      verifiedBySignature: parsed.verifiedBySignature,
      suspiciousUpsample: losslessCheck.suspiciousUpsample,
      suspiciousReasons: losslessCheck.suspiciousReasons,
      embeddedTags: tags,
      qualityLabel: classification.qualityLabel,
    };

    return {
      valid: true,
      sha256,
      actualSizeBytes: blob.size,
      qualityReport,
    };
  }
}

export const downloadValidator = new DownloadValidator();
