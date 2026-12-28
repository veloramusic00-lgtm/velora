import type { AudioPlaybackError } from '../types/audio.types';

export type PlaybackLifecycleState =
  | 'idle'
  | 'loading'
  | 'metadata-loading'
  | 'buffering'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'seeking'
  | 'stalled'
  | 'switching-source'
  | 'recovering'
  | 'ended'
  | 'failed';

export type PlaybackLifecycleEvent =
  | 'LOAD_START'
  | 'METADATA_LOADING'
  | 'LOADED_METADATA'
  | 'WAITING'
  | 'STALLED'
  | 'CAN_PLAY'
  | 'PLAY_RESOLVED'
  | 'PAUSE'
  | 'SEEKING'
  | 'SEEKED_PLAYING'
  | 'SEEKED_PAUSED'
  | 'SWITCH_SOURCE'
  | 'RECOVER_START'
  | 'ENDED'
  | 'ERROR'
  | 'RESET';

export function transitionPlaybackState(
  current: PlaybackLifecycleState,
  event: PlaybackLifecycleEvent
): PlaybackLifecycleState {
  switch (event) {
    case 'RESET':
      return 'idle';
    case 'LOAD_START':
      return 'loading';
    case 'METADATA_LOADING':
      return 'metadata-loading';
    case 'LOADED_METADATA':
      return current === 'seeking' ? 'seeking' : 'buffering';
    case 'CAN_PLAY':
      if (current === 'playing' || current === 'paused' || current === 'seeking') return current;
      return 'ready';
    case 'PLAY_RESOLVED':
      return 'playing';
    case 'PAUSE':
      return current === 'idle' || current === 'ended' ? current : 'paused';
    case 'WAITING':
      return current === 'idle' || current === 'ended' || current === 'failed' ? current : 'buffering';
    case 'STALLED':
      return current === 'playing' || current === 'buffering' || current === 'loading'
        ? 'stalled'
        : current;
    case 'SEEKING':
      return current === 'idle' || current === 'failed' ? current : 'seeking';
    case 'SEEKED_PLAYING':
      return 'playing';
    case 'SEEKED_PAUSED':
      return 'paused';
    case 'SWITCH_SOURCE':
      return 'switching-source';
    case 'RECOVER_START':
      return 'recovering';
    case 'ENDED':
      return 'ended';
    case 'ERROR':
      return 'failed';
    default:
      return current;
  }
}

export function isNotAllowedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const message = 'message' in err ? String((err as { message?: unknown }).message) : '';
  return name === 'NotAllowedError' || /notallowederror|user gesture|autoplay/i.test(message);
}

/**
 * Maps internal playback errors to clear, user-friendly messages without exposing raw exceptions or URLs.
 */
export function userFriendlyPlaybackError(error: AudioPlaybackError): string {
  switch (error.code) {
    case 'AUTOPLAY_BLOCKED':
      return 'Playback requires user interaction. Press play to start.';
    case 'UNSUPPORTED_CODEC':
      return 'This audio format is not supported by your browser.';
    case 'EXPIRED_SIGNED_URL':
      return 'This stream link expired. Trying to refresh authorization.';
    case 'SEEK_UNSUPPORTED':
      return 'Seeking is not supported for this stream.';
    case 'INVALID_FILE':
    case 'DECODE_ERROR':
      return 'This audio file could not be decoded.';
    case 'UNSAFE_URL':
      return 'This source URL was blocked for security reasons.';
    case 'UNAVAILABLE_SOURCE':
      return 'This source is currently unavailable.';
    case 'NETWORK_ERROR':
      return 'Connection interrupted while loading audio.';
    default:
      return 'Playback could not be completed. Try another source or track.';
  }
}

/**
 * Monotonic operation guard preventing stale asynchronous callbacks or rapid track switches
 * from mutating the currently active track state.
 */
export class PlaybackOperationGuard {
  private generation = 0;

  public nextToken(): number {
    this.generation += 1;
    return this.generation;
  }

  public isCurrent(token: number): boolean {
    return token === this.generation;
  }

  public invalidate(): void {
    this.generation += 1;
  }

  public get currentGeneration(): number {
    return this.generation;
  }
}
