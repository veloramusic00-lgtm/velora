import type { AudioSourceCandidate } from '../sources/types/source.types';

export type AssessedFormatCategory =
  | 'verified-flac'
  | 'verified-wav'
  | 'verified-alac'
  | 'verified-aac'
  | 'verified-mp3'
  | 'verified-lossless-other'
  | 'verified-lossy-other'
  | 'transcoded-claim'
  | 'corrupt-or-malformed'
  | 'unverified-claim'
  | 'unknown';

export type LosslessProvenanceStatus =
  | 'verified-original'
  | 'transcoded-from-lossy'
  | 'unknown';

export interface QualityAssessmentProvenance {
  transcodedFromLossy?: boolean;
  suspiciousUpsample?: boolean;
  malformedHeader?: boolean;
  originalProvenanceVerified?: boolean;
  sourceNotes?: string[];
}

export interface AudioQualityAssessment {
  category: AssessedFormatCategory;
  isVerifiedLossless: boolean;
  isVerifiedHiRes: boolean;
  isVerifiedLossy: boolean;
  isSuspicious: boolean;
  provenanceStatus: LosslessProvenanceStatus;
  containerVerified: boolean;
  confidence: number;
  format: string | null;
  codec: string | null;
  sampleRateHz: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  channels: number | null;
  warnings: string[];
  honestLabel: string;
}

const LOSSLESS_NAMES = new Set(['FLAC', 'WAV', 'PCM', 'AIFF', 'ALAC']);

function normalizeFormatToken(value?: string | null): string {
  return (value ?? '').trim().toUpperCase();
}

/**
 * Centralized, evidence-based audio quality assessment.
 * - Never infers genuine lossless quality from extensions, MIME declarations, or provider labels alone.
 * - Never rejects a valid FLAC solely because of a low bitrate (quiet/minimalist/mono FLAC can legitimately be < 200 kbps).
 * - Separates verified technical container/codec properties from original recording provenance.
 */
