import type { VerifiedTrackAudioProperties } from '../audio/types/audio.types';
import type { MetadataVerificationStatus } from '../music/metadata/types/metadata.types';
import type { LyricsData } from '../music/lyrics/Lyrics.types';

export type ThemeId = 'spotify-android' | 'velora-crimson' | 'ember-glass';

export type QualityBadgeType =
  | 'MP3'
  | 'AAC'
  | 'Opus'
  | 'FLAC'
  | 'ALAC'
  | 'AIFF'
  | 'WAV'
  | 'OGG'
  | 'Lossless'
  | 'High Resolution'
  | 'High-Res Container';

export type RepeatMode = 'off' | 'all' | 'one';

export type AudioSourceKind =
  | 'local-file'
  | 'blob'
  | 'remote-url'
  | 'supabase-storage'
  | 'unavailable'
  | 'demo-synth';

export type PlaylistVisibility = 'private' | 'unlisted' | 'public';

export interface AudioMetadata {
  codec: string;
  bitDepth: string;
  sampleRate: string;
  bitrate: string;
  fileSize: string;
  audioSource: string;
  playbackFormat: string;
  badges: QualityBadgeType[];
  isDemonstration: boolean;
  notes?: string;
  channels?: number | null;
  sampleRateHz?: number | null;
  bitDepthNum?: number | null;
  verifiedBySignature?: boolean;
  fileSizeBytes?: number | null;
}

export interface Track {
  id: string;
  dbId?: string;
  providerId?:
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
  ownershipClass?: 'user-owned' | 'public-domain' | 'open-license' | 'licensed-stream';
  title: string;
  artistId: string;
  artistName: string;
  albumId: string;
  albumTitle: string;
  durationSec: number;
  artworkUrl: string;
  genreIds: string[];
  language: 'English' | 'Hindi' | 'Instrumental' | 'Unknown';
  releaseYear: number;
  trackNumber?: number;
  waveformPeaks: number[];
  audioMetadata: AudioMetadata;
  lyrics?: string[];
  hasVerifiedSync?: boolean;
  lyricsData?: LyricsData;
  sourceKind: AudioSourceKind;
  localObjectUrl?: string;
  localFile?: File;
  audioUrl?: string | null;
  signedUrlExpiresAt?: string | number | null;
  storageBucket?: string | null;
  storagePath?: string | null;
  audioAssetId?: string | null;
  externalIdentifier?: string | null;
  externalIdentifiers?: Record<string, string | number | null>;
  theAudioDbTrackId?: string | null;
  musicbrainzRecordingId?: string | null;
  isrc?: string | null;
  editionTag?: string | null;
  metadataStatus?: MetadataVerificationStatus;
  metadataConfidence?: number | null;
  metadataProvenance?: Record<string, unknown>;
  licenseName?: string | null;
  licenseUrl?: string | null;
  downloadEligible?: boolean;
  audioProperties?: VerifiedTrackAudioProperties;
  synthFrequencyHz?: number;
  synthChordHz?: number[];
  isTrending?: boolean;
  isPopular?: boolean;
  isNewRelease?: boolean;
}

export interface Artist {
  id: string;
  name: string;
  origin: 'Indian' | 'International';
  bio: string;
  imageUrl: string;
  monthlyListenersLabel: string;
  genres: string[];
  isFollowing?: boolean;
  popularTrackIds: string[];
  albumIds: string[];
  singleIds: string[];
  collaborationTrackIds: string[];
  relatedArtistIds: string[];
  musicbrainzArtistId?: string | null;
  externalIdentifiers?: Record<string, string | number | null>;
  theAudioDbArtistId?: string | null;
  country?: string | null;
}

export interface Album {
  id: string;
  title: string;
  artistId: string;
  artistName: string;
  releaseYear: number;
  albumType: 'Album' | 'EP' | 'Single' | 'Live';
  artworkUrl: string;
  genreIds: string[];
  language: 'English' | 'Hindi' | 'Instrumental';
  description: string;
  trackIds: string[];
  relatedAlbumIds: string[];
  isTrending?: boolean;
  isNewRelease?: boolean;
  isSaved?: boolean;
  musicbrainzReleaseId?: string | null;
  musicbrainzReleaseGroupId?: string | null;
  externalIdentifiers?: Record<string, string | number | null>;
  theAudioDbAlbumId?: string | null;
  artworkAttribution?: string | null;
}

