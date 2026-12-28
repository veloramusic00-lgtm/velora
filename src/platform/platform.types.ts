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
  requestHeaders?: Record<string, string>;
}

export interface NativeSourceQuality {
  container: string | null;
  codec: string | null;
  codecMimeType: string | null;
  decoder: string | null;
  sampleRateHz: number | null;
  bitDepth: number | null;
  channels: number | null;
  bitrateBps: number | null;
  durationSec: number | null;
  evidence: string;
}

export interface NativeOutputDeviceCapability {
  id: number;
  name: string;
  type: string;
  usb: boolean;
  supportedSampleRatesHz: number[];
  supportedChannelCounts: number[];
  supportedEncodings: string[];
}

export interface NativeAudioCodecCapability {
  format: string;
  codecMimeType: string;
  media3ContainerExtractorAvailable: boolean;
  container: string;
  platformDecoderAvailable: boolean;
  platformDecoderNames: string[];
  evidence: string;
}

export interface NativeAudioDiagnostics {
  sourceQuality: NativeSourceQuality;
  outputDevices: NativeOutputDeviceCapability[];
  activeOutputRoute: Array<{
    id: number;
    name: string;
    type: string;
    usb: boolean;
  }>;
  activeRouteKnown: boolean;
  usbAudioDeviceConnected: boolean;
  audioSessionId: number;
  audioTrackNativeOutputSampleRateHz: number | null;
  audioTrackSystemDefaultStereoPcm16MinBufferBytes: number | null;
  currentOutputSampleRateHz: null;
  currentOutputConfiguration: string;
  puristMode: boolean;
  outputPath: string;
  exclusiveOutputSupported: false;
  bitPerfectVerified: false;
  resamplingLimitation: string;
  usbRouting: string;
  codecs: NativeAudioCodecCapability[];
  puristLimitations: string[];
}

export interface NativePlaybackState {
  status: 'idle' | 'loading' | 'buffering' | 'ready' | 'playing' | 'paused' | 'ended' | 'error';
  trackId: string | null;
  queueTrackIds?: string[];
  currentTimeSec: number;
  durationSec: number;
  bufferedEndSec: number;
  playbackRate: number;
  isPlaying: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  errorRecoverable?: boolean;
  sourceQuality?: NativeSourceQuality;
  puristMode?: boolean;
  shuffle?: boolean;
  repeat?: 'off' | 'one' | 'all';
}
