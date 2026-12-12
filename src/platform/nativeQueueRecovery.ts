import type { NativePlaybackState } from './platform.types';

export function reconcileNativeQueue(
  state: Pick<NativePlaybackState, 'trackId' | 'queueTrackIds'>,
  localQueue: { currentTrackId: string | null; upNextIds: string[] }
): { currentTrackId: string | null; upNextIds: string[] } {
  if (!state.trackId) return localQueue;
  const queueTrackIds = state.queueTrackIds ?? [];
  const currentIndex = queueTrackIds.indexOf(state.trackId);
  return {
    currentTrackId: state.trackId,
    upNextIds:
      currentIndex >= 0
        ? queueTrackIds.slice(currentIndex + 1)
        : localQueue.upNextIds,
  };
}
