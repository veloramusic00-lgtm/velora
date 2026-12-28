import type { AppSettings } from '../../types/velora';
import type { AudioSourceCandidate } from '../sources/types/source.types';

export type QualityPreferenceMode =
  | 'automatic'
  | 'highest-available'
  | 'lossless-preferred'
  | 'hi-res-preferred'
  | 'data-saving'
  | 'lowest-latency'
  | 'local-preferred';

export function mapSettingsQualityPreference(
  preference?: AppSettings['playback']['defaultQualityPreference']
): QualityPreferenceMode {
  switch (preference) {
    case 'High Resolution (Demo)':
      return 'hi-res-preferred';
    case 'Lossless Preferred':
    case 'Lossless (Demo)':
      return 'lossless-preferred';
    case 'Balanced (AAC/Opus)':
      return 'data-saving';
    case 'High Quality':
    default:
      return 'highest-available';
  }
}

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

export function isVerifiedHiRes(candidate: AudioSourceCandidate): boolean {
  if (!isVerifiedLossless(candidate)) return false;
  const sr = candidate.quality?.sampleRateHz ?? 0;
  const bd = candidate.quality?.bitDepth ?? 0;
  return sr >= 88_200 || (bd >= 24 && sr >= 48_000);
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
 * Ranks eligible audio source candidates according to the requested quality preference.
 * In `data-saving`, prefers lossy/lower-bitrate streams; otherwise prioritizes verified
 * lossless sources first, then verified lossy, then bit depth / sample rate / bitrate.
 */
export function rankCandidatesForQualityPreference(
  candidates: AudioSourceCandidate[],
  preference: QualityPreferenceMode = 'highest-available'
): AudioSourceCandidate[] {
  const eligible = candidates.filter(isEligibleCandidate);
  if (preference === 'data-saving') {
    return [...eligible].sort((a, b) => {
      const aLossless = isVerifiedLossless(a) ? 1 : 0;
      const bLossless = isVerifiedLossless(b) ? 1 : 0;
      if (aLossless !== bLossless) return aLossless - bLossless;
      const aRate = a.quality?.bitrateKbps ?? Number.MAX_SAFE_INTEGER;
      const bRate = b.quality?.bitrateKbps ?? Number.MAX_SAFE_INTEGER;
      return aRate - bRate;
    });
  }
  return [...eligible].sort((a, b) => qualityScore(b) - qualityScore(a));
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
  const ranked = rankCandidatesForQualityPreference(candidates, preference);
  if (ranked.length === 0) {
    return {
      candidate: null,
      verifiedLossless: false,
      isFallback: false,
      reason: 'No eligible playable audio source is available.',
    };
  }

  const best = ranked[0];
  if (preference === 'data-saving') {
    return {
      candidate: best,
      verifiedLossless: isVerifiedLossless(best),
      isFallback: false,
      reason: best.quality?.bitrateKbps
        ? `Selected lower-bitrate stream (${best.quality.bitrateKbps} kbps) for data saving.`
        : 'Selected available stream for data saving.',
    };
  }

  const bestIsVerifiedLossless = isVerifiedLossless(best);
  const bestIsVerifiedHiRes = isVerifiedHiRes(best);

  if (preference === 'hi-res-preferred' && !bestIsVerifiedHiRes) {
    return {
      candidate: best,
      verifiedLossless: bestIsVerifiedLossless,
      isFallback: true,
      reason: bestIsVerifiedLossless
        ? 'No verified Hi-Res source was available; returning verified lossless source.'
        : 'No verified Hi-Res or lossless source was available; returning the highest-ranked available stream.',
    };
  }

  if (preference === 'lossless-preferred' && !bestIsVerifiedLossless) {
    return {
      candidate: best,
      verifiedLossless: false,
      isFallback: true,
      reason: 'No verified lossless source was available; returning the highest-ranked available stream.',
    };
  }

  if (bestIsVerifiedHiRes) {
    return {
      candidate: best,
      verifiedLossless: true,
      isFallback: false,
      reason: 'Selected verified Hi-Res lossless source.',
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
