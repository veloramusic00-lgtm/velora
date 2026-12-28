import type { NormalizedRecordingMetadata } from '../types/metadata.types';
import type { AudioSourceCandidate } from '../../sources/types/source.types';
import {
  rankCandidatesForQualityPreference,
  type QualityPreferenceMode,
} from '../../quality/qualitySelection';
import {
  computeStringSimilarity,
  normalizeSearchKey,
} from '../utils/metadataNormalizer';
import { validateIsrc } from '../utils/metadataValidator';
import { extractEditionVariantSignature } from '../../sources/recordingIdentity';

export type MetadataSourceMatchMethod =
  | 'isrc'
  | 'musicbrainz-id'
  | 'title-artist-duration'
  | 'none';

export interface MatchedMetadataRecording {
  recording: NormalizedRecordingMetadata;
  matchedCandidate: AudioSourceCandidate | null;
  alternativeCandidates: AudioSourceCandidate[];
  playable: boolean;
  matchMethod: MetadataSourceMatchMethod;
}

function normalizedEdition(title: string, explicitEdition?: string | null): string {
  return extractEditionVariantSignature(title, explicitEdition);
}

function isPlayableCandidate(candidate: AudioSourceCandidate): boolean {
  return Boolean(candidate.available && candidate.streamUrl);
}

const MATCH_PRIORITY: Record<Exclude<MetadataSourceMatchMethod, 'none'>, number> = {
  isrc: 3,
  'musicbrainz-id': 2,
  'title-artist-duration': 1,
};

/**
 * Matches metadata-only recordings to eligible playable audio candidates without
 * falsely marking unmatched metadata recordings as playable or collapsing distinct editions.
 * Retains all matching alternative sources ordered by the requested quality preference.
 */
export function matchMetadataRecordingsToSources(
  recordings: NormalizedRecordingMetadata[],
  candidates: AudioSourceCandidate[],
  qualityPreference: QualityPreferenceMode = 'highest-available'
): MatchedMetadataRecording[] {
  const playableCandidates = candidates.filter(isPlayableCandidate);

  return recordings.map((recording) => {
    const recEdition = normalizedEdition(recording.title, recording.editionTag);
    const recIsrcValues = [
      ...(recording.primaryIsrc ? [recording.primaryIsrc] : []),
      ...(recording.isrcs ?? []),
    ]
      .map((code) => validateIsrc(code))
      .filter((check) => check.valid && check.normalized)
      .map((check) => check.normalized!);
    const recIsrcSet = new Set(recIsrcValues);

    const matched: Array<{
      candidate: AudioSourceCandidate;
      method: Exclude<MetadataSourceMatchMethod, 'none'>;
    }> = [];

    for (const candidate of playableCandidates) {
      const candEdition = normalizedEdition(candidate.title);
      // Never cross-match standard, live, remix, acoustic, or remastered editions.
      if (recEdition !== candEdition) continue;

      const candIsrc = validateIsrc(candidate.isrc);
      if (candIsrc.valid && candIsrc.normalized && recIsrcSet.has(candIsrc.normalized)) {
        matched.push({ candidate, method: 'isrc' });
        continue;
      }

      if (recording.mbid && candidate.mbRecordingId && recording.mbid === candidate.mbRecordingId) {
        matched.push({ candidate, method: 'musicbrainz-id' });
        continue;
      }

      const titleSim = computeStringSimilarity(recording.title, candidate.title);
      const artistMatch =
        normalizeSearchKey(recording.artistName) === normalizeSearchKey(candidate.artistName);
      const durationOk =
        !recording.durationSec ||
        recording.durationSec <= 0 ||
        candidate.durationSec == null ||
        Math.abs(recording.durationSec - candidate.durationSec) <=
          Math.max(3, recording.durationSec * 0.02);

      if (titleSim >= 0.96 && artistMatch && durationOk) {
        matched.push({ candidate, method: 'title-artist-duration' });
      }
    }

    if (matched.length === 0) {
      return {
        recording,
        matchedCandidate: null,
        alternativeCandidates: [],
        playable: false,
        matchMethod: 'none',
      };
    }

    const bestMethod = matched.reduce<Exclude<MetadataSourceMatchMethod, 'none'>>(
      (acc, cur) => (MATCH_PRIORITY[cur.method] > MATCH_PRIORITY[acc] ? cur.method : acc),
      matched[0].method
    );

    const ranked = rankCandidatesForQualityPreference(
      matched.map((m) => m.candidate),
      qualityPreference
    );

    return {
      recording,
      matchedCandidate: ranked[0] ?? null,
      alternativeCandidates: ranked.slice(1),
      playable: Boolean(ranked[0]),
      matchMethod: bestMethod,
    };
  });
}
