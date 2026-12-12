import { Music } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES, GENRE_DISCOVERY_QUERIES } from '../../data/catalog';
import { openMusicDiscoveryService } from '../../music/discovery/OpenMusicDiscoveryService';
import type { Track } from '../../types/velora';

export function ExplorePage() {
  const { catalogBundle } = useAuthContext();
  const { playlists, discoveredTracks, isLoadingDiscovery } = usePlayer();

  const genres = catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES;
  const albums = catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS;
  const artists = catalogBundle?.artists && catalogBundle.artists.length > 0 ? catalogBundle.artists : ARTISTS;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 26, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>Explore</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Browse genres, live open-license audio streams, verified releases, and personal playlists.
        </p>
      </header>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">Genres &amp; Moods</h2>
          <Link to="/genres" className="v-section-head__link">All Genres</Link>
        </div>
        <div className="v-media-grid">
          {genres.map((g) => (
            <GenreCard key={g.id} genre={g} />
          ))}
        </div>
      </section>

      <section>
        <div className="v-section-head">
          <h2 className="v-section-head__title">Open-License Releases (Live Discovery)</h2>
          <Link to="/trending" className="v-section-head__link">See All</Link>
        </div>
        {isLoadingDiscovery && discoveredTracks.length === 0 ? (
          <TrackListSkeleton rows={4} />
        ) : discoveredTracks.length === 0 ? (
          <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
            No open discovery tracks loaded yet. Search Audius or Internet Archive via <Link to="/acquire" style={{ color: 'var(--v-accent-soft)' }}>Acquire Music</Link>.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {discoveredTracks.slice(0, 6).map((trk, i) => (
              <TrackRow key={trk.id} track={trk} index={i} queueIds={discoveredTracks.map((x) => x.id)} />
            ))}
          </div>
        )}
      </section>

      {albums.length > 0 && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Catalogue Releases</h2>
            <Link to="/new-releases" className="v-section-head__link">See All</Link>
          </div>
          <div className="v-media-grid">
            {albums.map((alb) => (
              <AlbumCard key={alb.id} album={alb} />
            ))}
          </div>
        </section>
      )}

      {playlists.length > 0 && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Playlists</h2>
          </div>
          <div className="v-media-grid">
            {playlists.map((pl) => (
              <PlaylistCard key={pl.id} playlist={pl} />
            ))}
          </div>
        </section>
      )}

      {artists.length > 0 && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Artists</h2>
          </div>
          <div className="v-media-grid">
            {artists.map((art) => (
              <ArtistCard key={art.id} artist={art} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function GenresPage() {
  const { catalogBundle } = useAuthContext();
  const genres = catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Genres</h1>
      <div className="v-media-grid">
        {genres.map((g) => (
          <GenreCard key={g.id} genre={g} />
        ))}
      </div>
    </div>
  );
}

export function GenreDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { catalogBundle } = useAuthContext();
  const { settings } = useAppState();
  const { allTracks, registerExternalTrack } = usePlayer();

  const genres = catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES;
  const albums = catalogBundle?.albums ?? ALBUMS;
  const genre = id ? genres.find((g) => g.id === id) ?? null : null;

  const [liveTracks, setLiveTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    if (!genre) return;
    const querySpec = GENRE_DISCOVERY_QUERIES[genre.id] ?? { searchQuery: genre.name };
    let cancelled = false;
    setLoading(true);
    setFetchError(null);
    void openMusicDiscoveryService
      .fetchGenreTracks({
        audiusGenre: querySpec.audiusGenre,
        searchQuery: querySpec.searchQuery,
        limit: 12,
        offlineMode: settings.general.demoOfflineMode,
      })
      .then((res) => {
        if (cancelled) return;
        res.candidates.forEach((cand) => registerExternalTrack(cand));
        setLiveTracks(res.tracks);
      })
      .catch((err) => {
        if (cancelled) return;
        setFetchError(err instanceof Error ? err.message : 'Unable to reach open-audio discovery providers.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [genre, settings.general.demoOfflineMode, registerExternalTrack, retryToken]);

  if (!genre) {
    return (
      <div style={{ paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))' }}>
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Music size={30} color="var(--v-text-muted)" />
          <h1 style={{ fontSize: 22, fontWeight: 600 }}>Genre Not Found</h1>
          <Link to="/genres" className="v-btn v-btn--primary">View All Genres</Link>
        </div>
      </div>
    );
  }

  const localMatching = allTracks.filter((t) => t.genreIds.includes(genre.id));
  const combinedTracks = [...localMatching, ...liveTracks.filter((lt) => !localMatching.some((m) => m.id === lt.id))];
  const genreAlbums = albums.filter((a) => a.genreIds.includes(genre.id));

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
        <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Tracks ({combinedTracks.length})</h2>
        {loading && combinedTracks.length === 0 ? (
          <TrackListSkeleton rows={5} />
        ) : fetchError && combinedTracks.length === 0 ? (
          <div className="v-card" style={{ padding: 20, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontSize: 13, color: 'var(--v-warning)' }}>{fetchError}</span>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setRetryToken((t) => t + 1)}>
              Retry
            </button>
          </div>
        ) : combinedTracks.length === 0 ? (
          <div className="v-card" style={{ padding: 24, fontSize: 13, color: 'var(--v-text-secondary)' }}>
            No tracks loaded for {genre.name} right now. Try searching in <Link to="/search" style={{ color: 'var(--v-accent-soft)' }}>Search</Link> or <Link to="/acquire" style={{ color: 'var(--v-accent-soft)' }}>Acquire Music</Link>.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {combinedTracks.map((t, i) => (
              <TrackRow key={t.id} track={t} index={i} queueIds={combinedTracks.map((x) => x.id)} />
            ))}
          </div>
        )}
      </section>

      {genreAlbums.length > 0 && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Albums</h2>
          <div className="v-media-grid">
            {genreAlbums.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export function CollectionListPage({ kind }: { kind: 'trending' | 'new-releases' }) {
  const { catalogBundle } = useAuthContext();
  const { allTracks, localTracks, discoveredTracks, isLoadingDiscovery, discoveryError, refreshDiscoveryFeed } = usePlayer();
  const albums = (catalogBundle?.albums ?? ALBUMS).filter((a) =>
    kind === 'trending' ? a.isTrending : a.isNewRelease
  );
  const matchingCatalog = allTracks.filter((t) => (kind === 'trending' ? t.isTrending : t.isNewRelease));
  const tracks =
    kind === 'new-releases'
      ? [...localTracks, ...matchingCatalog, ...discoveredTracks.slice().reverse()].filter(
          (t, i, arr) => arr.findIndex((x) => x.id === t.id) === i
        )
      : discoveredTracks.length > 0
        ? discoveredTracks
        : matchingCatalog;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>
        {kind === 'trending' ? 'Trending Open Music' : 'New Releases & Discovery'}
      </h1>
      {albums.length > 0 && (
        <div className="v-media-grid">
          {albums.map((a) => (
            <AlbumCard key={a.id} album={a} />
          ))}
        </div>
      )}
      {isLoadingDiscovery && tracks.length === 0 ? (
        <TrackListSkeleton rows={6} />
      ) : discoveryError && tracks.length === 0 ? (
        <div className="v-card" style={{ padding: 24, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontSize: 13, color: 'var(--v-warning)' }}>{discoveryError}</span>
          <button type="button" className="v-btn v-btn--primary" onClick={() => void refreshDiscoveryFeed()}>
            Retry Feed
          </button>
        </div>
      ) : tracks.length === 0 ? (
        <div className="v-card" style={{ padding: 24, fontSize: 13, color: 'var(--v-text-secondary)' }}>
          No tracks loaded right now. Search open providers in <Link to="/acquire" style={{ color: 'var(--v-accent-soft)' }}>Acquire Music</Link>.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((t, i) => (
            <TrackRow key={t.id} track={t} index={i} queueIds={tracks.map((x) => x.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
