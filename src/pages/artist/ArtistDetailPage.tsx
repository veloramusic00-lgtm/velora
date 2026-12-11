import { Check, Play, UserPlus } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { AlbumCard, ArtistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS } from '../../data/catalog';

export function ArtistDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { catalogBundle } = useAuthContext();
  const { getTrackById, playTrack } = usePlayer();
  const { followedArtistIds, toggleFollowArtist } = useAppState();

  const artistPool = catalogBundle?.artists && catalogBundle.artists.length > 0 ? catalogBundle.artists : ARTISTS;
  const albumPool = catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS;

  const artist = artistPool.find((a) => a.id === id) ?? artistPool[0];
  const isFollowing = followedArtistIds.includes(artist.id);

  const popularTracks = artist.popularTrackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const albums = albumPool.filter((a) => artist.albumIds.includes(a.id) && a.albumType !== 'Single');
  const singles = albumPool.filter((a) => artist.albumIds.includes(a.id) && a.albumType === 'Single');
  const collabTracks = artist.collaborationTrackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));
  const relatedArtists = artistPool.filter((a) => artist.relatedArtistIds.includes(a.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header
        className="v-card"
        style={{
          padding: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 24,
          background:
            'radial-gradient(circle at 20% 25%, rgba(196, 71, 77, 0.25), var(--v-surface-solid) 72%)',
        }}
      >
        <div style={{ width: 156, height: 156, borderRadius: '50%', overflow: 'hidden', border: '2px solid var(--v-border-strong)', flexShrink: 0 }}>
          <ArtworkImage src={artist.imageUrl} alt={artist.name} circular eager style={{ width: '100%', height: '100%' }} />
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span style={{ fontSize: 12, color: 'var(--v-accent-soft)', fontWeight: 600 }}>
            {artist.origin} Artist • {artist.monthlyListenersLabel}
            {artist.country ? ` • ${artist.country}` : ''}
          </span>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 40px)', fontWeight: 700, letterSpacing: '-0.02em' }}>
            {artist.name}
          </h1>
          <p style={{ fontSize: 14, color: 'var(--v-text-secondary)', lineHeight: 1.55, maxWidth: 640 }}>
            {artist.bio}
          </p>
          {artist.genres.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {artist.genres.map((g) => (
                <span key={g} className="v-badge">{g}</span>
              ))}
              {artist.musicbrainzArtistId && (
                <span className="v-badge">MBID: {artist.musicbrainzArtistId.slice(0, 8)}</span>
              )}
            </div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            {popularTracks[0] && (
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={() => playTrack(popularTracks[0].id, popularTracks.map((t) => t.id))}
              >
                <Play size={16} fill="currentColor" /> Play Artist
              </button>
            )}
            <button
              type="button"
              className="v-btn v-btn--secondary"
              aria-pressed={isFollowing}
              onClick={() => toggleFollowArtist(artist.id, artist.name)}
            >
              {isFollowing ? <Check size={16} /> : <UserPlus size={16} />}
              <span>{isFollowing ? 'Following' : 'Follow'}</span>
            </button>
          </div>
        </div>
      </header>

      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Popular Tracks</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {popularTracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={popularTracks.map((x) => x.id)} />
          ))}
        </div>
      </section>

      {albums.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Albums &amp; EPs</h2>
          <div className="v-media-grid">
            {albums.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        </section>
      )}

      {singles.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Singles</h2>
          <div className="v-media-grid">
            {singles.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        </section>
      )}

      {collabTracks.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Collaborations</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {collabTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} />
            ))}
          </div>
        </section>
      )}

      {relatedArtists.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Related Artists</h2>
          <div className="v-media-grid">
            {relatedArtists.map((ra) => (
              <ArtistCard key={ra.id} artist={ra} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
