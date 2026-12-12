export type CompressionType = 'lossless' | 'lossy' | 'unknown';

export type QualityTier = 'hi-res' | 'cd-quality' | 'lossless' | 'lossy' | 'unknown';

export type AcquisitionQualityMode = 'best-available' | 'lossless-priority' | 'hi-res-priority';

export type BitrateMode =
  | 'CBR'
  | 'VBR'
  | 'uncompressed'
  | 'variable-lossless'
  | 'unknown';

export interface EmbeddedAudioTags {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  isrc?: string;
  year?: string;
  trackNumber?: number;
  encoder?: string;
  embeddedArtworkDataUrl?: string | null;
  embeddedArtworkMime?: string | null;
}

export interface TechnicalPropertiesSnapshot {
  format: string;
  codec: string;
  container: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  channels: number | null;
  bitrateKbps: number | null;
  durationSec: number | null;
  fileSizeBytes: number | null;
}

export interface AudioQualityReport {
  reportedProperties: TechnicalPropertiesSnapshot;
  verifiedProperties: Partial<TechnicalPropertiesSnapshot>;
  estimatedProperties: Partial<TechnicalPropertiesSnapshot>;
  compressionType: CompressionType;
  qualityTier: QualityTier;
  bitrateMode: BitrateMode;
  encoder?: string;
  isLossless: boolean;
  verifiedBySignature: boolean;
  suspiciousUpsample: boolean;
  suspiciousReasons: string[];
  embeddedTags: EmbeddedAudioTags;
  qualityLabel: string;
}

export interface QualityVersionOption {
  id: string;
  formatLabel: string;
  codec: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  fileSizeBytes: number | null;
  isLossless: boolean;
  tier: QualityTier;
  downloadUrl?: string | null;
  downloadEligible: boolean;
  licenseNote?: string;
}
