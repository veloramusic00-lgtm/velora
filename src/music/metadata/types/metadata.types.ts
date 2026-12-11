export type MetadataVerificationStatus =
  | 'verified'
  | 'high_confidence'
  | 'probable'
  | 'needs_review'
  | 'unmatched';

export type MetadataProviderName = 'musicbrainz' | 'acoustid' | 'coverartarchive' | 'file-tags' | 'user';

export interface MetadataFieldProvenance {
  field: string;
  provider: MetadataProviderName;
  retrievedAtIso: string;
  originalValue: string | number | null;
  normalizedValue: string | number | null;
  verificationStatus: MetadataVerificationStatus;
  confidence: number; // 0..1
}

export interface NormalizedArtistCredit {
  mbid?: string;
  name: string;
  sortName?: string;
  joinPhrase?: string;
  role: 'primary' | 'featured';
}

export interface NormalizedReleaseInfo {
  mbid?: string;
  releaseGroupMbid?: string;
  title: string;
  artistName: string;
  releaseDate?: string | null;
  country?: string | null;
  label?: string | null;
  barcode?: string | null;
  albumType?: 'Album' | 'EP' | 'Single' | 'Live' | 'Compilation';
  trackNumber?: number | null;
  discNumber?: number | null;
  totalTracks?: number | null;
  editionTag?: string | null;
}

export interface NormalizedRecordingMetadata {
  mbid?: string;
  title: string;
  normalizedTitle: string;
  editionTag?: string | null;
  artistName: string;
  primaryArtist: string;
  featuredArtists: string[];
  artistCredits: NormalizedArtistCredit[];
  albumTitle?: string | null;
  durationSec?: number | null;
  isrcs: string[];
  primaryIsrc?: string | null;
  language?: string | null;
  genres: string[];
  releases: NormalizedReleaseInfo[];
  primaryRelease?: NormalizedReleaseInfo | null;
  provider: MetadataProviderName;
  retrievedAtIso: string;
  provenance: Record<string, MetadataFieldProvenance>;
  userSuppliedFields?: string[];
}

export interface MetadataMatchBreakdown {
  isrcScore: number;
  mbidScore: number;
  titleScore: number;
  artistScore: number;
  albumScore: number;
  durationScore: number;
  dateScore: number;
  editionPenalty: number;
}

export interface MetadataMatchCandidate {
  recording: NormalizedRecordingMetadata;
  confidence: number; // 0..1
  status: MetadataVerificationStatus;
  breakdown: MetadataMatchBreakdown;
  matchReasons: string[];
}

export interface MusicBrainzSearchQuery {
  title?: string;
  artist?: string;
  album?: string;
  isrc?: string;
  recordingMbid?: string;
  releaseMbid?: string;
  durationSec?: number;
  limit?: number;
  signal?: AbortSignal;
}

export interface IsrcValidationResult {
  valid: boolean;
  normalized: string | null;
  countryCode: string | null;
  registrantCode: string | null;
  yearCode: string | null;
  designationCode: string | null;
  error?: string;
}
