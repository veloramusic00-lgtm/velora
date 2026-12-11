import { Loader2, Pause, Play, SkipForward } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { ArtworkImage } from '../ui/ArtworkImage';

export function MobileMiniPlayer() {
  const {
    currentTrack,
    hasActiveSession,
    isPlaying,
    isLoadingAudio,
    isBuffering,
    playbackError,
    positionSec,
    durationSec,
    togglePlayPause,
    nextTrack,
    openNowPlaying,
  } = usePlayer();

  if (!currentTrack || !hasActiveSession) return null;

  const pct = durationSec > 0 ? Math.min(100, (positionSec / durationSec) * 100) : 0;
  const busy = isLoadingAudio || isBuffering;

  return (
    <div
      className="v-mobile-mini-player v-glass"
      style={{
        position: 'fixed',
        left: 16,
        right: 16,
        bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))',
        zIndex: 85,
        borderRadius: 999,
        padding: '6px 8px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        overflow: 'hidden',
      }}
    >
      {/* Thin progress line along bottom edge */}
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 18,
          right: 18,
          bottom: 0,
          height: 2,
          background: 'rgba(255,255,255,0.1)',
          borderRadius: 999,
          overflow: 'hidden',
        }}
      >
        <span
          style={{
            display: 'block',
            height: '100%',
            width: `${pct}%`,
            background: 'var(--v-accent)',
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
            borderRadius: '50%',
            overflow: 'hidden',
            border: '1px solid var(--v-border-strong)',
            flexShrink: 0,
          }}
        >
          <ArtworkImage
            src={currentTrack.artworkUrl}
            alt={currentTrack.title}
            circular
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentTrack.title}
          </div>
          <div
            style={{
              fontSize: 11,
              color: playbackError ? 'var(--v-warning)' : 'var(--v-text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {playbackError
              ? playbackError.code === 'UNAVAILABLE_SOURCE'
                ? 'No audio asset — tap to open'
                : playbackError.message
              : busy
                ? 'Buffering audio...'
                : currentTrack.artistName}
          </div>
        </div>
      </button>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
        <button
          type="button"
          className="v-orb-btn"
          style={{ width: 38, height: 38 }}
          aria-label={busy ? 'Buffering' : isPlaying ? 'Pause' : 'Play'}
          onClick={togglePlayPause}
        >
          {busy ? (
            <Loader2 size={15} className="animate-spin" />
          ) : isPlaying ? (
            <Pause size={15} fill="currentColor" />
          ) : (
            <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
          )}
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
          aria-label="Next track"
          onClick={nextTrack}
        >
          <SkipForward size={16} />
        </button>
      </div>
    </div>
  );
}
