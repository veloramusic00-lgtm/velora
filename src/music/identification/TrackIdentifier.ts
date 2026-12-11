import { inspectAudioFile, type ParsedAudioHeaderMetadata } from '../../audio/utils/audioMetadata';
import { artworkResolver, type ArtworkResolver } from '../artwork/services/ArtworkResolver';
import type { ResolvedArtworkRecord } from '../artwork/types/artwork.types';
import {
  acoustIdProvider,
  mapAcoustIdMatchToNormalized,
  type AcoustIDProvider,
} from '../metadata/providers/AcoustIDProvider';
import { metadataResolver, type MetadataResolver } from '../metadata/services/MetadataResolver';
import type {
  MetadataMatchCandidate,
  MetadataVerificationStatus,
} from '../metadata/types/metadata.types';
import { normalizeUnicodeText } from '../metadata/utils/metadataNormalizer';

export interface ParsedLocalFilenameHints {
  title: string;
  artist?: string;
}

export interface IdentificationOutcome {
  fileMetadata: ParsedAudioHeaderMetadata;
  hints: ParsedLocalFilenameHints;
  bestMatch: MetadataMatchCandidate | null;
  candidates: MetadataMatchCandidate[];
  artwork: ResolvedArtworkRecord | null;
  verificationStatus: MetadataVerificationStatus;
  requiresManualReview: boolean;
}

export function extractFilenameHints(fileName: string): ParsedLocalFilenameHints {
  const withoutExt = fileName.replace(/\.[^.]+$/, '');
  const withoutTrackNum = withoutExt.replace(/^\s*\d{1,3}[\s._-]+/, '');
  const normalized = normalizeUnicodeText(withoutTrackNum).replace(/_/g, ' ');

  const dashSplit = normalized.split(/\s+[-–—]\s+/);
  if (dashSplit.length >= 2) {
    return {
      artist: dashSplit[0].trim(),
      title: dashSplit.slice(1).join(' - ').trim(),
    };
  }

  return { title: normalized || withoutExt };
}

export class TrackIdentifier {
  private readonly resolver: MetadataResolver;
  private readonly artwork: ArtworkResolver;
  private readonly acoustId: AcoustIDProvider;

  constructor(options?: {
    resolver?: MetadataResolver;
    artwork?: ArtworkResolver;
    acoustId?: AcoustIDProvider;
  }) {
    this.resolver = options?.resolver ?? metadataResolver;
    this.artwork = options?.artwork ?? artworkResolver;
    this.acoustId = options?.acoustId ?? acoustIdProvider;
  }

  public async identifyLocalFile(params: {
    file: File;
    overrideTitle?: string;
    overrideArtist?: string;
    overrideAlbum?: string;
    isrc?: string;
    acoustIdConsent?: boolean;
    acoustIdFingerprint?: string;
    signal?: AbortSignal;
  }): Promise<IdentificationOutcome> {
    const fileMetadata = await inspectAudioFile(params.file);
    const filenameHints = extractFilenameHints(params.file.name);

    const title = params.overrideTitle?.trim() || filenameHints.title;
    const artist = params.overrideArtist?.trim() || filenameHints.artist;
    const durationSec = fileMetadata.durationSec ?? undefined;

    let result = await this.resolver.identifyTrack(
      {
        title,
        artist,
        album: params.overrideAlbum?.trim() || undefined,
        isrc: params.isrc?.trim() || undefined,
        durationSec,
        signal: params.signal,
      },
      {
        title,
        primaryArtist: artist,
        artistName: artist,
        albumTitle: params.overrideAlbum?.trim() || null,
        durationSec: fileMetadata.durationSec,
        userSuppliedFields: [
          params.overrideTitle ? 'title' : '',
          params.overrideArtist ? 'artistName' : '',
          params.overrideAlbum ? 'albumTitle' : '',
        ].filter(Boolean),
      }
    );

    // Optional user-consented AcoustID fallback when metadata search had low confidence
    if (
      (!result.bestMatch || result.bestMatch.confidence < 0.78) &&
      params.acoustIdConsent &&
      params.acoustIdFingerprint &&
      durationSec
    ) {
      try {
        const acoustMatches = await this.acoustId.lookupByFingerprint({
          fingerprint: params.acoustIdFingerprint,
          durationSec,
          userConsentGranted: true,
          signal: params.signal,
        });
        const mapped = acoustMatches[0] ? mapAcoustIdMatchToNormalized(acoustMatches[0]) : null;
        if (mapped) {
          const acoustScore = acoustMatches[0].score;
          const candidate: MetadataMatchCandidate = {
            recording: mapped,
            confidence: acoustScore,
            status: acoustScore >= 0.85 ? 'high_confidence' : 'probable',
            breakdown: {
              isrcScore: 0,
              mbidScore: mapped.mbid ? 0.45 : 0,
              titleScore: 0.3,
              artistScore: 0.2,
              albumScore: 0,
              durationScore: 0.05,
              dateScore: 0,
              editionPenalty: 0,
            },
            matchReasons: [`AcoustID acoustic fingerprint match (${Math.round(acoustScore * 100)}%)`],
          };
          result = {
            ...result,
            candidates: [candidate, ...result.candidates],
            bestMatch: candidate,
          };
        }
      } catch {
        // Keep metadata search outcome cleanly if AcoustID is unavailable or unconfigured
      }
    }

    let artworkRecord: ResolvedArtworkRecord | null = null;
    if (result.bestMatch?.recording.primaryRelease) {
      const rel = result.bestMatch.recording.primaryRelease;
      artworkRecord = await this.artwork.resolveReleaseArtwork({
        releaseMbid: rel.mbid,
        releaseGroupMbid: rel.releaseGroupMbid,
        recordingMbid: result.bestMatch.recording.mbid,
        signal: params.signal,
      });
    }

    const verificationStatus: MetadataVerificationStatus =
      result.bestMatch?.status ?? 'unmatched';
    const requiresManualReview =
      verificationStatus === 'probable' || verificationStatus === 'needs_review';

    return {
      fileMetadata,
      hints: { title, artist },
      bestMatch: result.bestMatch,
      candidates: result.candidates,
      artwork: artworkRecord,
      verificationStatus,
      requiresManualReview,
    };
  }
}

export const trackIdentifier = new TrackIdentifier();
