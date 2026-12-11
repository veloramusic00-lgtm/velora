import { computeStringSimilarity, extractEditionTag, stripEditionAndFeaturing } from '../metadata/utils/metadataNormalizer';
import { normalizeIsrc, validateIsrc } from '../metadata/utils/metadataValidator';

export type DuplicateRelationship =
  | 'identical_file'
  | 'different_encoding'
  | 'different_master'
  | 'different_edition'
  | 'probable_duplicate'
  | 'unique';

export interface DuplicateCheckCandidate {
  id: string;
  sha256?: string | null;
  isrc?: string | null;
  musicbrainzRecordingId?: string | null;
  title: string;
  artistName: string;
  durationSec?: number | null;
  editionTag?: string | null;
  codec?: string | null;
  sampleRateHz?: number | null;
  bitDepth?: number | null;
}

export interface DuplicateMatchOutcome {
  relationship: DuplicateRelationship;
  matchedItem: DuplicateCheckCandidate | null;
  reason: string;
  allowRetainMultipleVersions: boolean;
}

export class DuplicateDetector {
  public inspectCandidate(
    incoming: DuplicateCheckCandidate,
    existingPool: DuplicateCheckCandidate[]
  ): DuplicateMatchOutcome {
    // 1. Exact SHA-256 byte-for-byte duplicate check
    if (incoming.sha256) {
      const exactByteMatch = existingPool.find(
        (item) => item.id !== incoming.id && item.sha256 && item.sha256 === incoming.sha256
      );
      if (exactByteMatch) {
        return {
          relationship: 'identical_file',
          matchedItem: exactByteMatch,
          reason: `Identical SHA-256 checksum matches existing file "${exactByteMatch.title}".`,
          allowRetainMultipleVersions: false,
        };
      }
    }

    // 2. ISRC / MBID check distinguishing editions vs masters vs encodings
    const incomingIsrcCheck = validateIsrc(incoming.isrc);
    const incomingEdition = incoming.editionTag ?? extractEditionTag(incoming.title);

    for (const existing of existingPool) {
      if (existing.id === incoming.id) continue;
      const existingIsrcCheck = validateIsrc(existing.isrc);
      const existingEdition = existing.editionTag ?? extractEditionTag(existing.title);

      const isrcMatches =
        incomingIsrcCheck.valid &&
        existingIsrcCheck.valid &&
        incomingIsrcCheck.normalized === normalizeIsrc(existingIsrcCheck.normalized!);
      const mbidMatches =
        Boolean(incoming.musicbrainzRecordingId) &&
        incoming.musicbrainzRecordingId === existing.musicbrainzRecordingId;

      if (isrcMatches || mbidMatches) {
        if (incomingEdition !== existingEdition) {
          return {
            relationship: 'different_edition',
            matchedItem: existing,
            reason: `Matches recording (${incomingEdition ?? 'Standard'} vs ${existingEdition ?? 'Standard'}) — distinct edition preserved.`,
            allowRetainMultipleVersions: true,
          };
        }

        const sameFormat =
          (incoming.codec ?? '').toLowerCase() === (existing.codec ?? '').toLowerCase() &&
          (incoming.sampleRateHz ?? null) === (existing.sampleRateHz ?? null) &&
          (incoming.bitDepth ?? null) === (existing.bitDepth ?? null);

        return {
          relationship: sameFormat ? 'different_master' : 'different_encoding',
          matchedItem: existing,
          reason: sameFormat
            ? 'Shares recording identifier with an existing item (distinct file checksum / master).'
            : `Alternate quality encoding (${incoming.codec ?? 'Unknown'} vs ${existing.codec ?? 'Unknown'}) — both versions can be retained.`,
          allowRetainMultipleVersions: true,
        };
      }
    }

    // 3. Fuzzy title + artist + duration check
    const inBase = stripEditionAndFeaturing(incoming.title);
    for (const existing of existingPool) {
      if (existing.id === incoming.id) continue;
      const exBase = stripEditionAndFeaturing(existing.title);
      const titleSim = computeStringSimilarity(inBase, exBase);
      const artistSim = computeStringSimilarity(incoming.artistName, existing.artistName);
      const durationClose =
        !incoming.durationSec ||
        !existing.durationSec ||
        Math.abs(incoming.durationSec - existing.durationSec) <= 4;

      if (titleSim >= 0.9 && artistSim >= 0.85 && durationClose) {
        const existingEdition = existing.editionTag ?? extractEditionTag(existing.title);
        if (incomingEdition !== existingEdition) {
          return {
            relationship: 'different_edition',
            matchedItem: existing,
            reason: `Similar title/artist with distinct edition (${incomingEdition ?? 'Standard'} vs ${existingEdition ?? 'Standard'}).`,
            allowRetainMultipleVersions: true,
          };
        }

        return {
          relationship: 'probable_duplicate',
          matchedItem: existing,
          reason: `High metadata similarity with "${existing.title}" by ${existing.artistName}.`,
          allowRetainMultipleVersions: true,
        };
      }
    }

    return {
      relationship: 'unique',
      matchedItem: null,
      reason: 'No duplicate match found in library.',
      allowRetainMultipleVersions: true,
    };
  }
}

export const duplicateDetector = new DuplicateDetector();
