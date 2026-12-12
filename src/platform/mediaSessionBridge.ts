import type {
  MediaSessionActionHandlers,
  MediaSessionPlaybackSnapshot,
  MediaSessionTrackPayload,
} from './platform.types';

function resolveAbsoluteArtworkUrl(artworkUrl?: string | null): string | null {
  if (!artworkUrl) return null;
  if (/^(https?:|data:|blob:)/i.test(artworkUrl)) {
    return artworkUrl;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    try {
      return new URL(artworkUrl, window.location.origin).toString();
    } catch {
      return artworkUrl;
    }
  }
  return artworkUrl;
}

function getNavigatorMediaSession(): MediaSession | null {
  if (typeof navigator === 'undefined') return null;
  return navigator.mediaSession ?? null;
}

export function syncMediaSessionMetadata(track: MediaSessionTrackPayload | null): void {
  const session = getNavigatorMediaSession();
  if (!session) return;

  if (!track) {
    try {
      session.metadata = null;
    } catch {
      // Ignore read-only / restricted MediaSession mocks
    }
    return;
  }

  if (typeof MediaMetadata === 'undefined') return;

  const resolvedArtwork = resolveAbsoluteArtworkUrl(track.artworkUrl);
  const artwork: MediaImage[] = resolvedArtwork
    ? [
        { src: resolvedArtwork, sizes: '256x256' },
        { src: resolvedArtwork, sizes: '512x512' },
      ]
    : [];

  try {
    session.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist,
      album: track.album,
      artwork,
    });
  } catch {
    // Graceful fallback when browser blocks MediaMetadata construction
  }
}

export function syncMediaSessionPlaybackState(snapshot: MediaSessionPlaybackSnapshot): void {
  const session = getNavigatorMediaSession();
  if (!session) return;

  const nextState: MediaSessionPlaybackState = snapshot.isPlaying
    ? 'playing'
    : snapshot.playbackStatus === 'paused' || snapshot.playbackStatus === 'ended'
      ? 'paused'
      : 'none';

  try {
    session.playbackState = nextState;
  } catch {
    // Ignore unsupported setter
  }

  if (typeof session.setPositionState === 'function') {
    const duration = Number.isFinite(snapshot.durationSec) ? snapshot.durationSec : 0;
    const rate =
      Number.isFinite(snapshot.playbackRate) && snapshot.playbackRate > 0
        ? snapshot.playbackRate
        : 1;

    if (duration > 0) {
      const clampedPosition = Math.max(
        0,
        Math.min(duration, Number.isFinite(snapshot.positionSec) ? snapshot.positionSec : 0)
      );
      try {
        session.setPositionState({
          duration,
          playbackRate: rate,
          position: clampedPosition,
        });
      } catch {
        // Ignore transient browser RangeError during track switches
      }
    }
  }
}

export function registerMediaSessionHandlers(handlers: MediaSessionActionHandlers): () => void {
  const session = getNavigatorMediaSession();
  if (!session || typeof session.setActionHandler !== 'function') {
    return () => {};
  }

  const registeredActions: MediaSessionAction[] = [];

  const bind = (action: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
    try {
      session.setActionHandler(action, fn);
      if (fn) registeredActions.push(action);
    } catch {
      // Action may not be supported on older browsers
    }
  };

  if (handlers.onPlay) bind('play', () => handlers.onPlay?.());
  if (handlers.onPause) bind('pause', () => handlers.onPause?.());
  if (handlers.onNextTrack) bind('nexttrack', () => handlers.onNextTrack?.());
  if (handlers.onPreviousTrack) bind('previoustrack', () => handlers.onPreviousTrack?.());
  if (handlers.onStop) bind('stop', () => handlers.onStop?.());

  if (handlers.onSeekTo) {
    bind('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        handlers.onSeekTo?.(details.seekTime);
      }
    });
  }

  if (handlers.onSeekForward) {
    bind('seekforward', (details) => {
      const offset =
        typeof details.seekOffset === 'number' && details.seekOffset > 0
          ? details.seekOffset
          : 10;
      handlers.onSeekForward?.(offset);
    });
  }

  if (handlers.onSeekBackward) {
    bind('seekbackward', (details) => {
      const offset =
        typeof details.seekOffset === 'number' && details.seekOffset > 0
          ? details.seekOffset
          : 10;
      handlers.onSeekBackward?.(offset);
    });
  }

  return () => {
    for (const action of registeredActions) {
      try {
        session.setActionHandler(action, null);
      } catch {
        // Ignore cleanup failures on restricted browsers
      }
    }
  };
}

export function clearMediaSession(): void {
  syncMediaSessionMetadata(null);
  syncMediaSessionPlaybackState({
    isPlaying: false,
    playbackStatus: 'idle',
    durationSec: 0,
    positionSec: 0,
    playbackRate: 1,
  });
}
