import { Check, Settings, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';

export function ProfilePage() {
  const { profile, updateProfile, notify } = useAppState();
  const { history, likedTrackIds, playlists, getTrackById } = usePlayer();
  const [nameInput, setNameInput] = useState(profile.displayName);

  const recentTracks = history
    .slice(0, 4)
    .map((h) => getTrackById(h.trackId))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header className="v-card" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <div style={{ width: 96, height: 96, borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--v-border-strong)' }}>
          <ArtworkImage src={profile.avatarUrl} alt={profile.displayName} circular eager style={{ width: '100%', height: '100%' }} />
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <span className="v-badge v-badge--demo" style={{ alignSelf: 'flex-start' }}>{profile.accountMode}</span>
          <h1 style={{ fontSize: 28, fontWeight: 700 }}>{profile.displayName}</h1>
          <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            {profile.handle} • {profile.email} • Member since {profile.memberSince}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 8 }}>
            <Link to="/settings" className="v-btn v-btn--secondary">
              <Settings size={15} /> Settings
            </Link>
            <Link to="/audio" className="v-btn v-btn--secondary">
              <SlidersHorizontal size={15} /> Audio Centre
            </Link>
          </div>
        </div>
      </header>

      {/* Listening Stats */}
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {[
          { label: 'Recently Played', value: history.length },
          { label: 'Liked Songs', value: likedTrackIds.length },
          { label: 'Playlists', value: playlists.length },
          { label: 'Favourite Genres', value: profile.favouriteGenres.length },
        ].map((stat) => (
          <div key={stat.label} className="v-card" style={{ padding: 16 }}>
            <div className="tabular-nums" style={{ fontSize: 24, fontWeight: 700 }}>{stat.value}</div>
            <div style={{ fontSize: 12, color: 'var(--v-text-muted)', marginTop: 2 }}>{stat.label}</div>
          </div>
        ))}
      </section>

      {/* Edit Display Name */}
      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2 style={{ fontSize: 16, fontWeight: 600 }}>Account Details</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <input
            type="text"
            className="v-input"
            style={{ flex: '1 1 220px' }}
            aria-label="Display name"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
          <button
            type="button"
            className="v-btn v-btn--primary"
            onClick={() => {
              if (nameInput.trim().length >= 2) {
                updateProfile({ displayName: nameInput.trim() });
                notify('Profile updated', 'success');
              }
            }}
          >
            <Check size={15} /> Save Name
          </button>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
          {profile.favouriteGenres.map((g) => (
            <span key={g} className="v-pill">{g}</span>
          ))}
        </div>
      </section>

      {recentTracks.length > 0 && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Recent Listening</h2>
            <Link to="/history" className="v-section-head__link">See All</Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {recentTracks.map((t, i) => (
              <TrackRow key={`${t.id}-${i}`} track={t} />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Playlists</h2>
        <div className="v-media-grid">
          {playlists.slice(0, 4).map((pl) => (
            <PlaylistCard key={pl.id} playlist={pl} />
          ))}
        </div>
      </section>
    </div>
  );
}
