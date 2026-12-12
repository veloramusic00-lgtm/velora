import type { PlaybackStatus } from '../audio/types/audio.types';

export type PlatformTarget =
  | 'web'
  | 'pwa-standalone'
  | 'capacitor-android'
  | 'capacitor-ios';

export type NativeCapabilityKey =
  | 'mediaSession'
  | 'backgroundPlayback'
  | 'lockScreenControls'
  | 'audioFocus'
  | 'hardwareBack'
  | 'nativeShare'
  | 'filesystemDownloads'
  | 'deepLinks';

export type WebCapabilitySupport = 'supported' | 'partial' | 'unsupported';

export interface NativeCapabilityStatus {
  key: NativeCapabilityKey;
  label: string;
  webStatus: WebCapabilitySupport;
  androidTarget: string;
  notes: string;
}

export interface PlatformRuntimeInfo {
  target: PlatformTarget;
  isNativeShell: boolean;
  isAndroidUserAgent: boolean;
  isStandalonePwa: boolean;
  hasMediaSession: boolean;
  hasWebShare: boolean;
  hasClipboard: boolean;
  capacitorAvailable: boolean;
  platformVersionNote: string;
  capabilities: NativeCapabilityStatus[];
}

export interface MediaSessionTrackPayload {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string | null;
}

export interface MediaSessionActionHandlers {
  onPlay?: () => void;
  onPause?: () => void;
  onNextTrack?: () => void;
  onPreviousTrack?: () => void;
  onSeekTo?: (seconds: number) => void;
  onSeekForward?: (offsetSec: number) => void;
  onSeekBackward?: (offsetSec: number) => void;
  onStop?: () => void;
}

export interface MediaSessionPlaybackSnapshot {
  isPlaying: boolean;
  playbackStatus: PlaybackStatus;
  durationSec: number;
  positionSec: number;
  playbackRate: number;
}

export interface SharePayload {
  title: string;
  text?: string;
  url: string;
}

export interface ShareOutcome {
  method: 'capacitor-share' | 'web-share' | 'clipboard' | 'fallback';
  ok: boolean;
  cancelled?: boolean;
}

export interface NativeTrackPayload {
  id: string;
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string | null;
  streamUrl: string;
  durationSec?: number;
  mimeType?: string;
}

export interface NativePlaybackState {
  status: 'idle' | 'loading' | 'buffering' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';
  trackId: string | null;
  currentTimeSec: number;
  durationSec: number;
  bufferedEndSec: number;
  playbackRate: number;
  isPlaying: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  errorCode: string | null;
  errorMessage: string | null;
}
