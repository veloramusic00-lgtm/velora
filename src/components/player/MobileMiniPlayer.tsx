import { Heart, Loader2, Mic2, Pause, Play } from 'lucide-react';
import { useRef, type TouchEvent } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { ArtworkImage } from '../ui/ArtworkImage';

export function MobileMiniPlayer() {
  const {
    currentTrack,
    isPlaying,
    isLoadingAudio,
    isBuffering,
    playbackError,
    positionSec,
    durationSec,
    isLiked,
    toggleLike,
    togglePlayPause,
    nextTrack,
    prevTrack,
    openNowPlaying,
    openLyricsForTrack,
  } = usePlayer();

  const touchStartX = useRef<number | null>(null);

  if (!currentTrack) return null;

  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;
  const busy = isLoadingAudio || isBuffering;
  const liked = isLiked(currentTrack.id);

  const onTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (t) touchStartX.current = t.clientX;
  };

  const onTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    const t = e.changedTouches[0];
    if (startX === null || !t) return;
    const dx = t.clientX - startX;
    if (dx < -54) nextTrack();
    else if (dx > 54) prevTrack();
  };

  return (
    <div
      className="sp-mini-player"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Thin 2px progress bar along bottom edge */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 10,
          right: 10,
          bottom: 0,
          height: 2,
          background: 'rgba(255,255,255,0.14)',
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <span
          style={{
            display: 'block',
            height: '100%',
            width: `${pct}%`,
            background: '#ffffff',
            transition: 'width 180ms linear',
          }}
        />
      </span>

      <button
        type="button"
        onClick={openNowPlaying}
        aria-label={`Open Now Playing for ${currentTrack.title}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          flex: 1,
          minWidth: 0,
          textAlign: 'left',
        }}
      >
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 4,
            overflow: 'hidden',
            flexShrink: 0,
            backgroundColor: '#181818',
          }}
        >
          <ArtworkImage
            src={currentTrack.artworkUrl}
            alt={currentTrack.title}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 13.5,
              fontWeight: 600,
              color: '#ffffff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentTrack.title}
          </div>
          <div
            style={{
              fontSize: 11.5,
              color: playbackError ? 'var(--v-warning)' : 'var(--v-text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {playbackError
              ? playbackError.code === 'UNAVAILABLE_SOURCE'
                ? 'No playable source — tap for options'
                : playbackError.message
              : busy
                ? 'Buffering audio...'
                : currentTrack.artistName}
          </div>
        </div>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40, color: '#b3b3b3' }}
          aria-label={`Open lyrics for ${currentTrack.title}`}
          onClick={() => openLyricsForTrack(currentTrack.id)}
        >
          <Mic2 size={18} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
          aria-label={liked ? 'Remove favourite' : 'Add to favourites'}
          onClick={() => toggleLike(currentTrack.id)}
        >
          <Heart
            size={18}
            fill={liked ? 'var(--v-accent)' : 'none'}
            color={liked ? 'var(--v-accent)' : '#b3b3b3'}
          />
        </button>

        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 42, height: 42, minWidth: 42, minHeight: 42, color: '#ffffff' }}
          aria-label={busy ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
          onClick={togglePlayPause}
        >
          {busy ? (
            <Loader2 size={20} className="animate-spin" />
          ) : isPlaying ? (
            <Pause size={20} fill="currentColor" />
          ) : (
            <Play size={20} fill="currentColor" />
          )}
        </button>
      </div>
    </div>
  );
}
