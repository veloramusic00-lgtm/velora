import type { AudioSourceCandidate } from '../sources/types/source.types';

export type QualityPreferenceMode =
  | 'automatic'
  | 'highest-available'
  | 'lossless-preferred'
  | 'data-saving';

export interface QualitySelectionResult {
  candidate: AudioSourceCandidate | null;
  verifiedLossless: boolean;
  isFallback: boolean;
  reason: string;
}

function isEligibleCandidate(candidate: AudioSourceCandidate): boolean {
  return candidate.available && Boolean(candidate.streamUrl);
}

function isVerifiedLossless(candidate: AudioSourceCandidate): boolean {
  return candidate.quality?.verifiedBySignature === true && candidate.quality?.isLossless === true;
}

function qualityScore(candidate: AudioSourceCandidate): number {
  const q = candidate.quality;
  if (!q) return 0;

  let score = 0;
  // Only verified lossless sources receive the lossless bonus; unverified claims are not elevated.
  if (q.verifiedBySignature === true && q.isLossless === true) {
    score += 10_000;
  } else if (q.verifiedBySignature === true) {
    score += 1_000;
  }

  if (typeof q.bitDepth === 'number' && q.bitDepth > 0) {
    score += q.bitDepth * 20;
  }
  if (typeof q.sampleRateHz === 'number' && q.sampleRateHz > 0) {
    score += Math.round(q.sampleRateHz / 1_000);
  }
  if (typeof q.bitrateKbps === 'number' && q.bitrateKbps > 0) {
    score += Math.min(q.bitrateKbps, 2_000);
  }

  return score;
}

/**
 * Selects the best eligible audio source candidate for the user's quality preference.
 * Never labels unverified remote sources as lossless, and reports explicitly when falling
 * back from a lossless-preferred request.
 */
export function selectBestCandidateForQualityPreference(
  candidates: AudioSourceCandidate[],
  preference: QualityPreferenceMode
): QualitySelectionResult {
  const eligible = candidates.filter(isEligibleCandidate);
  if (eligible.length === 0) {
    return {
      candidate: null,
      verifiedLossless: false,
      isFallback: false,
      reason: 'No eligible playable audio source is available.',
    };
  }

  if (preference === 'data-saving') {
    const sortedByLowestBitrate = [...eligible].sort((a, b) => {
      const aLossy = isVerifiedLossless(a) ? 1 : 0;
      const bLossy = isVerifiedLossless(b) ? 1 : 0;
      if (aLossy !== bLossy) return aLossy - bLossy;
      const aRate = a.quality?.bitrateKbps ?? Number.MAX_SAFE_INTEGER;
      const bRate = b.quality?.bitrateKbps ?? Number.MAX_SAFE_INTEGER;
      return aRate - bRate;
    });
    const chosen = sortedByLowestBitrate[0];
    return {
      candidate: chosen,
      verifiedLossless: isVerifiedLossless(chosen),
      isFallback: false,
      reason: chosen.quality?.bitrateKbps
        ? `Selected lower-bitrate stream (${chosen.quality.bitrateKbps} kbps) for data saving.`
        : 'Selected available stream for data saving.',
    };
  }

  const ranked = [...eligible].sort((a, b) => qualityScore(b) - qualityScore(a));
  const best = ranked[0];
  const bestIsVerifiedLossless = isVerifiedLossless(best);

  if (preference === 'lossless-preferred' && !bestIsVerifiedLossless) {
    return {
      candidate: best,
      verifiedLossless: false,
      isFallback: true,
      reason: 'No verified lossless source was available; returning the highest-ranked available stream.',
    };
  }

  if (bestIsVerifiedLossless) {
    return {
      candidate: best,
      verifiedLossless: true,
      isFallback: false,
      reason: 'Selected verified lossless source.',
    };
  }

  return {
    candidate: best,
    verifiedLossless: false,
    isFallback: false,
    reason: preference === 'highest-available'
      ? 'Selected highest-ranked available stream (unverified as lossless).'
      : 'Selected best available stream.',
  };
}
