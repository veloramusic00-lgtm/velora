import type { PlaybackQueue, RepeatMode } from '../../types/velora';

export interface PersistedPlaybackQueue {
  currentTrackId: string | null;
  upNextIds: string[];
  shuffle: boolean;
  repeat: RepeatMode;
  positionSec: number;
  volume: number;
  muted: boolean;
  playbackRate: number;
}

export function isEphemeralTrackId(trackId: string): boolean {
  return trackId.startsWith('local-');
}

export function sanitizeQueueForPersistence(
  queue: PlaybackQueue,
  options: {
    shuffle: boolean;
    repeat: RepeatMode;
    positionSec: number;
    volume: number;
    muted: boolean;
    playbackRate: number;
  }
): PersistedPlaybackQueue {
  const safeCurrent =
    queue.currentTrackId && !isEphemeralTrackId(queue.currentTrackId)
      ? queue.currentTrackId
      : null;

  const safeUpNext = queue.upNextIds
    .filter((id) => !isEphemeralTrackId(id))
    .slice(0, 100);

  return {
    currentTrackId: safeCurrent,
    upNextIds: safeUpNext,
    shuffle: Boolean(options.shuffle),
    repeat: options.repeat,
    positionSec: Number.isFinite(options.positionSec) ? Math.max(0, options.positionSec) : 0,
    volume: Number.isFinite(options.volume) ? Math.max(0, Math.min(1, options.volume)) : 0.85,
    muted: Boolean(options.muted),
    playbackRate: Number.isFinite(options.playbackRate)
      ? Math.max(0.5, Math.min(2, options.playbackRate))
      : 1,
  };
}
