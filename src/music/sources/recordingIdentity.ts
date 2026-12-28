import type { Track } from '../../types/velora';
import {
  computeStringSimilarity,
  extractEditionTag,
  normalizeSearchKey,
  stripEditionAndFeaturing,
} from '../metadata/utils/metadataNormalizer';
import { validateIsrc } from '../metadata/utils/metadataValidator';
import type { AudioSourceCandidate } from './types/source.types';

export type RecordingMatchMethod =
  | 'isrc'
  | 'musicbrainz-id'
  | 'exact-metadata'
  | 'rejected';

export interface RecordingIdentityAssessment {
  accepted: boolean;
  confidence: number;
  method: RecordingMatchMethod;
  editionMatch: boolean;
  expectedEdition: string;
  candidateEdition: string;
  titleSimilarity: number;
  artistSimilarity: number;
  albumSimilarity: number;
  durationDiffSec: number | null;
  rejectionReason?: string;
}

// Keep every meaningful edition/version distinct so wrong versions never cross-match.
const VARIANT_TOKEN_RE =
  /\b(?:live|remix(?:ed)?|cover|acoustic|radio edit|instrumental|demo|karaoke|remaster(?:ed)?(?:\s+\d{4})?|unplugged|alternate mix|extended mix|clean|explicit|sped up|slowed|reverb|mono|stereo|deluxe|reprise|vip|dub|club mix|orchestral)\b/g;

export function extractEditionVariantSignature(
  title: string,
  explicitEdition?: string | null
): string {
  const tokens = new Set<string>();
  const explicit = (explicitEdition ?? '').trim().toLowerCase();
  if (explicit) tokens.add(normalizeSearchKey(explicit));

  const tag = extractEditionTag(title);
  if (tag) tokens.add(normalizeSearchKey(tag));

  const normalizedTitle = normalizeSearchKey(title);
  const matched = normalizedTitle.match(VARIANT_TOKEN_RE);
  if (matched) {
    for (const token of matched) {
      // Collapse "remastered 2020" -> "remastered" while keeping "remastered" distinct from studio.
      if (token.startsWith('remaster')) {
        tokens.add('remastered');
      } else {
        tokens.add(token);
      }
    }
  }

  return [...tokens].filter(Boolean).sort().join('|');
}

function durationToleranceSec(expectedDurationSec: number): number {
  return Math.max(3, expectedDurationSec * 0.02);
}

function baseTitleForComparison(title: string): string {
  return normalizeSearchKey(stripEditionAndFeaturing(title) || title);
}

function isStrictArtistMatch(expectedArtist: string, candidateArtist: string): {
  matched: boolean;
  similarity: number;
} {
  const normExpected = normalizeSearchKey(expectedArtist);
  const normCandidate = normalizeSearchKey(candidateArtist);
  if (!normExpected || !normCandidate) {
    return { matched: false, similarity: 0 };
  }
  if (normExpected === normCandidate) {
    return { matched: true, similarity: 1 };
  }
  const similarity = computeStringSimilarity(normExpected, normCandidate);
  return { matched: similarity >= 0.94, similarity };
}

/**
 * Evaluates whether an audio source candidate represents the exact same recording and edition
 * as the requested track. Never permits aggressive fuzzy matching or conflicting ISRC/MBIDs.
 */
