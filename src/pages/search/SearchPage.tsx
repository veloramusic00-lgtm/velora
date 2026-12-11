import { Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES } from '../../data/catalog';

type SearchTab = 'all' | 'songs' | 'artists' | 'albums' | 'playlists';

const SUGGESTED_QUERIES = ['Midnight Confessions', 'Meera Sen', 'Raga Yaman', 'FLAC', 'Hindi', 'Starlit Reverie'];

export function SearchPage() {
  const navigate = useNavigate();
  const { recentSearches, addRecentSearch, clearRecentSearches } = useAppState();
  const { allTracks, playlists, playTrack } = usePlayer();

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [isDebouncing, setIsDebouncing] = useState(false);
  const [tab, setTab] = useState<SearchTab>('all');

  useEffect(() => {
    const trimmed = rawQuery.trim();
    const timer = window.setTimeout(
      () => {
        setDebouncedQuery(trimmed);
        setIsDebouncing(false);
      },
      trimmed === '' ? 0 : 180
    );
    return () => window.clearTimeout(timer);
  }, [rawQuery]);

  const q = debouncedQuery.toLowerCase();

  const results = useMemo(() => {
    if (!q) {
      return { songs: [], artists: [], albums: [], playlists: [], genres: [] };
    }
    return {
      songs: allTracks.filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          t.artistName.toLowerCase().includes(q) ||
          t.albumTitle.toLowerCase().includes(q) ||
          t.language.toLowerCase().includes(q) ||
          t.audioMetadata.codec.toLowerCase().includes(q)
      ),
      artists: ARTISTS.filter(
        (a) => a.name.toLowerCase().includes(q) || a.genres.some((g) => g.toLowerCase().includes(q))
      ),
      albums: ALBUMS.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.artistName.toLowerCase().includes(q) ||
          a.language.toLowerCase().includes(q)
      ),
      playlists: playlists.filter(
        (p) => p.title.toLowerCase().includes(q) || p.creatorName.toLowerCase().includes(q)
      ),
      genres: GENRES.filter((g) => g.name.toLowerCase().includes(q)),
    };
  }, [q, allTracks, playlists]);

  const totalResults =
    results.songs.length +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.genres.length;

  const topResultTrack = results.songs[0];

  const handleCommitSearch = (queryText: string) => {
    setRawQuery(queryText);
    setDebouncedQuery(queryText);
    addRecentSearch(queryText);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <header style={{ paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em', marginBottom: 14 }}>
          Search
        </h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rawQuery.trim()) addRecentSearch(rawQuery);
          }}
        >
          <label htmlFor="velora-search-input" className="visually-hidden">
            Search songs, artists, albums, playlists or genres
          </label>
          <div className="v-input-wrap">
            <Search
              size={18}
              aria-hidden="true"
              style={{ position: 'absolute', left: 14, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
            />
            <input
              id="velora-search-input"
              type="search"
              className="v-input v-input--with-icon v-input--clearable"
              value={rawQuery}
              onChange={(e) => {
                setRawQuery(e.target.value);
                setIsDebouncing(e.target.value.trim() !== '');
              }}
              placeholder="Search songs, Hindi or English artists, albums, codecs..."
            />
            {rawQuery && (
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Clear search query"
                onClick={() => {
                  setRawQuery('');
                  setDebouncedQuery('');
                }}
                style={{ position: 'absolute', right: 4, width: 36, height: 36, minWidth: 36, minHeight: 36 }}
              >
                <X size={16} />
              </button>
            )}
          </div>
        </form>
      </header>

      {/* Initial / Empty query state */}
      {!q && !isDebouncing && (
        <>
          {recentSearches.length > 0 && (
            <section aria-label="Recent searches">
              <div className="v-section-head">
                <h2 className="v-section-head__title">Recent Searches</h2>
                <button type="button" className="v-section-head__link" onClick={clearRecentSearches}>
                  Clear History
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {recentSearches.map((item) => (
                  <button
                    key={item}
                    type="button"
                    className="v-pill"
                    onClick={() => handleCommitSearch(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section aria-label="Trending & suggested searches">
            <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
              Trending Searches
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {SUGGESTED_QUERIES.map((sq) => (
                <button key={sq} type="button" className="v-pill" onClick={() => handleCommitSearch(sq)}>
                  {sq}
                </button>
              ))}
            </div>
          </section>

          <section aria-label="Browse categories">
            <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
              Browse Categories
            </h2>
            <div className="v-media-grid">
              {GENRES.map((genre) => (
                <GenreCard key={genre.id} genre={genre} />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Typing / Debounce Loading State */}
      {isDebouncing && <TrackListSkeleton rows={4} />}

      {/* Results State */}
      {q && !isDebouncing && (
        <>
          <div className="v-hscroll" role="tablist" aria-label="Filter search results" style={{ gap: 8 }}>
            {(
              [
                ['all', `All (${totalResults})`],
                ['songs', `Songs (${results.songs.length})`],
                ['artists', `Artists (${results.artists.length})`],
                ['albums', `Albums (${results.albums.length})`],
                ['playlists', `Playlists (${results.playlists.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`v-pill ${tab === id ? 'v-pill--active' : ''}`}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {totalResults === 0 ? (
            <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>No results for "{debouncedQuery}"</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 380 }}>
                Try another title, artist name, genre, or clear your search to browse trending Hindi and English releases.
              </p>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                onClick={() => {
                  setRawQuery('');
                  setDebouncedQuery('');
                }}
              >
                Clear Search
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {tab === 'all' && topResultTrack && (
                <section aria-label="Top result">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Top Result
                  </h2>
                  <div
                    className="v-card v-card--interactive"
                    style={{
                      padding: 16,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 16,
                      maxWidth: 480,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/track/${topResultTrack.id}`)}
                      style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', minWidth: 0, flex: 1 }}
                    >
                      <img
                        src={topResultTrack.artworkUrl}
                        alt={topResultTrack.title}
                        style={{ width: 68, height: 68, borderRadius: 14, objectFit: 'cover', flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 600 }}>{topResultTrack.title}</div>
                        <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                          Song • {topResultTrack.artistName}
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="v-btn v-btn--primary"
                      onClick={() => {
                        addRecentSearch(debouncedQuery);
                        playTrack(topResultTrack.id);
                      }}
                    >
                      Play
                    </button>
                  </div>
                </section>
              )}

              {(tab === 'all' || tab === 'songs') && results.songs.length > 0 && (
                <section aria-label="Matching songs">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Songs
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {results.songs.map((trk) => (
                      <TrackRow key={trk.id} track={trk} queueIds={results.songs.map((s) => s.id)} />
                    ))}
                  </div>
                </section>
              )}

              {(tab === 'all' || tab === 'artists') && results.artists.length > 0 && (
                <section aria-label="Matching artists">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Artists
                  </h2>
                  <div className="v-media-grid">
                    {results.artists.map((art) => (
                      <ArtistCard key={art.id} artist={art} />
                    ))}
                  </div>
                </section>
              )}

              {(tab === 'all' || tab === 'albums') && results.albums.length > 0 && (
                <section aria-label="Matching albums">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Albums
                  </h2>
                  <div className="v-media-grid">
                    {results.albums.map((alb) => (
                      <AlbumCard key={alb.id} album={alb} />
                    ))}
                  </div>
                </section>
              )}

              {(tab === 'all' || tab === 'playlists') && results.playlists.length > 0 && (
                <section aria-label="Matching playlists">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Playlists
                  </h2>
                  <div className="v-media-grid">
                    {results.playlists.map((pl) => (
                      <PlaylistCard key={pl.id} playlist={pl} />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
