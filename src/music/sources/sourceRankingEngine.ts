import { isSafeAudioUrl } from '../../audio/sources/AudioSourceManager';
import type { Track } from '../../types/velora';
import {
  assessCandidateQuality,
  type AudioQualityAssessment,
} from '../quality/audioQualityAssessment';
import type { QualityPreferenceMode } from '../quality/qualitySelection';
import {
  evaluateRecordingIdentity,
  type RecordingIdentityAssessment,
} from './recordingIdentity';
import {
  sourceHealthTracker,
  type SourceHealthTracker,
} from './sourceHealthTracker';
import type { AudioSourceCandidate } from './types/source.types';

export interface RankedSourceCandidate {
  candidate: AudioSourceCandidate;
  identity: RecordingIdentityAssessment;
  quality: AudioQualityAssessment;
  inCooldown: boolean;
  identityScore: number;
  qualityScore: number;
  healthScore: number;
  totalScore: number;
  identityConfidence: number;
  editionMatch: boolean;
  codecConfidence: number;
  provenanceConfidence: number;
  reasons: string[];
}

export interface RankSourcesOptions {
  preference?: QualityPreferenceMode;
  healthTracker?: SourceHealthTracker;
  excludedUrls?: ReadonlySet<string>;
  includeCooldownCandidates?: boolean;
  nowMs?: number;
}

function computeIdentityScore(identity: RecordingIdentityAssessment): number {
  let score = identity.confidence * 10_000;
  if (identity.method === 'isrc') score += 3_000;
  else if (identity.method === 'musicbrainz-id') score += 2_000;
  score += identity.titleSimilarity * 400;
  score += identity.artistSimilarity * 300;
  score += identity.albumSimilarity * 200;
  if (identity.durationDiffSec !== null) {
    score -= Math.min(200, identity.durationDiffSec * 20);
  }
  return Math.round(score);
}

function computeQualityScore(
  quality: AudioQualityAssessment,
  preference: QualityPreferenceMode,
  isLocal: boolean
): number {
  if (preference === 'local-preferred') {
    const localBonus = isLocal ? 6_000 : 0;
    const base = quality.isVerifiedHiRes ? 1_200 : quality.isVerifiedLossless ? 1_000 : quality.isVerifiedLossy ? 500 : 100;
    return localBonus + base;
  }

  if (preference === 'lowest-latency') {
    // Minimal quality tiebreaker so health/latency dominates ranking cleanly.
    return quality.isVerifiedLossless ? 200 : quality.isVerifiedLossy ? 150 : 50;
  }

  if (preference === 'data-saving') {
    let score = quality.isVerifiedLossy ? 800 : quality.isVerifiedLossless ? 100 : 400;
    if (quality.bitrateKbps !== null) {
      // Lower bitrate ranks higher in explicit data-saving mode.
      score += Math.max(0, 600 - Math.min(600, quality.bitrateKbps));
    }
    if (quality.isSuspicious) score -= 500;
    return Math.round(score);
  }

  let score = 0;
  if (quality.isVerifiedHiRes) {
    score += preference === 'hi-res-preferred' ? 5_000 : 4_200;
  } else if (quality.isVerifiedLossless) {
    score += preference === 'lossless-preferred' ? 4_000 : 3_500;
  } else if (quality.isVerifiedLossy) {
    score += 1_500;
  } else if (quality.category === 'unverified-claim') {
    score += 300;
  } else if (quality.category === 'transcoded-claim') {
    score -= 1_000;
  }

  if (quality.bitDepth !== null) score += Math.min(quality.bitDepth, 32) * 15;
  if (quality.sampleRateHz !== null) score += Math.min(Math.round(quality.sampleRateHz / 1_000), 192) * 3;
  if (quality.bitrateKbps !== null) score += Math.min(quality.bitrateKbps, 3_000) * 0.25;
  if (quality.channels !== null && quality.channels >= 2) score += 40;

  return Math.round(score);
}

