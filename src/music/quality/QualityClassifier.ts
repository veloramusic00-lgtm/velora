import type { CompressionType, QualityTier } from './Quality.types';

export function classifyAudioQuality(params: {
  isLossless: boolean;
  verifiedBySignature: boolean;
  sampleRateHz: number | null;
  bitDepth: number | null;
  suspiciousUpsample: boolean;
  bitrateKbps?: number | null;
  codec: string;
}): {
  compressionType: CompressionType;
  qualityTier: QualityTier;
  qualityLabel: string;
} {
  if (!params.isLossless) {
    const upper = params.codec.toUpperCase();
    const isKnownLossy = ['MP3', 'AAC', 'OPUS', 'VORBIS', 'OGG', 'MPEG'].some((k) =>
      upper.includes(k)
    );
    return {
      compressionType: isKnownLossy ? 'lossy' : 'unknown',
      qualityTier: isKnownLossy ? 'lossy' : 'unknown',
      qualityLabel: isKnownLossy
        ? `${params.codec}${params.bitrateKbps ? ` • ${params.bitrateKbps} kbps` : ''} (Lossy)`
        : 'Unverified Audio Format',
    };
  }

  if (!params.verifiedBySignature) {
    return {
      compressionType: 'unknown',
      qualityTier: 'unknown',
      qualityLabel: `${params.codec} (Unverified Signature)`,
    };
  }

  const sr = params.sampleRateHz ?? 0;
  const bd = params.bitDepth ?? 0;

  if (!params.suspiciousUpsample && (sr >= 88200 || (bd >= 24 && sr >= 48000))) {
    return {
      compressionType: 'lossless',
      qualityTier: 'hi-res',
      qualityLabel: `Hi-Res lossless container • ${bd || 'Unknown'}-bit / ${sr ? `${(sr / 1000).toFixed(1).replace(/\.0$/, '')} kHz` : 'Unknown sample rate'} (source provenance unknown)`,
    };
  }

  if (bd === 16 && sr === 44100) {
    return {
      compressionType: 'lossless',
      qualityTier: 'cd-quality',
      qualityLabel: 'CD-quality lossless container • 16-bit / 44.1 kHz (source provenance unknown)',
    };
  }

  return {
    compressionType: 'lossless',
    qualityTier: 'lossless',
    qualityLabel: `Lossless codec container${bd && sr ? ` • ${bd}-bit / ${(sr / 1000).toFixed(1).replace(/\.0$/, '')} kHz` : ''}${params.suspiciousUpsample ? ' (suspected upsample)' : ''} (source provenance unknown)`,
  };
}
