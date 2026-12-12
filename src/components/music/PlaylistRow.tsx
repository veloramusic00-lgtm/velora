import { Music2, Pause, Play } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePlayer } from '../../context/PlayerContext';
import type { Playlist } from '../../types/velora';
import { ArtworkImage } from '../ui/ArtworkImage';

interface PlaylistRowProps {
  playlist: Playlist;
}

export function PlaylistRow({ playlist }: PlaylistRowProps) {
  const navigate = useNavigate();
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = usePlayer();

  const leadTrackId = playlist.trackIds[0];
  const isRowPlaying = Boolean(currentTrack && playlist.trackIds.includes(currentTrack.id) && isPlaying);

  const handlePlay = () => {
    if (currentTrack && playlist.trackIds.includes(currentTrack.id)) {
      togglePlayPause();
    } else if (leadTrackId) {
      playTrack(leadTrackId, playlist.trackIds);
    }
  };

  return (
    <div
      className="sp-track-row"
      style={{
        padding: '8px 10px',
        borderRadius: 10,
        backgroundColor: 'var(--v-surface)',
      }}
    >
      <button
        type="button"
        onClick={() => navigate(`/playlist/${playlist.id}`)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flex: 1,
          minWidth: 0,
          textAlign: 'left',
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 6,
            overflow: 'hidden',
            flexShrink: 0,
            backgroundColor: '#121212',
          }}
        >
          <ArtworkImage
            src={playlist.artworkUrl}
            alt={`${playlist.title} artwork`}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 14.5,
              fontWeight: 600,
              color: 'var(--v-text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {playlist.title}
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12,
              color: 'var(--v-text-secondary)',
              marginTop: 2,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            <span>By {playlist.creatorName}</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--v-text-muted)' }}>
              <Music2 size={12} aria-hidden="true" />
              <span className="tabular-nums">{playlist.trackIds.length} Songs</span>
            </span>
          </div>
        </div>
      </button>

      <button
        type="button"
        className="sp-play-fab"
        style={{ width: 38, height: 38 }}
        aria-label={isRowPlaying ? `Pause ${playlist.title}` : `Play ${playlist.title}`}
        onClick={handlePlay}
      >
        {isRowPlaying ? (
          <Pause size={15} fill="currentColor" />
        ) : (
          <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />
        )}
      </button>
    </div>
  );
}
