import { describe, expect, it } from 'vitest';
import {
  isNotAllowedError,
  PlaybackOperationGuard,
  transitionPlaybackState,
  userFriendlyPlaybackError,
} from './playbackStateMachine';

describe('playbackStateMachine', () => {
  it('transitions consistently across all 13 playback lifecycle states', () => {
    let state = transitionPlaybackState('idle', 'LOAD_START');
    expect(state).toBe('loading');
    state = transitionPlaybackState(state, 'METADATA_LOADING');
    expect(state).toBe('metadata-loading');
    state = transitionPlaybackState(state, 'LOADED_METADATA');
    expect(state).toBe('buffering');
    state = transitionPlaybackState(state, 'CAN_PLAY');
    expect(state).toBe('ready');
    state = transitionPlaybackState(state, 'PLAY_RESOLVED');
    expect(state).toBe('playing');
    state = transitionPlaybackState(state, 'STALLED');
    expect(state).toBe('stalled');
    state = transitionPlaybackState(state, 'SWITCH_SOURCE');
    expect(state).toBe('switching-source');
    state = transitionPlaybackState(state, 'RECOVER_START');
    expect(state).toBe('recovering');
    state = transitionPlaybackState(state, 'PLAY_RESOLVED');
    expect(state).toBe('playing');
    state = transitionPlaybackState(state, 'SEEKING');
    expect(state).toBe('seeking');
    state = transitionPlaybackState(state, 'SEEKED_PAUSED');
    expect(state).toBe('paused');
    state = transitionPlaybackState(state, 'ENDED');
    expect(state).toBe('ended');
    state = transitionPlaybackState(state, 'ERROR');
    expect(state).toBe('failed');
    state = transitionPlaybackState(state, 'RESET');
    expect(state).toBe('idle');
  });

  it('prevents stale async callbacks via PlaybackOperationGuard', () => {
    const guard = new PlaybackOperationGuard();
    const first = guard.nextToken();
    expect(guard.isCurrent(first)).toBe(true);

    const second = guard.nextToken();
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(second)).toBe(true);

    guard.invalidate();
    expect(guard.isCurrent(second)).toBe(false);
  });

  it('detects NotAllowedError and returns clean user-friendly messages without raw exceptions', () => {
    expect(isNotAllowedError({ name: 'NotAllowedError', message: 'play() failed' })).toBe(true);
    expect(isNotAllowedError({ name: 'TypeError', message: 'Network error' })).toBe(false);

    expect(
      userFriendlyPlaybackError({
        code: 'AUTOPLAY_BLOCKED',
        message: 'NotAllowedError: raw browser trace',
        recoverable: true,
      })
    ).toBe('Playback requires user interaction. Press play to start.');
    expect(
      userFriendlyPlaybackError({
        code: 'UNSUPPORTED_CODEC',
        message: 'Internal codec error 0x800',
        recoverable: false,
      })
    ).toBe('This audio format is not supported by your browser.');
  });
});
