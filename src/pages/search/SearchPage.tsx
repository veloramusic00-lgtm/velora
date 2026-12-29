import { Disc3, Download, FolderOpen, Heart, ListPlus, Play, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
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
import { normalizeSearchKey } from '../../music/metadata/utils/metadataNormalizer';
import {
  executeCatalogueSearch,
  prepareCatalogueSearchIndex,
} from '../../music/search/MusicSearchEngine';
import { searchCache } from '../../music/search/SearchCache';
import { recordSearchMetric } from '../../music/search/SearchTelemetry';
import { audioSourceResolver } from '../../music/sources/services/AudioSourceResolver';
import type { AudioSourceCandidate } from '../../music/sources/types/source.types';
import { matchMetadataRecordingsToSources } from '../../music/metadata/services/metadataSourceMatcher';
import { mapSettingsQualityPreference } from '../../music/quality/qualitySelection';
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

function measureCatalogueSearch(
  query: string,
  catalogue: Parameters<typeof executeCatalogueSearch>[1],
  options: Parameters<typeof executeCatalogueSearch>[2],
  metricName: string
) {
  const startedAt = performance.now();
  const result = executeCatalogueSearch(query, catalogue, options);
  recordSearchMetric(metricName, performance.now() - startedAt);
  return result;
}

function externalCandidateKey(candidate: AudioSourceCandidate): string {
  const version =
    normalizeSearchKey(candidate.title).match(
      /\b(?:live|remix(?:ed)?|acoustic|radio edit|instrumental|remaster(?:ed)?|clean|explicit|sped up|slowed|reverb|mono|stereo)\b/g
    )?.join('|') ?? '';
  const isrc = candidate.isrc?.trim().toUpperCase();
  if (isrc) return `isrc:${isrc}:${version}`;
  if (candidate.mbRecordingId) return `mb:${candidate.mbRecordingId}:${version}`;
  const durationBucket =
    candidate.durationSec == null ? 'unknown' : String(Math.round(candidate.durationSec / 5));
  return [
    normalizeSearchKey(candidate.title),
    normalizeSearchKey(candidate.artistName),
    durationBucket,
  ].join(':');
}

export function SearchPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const isAcquireIntent = searchParams.get('intent') === 'acquire';
  const { catalogBundle } = useAuthContext();
  const {
    profile,
    settings,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
    openAddToPlaylistModal,
  } = useAppState();
  const {
    allTracks,
    playlists,
    history,
    playTrack,
    registerExternalTrack,
    isLiked,
    toggleLike,
    downloadTrackOffline,
  } = usePlayer();

  const [rawQuery, setRawQuery] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [acquireBannerDismissed, setAcquireBannerDismissed] = useState(false);
  const [tab, setTab] = useState<SearchTab>('all');
  const [songPageSize, setSongPageSize] = useState(20);

  // External discovery state (off the critical playback & local search path)
  const [externalLoading, setExternalLoading] = useState(false);
  const [externalError, setExternalError] = useState<string | null>(null);
  const [mbRecordings, setMbRecordings] = useState<NormalizedRecordingMetadata[]>([]);
  const [mbArtworkById, setMbArtworkById] = useState<Record<string, string>>({});
  const [openAudioCandidates, setOpenAudioCandidates] = useState<AudioSourceCandidate[]>([]);
  const [metadataQuery, setMetadataQuery] = useState('');
  const [candidateQuery, setCandidateQuery] = useState('');
  const [cacheResultState, setCacheResultState] = useState<{
    query: string;
    state: 'cached' | 'stale' | 'fresh';
  } | null>(null);
  const externalAbortRef = useRef<AbortController | null>(null);
  const searchGenerationRef = useRef(0);
  const freshResultGenerationRef = useRef(0);
  const pendingUiUpdateAtRef = useRef<number | null>(null);

  const artists = useMemo(
    () => (catalogBundle?.artists && catalogBundle.artists.length > 0 ? catalogBundle.artists : ARTISTS),
    [catalogBundle]
  );
  const albums = useMemo(
    () => (catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS),
    [catalogBundle]
  );
  const cloudTracks = useMemo(
    () => allTracks.filter((track) => track.sourceKind === 'supabase-storage'),
    [allTracks]
  );
  const genres = useMemo(
    () => (catalogBundle?.genres && catalogBundle.genres.length > 0 ? catalogBundle.genres : GENRES),
    [catalogBundle]
  );

  const results = useMemo(
    () =>
      measureCatalogueSearch(
        debouncedQuery,
        {
          tracks: allTracks,
          artists,
          albums,
          genres,
          playlists,
          listeningHistory: history,
        },
        { page: 1, pageSize: songPageSize },
        'local_search_ms'
      ),
    [debouncedQuery, allTracks, artists, albums, genres, playlists, history, songPageSize]
  );

  const cloudFiles = useMemo(
    () =>
      measureCatalogueSearch(
        debouncedQuery,
        {
          tracks: cloudTracks,
          artists: [],
          albums: [],
          genres: [],
          playlists: [],
          listeningHistory: history,
        },
        { page: 1, pageSize: 50 },
        'cloud_library_search_ms'
      ).songs.map(({ track }) => track),
    [debouncedQuery, cloudTracks, history]
  );

  const q = debouncedQuery.trim();
  const totalResults =
    results.totalSongsCount +
    results.artists.length +
    results.albums.length +
    results.playlists.length +
    results.genres.length;

  const topResultTrack = results.songs[0]?.track;
  const visibleRecordings = useMemo(
    () => (metadataQuery === q ? mbRecordings : []),
    [metadataQuery, q, mbRecordings]
  );
  const visibleCandidates = useMemo(
    () => (candidateQuery === q ? openAudioCandidates : []),
    [candidateQuery, q, openAudioCandidates]
  );
  const matchedRecordings = useMemo(
    () =>
      matchMetadataRecordingsToSources(
        visibleRecordings,
        visibleCandidates,
        mapSettingsQualityPreference(settings.playback.defaultQualityPreference)
      ),
    [visibleRecordings, visibleCandidates, settings.playback.defaultQualityPreference]
  );

  useEffect(() => {
    if (allTracks.length === 0) return;
    let cancelled = false;
    const prepare = () => {
      if (!cancelled) {
        prepareCatalogueSearchIndex(allTracks);
        prepareCatalogueSearchIndex(cloudTracks);
      }
    };
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const idleId = idleWindow.requestIdleCallback?.(prepare);
    const timeoutId =
      idleId === undefined ? window.setTimeout(prepare, 0) : undefined;
    return () => {
      cancelled = true;
      if (idleId !== undefined) idleWindow.cancelIdleCallback?.(idleId);
      if (timeoutId !== undefined) window.clearTimeout(timeoutId);
    };
  }, [allTracks, cloudTracks]);

  useEffect(() => {
    const receivedAt = pendingUiUpdateAtRef.current;
    if (receivedAt === null) return;
    recordSearchMetric('external_results_ui_commit_ms', performance.now() - receivedAt);
    pendingUiUpdateAtRef.current = null;
  }, [openAudioCandidates, mbRecordings]);

  const paramQuery = searchParams.get('q') ?? '';
  const [lastUrlQuery, setLastUrlQuery] = useState(paramQuery);
  if (paramQuery !== lastUrlQuery) {
    setLastUrlQuery(paramQuery);
    setRawQuery(paramQuery);
    setDebouncedQuery(paramQuery.trim());
  }

  const updateSearchQuery = (queryText: string) => {
    searchGenerationRef.current += 1;
    externalAbortRef.current?.abort();
    setRawQuery(queryText);
    setDebouncedQuery(queryText.trim());
    setSongPageSize(20);
    if (!queryText.trim()) setExternalLoading(false);
  };

  const handleCommitSearch = (queryText: string) => {
    updateSearchQuery(queryText);
    addRecentSearch(queryText);
  };

  const handleExternalDiscovery = useCallback(async () => {
    if (!q) return;
    externalAbortRef.current?.abort();
    const controller = new AbortController();
    externalAbortRef.current = controller;
    const generation = searchGenerationRef.current;
    setExternalError(null);

    if (settings.general.demoOfflineMode) {
      setExternalLoading(false);
      setExternalError('Offline mode is enabled in Settings. Reconnect to search external music sources.');
      return;
    }

    setExternalLoading(true);

    try {
      let incrementalRecordings: NormalizedRecordingMetadata[] = [];
      const publishMetadata = (recordings: NormalizedRecordingMetadata[]) => {
        if (controller.signal.aborted || generation !== searchGenerationRef.current) return;
        const merged = [...incrementalRecordings, ...recordings];
        const seen = new Set<string>();
        incrementalRecordings = merged.filter((recording) => {
          const identity =
            recording.mbid ??
            (recording.theAudioDbTrackId
              ? `audiodb:${recording.theAudioDbTrackId}`
              : `${normalizeSearchKey(recording.title)}:${normalizeSearchKey(recording.artistName)}`);
          if (seen.has(identity)) return false;
          seen.add(identity);
          return true;
        });
        freshResultGenerationRef.current = generation;
        setCacheResultState({ query: q, state: 'fresh' });
        pendingUiUpdateAtRef.current = performance.now();
        setMetadataQuery(q);
        setMbRecordings(incrementalRecordings);
      };
      const settle = <T,>(promise: Promise<T>) =>
        promise.then(
          (value) => ({ status: 'fulfilled' as const, value }),
          (reason: unknown) => ({ status: 'rejected' as const, reason })
        );
      const [mbRes, tadbRes, audioRes] = await Promise.all([
        settle(
          musicBrainzProvider
            .searchRecordings({ title: q, limit: 6, signal: controller.signal })
            .then((recordings) => {
              publishMetadata(recordings);
              return recordings;
            })
        ),
        settle(
          theAudioDBProvider
            .searchTracks(q.split(/\s+/)[0] ?? q, q, 6, controller.signal)
            .then((recordings) => {
              publishMetadata(recordings);
              return recordings;
            })
        ),
        settle(
          audioSourceResolver.searchExternalOpenAudio(
            q,
            6,
            controller.signal,
            (candidates) => {
              if (
                !controller.signal.aborted &&
                generation === searchGenerationRef.current
              ) {
                freshResultGenerationRef.current = generation;
                setCacheResultState({ query: q, state: 'fresh' });
                setCandidateQuery(q);
                pendingUiUpdateAtRef.current = performance.now();
                setOpenAudioCandidates(candidates);
              }
            }
          )
        ),
      ]);

      if (controller.signal.aborted || generation !== searchGenerationRef.current) return;

      if (mbRes.status === 'fulfilled' || tadbRes.status === 'fulfilled') {
        // Asynchronously fetch Cover Art Archive thumbnails for first 3 release hits
        for (const rec of incrementalRecordings.slice(0, 3)) {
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
                if (
                  !controller.signal.aborted &&
                  generation === searchGenerationRef.current &&
                  !art.isFallback
                ) {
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
        freshResultGenerationRef.current = generation;
        setCacheResultState({ query: q, state: 'fresh' });
        setCandidateQuery(q);
        pendingUiUpdateAtRef.current = performance.now();
        setOpenAudioCandidates(audioRes.value.results);
      } else {
        setOpenAudioCandidates([]);
      }

      if (
        mbRes.status === 'fulfilled' ||
        tadbRes.status === 'fulfilled' ||
        audioRes.status === 'fulfilled'
      ) {
        void searchCache.put(q, {
          candidates: audioRes.status === 'fulfilled' ? audioRes.value.results : [],
          recordings: incrementalRecordings,
          artworkByRecordingId: {},
        });
      }

      if (
        mbRes.status === 'rejected' &&
        tadbRes.status === 'rejected' &&
        audioRes.status === 'rejected'
      ) {
        setExternalError('Additional music information could not be reached right now.');
      } else if (audioRes.status === 'rejected') {
        setExternalError('Additional music results are unavailable; showing catalogue matches only.');
      } else if (mbRes.status === 'rejected' && tadbRes.status === 'rejected') {
        setExternalError('Additional music information is unavailable; showing music results.');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setExternalError('External metadata or open-audio discovery could not complete cleanly.');
    } finally {
      if (!controller.signal.aborted && generation === searchGenerationRef.current) {
        setExternalLoading(false);
      }
    }
  }, [q, settings.general.demoOfflineMode]);

  useEffect(() => {
    const generation = ++searchGenerationRef.current;
    if (!q) {
      externalAbortRef.current?.abort();
      return;
    }

    void searchCache.get(q).then((cached) => {
      if (
        generation === searchGenerationRef.current &&
        freshResultGenerationRef.current !== generation &&
        cached
      ) {
        setCacheResultState({ query: q, state: cached.isStale ? 'stale' : 'cached' });
        setCandidateQuery(q);
        setMetadataQuery(q);
        pendingUiUpdateAtRef.current = performance.now();
        setOpenAudioCandidates(cached.candidates);
        setMbRecordings(cached.recordings);
        setMbArtworkById(cached.artworkByRecordingId);
      }
    });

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
              onChange={(e) => updateSearchQuery(e.target.value)}
              placeholder="What do you want to listen to?"
            />
            {rawQuery && (
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                aria-label="Clear search query"
                onClick={() => updateSearchQuery('')}
                style={{ width: 36, height: 36, minWidth: 36, minHeight: 36, color: '#121212' }}
              >
                <X size={18} />
              </button>
            )}
          </div>
        </form>
      </header>

      {isAcquireIntent && !acquireBannerDismissed && (
        <section
          aria-label="Find, play, and save music"
          className="v-card"
          style={{
            padding: 14,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            borderColor: 'var(--v-accent-border)',
            background: 'var(--v-accent-surface)',
          }}
        >
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <strong style={{ fontSize: 13.5, display: 'block' }}>
              Find, play &amp; save music in one place
            </strong>
            <p style={{ fontSize: 12.5, color: 'var(--v-text-secondary)', marginTop: 3, lineHeight: 1.45 }}>
              Search open-licensed streams below to play instantly, like, or add to a playlist. Tracks that allow downloads show a Save Offline button; stream-only tracks are labeled clearly.
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <Link to="/local-music" className="v-btn v-btn--secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
              <FolderOpen size={14} aria-hidden="true" /> Import Local Files
            </Link>
            <Link to="/downloads" className="v-btn v-btn--secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
              <Download size={14} aria-hidden="true" /> Downloads
            </Link>
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Dismiss guide"
              style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
              onClick={() => {
                setAcquireBannerDismissed(true);
                const next = new URLSearchParams(searchParams);
                next.delete('intent');
                setSearchParams(next, { replace: true });
              }}
            >
              <X size={16} />
            </button>
          </div>
        </section>
      )}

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
          {cacheResultState?.query === q && cacheResultState.state !== 'fresh' && (
            <div role="status" style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
              {cacheResultState.state === 'stale'
                ? externalLoading
                  ? 'Saved matches may be out of date; checking for updates.'
                  : 'Saved matches may be out of date.'
                : externalLoading
                  ? 'Showing recent matches while checking for updates.'
                  : 'Showing recently cached matches.'}
            </div>
          )}

          {externalError && (
            <div
              role="alert"
              className="v-card"
              style={{
                padding: 12,
                color: 'var(--v-warning)',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <span>{externalError}</span>
              {!settings.general.demoOfflineMode && (
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
                  onClick={() => void handleExternalDiscovery()}
                >
                  <RefreshCw size={13} aria-hidden="true" /> Retry
                </button>
              )}
            </div>
          )}

          {!externalLoading &&
          totalResults === 0 &&
          visibleRecordings.length === 0 &&
          visibleCandidates.length === 0 ? (
            <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>No results for "{debouncedQuery}"</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
                Try another title, Hindi/English script, artist name, ISRC, or broaden the query. You can also import your own audio files or check saved offline downloads.
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  onClick={() => updateSearchQuery('')}
                >
                  Clear Search
                </button>
                <Link to="/local-music" className="v-btn v-btn--secondary">
                  <FolderOpen size={14} aria-hidden="true" /> Import Local Files
                </Link>
                <Link to="/downloads" className="v-btn v-btn--secondary">
                  <Download size={14} aria-hidden="true" /> Downloads
                </Link>
              </div>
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

              {(tab === 'all' || tab === 'songs') && visibleCandidates.length > 0 && (
                <section aria-label="Open licensed playable audio">
                  <div style={{ marginBottom: 12 }}>
                    <h2 className="v-section-head__title">Playable Matches</h2>
                    <p style={{ fontSize: 12, color: 'var(--v-text-muted)', marginTop: 2 }}>
                      Authorized open-licensed streams. Quality is only marked verified after inspecting the audio header.
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {visibleCandidates.map((cand) => {
                      const liked = isLiked(cand.trackId);
                      const canDownload =
                        cand.license.downloadEligible && cand.license.offlinePermitted !== false;
                      return (
                        <div
                          key={externalCandidateKey(cand)}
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
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span className="v-badge">{cand.providerLabel}</span>
                            {cand.quality?.verifiedBySignature && cand.quality.isLossless ? (
                              <span className="v-badge" style={{ color: 'var(--v-success)', borderColor: 'var(--v-success)' }}>
                                Verified Lossless
                              </span>
                            ) : cand.quality?.format ? (
                              <span className="v-badge" title="Reported by provider; file header not yet inspected">
                                {cand.quality.format}
                              </span>
                            ) : null}
                            {cand.license.licenseName && (
                              <span className="v-badge">{cand.license.licenseName}</span>
                            )}
                            {!canDownload && (
                              <span className="v-badge" style={{ color: 'var(--v-text-muted)' }}>
                                Stream only
                              </span>
                            )}
                            <button
                              type="button"
                              className="v-icon-btn v-icon-btn--plain"
                              aria-label={liked ? `Remove ${cand.title} from liked songs` : `Save ${cand.title} to liked songs`}
                              aria-pressed={liked}
                              style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                              onClick={() => {
                                const trk = registerExternalTrack(cand);
                                toggleLike(trk.id);
                              }}
                            >
                              <Heart
                                size={16}
                                fill={liked ? 'var(--v-accent)' : 'none'}
                                color={liked ? 'var(--v-accent)' : 'currentColor'}
                              />
                            </button>
                            <button
                              type="button"
                              className="v-icon-btn v-icon-btn--plain"
                              aria-label={`Add ${cand.title} to playlist`}
                              style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                              onClick={() => {
                                const trk = registerExternalTrack(cand);
                                openAddToPlaylistModal(trk);
                              }}
                            >
                              <ListPlus size={16} />
                            </button>
                            {canDownload && (
                              <button
                                type="button"
                                className="v-btn v-btn--secondary"
                                aria-label={`Save ${cand.title} offline`}
                                style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
                                onClick={() => {
                                  const trk = registerExternalTrack(cand);
                                  void downloadTrackOffline(trk);
                                }}
                              >
                                <Download size={13} aria-hidden="true" /> Save Offline
                              </button>
                            )}
                            <button
                              type="button"
                              className="v-btn v-btn--primary"
                              aria-label={`Play stream ${cand.title} by ${cand.artistName}`}
                              style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }}
                              onClick={() => {
                                const trk = registerExternalTrack(cand);
                                playTrack(trk.id);
                              }}
                            >
                              <Play size={14} fill="currentColor" aria-hidden="true" /> Play Stream
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {(tab === 'all' || tab === 'songs') && matchedRecordings.length > 0 && (
                <section aria-label="Verified metadata catalogue">
                  <div style={{ marginBottom: 12 }}>
                    <h2 className="v-section-head__title">Catalogue Matches</h2>
                    <p style={{ fontSize: 12, color: 'var(--v-text-muted)', marginTop: 2 }}>
                      Recording details from open metadata databases. Entries marked Metadata Only have no authorized stream yet.
                    </p>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {matchedRecordings.map(({ recording: rec, matchedCandidate, alternativeCandidates, playable, matchMethod }) => (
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
                          {playable && alternativeCandidates.length > 0 && (
                            <span className="v-badge">+{alternativeCandidates.length} alt</span>
                          )}
                          {playable && matchedCandidate && (
                            <span className="v-badge">{matchedCandidate.providerLabel}</span>
                          )}
                          <span className="v-badge">
                            {playable
                              ? matchMethod === 'isrc'
                                ? 'Matched (ISRC)'
                                : matchMethod === 'musicbrainz-id'
                                  ? 'Matched (MBID)'
                                  : 'Matched Source'
                              : 'Metadata Only'}
                          </span>
                          {playable && matchedCandidate ? (
                            <>
                              <button
                                type="button"
                                className="v-icon-btn v-icon-btn--plain"
                                aria-label={`Add ${rec.title} to playlist`}
                                style={{ width: 30, height: 30, minWidth: 30, minHeight: 30 }}
                                onClick={() => {
                                  const trk = registerExternalTrack(matchedCandidate);
                                  openAddToPlaylistModal(trk);
                                }}
                              >
                                <ListPlus size={15} />
                              </button>
                              <button
                                type="button"
                                className="v-btn v-btn--primary"
                                aria-label={`Play matched recording ${rec.title} by ${rec.artistName}`}
                                style={{ minHeight: 30, padding: '0 12px', fontSize: 12 }}
                                onClick={() => {
                                  const trk = registerExternalTrack(matchedCandidate);
                                  playTrack(trk.id);
                                }}
                              >
                                <Play size={13} fill="currentColor" aria-hidden="true" /> Play Match
                              </button>
                              {alternativeCandidates.map((alt) => (
                                <button
                                  key={alt.id}
                                  type="button"
                                  className="v-btn v-btn--secondary"
                                  aria-label={`Play ${rec.title} from ${alt.providerLabel}`}
                                  style={{ minHeight: 30, padding: '0 10px', fontSize: 11.5 }}
                                  onClick={() => {
                                    const trk = registerExternalTrack(alt);
                                    playTrack(trk.id);
                                  }}
                                >
                                  Play {alt.providerLabel}
                                  {alt.quality?.format ? ` (${alt.quality.format})` : ''}
                                </button>
                              ))}
                            </>
                          ) : (
                            <button
                              type="button"
                              className="v-btn v-btn--secondary"
                              aria-label={`Search for playable source for ${rec.title} by ${rec.artistName}`}
                              style={{ minHeight: 30, padding: '0 10px', fontSize: 12 }}
                              onClick={() => updateSearchQuery(`${rec.title} ${rec.artistName}`)}
                            >
                              Find source
                            </button>
                          )}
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