export interface Playlist {
  id: string;
  dbId?: string;
  slug?: string | null;
  sourceLocalId?: string | null;
  userId?: string | null;
  visibility?: PlaylistVisibility;
  shareToken?: string | null;
  isSystem?: boolean;
  title: string;
  description: string;
  creatorName: string;
  artworkUrl: string;
  category: 'User' | 'Recommended' | 'Curated' | 'System';
  trackIds: string[];
  isTrending?: boolean;
  isFeatured?: boolean;
  tagLabel?: string;
}

export interface Genre {
  id: string;
  name: string;
  description: string;
  accentTint: string;
  artworkUrl: string;
  featuredTrackIds: string[];
  albumIds: string[];
}

export interface OutputDevice {
  id: string;
  name: string;
  kind: 'speakers' | 'wired' | 'usb-dac' | 'bluetooth';
  connectionType: string;
  connectionStatus: 'Connected' | 'Disconnected' | 'Connecting' | 'Unavailable';
  outputFormat: string;
  sampleRate: string;
  bitDepth: string;
  supportedRates: string[];
  supportedBitDepths: string[];
  supportedFormats: string[];
  isDemonstration: boolean;
}

export interface PlaybackQueue {
  currentTrackId: string | null;
  upNextIds: string[];
  historyIds: string[];
}

export interface UserProfile {
  id: string;
  username?: string | null;
  bio?: string;
  countryCode?: string | null;
  displayName: string;
  handle: string;
  email: string;
  avatarUrl: string;
  accountMode: 'Supabase Account' | 'Local Profile' | 'Local Guest';
  favouriteGenres: string[];
  memberSince: string;
}

export interface ActivityNotice {
  id: string;
  title: string;
  body: string;
  createdAtIso: string;
  read: boolean;
}

export interface ListeningHistoryEntry {
  id: string;
  trackId: string;
  playedAtIso: string;
  durationListenedSec: number;
  completed?: boolean;
}

export type EqualizerBandFreq =
  | '31 Hz'
  | '62 Hz'
  | '125 Hz'
  | '250 Hz'
  | '500 Hz'
  | '1 kHz'
  | '2 kHz'
  | '4 kHz'
  | '8 kHz'
  | '16 kHz';

export interface EqualizerPreset {
  id: string;
  name: string;
  gains: number[];
  isCustom?: boolean;
}

export interface EqualizerState {
  enabled: boolean;
  activePresetId: string;
  gains: number[]; // 10 bands, -12 to +12 dB
  customPresets: EqualizerPreset[];
}

export interface DownloadItem {
  id: string;
  trackId: string;
  status: 'queued' | 'downloading' | 'paused' | 'failed' | 'completed' | 'demo-cached';
  progressPct: number;
  sizeLabel: string;
  errorMessage?: string;
}

export interface AppSettings {
  general: {
    language: 'English' | 'Hindi';
    startScreen: 'Home' | 'Explore' | 'Library';
    demoOfflineMode: boolean;
  };
  appearance: {
    theme: ThemeId;
    followSystemPreference: boolean;
    reducedMotionOverride: boolean;
    compactDensity: boolean;
  };
  playback: {
    autoplay: boolean;
    crossfadeSec: number;
    gaplessPlayback: boolean;
    volumeNormalisation: boolean;
    defaultQualityPreference:
      | 'High Quality'
      | 'Lossless Preferred'
      | 'Balanced (AAC/Opus)'
      | 'High Resolution (Demo)'
      | 'Lossless (Demo)';
    demoAudioSynthEnabled: boolean;
  };
  audioQuality: {
    preferLosslessBadges: boolean;
    showCodecInPlayerBar: boolean;
    puristMode: boolean;
  };
  library: {
    defaultViewMode: 'grid' | 'list';
    showDemoItemsInLibrary: boolean;
  };
  storage: {
    maxDemoCacheMb: number;
    automaticallySyncLocalMusic: boolean;
  };
  downloads: {
    wifiOnlyPreference: boolean;
    preferredFormat: 'FLAC (Lossless)' | 'AAC 320 kbps' | 'FLAC (Demo)' | 'AAC 320 (Demo)';
  };
  notifications: {
    showActionToasts: boolean;
    newReleaseAlerts: boolean;
  };
  privacy: {
    saveListeningHistory: boolean;
    saveRecentSearches: boolean;
  };
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface PreferenceTestAnswers {
  bassQuantity: number; // 1..5
  vocalPresentation: number; // 1..5
  treble: number; // 1..5
  soundstage: number; // 1..5
  instrumentSeparation: number; // 1..5
  overallStyle: 'Warm & Musical' | 'Neutral Reference' | 'Energetic & Detailed' | 'Vocal Intimate';
}
