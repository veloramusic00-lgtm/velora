import { Disc3, Play, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlbumCard, ArtistCard, GenreCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS, GENRES } from '../../data/catalog';
import { artworkResolver } from '../../music/artwork/services/ArtworkResolver';
import { musicBrainzProvider } from '../../music/metadata/providers/MusicBrainzProvider';
import { theAudioDBProvider } from '../../music/metadata/providers/TheAudioDBProvider';
import type { NormalizedRecordingMetadata } from '../../music/metadata/types/metadata.types';
import { executeCatalogueSearch } from '../../music/search/MusicSearchEngine';
import { searchCache } from '../../music/search/SearchCache';
import { audioSourceResolver } from '../../music/sources/services/AudioSourceResolver';
import type { AudioSourceCandidate } from '../../music/sources/types/source.types';
import { formatDuration } from '../../utils/format';

type SearchTab = 'all' | 'songs' | 'local' | 'cloud' | 'artists' | 'albums' | 'playlists';

const SUGGESTED_QUERIES = [
  'Ambient',
  'Piano',
  'Acoustic',
  'Classical',
  'Electronic',
  'Jazz',
  'FLAC',
];

export function SearchPage() {
  const navigate = useNavigate();
  const { catalogBundle } = useAuthContext();
  const { profile, settings, recentSearches, addRecentSearch, clearRecentSearches } = useAppState();
  const { allTracks, playlists, history, playTrack, registerExternalTrack } = usePlayer();

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [songPageSize, setSongPageSize] = useState(20);

  // External discovery state (off the critical playback & local search path)
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [mbRecordings, setMbRecordings] = useState<NormalizedRecordingMetadata[]>([]);
  const [mbArtworkById, setMbArtworkById] = useState<Record<string, string>>({});
  const [openAudioCandidates, setOpenAudioCandidates] = useState<AudioSourceCandidate[]>([]);
  const externalAbortRef = useRef<AbortController | null>(null);

  const artists = useMemo(
    () => (catalogBundle?.artists && catalogBundle.artists.length > 0 ? catalogBundle.artists : ARTISTS),
    [catalogBundle]
  );
  const albums = useMemo(
    () => (catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS),
    [catalogBundle]
  );
  const genres = useMemo(
    () => (catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES),
    [catalogBundle]
  );

  const results = useMemo(
    () =>
      executeCatalogueSearch(
        debouncedQuery,
        {
          tracks: allTracks,
          artists,
          albums,
          genres,
          playlists,
          listeningHistory: history,
        },
        { page: 1, pageSize: songPageSize }
      ),
    [debouncedQuery, allTracks, artists, albums, genres, playlists, history, songPageSize]
  );

  const cloudFiles = useMemo(
    () =>
      executeCatalogueSearch(
        debouncedQuery,
        {
          tracks: allTracks.filter((track) => track.sourceKind === 'supabase-storage'),
          artists: [],
          albums: [],
          genres: [],
          playlists: [],
          listeningHistory: history,
        },
        { page: 1, pageSize: 50 }
      ).songs.map(({ track }) => track),
    [debouncedQuery, allTracks, history]
  );

  const q = debouncedQuery.trim();
  const totalResults =
    results.totalSongsCount +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.genres.length;

  const topResultTrack = results.songs[0]?.track;

  const handleCommitSearch = (queryText: string) => {
    setRawQuery(queryText);
    setDebouncedQuery(queryText);
    addRecentSearch(queryText);
  };

  const handleExternalDiscovery = useCallback(async () => {
    if (!q) return;
    externalAbortRef.current?.abort();
    setExternalError(null);
    setOpenAudioCandidates([]);
    setMbRecordings([]);
    setMbArtworkById({});
    void searchCache.get(q).then((cached) => {
      if (!controller.signal.aborted && cached) {
        setOpenAudioCandidates(cached.candidates);
        setMbRecordings(cached.recordings);
        setMbArtworkById(cached.artworkByRecordingId);
      }
    });

    if (settings.general.demoOfflineMode) {
      setExternalLoading(false);
      setExternalError('Offline mode is enabled in Settings. Reconnect to search external music sources.');
      return;
    }
    const controller = new AbortController();
    externalAbortRef.current = controller;

    setExternalLoading(true);

    try {
      const [mbRes, tadbRes, audioRes] = await Promise.allSettled([
        musicBrainzProvider.searchRecordings({ title: q, limit: 6, signal: controller.signal }),
        theAudioDBProvider.searchTracks(q.split(/\s+/)[0] ?? q, q, 6, controller.signal),
        audioSourceResolver.searchExternalOpenAudio(
          q,
          6,
          controller.signal,
          (candidates) => {
            if (!controller.signal.aborted) setOpenAudioCandidates(candidates);
          }
        ),
      ]);

      if (controller.signal.aborted) return;

      if (mbRes.status === 'fulfilled' || tadbRes.status === 'fulfilled') {
        const merged = [
          ...(mbRes.status === 'fulfilled' ? mbRes.value : []),
          ...(tadbRes.status === 'fulfilled' ? tadbRes.value : []),
        ];
        const unique = merged.filter(
          (item, index, list) =>
            list.findIndex((candidate) =>
              candidate.mbid
                ? candidate.mbid === item.mbid
                : candidate.theAudioDbTrackId === item.theAudioDbTrackId
            ) === index
        );
        setMbRecordings(unique);
        // Asynchronously fetch Cover Art Archive thumbnails for first 3 release hits
        for (const rec of unique.slice(0, 3)) {
          const relMbid = rec.primaryRelease?.mbid;
          const rgMbid = rec.primaryRelease?.releaseGroupMbid;
          if (rec.mbid && (relMbid || rgMbid)) {
            void artworkResolver
              .resolveReleaseArtwork({
                releaseMbid: relMbid,
                releaseGroupMbid: rgMbid,
                recordingMbid: rec.mbid,
                signal: controller.signal,
              })
              .then((art) => {
                if (!controller.signal.aborted && !art.isFallback) {
                  setMbArtworkById((prev) => ({ ...prev, [rec.mbid!]: art.thumbUrl }));
                }
              })
              .catch(() => {});
          }
        }
      } else {
        setMbRecordings([]);
      }

      if (audioRes.status === 'fulfilled') {
        setOpenAudioCandidates(audioRes.value.results);
      } else {
        setOpenAudioCandidates([]);
      }

      if (mbRes.status === 'fulfilled' || tadbRes.status === 'fulfilled') {
        const recordings =
          mbRes.status === 'fulfilled' && mbRes.value.length > 0
            ? mbRes.value
            : tadbRes.status === 'fulfilled'
              ? tadbRes.value
              : [];
        void searchCache.put(q, {
          candidates: audioRes.status === 'fulfilled' ? audioRes.value.results : [],
          recordings,
          artworkByRecordingId: {},
        });
      }

      if (
        mbRes.status === 'rejected' &&
        tadbRes.status === 'rejected' &&
        audioRes.status === 'rejected'
      ) {
        setExternalError('External metadata and open-audio providers could not be reached right now.');
      } else if (audioRes.status === 'rejected') {
        setExternalError('Open-audio search failed; showing catalogue metadata matches only.');
      } else if (mbRes.status === 'rejected' && tadbRes.status === 'rejected') {
        setExternalError('External metadata lookup unavailable; showing open-audio results.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setExternalError('External metadata or open-audio discovery could not complete cleanly.');
    } finally {
      if (!controller.signal.aborted) {
        setExternalLoading(false);
      }
    }
  }, [q, settings.general.demoOfflineMode]);

  useEffect(() => {
    if (!q) {
      externalAbortRef.current?.abort();
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) void handleExternalDiscovery();
    }, 80);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      externalAbortRef.current?.abort();
    };
  }, [q, handleExternalDiscovery]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <header style={{ paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button
              type="button"
              onClick={() => navigate('/profile')}
              aria-label={`Open ${profile.displayName}'s profile`}
              style={{
                width: 34,
                height: 34,
                borderRadius: '50%',
                overflow: 'hidden',
                flexShrink: 0,
                backgroundColor: '#282828',
              }}
            >
              <ArtworkImage
                src={profile.avatarUrl}
                alt={profile.displayName}
                circular
                style={{ width: '100%', height: '100%' }}
              />
            </button>
            <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>Search</h1>
          </div>

          <button
            type="button"
            className="v-pill"
            style={{ minHeight: 32, padding: '0 12px', fontSize: 12 }}
            onClick={() => navigate('/acquire')}
          >
            Acquire
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rawQuery.trim()) addRecentSearch(rawQuery);
          }}
        >
          <label htmlFor="velora-search-input" className="visually-hidden">
            What do you want to listen to?
          </label>
          <div className="sp-search-bar">
            <Search size={20} aria-hidden="true" style={{ color: '#121212', flexShrink: 0 }} />
            <input
              id="velora-search-input"
              type="search"
              value={rawQuery}
              onChange={(e) => {
                setRawQuery(e.target.value);
                setDebouncedQuery(e.target.value.trim());
                setSongPageSize(20);
              }}
              placeholder="What do you want to listen to?"
            />
            {rawQuery && (
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Clear search query"
                onClick={() => {
                  setRawQuery('');
                  setDebouncedQuery('');
                  setMbRecordings([]);
                  setMbArtworkById({});
                  setOpenAudioCandidates([]);
                  setExternalError(null);
                }}
                style={{ width: 36, height: 36, minWidth: 36, minHeight: 36, color: '#121212' }}
              >
                <X size={18} />
              </button>
            )}
          </div>
        </form>
      </header>

      {/* Initial / Empty query state */}
      {!q && (
        <>
          {recentSearches.length > 0 && (
            <section aria-label="Recent searches">
              <div className="sp-section-head">
                <h2 className="sp-section-head__title" style={{ fontSize: 17 }}>Recent searches</h2>
                <button type="button" className="sp-section-head__link" onClick={clearRecentSearches}>
                  Clear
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
            <h2 className="sp-section-head__title" style={{ fontSize: 17, marginBottom: 10 }}>
              Suggested for you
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
            <h2 className="sp-section-head__title" style={{ fontSize: 17, marginBottom: 12 }}>
              Browse all
            </h2>
            <div className="sp-genre-grid">
              {genres.map((genre) => (
                <GenreCard key={genre.id} genre={genre} />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Results State */}
      {q && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="v-hscroll" role="tablist" aria-label="Filter search results" style={{ gap: 8, width: '100%' }}>
              {(
                [
                  ['all', `All (${totalResults})`],
                  ['songs', `Songs (${results.totalSongsCount})`],
                  ['local', `Local Files (${results.localFiles.length})`],
                  ['cloud', `Cloud Library (${cloudFiles.length})`],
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

          </div>

          {externalLoading && (
            <div role="status" style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
              Searching available music sources…
            </div>
          )}

          {externalError && (
            <div role="alert" className="v-card" style={{ padding: 14, color: 'var(--v-warning)', fontSize: 13 }}>
              {externalError}
            </div>
          )}

          {!externalLoading &&
          totalResults === 0 &&
          mbRecordings.length === 0 &&
          openAudioCandidates.length === 0 ? (
            <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>No results for "{debouncedQuery}"</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
                Try another title, Hindi/English script, artist name, ISRC, or broaden the query.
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
                      maxWidth: 500,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => navigate(`/track/${topResultTrack.id}`)}
                      style={{ display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', minWidth: 0, flex: 1 }}
                    >
                      <ArtworkImage
                        src={topResultTrack.artworkUrl}
                        alt={topResultTrack.title}
                        style={{ width: 68, height: 68, borderRadius: 14, flexShrink: 0 }}
                      />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 17, fontWeight: 600 }}>{topResultTrack.title}</div>
                        <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                          Song • {topResultTrack.artistName}
                          {topResultTrack.editionTag ? ` • ${topResultTrack.editionTag}` : ''}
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
                    Songs ({results.totalSongsCount})
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {results.songs.map(({ track }) => (
                      <TrackRow
                        key={track.id}
                        track={track}
                        queueIds={results.songs.map((s) => s.track.id)}
                      />
                    ))}
                  </div>
                  {results.hasMoreSongs && (
                    <button
                      type="button"
                      className="v-btn v-btn--secondary"
                      style={{ marginTop: 12 }}
                      onClick={() => setSongPageSize((s) => s + 20)}
                    >
                      Load More Songs
                    </button>
                  )}
                </section>
              )}

              {tab === 'local' && (
                <section aria-label="Matching local files">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Local Files ({results.localFiles.length})
                  </h2>
                  {results.localFiles.length === 0 ? (
                    <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                      No imported local audio files match &quot;{q}&quot;.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {results.localFiles.map(({ track }) => (
                        <TrackRow
                          key={track.id}
                          track={track}
                          queueIds={results.localFiles.map((s) => s.track.id)}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}

              {tab === 'cloud' && (
                <section aria-label="Matching cloud library files">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Cloud Library
                  </h2>
                  {cloudFiles.length === 0 ? (
                    <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)' }}>
                      No cloud library files match &quot;{q}&quot;.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {cloudFiles.map((track) => (
                          <TrackRow
                            key={track.id}
                            track={track}
                            queueIds={cloudFiles.map((item) => item.id)}
                          />
                        ))}
                    </div>
                  )}
                </section>
              )}

              {(tab === 'all' || tab === 'artists') && results.artists.length > 0 && (
                <section aria-label="Matching artists">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Artists
                  </h2>
                  <div className="v-media-grid">
                    {results.artists.map(({ artist }) => (
                      <ArtistCard key={artist.id} artist={artist} />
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
                    {results.albums.map(({ album }) => (
                      <AlbumCard key={album.id} album={album} />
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
                    {results.playlists.map(({ playlist }) => (
                      <PlaylistCard key={playlist.id} playlist={playlist} />
                    ))}
                  </div>
                </section>
              )}

              {openAudioCandidates.length > 0 && (
                <section aria-label="Open licensed playable audio">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Playable Matches
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {openAudioCandidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="v-card"
                        style={{ padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 200, flex: 1 }}>
                          <div style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', flexShrink: 0 }}>
                            <ArtworkImage
                              src={cand.artworkUrl || ''}
                              alt={cand.title}
                              style={{ width: '100%', height: '100%' }}
                            />
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 600 }}>{cand.title}</div>
                            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                              {cand.artistName}
                              {cand.albumTitle ? ` • ${cand.albumTitle}` : ''}
                              {cand.durationSec ? ` • ${formatDuration(cand.durationSec)}` : ''}
                              {cand.license.attribution ? ` • ${cand.license.attribution}` : ''}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {cand.quality?.format && <span className="v-badge">{cand.quality.format}</span>}
                          <button
                            type="button"
                            className="v-btn v-btn--primary"
                            onClick={() => {
                              const trk = registerExternalTrack(cand);
                              playTrack(trk.id);
                            }}
                          >
                            <Play size={14} fill="currentColor" /> Play Stream
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {mbRecordings.length > 0 && (
                <section aria-label="Verified metadata catalogue">
                  <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>
                    Catalogue Matches (Metadata Only)
                  </h2>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {mbRecordings.map((rec) => (
                      <div
                        key={rec.mbid ?? rec.title}
                        className="v-card"
                        style={{ padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 220, flex: 1 }}>
                          {rec.mbid && mbArtworkById[rec.mbid] ? (
                            <ArtworkImage
                              src={mbArtworkById[rec.mbid]}
                              alt={rec.title}
                              style={{ width: 44, height: 44, borderRadius: 8, flexShrink: 0 }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 44,
                                height: 44,
                                borderRadius: 8,
                                background: 'var(--v-surface-hover)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <Disc3 size={18} color="var(--v-text-muted)" />
                            </div>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 600 }}>
                              {rec.title}
                              {rec.editionTag ? ` (${rec.editionTag})` : ''}
                            </div>
                            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                              {rec.artistName}
                              {rec.albumTitle ? ` • ${rec.albumTitle}` : ''}
                              {rec.durationSec ? ` • ${formatDuration(rec.durationSec)}` : ''}
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                          {rec.primaryIsrc && <span className="v-badge">ISRC: {rec.primaryIsrc}</span>}
                          <span className="v-badge">Verified Metadata</span>
                          <button
                            type="button"
                            className="v-btn v-btn--secondary"
                            style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                            onClick={() => navigate(`/acquire?q=${encodeURIComponent(`${rec.title} ${rec.artistName}`)}`)}
                          >
                            Find Audio
                          </button>
                        </div>
                      </div>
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
