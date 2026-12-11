import type {
  MetadataFieldProvenance,
  MetadataMatchBreakdown,
  MetadataMatchCandidate,
  MetadataVerificationStatus,
  MusicBrainzSearchQuery,
  NormalizedRecordingMetadata,
} from '../types/metadata.types';
import { computeStringSimilarity, extractEditionTag } from '../utils/metadataNormalizer';
import { normalizeIsrc } from '../utils/metadataValidator';

export function classifyConfidence(score: number): MetadataVerificationStatus {
  if (score >= 0.92) return 'verified';
  if (score >= 0.78) return 'high_confidence';
  if (score >= 0.6) return 'probable';
  if (score >= 0.4) return 'needs_review';
  return 'unmatched';
}

export function scoreMetadataMatch(
  query: MusicBrainzSearchQuery,
  candidate: NormalizedRecordingMetadata
): MetadataMatchCandidate {
  const reasons: string[] = [];

  // Factor 1: ISRC exact match
  let isrcScore = 0;
  if (query.isrc) {
    const cleanQ = normalizeIsrc(query.isrc);
    if (candidate.isrcs.includes(cleanQ)) {
      isrcScore = 0.45;
      reasons.push(`Exact ISRC match (${cleanQ})`);
    }
  }

  // Factor 2: Recording MBID exact match
  let mbidScore = 0;
  if (query.recordingMbid && candidate.mbid === query.recordingMbid) {
    mbidScore = 0.45;
    reasons.push('Exact MusicBrainz recording ID match');
  }

  // Factor 3: Title similarity (comparing cleaned base titles AND honoring edition differences)
  let titleScore = 0;
  let editionPenalty = 0;
  if (query.title) {
    const sim = computeStringSimilarity(query.title, candidate.title);
    titleScore = sim * 0.35;
    if (sim >= 0.88) reasons.push('Strong track title match');

    const queryEdition = extractEditionTag(query.title);
    if (queryEdition !== candidate.editionTag) {
      // Distinguish studio vs live/remastered/acoustic versions instead of silently conflating
      editionPenalty = 0.14;
      reasons.push(
        `Edition differs (${queryEdition ?? 'Standard'} vs ${candidate.editionTag ?? 'Standard'})`
      );
    }
  }

  // Factor 4: Primary artist match
  let artistScore = 0;
  if (query.artist) {
    const sim = Math.max(
      computeStringSimilarity(query.artist, candidate.primaryArtist),
      computeStringSimilarity(query.artist, candidate.artistName)
    );
    artistScore = sim * 0.28;
    if (sim >= 0.85) reasons.push('Primary artist verified');
  }

  // Factor 5: Album / Release match
  let albumScore = 0;
  if (query.album && candidate.albumTitle) {
    const sim = computeStringSimilarity(query.album, candidate.albumTitle);
    albumScore = sim * 0.12;
    if (sim >= 0.8) reasons.push('Release album aligned');
  }

  // Factor 6: Duration closeness (+/- 3s gets full credit; > 15s reduces score)
  let durationScore = 0;
  if (query.durationSec && candidate.durationSec) {
    const diff = Math.abs(query.durationSec - candidate.durationSec);
    if (diff <= 3) {
      durationScore = 0.12;
      reasons.push('Duration matched within 3s');
    } else if (diff <= 10) {
      durationScore = 0.06;
    } else {
      durationScore = -0.08;
    }
  }

  // Factor 7: Release date present boost
  const dateScore = candidate.primaryRelease?.releaseDate ? 0.03 : 0;

  // Compute total score normalized to [0, 1] depending on provided signals
  let maxPossible = 0;
  if (query.isrc) maxPossible += 0.45;
  if (query.recordingMbid) maxPossible += 0.45;
  if (query.title) maxPossible += 0.35;
  if (query.artist) maxPossible += 0.28;
  if (query.album) maxPossible += 0.12;
  if (query.durationSec && candidate.durationSec) maxPossible += 0.12;
  maxPossible = Math.max(maxPossible, 0.5);

  const rawSum =
    isrcScore +
    mbidScore +
    titleScore +
    artistScore +
    albumScore +
    durationScore +
    dateScore -
    editionPenalty;

  const confidence = Math.max(0, Math.min(1, Number((rawSum / maxPossible).toFixed(3))));
  const status = classifyConfidence(confidence);

  const breakdown: MetadataMatchBreakdown = {
    isrcScore,
    mbidScore,
    titleScore,
    artistScore,
    albumScore,
    durationScore,
    dateScore,
    editionPenalty,
  };

  return {
    recording: candidate,
    confidence,
    status,
    breakdown,
    matchReasons: reasons,
  };
}

export class MetadataMerger {
  public mergeWithUserPriority(
    existing: Partial<NormalizedRecordingMetadata>,
    incoming: NormalizedRecordingMetadata,
    confidence: number
  ): NormalizedRecordingMetadata {
    const userProtected = new Set(existing.userSuppliedFields ?? []);
    const status = classifyConfidence(confidence);
    const provenance: Record<string, MetadataFieldProvenance> = {
      ...(existing.provenance ?? {}),
    };

    const chooseField = <K extends keyof NormalizedRecordingMetadata>(
      field: K,
      existingVal: NormalizedRecordingMetadata[K] | undefined,
      incomingVal: NormalizedRecordingMetadata[K]
    ): NormalizedRecordingMetadata[K] => {
      if (userProtected.has(String(field)) && existingVal !== undefined && existingVal !== null && existingVal !== '') {
        return existingVal;
      }
      if (incomingVal !== undefined && incomingVal !== null && incomingVal !== '') {
        const prevProv = provenance[String(field)];
        if (!prevProv || prevProv.provider !== 'user') {
          provenance[String(field)] = {
            field: String(field),
            provider: incoming.provider,
            retrievedAtIso: incoming.retrievedAtIso,
            originalValue:
              typeof incomingVal === 'string' || typeof incomingVal === 'number'
                ? incomingVal
                : JSON.stringify(incomingVal),
            normalizedValue:
              typeof incomingVal === 'string' || typeof incomingVal === 'number'
                ? incomingVal
                : JSON.stringify(incomingVal),
            verificationStatus: status,
            confidence,
          };
        }
        return incomingVal;
      }
      return (existingVal ?? incomingVal) as NormalizedRecordingMetadata[K];
    };

    return {
      ...incoming,
      title: chooseField('title', existing.title, incoming.title),
      normalizedTitle: chooseField('normalizedTitle', existing.normalizedTitle, incoming.normalizedTitle),
      artistName: chooseField('artistName', existing.artistName, incoming.artistName),
      primaryArtist: chooseField('primaryArtist', existing.primaryArtist, incoming.primaryArtist),
      albumTitle: chooseField('albumTitle', existing.albumTitle, incoming.albumTitle),
      durationSec: chooseField('durationSec', existing.durationSec, incoming.durationSec),
      primaryIsrc: chooseField('primaryIsrc', existing.primaryIsrc, incoming.primaryIsrc),
      isrcs: Array.from(new Set([...(existing.isrcs ?? []), ...incoming.isrcs])),
      genres:
        incoming.genres.length > 0 ? incoming.genres : (existing.genres ?? []),
      releases:
        incoming.releases.length > 0 ? incoming.releases : (existing.releases ?? []),
      provenance,
      userSuppliedFields: Array.from(userProtected),
    };
  }
}

export const metadataMerger = new MetadataMerger();
