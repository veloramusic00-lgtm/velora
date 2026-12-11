import { Heart, Play, Shuffle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TrackRow } from '../../components/music/TrackRow';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { usePlayer } from '../../context/PlayerContext';
import { formatTotalCollectionDuration } from '../../utils/format';

export function LikedSongsPage() {
  const { likedTrackIds, isLoadingLibrary, getTrackById, playTrack } = usePlayer();

  const tracks = likedTrackIds
    .map((id) => getTrackById(id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const totalSec = tracks.reduce((sum, t) => sum + t.durationSec, 0);

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0].id, shuffled.map((t) => t.id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header
        className="v-card"
        style={{
          padding: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 20,
          background:
            'linear-gradient(135deg, rgba(239, 54, 70, 0.25) 0%, var(--v-surface-solid) 75%)',
        }}
      >
        <div
          style={{
            width: 140,
            height: 140,
            borderRadius: 18,
            display: 'grid',
            placeItems: 'center',
            background: 'var(--v-orb-gradient)',
            boxShadow: '0 14px 36px var(--v-glow)',
            flexShrink: 0,
          }}
        >
          <Heart size={54} fill="#ffffff" color="#ffffff" aria-hidden="true" />
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--v-accent-soft)' }}>
            Collection
          </span>
          <h1 style={{ fontSize: 32, fontWeight: 700 }}>Liked Songs</h1>
          <p className="tabular-nums" style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            {tracks.length} songs • {formatTotalCollectionDuration(totalSec)}
          </p>
          {tracks.length > 0 && (
            <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={() => playTrack(tracks[0].id, tracks.map((t) => t.id))}
              >
                <Play size={16} fill="currentColor" /> Play All
              </button>
              <button type="button" className="v-btn v-btn--secondary" onClick={handleShuffle}>
                <Shuffle size={15} /> Shuffle
              </button>
            </div>
          )}
        </div>
      </header>

      {isLoadingLibrary ? (
        <TrackListSkeleton rows={5} />
      ) : tracks.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Heart size={32} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No liked songs yet</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 360 }}>
            Tap the heart button on any track, featured collection, or inside Now Playing to save songs here.
          </p>
          <Link to="/home" className="v-btn v-btn--primary">
            Explore Music
          </Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((t, idx) => (
            <TrackRow key={t.id} track={t} index={idx} queueIds={tracks.map((x) => x.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
