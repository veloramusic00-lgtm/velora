import { detectAudioFormatAndHeader } from './AudioFormatDetector';
import { extractEmbeddedTagsFromBuffer } from './AudioTechnicalMetadata';
import { validateLosslessAudio } from './LosslessValidator';
import type { AudioQualityReport, TechnicalPropertiesSnapshot } from './Quality.types';
import { classifyAudioQuality } from './QualityClassifier';

export class AudioQualityAnalyzer {
  public async analyzeFile(file: File): Promise<AudioQualityReport> {
    const { parsed, headerBuffer } = await detectAudioFormatAndHeader(file);
    const { tags, bitrateMode } = extractEmbeddedTagsFromBuffer(headerBuffer);
    const losslessCheck = validateLosslessAudio(file.name, parsed, headerBuffer, file.size);

    const effectiveBitrateMode =
      bitrateMode !== 'unknown'
        ? bitrateMode
        : parsed.format === 'WAV' || parsed.format === 'AIFF'
          ? 'uncompressed'
          : parsed.format === 'FLAC' || parsed.format === 'ALAC'
            ? 'variable-lossless'
            : 'unknown';

    const classification = classifyAudioQuality({
      isLossless: losslessCheck.isVerifiedLosslessContainer,
      verifiedBySignature: parsed.verifiedBySignature,
      sampleRateHz: parsed.sampleRateHz,
      bitDepth: parsed.bitDepth,
      suspiciousUpsample: losslessCheck.suspiciousUpsample,
      bitrateKbps: parsed.bitrateKbps,
      codec: parsed.codec,
    });

    const reportedProperties: TechnicalPropertiesSnapshot = {
      format: parsed.format,
      codec: parsed.codec,
      container: parsed.container,
      sampleRateHz: parsed.sampleRateHz,
      bitDepth: parsed.bitDepth,
      channels: parsed.channels,
      bitrateKbps: parsed.bitrateKbps,
      durationSec: parsed.durationSec,
      fileSizeBytes: file.size,
    };

    const durationFromStructuredHeader =
      parsed.format === 'FLAC' || parsed.format === 'WAV' || parsed.format === 'AIFF';
    const fixedBitrateFromPcmHeader =
      (parsed.format === 'WAV' || parsed.format === 'AIFF') &&
      parsed.isLossless &&
      parsed.verifiedBySignature;
    const verifiedProperties: Partial<TechnicalPropertiesSnapshot> = parsed.verifiedBySignature
      ? {
          format: parsed.format,
          codec: parsed.codec,
          container: parsed.container,
          ...(parsed.sampleRateHz ? { sampleRateHz: parsed.sampleRateHz } : {}),
          ...(parsed.bitDepth ? { bitDepth: parsed.bitDepth } : {}),
          ...(parsed.channels ? { channels: parsed.channels } : {}),
          ...(durationFromStructuredHeader && parsed.durationSec
            ? { durationSec: parsed.durationSec }
            : {}),
          ...(fixedBitrateFromPcmHeader && parsed.bitrateKbps
            ? { bitrateKbps: parsed.bitrateKbps }
            : {}),
          fileSizeBytes: file.size,
        }
      : { fileSizeBytes: file.size };

    const estimatedProperties: Partial<TechnicalPropertiesSnapshot> = {
      ...(!parsed.verifiedBySignature ? reportedProperties : {}),
      ...(!fixedBitrateFromPcmHeader && parsed.bitrateKbps
        ? { bitrateKbps: parsed.bitrateKbps }
        : {}),
      ...(!durationFromStructuredHeader && parsed.durationSec
        ? { durationSec: parsed.durationSec }
        : {}),
    };

    return {
      reportedProperties,
      verifiedProperties,
      estimatedProperties,
      compressionType: classification.compressionType,
      qualityTier: classification.qualityTier,
      bitrateMode: effectiveBitrateMode,
      encoder: tags.encoder,
      isLossless: losslessCheck.isVerifiedLosslessContainer,
      verifiedBySignature: parsed.verifiedBySignature,
      suspiciousUpsample: losslessCheck.suspiciousUpsample,
      suspiciousReasons: losslessCheck.suspiciousReasons,
      embeddedTags: tags,
      qualityLabel: classification.qualityLabel,
    };
  }
}

export const audioQualityAnalyzer = new AudioQualityAnalyzer();