export function evaluateRecordingIdentity(
  track: Track,
  candidate: AudioSourceCandidate
): RecordingIdentityAssessment {
  const expectedEdition = extractEditionVariantSignature(track.title, track.editionTag);
  const candidateEdition = extractEditionVariantSignature(candidate.title);
  const editionMatch = expectedEdition === candidateEdition;

  const expectedTitle = baseTitleForComparison(track.title);
  const candidateTitle = baseTitleForComparison(candidate.title);
  const titleSimilarity =
    expectedTitle && candidateTitle
      ? computeStringSimilarity(expectedTitle, candidateTitle)
      : 0;

  const artistCheck = isStrictArtistMatch(track.artistName, candidate.artistName);
  const albumSimilarity =
    track.albumTitle && candidate.albumTitle
      ? computeStringSimilarity(
          normalizeSearchKey(track.albumTitle),
          normalizeSearchKey(candidate.albumTitle)
        )
      : 0;

  const hasDuration =
    Number.isFinite(track.durationSec) &&
    track.durationSec > 0 &&
    typeof candidate.durationSec === 'number' &&
    Number.isFinite(candidate.durationSec) &&
    candidate.durationSec > 0;
  const durationDiffSec = hasDuration
    ? Math.abs(track.durationSec - candidate.durationSec!)
    : null;

  const reject = (rejectionReason: string): RecordingIdentityAssessment => ({
    accepted: false,
    confidence: 0,
    method: 'rejected',
    editionMatch,
    expectedEdition,
    candidateEdition,
    titleSimilarity,
    artistSimilarity: artistCheck.similarity,
    albumSimilarity,
    durationDiffSec,
    rejectionReason,
  });

  if (!editionMatch) {
    return reject(
      `Edition mismatch: expected "${expectedEdition || 'studio'}", got "${candidateEdition || 'studio'}".`
    );
  }

  // Conflicting valid ISRCs always reject.
  const trackIsrc = validateIsrc(track.isrc);
  const candidateIsrc = validateIsrc(candidate.isrc);
  if (trackIsrc.valid && candidateIsrc.valid) {
    if (trackIsrc.normalized !== candidateIsrc.normalized) {
      return reject(
        `ISRC mismatch: expected ${trackIsrc.normalized}, got ${candidateIsrc.normalized}.`
      );
    }
    if (durationDiffSec !== null && durationDiffSec > Math.max(5, track.durationSec * 0.04)) {
      return reject(
        `Duration mismatch for matching ISRC (${Math.round(durationDiffSec)}s difference).`
      );
    }
    return {
      accepted: true,
      confidence: 1,
      method: 'isrc',
      editionMatch: true,
      expectedEdition,
      candidateEdition,
      titleSimilarity,
      artistSimilarity: artistCheck.similarity,
      albumSimilarity,
      durationDiffSec,
    };
  }

  // Conflicting MusicBrainz recording IDs always reject.
  if (track.musicbrainzRecordingId && candidate.mbRecordingId) {
    if (track.musicbrainzRecordingId !== candidate.mbRecordingId) {
      return reject('MusicBrainz recording ID mismatch.');
    }
    if (durationDiffSec !== null && durationDiffSec > Math.max(5, track.durationSec * 0.04)) {
      return reject(
        `Duration mismatch for matching MusicBrainz ID (${Math.round(durationDiffSec)}s difference).`
      );
    }
    return {
      accepted: true,
      confidence: 0.98,
      method: 'musicbrainz-id',
      editionMatch: true,
      expectedEdition,
      candidateEdition,
      titleSimilarity,
      artistSimilarity: artistCheck.similarity,
      albumSimilarity,
      durationDiffSec,
    };
  }

  // Metadata-only matching must be strict on title, artist, edition, and duration.
  if (titleSimilarity < 0.98) {
    return reject(`Title similarity too low (${titleSimilarity.toFixed(2)}).`);
  }
  if (!artistCheck.matched) {
    return reject(`Artist mismatch (similarity ${artistCheck.similarity.toFixed(2)}).`);
  }
  if (durationDiffSec !== null && durationDiffSec > durationToleranceSec(track.durationSec)) {
    return reject(`Duration outside tolerance (${Math.round(durationDiffSec)}s difference).`);
  }

  const durationFactor =
    durationDiffSec === null
      ? 0.92
      : Math.max(0.85, 1 - durationDiffSec / Math.max(10, track.durationSec * 0.05));
  const confidence = Math.min(
    0.94,
    Math.round(
      ((titleSimilarity * 0.45 + artistCheck.similarity * 0.35 + Math.max(albumSimilarity, 0.5) * 0.1 + durationFactor * 0.1) * 100)
    ) / 100
  );

  return {
    accepted: true,
    confidence,
    method: 'exact-metadata',
    editionMatch: true,
    expectedEdition,
    candidateEdition,
    titleSimilarity,
    artistSimilarity: artistCheck.similarity,
    albumSimilarity,
    durationDiffSec,
  };
}
