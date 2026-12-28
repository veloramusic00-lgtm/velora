import type { AudioSourceType, VerifiedTrackAudioProperties } from '../../../audio/types/audio.types';
import type { QualityVersionOption } from '../../quality/Quality.types';
import type { Track } from '../../../types/velora';

export type AudioProviderId =
  | 'local-device'
  | 'supabase-storage'
  | 'internet-archive'
  | 'jamendo'
  | 'audius'
  | 'bandcamp'
  | 'qobuz'
  | 'soundcloud'
  | 'navidrome'
  | 'subsonic'
  | 'ampache'
  | 'funkwhale'
  | 'mopidy'
  | 'authorized-https';

export type OwnershipClassification =
  | 'user-owned'
  | 'public-domain'
  | 'open-license'
  | 'licensed-stream';

export interface AudioSourceLicenseInfo {
  ownershipClass: OwnershipClassification;
  licenseName: string;
  licenseUrl?: string | null;
  attribution?: string | null;
  downloadEligible: boolean;
  offlinePermitted?: boolean;
  commercialUsePermitted?: boolean;
}

export interface AudioSourceCandidate {
  id: string;
  trackId: string;
  providerId: AudioProviderId;
  providerLabel: string;
  sourceType: AudioSourceType;
  streamUrl: string | null;
  downloadUrl?: string | null;
  requiresCors: boolean;
  requestHeaders?: Record<string, string>;
  expiresAtMs?: number | null;
  storageBucket?: string | null;
  storagePath?: string | null;
  mimeType?: string;
  title: string;
  artistName: string;
  albumTitle?: string | null;
  releaseYear?: string | null;
  isrc?: string | null;
  mbRecordingId?: string | null;
  durationSec?: number | null;
  artworkUrl?: string | null;
  quality?: Partial<VerifiedTrackAudioProperties>;
  availableVersions?: QualityVersionOption[];
  license: AudioSourceLicenseInfo;
  available: boolean;
  unavailableReason?: string;
}

export interface AudioProviderCapabilities {
  metadataSearch: boolean;
  catalogueSearch: boolean;
  previewPlayback: boolean;
  fullPlayback: boolean;
  authorizedDownloads: boolean;
  losslessAvailability: boolean;
  hiResAvailability: boolean;
  albumLookup: boolean;
  artistLookup: boolean;
  playlistLookup: boolean;
  artwork: boolean;
  lyrics: boolean;
  accountAuthentication: boolean;
}

export interface AudioProvider {
  readonly id: AudioProviderId;
  readonly displayName: string;
  readonly capabilities?: Partial<AudioProviderCapabilities>;
  isConfigured: () => boolean;
  getConfigurationNotice?: () => string | null;
  search: (query: string, limit?: number, signal?: AbortSignal) => Promise<AudioSourceCandidate[]>;
  resolveForTrack: (track: Track, signal?: AbortSignal) => Promise<AudioSourceCandidate | null>;
  refreshAuthorization?: (
    candidate: AudioSourceCandidate,
    signal?: AbortSignal
  ) => Promise<AudioSourceCandidate>;
  release?: (candidateId: string) => void;
}
