import { Heart, Music2, Pause, Play } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePlayer } from '../../context/PlayerContext';
import type { Playlist } from '../../types/velora';
import { ArtworkImage } from '../ui/ArtworkImage';

interface FeaturedCollectionCardProps {
  playlist: Playlist;
}

export function FeaturedCollectionCard({ playlist }: FeaturedCollectionCardProps) {
  const navigate = useNavigate();
  const { currentTrack, isPlaying, playTrack, togglePlayPause, isLiked, toggleLike, getTrackById } =
    usePlayer();

  const leadTrackId = playlist.trackIds[0];
  const leadTrack = leadTrackId ? getTrackById(leadTrackId) : undefined;
  const isCollectionPlaying = Boolean(currentTrack && playlist.trackIds.includes(currentTrack.id) && isPlaying);
  const liked = leadTrackId ? isLiked(leadTrackId) : false;

  const handlePlay = () => {
    if (currentTrack && playlist.trackIds.includes(currentTrack.id)) {
      togglePlayPause();
    } else if (leadTrackId) {
      playTrack(leadTrackId, playlist.trackIds);
    }
  };

  return (
    <div style={{ position: 'relative', maxWidth: 560, paddingTop: 6 }}>
      {/* Stacked card peek behind top edge matching ref_phone_2 */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          top: 0,
          left: 14,
          right: 14,
          height: 20,
          borderRadius: '14px 14px 0 0',
          background: 'var(--v-surface-elevated)',
          border: '1px solid var(--v-border)',
          opacity: 0.7,
        }}
      />

      <article
        style={{
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          background:
            'linear-gradient(180deg, var(--v-surface-elevated) 0%, var(--v-surface-solid) 65%, var(--v-bg-deep) 100%)',
          border: '1px solid var(--v-border)',
          boxShadow: '0 14px 36px rgba(0, 0, 0, 0.44)',
        }}
      >
        {/* Seamless upper artwork area */}
        <div
          style={{
            position: 'relative',
            borderRadius: '22px 22px 16px 16px',
            overflow: 'hidden',
            aspectRatio: '16 / 9.2',
          }}
        >
          <button
            type="button"
            aria-label={`Open ${playlist.title} collection`}
            onClick={() => navigate(`/playlist/${playlist.id}`)}
            style={{ display: 'block', width: '100%', height: '100%' }}
          >
            <ArtworkImage
              src={playlist.artworkUrl}
              alt={`${playlist.title} stage artwork`}
              eager
              aspectRatio="16 / 9.2"
              style={{ width: '100%', height: '100%' }}
            />
          </button>

          {/* Centered translucent crimson-glass play orb matching Phone 2 */}
          <button
            type="button"
            aria-label={isCollectionPlaying ? `Pause ${playlist.title}` : `Play ${playlist.title}`}
            onClick={handlePlay}
            style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: 54,
              height: 54,
              borderRadius: '50%',
              display: 'grid',
              placeItems: 'center',
              background:
                'radial-gradient(circle at 32% 28%, rgba(238, 103, 97, 0.9), rgba(140, 38, 43, 0.82) 70%, rgba(48, 15, 19, 0.88))',
              border: '1px solid rgba(255, 255, 255, 0.25)',
              boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
              color: '#ffffff',
            }}
          >
            {isCollectionPlaying ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
            )}
          </button>
        </div>

        {/* Bottom frosted metadata & single heart action */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            padding: '12px 16px 14px',
          }}
        >
          <button
            type="button"
            onClick={() => navigate(`/playlist/${playlist.id}`)}
            style={{ textAlign: 'left', minWidth: 0, flex: 1 }}
          >
            <h3
              style={{
                fontSize: 18,
                fontWeight: 600,
                letterSpacing: '-0.015em',
                color: 'var(--v-text-primary)',
                lineHeight: 1.25,
              }}
            >
              {playlist.title}
            </h3>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                marginTop: 4,
                fontSize: 12,
                color: 'var(--v-text-secondary)',
              }}
            >
              <Music2 size={13} aria-hidden="true" />
              <span className="tabular-nums">{playlist.trackIds.length} Songs</span>
            </div>
          </button>

          {leadTrackId && (
            <button
              type="button"
              className="v-icon-btn"
              style={{ width: 42, height: 42, minWidth: 42, minHeight: 42 }}
              aria-label={liked ? `Remove ${leadTrack?.title ?? playlist.title} from favourites` : `Favourite ${leadTrack?.title ?? playlist.title}`}
              aria-pressed={liked}
              onClick={() => toggleLike(leadTrackId)}
            >
              <Heart
                size={17}
                fill={liked ? 'var(--v-accent)' : 'none'}
                color={liked ? 'var(--v-accent)' : 'currentColor'}
              />
            </button>
          )}
        </div>
      </article>
    </div>
  );
}
