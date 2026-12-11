import {
  Headphones,
  Heart,
  Info,
  ListMusic,
  Maximize2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { formatDuration } from '../../utils/format';
import { ArtworkImage } from '../ui/ArtworkImage';
import { QualityBadge } from '../ui/QualityBadge';

export function DesktopBottomPlayer() {
  const navigate = useNavigate();
  const { settings } = useAppState();
  const {
    currentTrack,
    isPlaying,
    positionSec,
    durationSec,
    volume,
    muted,
    shuffle,
    repeat,
    togglePlayPause,
    nextTrack,
    prevTrack,
    seekTo,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    isLiked,
    toggleLike,
    openNowPlaying,
    setQueueOpen,
    setLyricsOpen,
    setAudioInfoOpen,
    activeOutputDevice,
  } = usePlayer();

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack.id);
  const safeDur = Math.max(1, durationSec);
  const remaining = Math.max(0, safeDur - positionSec);

  return (
    <aside
      aria-label="Desktop audio player bar"
      className="v-glass v-glass--strong v-desktop-player"
      style={{
        position: 'fixed',
        left: 12,
        right: 12,
        bottom: 10,
        height: 'var(--v-desktop-player-height)',
        zIndex: 90,
        borderRadius: 20,
        padding: '0 16px',
        alignItems: 'center',
      }}
    >
      {/* Left: Track Identity & Favourite */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <button
          type="button"
          onClick={openNowPlaying}
          aria-label={`Open Now Playing for ${currentTrack.title}`}
          style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            overflow: 'hidden',
            border: '1.5px solid var(--v-border-strong)',
            flexShrink: 0,
          }}
        >
          <ArtworkImage src={currentTrack.artworkUrl} alt={currentTrack.title} circular style={{ width: '100%', height: '100%' }} />
        </button>

        <div style={{ minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={openNowPlaying}
            style={{
              display: 'block',
              maxWidth: '100%',
              textAlign: 'left',
              fontSize: 14,
              fontWeight: 600,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentTrack.title}
          </button>
          <button
            type="button"
            onClick={() => navigate(`/artist/${currentTrack.artistId}`)}
            style={{
              display: 'block',
              maxWidth: '100%',
              textAlign: 'left',
              fontSize: 12,
              color: 'var(--v-text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentTrack.artistName}
          </button>
        </div>

        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 38, height: 38, minWidth: 38, minHeight: 38 }}
          aria-label={liked ? 'Remove from favourites' : 'Add to favourites'}
          aria-pressed={liked}
          onClick={() => toggleLike(currentTrack.id)}
        >
          <Heart size={17} fill={liked ? 'var(--v-accent)' : 'none'} color={liked ? 'var(--v-accent)' : 'currentColor'} />
        </button>
      </div>

      {/* Centre: Transport Controls & Timeline */}
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34, color: shuffle ? 'var(--v-accent)' : 'var(--v-text-secondary)' }}
            aria-label="Toggle shuffle"
            aria-pressed={shuffle}
            onClick={toggleShuffle}
          >
            <Shuffle size={16} />
          </button>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
            aria-label="Previous track"
            onClick={prevTrack}
          >
            <SkipBack size={18} />
          </button>
          <button
            type="button"
            className="v-orb-btn"
            style={{ width: 42, height: 42 }}
            aria-label={isPlaying ? 'Pause' : 'Play'}
            onClick={togglePlayPause}
          >
            {isPlaying ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" style={{ marginLeft: 2 }} />}
          </button>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
            aria-label="Next track"
            onClick={nextTrack}
          >
            <SkipForward size={18} />
          </button>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34, color: repeat !== 'off' ? 'var(--v-accent)' : 'var(--v-text-secondary)' }}
            aria-label={`Repeat mode: ${repeat}`}
            onClick={cycleRepeat}
          >
            {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', maxWidth: 460 }}>
          <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--v-text-muted)', minWidth: 34, textAlign: 'right' }}>
            {formatDuration(positionSec)}
          </span>
          <input
            type="range"
            aria-label="Playback position"
            min={0}
            max={safeDur}
            value={positionSec}
            onChange={(e) => seekTo(Number(e.target.value))}
            style={{ flex: 1, accentColor: 'var(--v-accent)', height: 4, cursor: 'pointer' }}
          />
          <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--v-text-muted)', minWidth: 38 }}>
            -{formatDuration(remaining)}
          </span>
        </div>
      </div>

      {/* Right: Quality, Lyrics, Queue, Output Device, Volume, Expand */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, minWidth: 0 }}>
        {settings.audioQuality.showCodecInPlayerBar && currentTrack.audioMetadata.badges[0] && (
          <button
            type="button"
            className="v-hide-tablet"
            onClick={() => setAudioInfoOpen(true)}
            aria-label="Open technical audio information"
            style={{ display: 'inline-flex' }}
          >
            <QualityBadge badge={currentTrack.audioMetadata.badges[0]} />
          </button>
        )}
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          aria-label="Technical audio information"
          onClick={() => setAudioInfoOpen(true)}
        >
          <Info size={16} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          aria-label="Lyrics"
          onClick={() => setLyricsOpen(true)}
        >
          <Mic2 size={16} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          aria-label="Playback queue"
          onClick={() => setQueueOpen(true)}
        >
          <ListMusic size={16} />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          aria-label={`Output device: ${activeOutputDevice.name}`}
          onClick={() => navigate('/audio?tab=devices')}
        >
          <Headphones size={16} />
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
            aria-label={muted ? 'Unmute' : 'Mute'}
            onClick={toggleMute}
          >
            {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </button>
          <input
            type="range"
            aria-label="Master volume"
            className="v-hide-tablet"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            style={{ width: 68, accentColor: 'var(--v-accent)', cursor: 'pointer' }}
          />
        </div>

        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          aria-label="Open full screen Now Playing"
          onClick={openNowPlaying}
        >
          <Maximize2 size={16} />
        </button>
      </div>
    </aside>
  );
}
