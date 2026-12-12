import { describe, expect, it } from 'vitest';
import { reconcileNativeQueue } from '../nativeQueueRecovery';

describe('native playback queue recovery', () => {
  it('aligns the app queue to the active native item after background playback advanced', () => {
    expect(
      reconcileNativeQueue(
        { trackId: 'track-2', queueTrackIds: ['track-1', 'track-2', 'track-3'] },
        { currentTrackId: 'track-1', upNextIds: ['track-2', 'track-3'] }
      )
    ).toEqual({ currentTrackId: 'track-2', upNextIds: ['track-3'] });
  });

  it('preserves the persisted upcoming queue when native has no matching queue item', () => {
    expect(
      reconcileNativeQueue(
        { trackId: 'restored-track', queueTrackIds: [] },
        { currentTrackId: 'stale-track', upNextIds: ['next-track'] }
      )
    ).toEqual({ currentTrackId: 'restored-track', upNextIds: ['next-track'] });
    expect(
      reconcileNativeQueue(
        { trackId: null, queueTrackIds: [] },
        { currentTrackId: 'saved-track', upNextIds: ['next-track'] }
      )
    ).toEqual({ currentTrackId: 'saved-track', upNextIds: ['next-track'] });
  });
});