export function assessCandidateQuality(
  candidate: AudioSourceCandidate,
  provenance: QualityAssessmentProvenance = {}
): AudioQualityAssessment {
  const q = candidate.quality;
  const format = q?.format?.trim() || null;
  const codec = q?.codec?.trim() || null;
  const sampleRateHz =
    typeof q?.sampleRateHz === 'number' && Number.isFinite(q.sampleRateHz) && q.sampleRateHz > 0
      ? q.sampleRateHz
      : null;
  const bitDepth =
    typeof q?.bitDepth === 'number' && Number.isFinite(q.bitDepth) && q.bitDepth > 0
      ? q.bitDepth
      : null;
  const bitrateKbps =
    typeof q?.bitrateKbps === 'number' && Number.isFinite(q.bitrateKbps) && q.bitrateKbps > 0
      ? q.bitrateKbps
      : null;
  const channels =
    typeof q?.channels === 'number' && Number.isFinite(q.channels) && q.channels > 0
      ? q.channels
      : null;

  const upperFormat = normalizeFormatToken(format);
  const upperCodec = normalizeFormatToken(codec);
  const mime = (candidate.mimeType ?? '').toLowerCase();
  const warnings: string[] = [...(provenance.sourceNotes ?? [])];

  if (provenance.malformedHeader) {
    warnings.push('Stream header is malformed or corrupt.');
    return {
      category: 'corrupt-or-malformed',
      isVerifiedLossless: false,
      isVerifiedHiRes: false,
      isVerifiedLossy: false,
      isSuspicious: true,
      provenanceStatus: 'unknown',
      containerVerified: false,
      confidence: 0,
      format,
      codec,
      sampleRateHz,
      bitDepth,
      bitrateKbps,
      channels,
      warnings,
      honestLabel: format ? `${format} (Corrupt / Malformed Header)` : 'Corrupt / Malformed Stream',
    };
  }

  const verifiedBySignature = q?.verifiedBySignature === true;
  const claimedLossless =
    q?.isLossless === true ||
    LOSSLESS_NAMES.has(upperFormat) ||
    upperCodec.includes('FLAC') ||
    upperCodec.includes('ALAC') ||
    upperCodec.includes('LINEAR PCM') ||
    mime.includes('flac') ||
    mime.includes('alac');

  if (provenance.transcodedFromLossy || provenance.suspiciousUpsample) {
    if (provenance.transcodedFromLossy) {
      warnings.push('Source provenance indicates transcoding from a lossy master; not genuine lossless.');
    }
    if (provenance.suspiciousUpsample) {
      warnings.push('Source flagged for suspicious upsampling or zero-padded bit depth.');
    }
    return {
      category: 'transcoded-claim',
      isVerifiedLossless: false,
      isVerifiedHiRes: false,
      isVerifiedLossy: false,
      isSuspicious: true,
      provenanceStatus: provenance.transcodedFromLossy ? 'transcoded-from-lossy' : 'unknown',
      containerVerified: verifiedBySignature,
      confidence: 0.15,
      format,
      codec,
      sampleRateHz,
      bitDepth,
      bitrateKbps,
      channels,
      warnings,
      honestLabel: provenance.transcodedFromLossy
        ? `${format ?? 'Audio'} (Transcoded from Lossy)`
        : `${format ?? 'Audio'} (Suspected Upsample)`,
    };
  }

  if (!verifiedBySignature) {
    if (claimedLossless || format || codec) {
      warnings.push(
        claimedLossless
          ? 'Lossless format is reported by metadata/label only and is not verified by file signature.'
          : 'Audio format metadata is unverified by file signature.'
      );
      return {
        category: 'unverified-claim',
        isVerifiedLossless: false,
        isVerifiedHiRes: false,
        isVerifiedLossy: false,
        isSuspicious: false,
        provenanceStatus: 'unknown',
        containerVerified: false,
        confidence: 0.35,
        format,
        codec,
        sampleRateHz,
        bitDepth,
        bitrateKbps,
        channels,
        warnings,
        honestLabel: claimedLossless
          ? `${format ?? codec ?? 'Audio'} (Claimed Lossless — Unverified)`
          : `${format ?? codec ?? 'Audio'} (Unverified)`,
      };
    }

    return {
      category: 'unknown',
      isVerifiedLossless: false,
      isVerifiedHiRes: false,
      isVerifiedLossy: false,
      isSuspicious: false,
      provenanceStatus: 'unknown',
      containerVerified: false,
      confidence: 0.1,
      format: null,
      codec: null,
      sampleRateHz,
      bitDepth,
      bitrateKbps,
      channels,
      warnings: [...warnings, 'No verified codec or quality metadata available.'],
      honestLabel: 'Unknown Quality',
    };
  }

  if (q?.isLossless === true) {
    const provenanceStatus: LosslessProvenanceStatus = provenance.originalProvenanceVerified
      ? 'verified-original'
      : 'unknown';
    const isHiRes =
      (sampleRateHz ?? 0) >= 88_200 || ((bitDepth ?? 0) >= 24 && (sampleRateHz ?? 0) >= 48_000);
    const category: AssessedFormatCategory =
      upperFormat === 'FLAC' || upperCodec.includes('FLAC')
        ? 'verified-flac'
        : upperFormat === 'WAV' || upperCodec.includes('PCM')
          ? 'verified-wav'
          : upperFormat === 'ALAC' || upperCodec.includes('ALAC')
            ? 'verified-alac'
            : 'verified-lossless-other';
    const labelBase =
      category === 'verified-flac'
        ? 'Verified FLAC'
        : category === 'verified-wav'
          ? 'Verified WAV'
          : category === 'verified-alac'
            ? 'Verified ALAC'
            : 'Verified Lossless';
    const ratePart =
      bitDepth && sampleRateHz
        ? ` • ${bitDepth}-bit / ${(sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`
        : '';
    const provPart = provenanceStatus === 'unknown' ? ' (provenance unknown)' : '';
    return {
      category,
      isVerifiedLossless: true,
      isVerifiedHiRes: isHiRes,
      isVerifiedLossy: false,
      isSuspicious: false,
      provenanceStatus,
      containerVerified: true,
      confidence: provenanceStatus === 'verified-original' ? 1 : 0.9,
      format,
      codec,
      sampleRateHz,
      bitDepth,
      bitrateKbps,
      channels,
      warnings,
      honestLabel: `${isHiRes ? `${labelBase} Hi-Res` : labelBase}${ratePart}${provPart}`,
    };
  }

  const isMp3 = upperFormat === 'MP3' || upperCodec.includes('MP3') || upperCodec.includes('MPEG');
  const isAac = upperFormat === 'AAC' || upperFormat === 'M4A' || upperCodec.includes('AAC');
  const category: AssessedFormatCategory = isMp3
    ? 'verified-mp3'
    : isAac
      ? 'verified-aac'
      : 'verified-lossy-other';
  const labelBase = isMp3
    ? 'Verified MP3'
    : isAac
      ? 'Verified AAC'
      : `Verified ${format ?? codec ?? 'Lossy'}`;

  return {
    category,
    isVerifiedLossless: false,
    isVerifiedHiRes: false,
    isVerifiedLossy: true,
    isSuspicious: false,
    provenanceStatus: 'unknown',
    containerVerified: true,
    confidence: 0.85,
    format,
    codec,
    sampleRateHz,
    bitDepth,
    bitrateKbps,
    channels,
    warnings,
    honestLabel: `${labelBase}${bitrateKbps ? ` • ${bitrateKbps} kbps` : ''} (Lossy)`,
  };
}
