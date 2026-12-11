export type PlaybackStatus =
  | 'idle'
  | 'loading'
  | 'buffering'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'error'
  | 'unavailable';

export type AudioSourceType =
  | 'local-file'
  | 'blob'
  | 'remote-url'
  | 'supabase-storage'
  | 'unavailable';

export type AudioErrorCode =
  | 'UNAVAILABLE_SOURCE'
  | 'INVALID_FILE'
  | 'UNSUPPORTED_CODEC'
  | 'DECODE_ERROR'
  | 'EXPIRED_SIGNED_URL'
  | 'NETWORK_ERROR'
  | 'SEEK_UNSUPPORTED'
  | 'AUDIO_CONTEXT_ERROR'
  | 'AUTOPLAY_BLOCKED'
  | 'UNSAFE_URL'
  | 'UNKNOWN';

export interface AudioPlaybackError {
  code: AudioErrorCode;
  message: string;
  recoverable: boolean;
  detail?: string;
}

export type PriorityAudioFormat = 'FLAC' | 'WAV' | 'ALAC' | 'MP3' | 'AAC' | 'M4A' | 'OGG' | 'Opus';

export interface CodecCapabilityInfo {
  format: PriorityAudioFormat;
  mime: string;
  nativeSupport: 'probably' | 'maybe' | 'unsupported';
  isLossless: boolean;
}

export interface AudioOutputDeviceInfo {
  deviceId: string;
  label: string;
  kind: 'audiooutput';
  isDefault: boolean;
  isCurrent: boolean;
  isRealBrowserDevice: boolean;
}

export interface VerifiedTrackAudioProperties {
  format: string;
  codec: string;
  container: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  channels: number | null;
  bitrateKbps: number | null;
  fileSizeBytes: number | null;
  durationSec: number | null;
  sourceType: AudioSourceType;
  isLossless: boolean;
  verifiedBySignature: boolean;
  seekable: boolean;
  outputSampleRateHz: number | null;
  outputBitDepthLabel: string;
  isProcessedThroughEq: boolean;
  notes?: string;
}

export interface AudioCapabilitiesSnapshot {
  webAudioSupported: boolean;
  setSinkIdSupported: boolean;
  audioContextSinkIdSupported: boolean;
  mediaDeviceEnumerationSupported: boolean;
  audioContextSampleRateHz: number | null;
  activeSinkId: string;
  codecs: CodecCapabilityInfo[];
  outputDevices: AudioOutputDeviceInfo[];
  limitationSummary: string;
}

export interface ResolvedAudioSource {
  trackId: string;
  sourceType: AudioSourceType;
  url: string | null;
  mimeType?: string;
  requiresCors: boolean;
  expiresAtMs?: number | null;
  verifiedProperties?: Partial<VerifiedTrackAudioProperties>;
}

export interface PlaybackEngineState {
  status: PlaybackStatus;
  trackId: string | null;
  currentTimeSec: number;
  durationSec: number;
  bufferedEndSec: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
  isPlaying: boolean;
  isLoading: boolean;
  isBuffering: boolean;
  isSeekable: boolean;
  sourceType: AudioSourceType;
  activeOutputDeviceId: string;
  audioProperties: VerifiedTrackAudioProperties | null;
  error: AudioPlaybackError | null;
}