function computeHealthScore(
  providerId: string,
  tracker: SourceHealthTracker,
  nowMs: number
): { score: number; inCooldown: boolean; reason: string } {
  if (providerId === 'local-device') {
    return { score: 1_000, inCooldown: false, reason: 'Local device source.' };
  }
  const snapshot = tracker.getSnapshot().find((item) => item.providerId === providerId);
  const inCooldown = tracker.isInCooldown(providerId, nowMs);
  if (!snapshot) {
    return { score: 500, inCooldown: false, reason: 'No prior health failures.' };
  }
  if (inCooldown) {
    return { score: -2_000, inCooldown: true, reason: 'Provider temporarily in failure cooldown.' };
  }

  let score = 600 - snapshot.consecutiveFailures * 180;
  if (snapshot.lastLatencyMs !== null) {
    score += Math.max(0, 200 - Math.min(200, snapshot.lastLatencyMs / 25));
  }
  const total = snapshot.totalSuccesses + snapshot.totalFailures;
  if (total > 0) {
    score += (snapshot.totalSuccesses / total) * 150;
  }
  return {
    score: Math.round(score),
    inCooldown: false,
    reason: snapshot.consecutiveFailures > 0
      ? `Recent failures: ${snapshot.consecutiveFailures}.`
      : 'Healthy provider.',
  };
}

/**
 * Ranks every eligible playable candidate for a track.
 * Recording identity and edition accuracy strictly dominate audio quality so a higher-bitrate
 * wrong recording or wrong edition can never displace an exact match.
 */
export function rankSourceCandidatesForTrack(
  track: Track,
  candidates: AudioSourceCandidate[],
  options: RankSourcesOptions = {}
): RankedSourceCandidate[] {
  const preference = options.preference ?? 'highest-available';
  const tracker = options.healthTracker ?? sourceHealthTracker;
  const excludedUrls = options.excludedUrls ?? new Set<string>();
  const nowMs = options.nowMs ?? Date.now();
  const seenUrls = new Set<string>();
  const ranked: RankedSourceCandidate[] = [];

  for (const candidate of candidates) {
    if (!candidate.available || !candidate.streamUrl) continue;
    if (!isSafeAudioUrl(candidate.streamUrl)) continue;
    if (excludedUrls.has(candidate.streamUrl)) continue;
    if (seenUrls.has(candidate.streamUrl)) continue;

    const identity = evaluateRecordingIdentity(track, candidate);
    if (!identity.accepted) continue;

    const health = computeHealthScore(candidate.providerId, tracker, nowMs);
    if (health.inCooldown && !options.includeCooldownCandidates) continue;

    const quality = assessCandidateQuality(candidate);
    const isLocal = candidate.providerId === 'local-device' || candidate.sourceType === 'local-file' || candidate.sourceType === 'blob';
    const identityScore = computeIdentityScore(identity);
    const qualityScore = computeQualityScore(quality, preference, isLocal);
    const healthScore = preference === 'lowest-latency' ? health.score * 6 : health.score;
    // Scale identity weight so even max quality never overrides a stronger exact identity match.
    const totalScore = identityScore * 10 + qualityScore + healthScore;
    const provenanceConfidence =
      quality.provenanceStatus === 'verified-original'
        ? 1
        : quality.provenanceStatus === 'transcoded-from-lossy'
          ? 0
          : 0.5;

    seenUrls.add(candidate.streamUrl);
    ranked.push({
      candidate,
      identity,
      quality,
      inCooldown: health.inCooldown,
      identityScore,
      qualityScore,
      healthScore,
      totalScore,
      identityConfidence: identity.confidence,
      editionMatch: identity.editionMatch,
      codecConfidence: quality.confidence,
      provenanceConfidence,
      reasons: [
        `Identity: ${identity.method} (${Math.round(identity.confidence * 100)}%)`,
        `Edition match: ${identity.editionMatch ? 'exact' : 'mismatch'}`,
        `Quality: ${quality.honestLabel}`,
        `Provenance: ${quality.provenanceStatus}`,
        `Health: ${health.reason}`,
      ],
    });
  }

  return ranked.sort(
    (a, b) =>
      b.totalScore - a.totalScore ||
      a.candidate.providerId.localeCompare(b.candidate.providerId) ||
      a.candidate.id.localeCompare(b.candidate.id)
  );
}
