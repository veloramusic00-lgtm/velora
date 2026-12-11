import { Link, useParams } from 'react-router-dom';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES } from '../../data/catalog';

export function ExplorePage() {
  const { playlists } = usePlayer();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>Explore</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Curated genres, Hindi & English releases, and audiophile demonstration rooms.
        </p>
      </header>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">Genres & Moods</h2>
          <Link to="/genres" className="v-section-head__link">All Genres</Link>
        </div>
        <div className="v-media-grid">
          {GENRES.map((g) => (
            <GenreCard key={g.id} genre={g} />
          ))}
        </div>
      </section>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">New Releases</h2>
          <Link to="/new-releases" className="v-section-head__link">See All</Link>
        </div>
        <div className="v-media-grid">
          {ALBUMS.filter((a) => a.isNewRelease).map((alb) => (
            <AlbumCard key={alb.id} album={alb} />
          ))}
        </div>
      </section>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">Curated Playlists</h2>
        </div>
        <div className="v-media-grid">
          {playlists.map((pl) => (
            <PlaylistCard key={pl.id} playlist={pl} />
          ))}
        </div>
      </section>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">Featured Artists</h2>
        </div>
        <div className="v-media-grid">
          {ARTISTS.map((art) => (
            <ArtistCard key={art.id} artist={art} />
          ))}
        </div>
      </section>
    </div>
  );
}

export function GenresPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Genres</h1>
      <div className="v-media-grid">
        {GENRES.map((g) => (
          <GenreCard key={g.id} genre={g} />
        ))}
      </div>
    </div>
  );
}

export function GenreDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { allTracks } = usePlayer();
  const genre = GENRES.find((g) => g.id === id) ?? GENRES[0];
  const tracks = allTracks.filter((t) => t.genreIds.includes(genre.id));
  const albums = ALBUMS.filter((a) => a.genreIds.includes(genre.id));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header
        className="v-card"
        style={{
          padding: 24,
          background: `linear-gradient(135deg, ${genre.accentTint}38 0%, var(--v-surface-solid) 75%)`,
        }}
      >
        <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--v-accent-soft)' }}>
          Genre
        </span>
        <h1 style={{ fontSize: 30, fontWeight: 600, marginTop: 4 }}>{genre.name}</h1>
        <p style={{ fontSize: 14, color: 'var(--v-text-secondary)', marginTop: 6 }}>{genre.description}</p>
      </header>

      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Tracks</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={tracks.map((x) => x.id)} />
          ))}
        </div>
      </section>

      {albums.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Albums</h2>
          <div className="v-media-grid">
            {albums.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function CollectionListPage({ kind }: { kind: 'trending' | 'new-releases' }) {
  const { allTracks } = usePlayer();
  const albums =
    kind === 'trending' ? ALBUMS.filter((a) => a.isTrending) : ALBUMS.filter((a) => a.isNewRelease);
  const tracks =
    kind === 'trending' ? allTracks.filter((t) => t.isTrending) : allTracks.filter((t) => t.isNewRelease);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>
        {kind === 'trending' ? 'Trending Now' : 'New Releases'}
      </h1>
      <div className="v-media-grid">
        {albums.map((a) => (
          <AlbumCard key={a.id} album={a} />
        ))}
      </div>
      <section>
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Featured Tracks</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={tracks.map((x) => x.id)} />
          ))}
        </div>
      </section>
    </div>
  );
}
