import type { AudioSourceCandidate } from '../sources/types/source.types';
import type { QualityVersionOption } from './Quality.types';
import { compareQualityVersions } from './QualityComparison';
import { isVerifiedHiRes, type QualityPreferenceMode } from './qualitySelection';

export type NegotiationOutcome =
  | 'negotiated-exact'
  | 'negotiated-fallback'
  | 'unverified-claim'
  | 'unavailable';

export interface QualityEvidenceSnapshot {
  codec: string | null;
  format: string | null;
  sampleRateHz: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  isLossless: boolean;
  verifiedBySignature: boolean;
}

export interface QualityNegotiationResult {
  outcome: NegotiationOutcome;
  selectedVersion: QualityVersionOption | null;
  evidence: QualityEvidenceSnapshot;
  reason: string;
}

function evidenceFromCandidate(candidate: AudioSourceCandidate): QualityEvidenceSnapshot {
  const q = candidate.quality;
  return {
    codec: q?.codec ?? null,
    format: q?.format ?? null,
    sampleRateHz: q?.sampleRateHz ?? null,
    bitDepth: q?.bitDepth ?? null,
    bitrateKbps: q?.bitrateKbps ?? null,
    isLossless: q?.isLossless === true,
    verifiedBySignature: q?.verifiedBySignature === true,
  };
}

function evidenceFromVersion(
  version: QualityVersionOption,
  verifiedBySignature: boolean
): QualityEvidenceSnapshot {
  return {
    codec: version.codec ?? null,
    format: version.formatLabel ?? null,
    sampleRateHz: version.sampleRateHz ?? null,
    bitDepth: version.bitDepth ?? null,
    bitrateKbps: version.bitrateKbps ?? null,
    isLossless: version.isLossless === true,
    verifiedBySignature,
  };
}

/**
 * Negotiates the best version offered by a specific provider candidate while preserving
 * genuine codec, bitrate, sample rate, and bit depth evidence.
 */
export function negotiateProviderQuality(
  candidate: AudioSourceCandidate,
  preference: QualityPreferenceMode = 'highest-available'
): QualityNegotiationResult {
  if (!candidate.available || !candidate.streamUrl) {
    return {
      outcome: 'unavailable',
      selectedVersion: null,
      evidence: evidenceFromCandidate(candidate),
      reason: candidate.unavailableReason ?? 'Provider candidate is not playable.',
    };
  }

  const versions = candidate.availableVersions ?? [];
  const candidateVerified = candidate.quality?.verifiedBySignature === true;

  if (versions.length === 0) {
    const evidence = evidenceFromCandidate(candidate);
    if (preference === 'hi-res-preferred' && !isVerifiedHiRes(candidate)) {
      return {
        outcome: evidence.isLossless && !evidence.verifiedBySignature ? 'unverified-claim' : 'negotiated-fallback',
        selectedVersion: null,
        evidence,
        reason: evidence.isLossless && !evidence.verifiedBySignature
          ? 'Provider claims lossless audio without signature verification.'
          : 'No verified Hi-Res version offered; keeping best available candidate stream.',
      };
    }
    if (preference === 'lossless-preferred' && !(evidence.isLossless && evidence.verifiedBySignature)) {
      return {
        outcome: evidence.isLossless && !evidence.verifiedBySignature ? 'unverified-claim' : 'negotiated-fallback',
        selectedVersion: null,
        evidence,
        reason: evidence.isLossless && !evidence.verifiedBySignature
          ? 'Provider claims lossless audio without signature verification.'
          : 'No verified lossless version offered; keeping best available candidate stream.',
      };
    }
    return {
      outcome: evidence.isLossless && !evidence.verifiedBySignature ? 'unverified-claim' : 'negotiated-exact',
      selectedVersion: null,
      evidence,
      reason: evidence.verifiedBySignature
        ? 'Preserved provider stream with signature-verified quality evidence.'
        : 'Using provider stream with unverified metadata.',
    };
  }

  const ranked = compareQualityVersions(versions);
  if (preference === 'data-saving') {
    const lossyFirst = [...ranked].sort((a, b) => {
      if (a.isLossless !== b.isLossless) return Number(a.isLossless) - Number(b.isLossless);
      return (a.bitrateKbps ?? Number.MAX_SAFE_INTEGER) - (b.bitrateKbps ?? Number.MAX_SAFE_INTEGER);
    });
    const chosen = lossyFirst[0];
    return {
      outcome: 'negotiated-exact',
      selectedVersion: chosen,
      evidence: evidenceFromVersion(chosen, candidateVerified),
      reason: `Negotiated ${chosen.formatLabel} version for data saving.`,
    };
  }

  const top = ranked[0];
  const wantsLossless = preference === 'lossless-preferred' || preference === 'hi-res-preferred';
  const meetsHiRes =
    top.isLossless &&
    ((top.sampleRateHz ?? 0) >= 88_200 || ((top.bitDepth ?? 0) >= 24 && (top.sampleRateHz ?? 0) >= 48_000));

  if (preference === 'hi-res-preferred' && !meetsHiRes) {
    return {
      outcome: 'negotiated-fallback',
      selectedVersion: top,
      evidence: evidenceFromVersion(top, candidateVerified),
      reason: `No Hi-Res version offered; selected ${top.formatLabel}.`,
    };
  }
  if (wantsLossless && !top.isLossless) {
    return {
      outcome: 'negotiated-fallback',
      selectedVersion: top,
      evidence: evidenceFromVersion(top, candidateVerified),
      reason: `No lossless version offered; selected ${top.formatLabel}.`,
    };
  }
  if (top.isLossless && !candidateVerified) {
    return {
      outcome: 'unverified-claim',
      selectedVersion: top,
      evidence: evidenceFromVersion(top, false),
      reason: `Provider lists ${top.formatLabel}, pending binary signature verification.`,
    };
  }

  return {
    outcome: 'negotiated-exact',
    selectedVersion: top,
    evidence: evidenceFromVersion(top, candidateVerified),
    reason: `Negotiated ${top.formatLabel} version.`,
  };
}
