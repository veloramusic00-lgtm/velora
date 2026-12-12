import { Heart, MoreVertical, Pause, Play } from 'lucide-react';
import { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import type { Track } from '../../types/velora';
import { formatDuration } from '../../utils/format';
import { ArtworkImage } from '../ui/ArtworkImage';
import { QualityBadge } from '../ui/QualityBadge';

interface TrackRowProps {
  track: Track;
  index?: number;
  queueIds?: string[];
  showAlbum?: boolean;
  showQuality?: boolean;
}

export function TrackRow({
  track,
  index,
  queueIds,
  showAlbum = true,
  showQuality = true,
}: TrackRowProps) {
  const navigate = useNavigate();
  const { currentTrack, isPlaying, playTrack, togglePlayPause, isLiked, toggleLike } = usePlayer();
  const { openContextMenu } = useAppState();
  const longPressTimer = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);

  const isCurrent = currentTrack?.id === track.id;
  const activePlaying = isCurrent && isPlaying;
  const liked = isLiked(track.id);

  const handlePlayRow = () => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(track.id, queueIds);
    }
  };

  return (
    <div
      className="v-card"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '8px 12px',
        borderRadius: 14,
        borderColor: isCurrent ? 'var(--v-accent-border)' : undefined,
        backgroundColor: isCurrent ? 'var(--v-accent-surface)' : undefined,
      }}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        if (!touch) return;
        const x = touch.clientX;
        const y = touch.clientY;
        suppressNextClickRef.current = false;
        longPressTimer.current = window.setTimeout(() => {
          suppressNextClickRef.current = true;
          openContextMenu(track, x, y);
        }, 520);
      }}
      onTouchEnd={() => {
        if (longPressTimer.current) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
      }}
      onTouchMove={() => {
        if (longPressTimer.current) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1 }}>
        {typeof index === 'number' && (
          <span
            className="tabular-nums"
            style={{
              width: 22,
              textAlign: 'center',
              fontSize: 12,
              color: isCurrent ? 'var(--v-accent-soft)' : 'var(--v-text-muted)',
              flexShrink: 0,
            }}
          >
            {index + 1}
          </span>
        )}

        <button
          type="button"
          onClick={handlePlayRow}
          aria-label={activePlaying ? `Pause ${track.title}` : `Play ${track.title}`}
          style={{
            position: 'relative',
            width: 44,
            height: 44,
            borderRadius: 10,
            overflow: 'hidden',
            flexShrink: 0,
          }}
        >
          <span aria-hidden="true" style={{ display: 'block', width: '100%', height: '100%', pointerEvents: 'none' }}>
            <ArtworkImage src={track.artworkUrl} alt={track.title} style={{ width: '100%', height: '100%' }} />
          </span>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              background: isCurrent ? 'rgba(16,8,11,0.52)' : 'rgba(16,8,11,0.22)',
              color: '#ffffff',
              pointerEvents: 'none',
            }}
          >
            {activePlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}
          </span>
        </button>

        <div style={{ minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => {
              if (suppressNextClickRef.current) {
                suppressNextClickRef.current = false;
                return;
              }
              navigate(`/track/${track.id}`);
            }}
            style={{
              display: 'block',
              maxWidth: '100%',
              textAlign: 'left',
              fontSize: 14,
              fontWeight: 500,
              color: isCurrent ? 'var(--v-accent-soft)' : 'var(--v-text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {track.title}
          </button>
          <div
            style={{
              fontSize: 12,
              color: 'var(--v-text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <span>{track.artistName}</span>
            {showAlbum && <span style={{ color: 'var(--v-text-muted)' }}> • {track.albumTitle}</span>}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        {showQuality && track.audioMetadata.badges[0] && (
          <span className="v-hide-mobile">
            <QualityBadge badge={track.audioMetadata.badges[0]} />
          </span>
        )}
        <span
          className="tabular-nums"
          style={{ fontSize: 12, color: 'var(--v-text-muted)', minWidth: 38, textAlign: 'right' }}
        >
          {formatDuration(track.durationSec)}
        </span>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 38, height: 38, minWidth: 38, minHeight: 38 }}
          aria-label={liked ? `Remove ${track.title} from favourites` : `Add ${track.title} to favourites`}
          aria-pressed={liked}
          onClick={() => toggleLike(track.id)}
        >
          <Heart
            size={16}
            fill={liked ? 'var(--v-accent)' : 'none'}
            color={liked ? 'var(--v-accent)' : 'var(--v-text-muted)'}
          />
        </button>
        <button
          type="button"
          className="v-icon-btn v-icon-btn--plain"
          style={{ width: 38, height: 38, minWidth: 38, minHeight: 38 }}
          aria-label={`More actions for ${track.title}`}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            openContextMenu(track, rect.left - 180, rect.bottom + 4);
          }}
        >
          <MoreVertical size={16} />
        </button>
      </div>
    </div>
  );
}
