import type { AudioPlaybackError, AudioErrorCode } from '../types/audio.types';
import type { NativePlaybackState, NativeTrackPayload } from '../../platform/platform.types';
import type { PlaybackLifecycleState } from './playbackStateMachine';

export interface SharedPlaybackStateSnapshot {
  platform: 'web' | 'android-media3';
  lifecycle: PlaybackLifecycleState;
  trackId: string | null;
  positionSec: number;
  durationSec: number;
  isPlaying: boolean;
  isBuffering: boolean;
  volume: number;
  updatedAtMs: number;
}

export interface SharedPlaybackEngine {
  readonly platform: 'web' | 'android-media3';
  loadTrack(track: NativeTrackPayload, options?: { positionSec?: number; autoplay?: boolean }): Promise<boolean>;
  play(): Promise<boolean>;
  pause(): Promise<boolean>;
  seek(positionSec: number): Promise<boolean>;
  next(): Promise<boolean>;
  previous(): Promise<boolean>;
  setVolume(volume: number): Promise<boolean>;
  getPlaybackState(): Promise<SharedPlaybackStateSnapshot | null>;
  getCurrentPosition(): Promise<number>;
  getDuration(): Promise<number>;
  release(): Promise<void>;
}

const VALID_ERROR_CODES = new Set<AudioErrorCode>([
  'UNAVAILABLE_SOURCE',
  'INVALID_FILE',
  'UNSUPPORTED_CODEC',
  'DECODE_ERROR',
  'EXPIRED_SIGNED_URL',
  'NETWORK_ERROR',
  'SEEK_UNSUPPORTED',
  'AUDIO_CONTEXT_ERROR',
  'AUTOPLAY_BLOCKED',
  'UNSAFE_URL',
  'UNKNOWN',
]);

/**
 * Normalizes raw errors emitted across the native Android Media3 Capacitor bridge.
 */
export function normalizeNativePlaybackError(raw: unknown): AudioPlaybackError {
  if (!raw || typeof raw !== 'object') {
    return {
      code: 'UNKNOWN',
      message: 'Native playback error occurred.',
      recoverable: true,
    };
  }
  const obj = raw as { code?: unknown; message?: unknown; recoverable?: unknown };
  const rawCode = typeof obj.code === 'string' ? obj.code.toUpperCase() : '';
  const message = typeof obj.message === 'string' && obj.message.trim()
    ? obj.message.trim()
    : 'Native playback error occurred.';

  let code: AudioErrorCode = 'UNKNOWN';
  if (VALID_ERROR_CODES.has(rawCode as AudioErrorCode)) {
    code = rawCode as AudioErrorCode;
  } else if (/CODEC|FORMAT|UNSUPPORTED/i.test(rawCode) || /codec|unsupported/i.test(message)) {
    code = 'UNSUPPORTED_CODEC';
  } else if (/DECOD/i.test(rawCode) || /decode/i.test(message)) {
    code = 'DECODE_ERROR';
  } else if (/401|403|EXPIRED|AUTH/i.test(rawCode) || /expired/i.test(message)) {
    code = 'EXPIRED_SIGNED_URL';
  } else if (/IO|NETWORK|HTTP|TIMEOUT|CONNECTION/i.test(rawCode) || /network|http|timeout/i.test(message)) {
    code = 'NETWORK_ERROR';
  } else if (/SEEK/i.test(rawCode)) {
    code = 'SEEK_UNSUPPORTED';
  }

  return {
    code,
    message,
    recoverable: typeof obj.recoverable === 'boolean' ? obj.recoverable : code !== 'UNSUPPORTED_CODEC',
  };
}

function mapNativeLifecycle(state: NativePlaybackState): PlaybackLifecycleState {
  if (state.isBuffering) return 'buffering';
  if (state.isPlaying) return 'playing';
  if (state.status === 'ended') return 'ended';
  if (state.status === 'error') return 'failed';
  if (state.status === 'loading') return 'loading';
  if (state.status === 'ready') return 'ready';
  if (state.trackId) return 'paused';
  return 'idle';
}

/**
 * Validates and converts raw native state events into typed snapshots.
 * Rejects malformed payloads and guards against negative/non-finite numeric values.
 */
export function sanitizeNativeStateEvent(
  raw: unknown,
  receivedAtMs = Date.now()
): SharedPlaybackStateSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const s = raw as Partial<NativePlaybackState> & { positionSec?: number; volume?: number };
  if (s.trackId !== null && s.trackId !== undefined && typeof s.trackId !== 'string') {
    return null;
  }
  const posRaw = typeof s.currentTimeSec === 'number'
    ? s.currentTimeSec
    : typeof s.positionSec === 'number'
      ? s.positionSec
      : 0;
  const durRaw = typeof s.durationSec === 'number' ? s.durationSec : 0;
  const volRaw = typeof s.volume === 'number' ? s.volume : 1;

  return {
    platform: 'android-media3',
    lifecycle: mapNativeLifecycle(s as NativePlaybackState),
    trackId: typeof s.trackId === 'string' ? s.trackId : null,
    positionSec: Number.isFinite(posRaw) && posRaw >= 0 ? posRaw : 0,
    durationSec: Number.isFinite(durRaw) && durRaw >= 0 ? durRaw : 0,
    isPlaying: Boolean(s.isPlaying),
    isBuffering: Boolean(s.isBuffering),
    volume: Number.isFinite(volRaw) ? Math.min(1, Math.max(0, volRaw)) : 1,
    updatedAtMs: receivedAtMs,
  };
}
