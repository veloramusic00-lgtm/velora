import { Check, Music, Play, Shuffle, UserPlus } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { deriveInitials } from '../../utils/format';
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

  const artist = id ? artistPool.find((a) => a.id === id) ?? null : null;
  if (!artist) {
    return (
      <div style={{ paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))' }}>
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Music size={30} color="var(--v-text-muted)" />
          <h1 style={{ fontSize: 22, fontWeight: 600 }}>Artist Profile Not Found</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
            No catalogue artist profile exists for this identifier. Search the music catalogue or your imported library for tracks by this artist.
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link to="/search" className="v-btn v-btn--primary">Search Music</Link>
            <Link to="/home" className="v-btn v-btn--secondary">Back to Home</Link>
          </div>
        </div>
      </div>
    );
  }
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingTop: 'calc(4px + env(safe-area-inset-top, 0px))' }}>
      <header
        style={{
          position: 'relative',
          borderRadius: 16,
          overflow: 'hidden',
          minHeight: 260,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          padding: '24px 18px 18px',
          backgroundColor: '#181818',
        }}
      >
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0 }}>
          <ArtworkImage
            src={artist.imageUrl}
            alt=""
            eager
            initials={deriveInitials(artist.name)}
            style={{ width: '100%', height: '100%' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(18,18,18,0.12) 0%, rgba(18,18,18,0.68) 55%, #121212 100%)',
            }}
          />
        </div>

        <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h1 style={{ fontSize: 'clamp(30px, 6vw, 48px)', fontWeight: 800, letterSpacing: '-0.03em', color: '#ffffff', lineHeight: 1.05 }}>
            {artist.name}
          </h1>
          {(artist.origin || artist.monthlyListenersLabel || artist.country) && (
            <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
              {[
                artist.origin ? `${artist.origin} Artist` : '',
                artist.monthlyListenersLabel || '',
                artist.country || '',
              ]
                .filter(Boolean)
                .join(' • ')}
            </div>
          )}
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.45, maxWidth: 640 }}>
            {artist.bio?.trim() ? artist.bio : 'Verified artist biography is unavailable.'}
          </p>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginTop: 4 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                style={{ minHeight: 36, padding: '0 16px', fontSize: 13, fontWeight: 700 }}
                aria-pressed={isFollowing}
                onClick={() => toggleFollowArtist(artist.id, artist.name)}
              >
                {isFollowing ? <Check size={15} /> : <UserPlus size={15} />}
                <span>{isFollowing ? 'Following' : 'Follow'}</span>
              </button>
              {artist.genres.slice(0, 3).map((g) => (
                <span key={g} className="v-badge">{g}</span>
              ))}
            </div>

            {popularTracks[0] && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="v-icon-btn v-icon-btn--plain"
                  aria-label="Shuffle Artist"
                  onClick={() => {
                    const shuffled = [...popularTracks].sort(() => Math.random() - 0.5);
                    playTrack(shuffled[0].id, shuffled.map((t) => t.id));
                  }}
                >
                  <Shuffle size={20} color="var(--v-accent)" />
                </button>
                <button
                  type="button"
                  className="sp-play-fab"
                  aria-label="Play Artist"
                  onClick={() => playTrack(popularTracks[0].id, popularTracks.map((t) => t.id))}
                >
                  <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {popularTracks.length > 0 && (
        <section>
          <h2 className="sp-section-head__title" style={{ fontSize: 18, marginBottom: 10 }}>Tracks</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {popularTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} queueIds={popularTracks.map((x) => x.id)} />
            ))}
          </div>
        </section>
      )}

      {popularTracks.length === 0 && albums.length === 0 && singles.length === 0 && collabTracks.length === 0 && (
        <div className="v-card" style={{ padding: 24, fontSize: 13, color: 'var(--v-text-secondary)' }}>
          No catalogue tracks or releases loaded for {artist.name} yet. Try searching VELORA for this artist in{' '}
          <Link to={`/search?q=${encodeURIComponent(artist.name)}`} style={{ color: 'var(--v-accent-soft)' }}>
            Search this artist
          </Link>
          .
        </div>
      )}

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
