import type { AudioSourceType, VerifiedTrackAudioProperties } from '../../../audio/types/audio.types';
import type { Track } from '../../../types/velora';

export type AudioProviderId =
  | 'local-device'
  | 'supabase-storage'
  | 'internet-archive'
  | 'jamendo';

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
}

export interface AudioSourceCandidate {
  id: string;
  trackId: string;
  providerId: AudioProviderId;
  providerLabel: string;
  sourceType: AudioSourceType;
  streamUrl: string | null;
  requiresCors: boolean;
  expiresAtMs?: number | null;
  storageBucket?: string | null;
  storagePath?: string | null;
  mimeType?: string;
  title: string;
  artistName: string;
  durationSec?: number | null;
  artworkUrl?: string | null;
  quality?: Partial<VerifiedTrackAudioProperties>;
  license: AudioSourceLicenseInfo;
  available: boolean;
  unavailableReason?: string;
}

export interface AudioProvider {
  readonly id: AudioProviderId;
  readonly displayName: string;
  isConfigured: () => boolean;
  search: (query: string, limit?: number, signal?: AbortSignal) => Promise<AudioSourceCandidate[]>;
  resolveForTrack: (track: Track, signal?: AbortSignal) => Promise<AudioSourceCandidate | null>;
  refreshAuthorization?: (
    candidate: AudioSourceCandidate,
    signal?: AbortSignal
  ) => Promise<AudioSourceCandidate>;
  release?: (candidateId: string) => void;
}
