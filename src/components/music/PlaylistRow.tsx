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
      className="v-glass v-playlist-row"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        padding: '8px 10px 8px 8px',
        borderRadius: 999,
        minHeight: 64,
        background:
          'linear-gradient(90deg, rgba(46, 20, 26, 0.72) 0%, rgba(28, 12, 16, 0.68) 65%, rgba(44, 18, 22, 0.72) 100%)',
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
          paddingRight: 4,
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: '50%',
            overflow: 'hidden',
            border: '1.5px solid rgba(255,255,255,0.2)',
            flexShrink: 0,
          }}
        >
          <ArtworkImage
            src={playlist.artworkUrl}
            alt={`${playlist.title} artwork`}
            circular
            style={{ width: '100%', height: '100%' }}
          />
        </div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 15,
              fontWeight: 500,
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
        aria-label={isRowPlaying ? `Pause ${playlist.title}` : `Play ${playlist.title}`}
        onClick={handlePlay}
        style={{
          width: 42,
          height: 42,
          minWidth: 42,
          minHeight: 42,
          borderRadius: '50%',
          display: 'grid',
          placeItems: 'center',
          background:
            'radial-gradient(circle at 35% 30%, rgba(154, 64, 68, 0.72), rgba(58, 22, 26, 0.9))',
          border: '1px solid rgba(255, 255, 255, 0.16)',
          color: '#ffffff',
          flexShrink: 0,
        }}
      >
        {isRowPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" style={{ marginLeft: 2 }} />}
      </button>
    </div>
  );
}
