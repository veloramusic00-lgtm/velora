import { ArrowUpDown, Check, CloudUpload, Heart, LayoutGrid, List, Pencil, Pin, Plus, Search, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlbumCard, ArtistCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { AddMusicNav } from '../../components/library/AddMusicNav';
import { BottomSheet } from '../../components/spotify-ui/BottomSheet';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { DialogModal } from '../../components/ui/DialogModal';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS } from '../../data/catalog';
import { DownloadsSection } from './DownloadsPage';
import { LocalMusicSection } from './LocalMusicPage';
import { recordUserLibraryAssociation } from '../../repositories/musicCatalogue.repository';
import type { Track } from '../../types/velora';

type LibraryTab = 'all' | 'playlists' | 'songs' | 'albums' | 'artists' | 'music' | 'downloads' | 'local';
type SortMode = 'recent' | 'title' | 'artist';
type FilterMode =
  | 'all'
  | 'Hindi'
  | 'English'
  | 'lossless'
  | 'hires'
  | 'offline'
  | 'missing-metadata'
  | 'unavailable';

const VALID_LIBRARY_TABS: ReadonlySet<LibraryTab> = new Set([
  'all',
  'playlists',
  'songs',
  'albums',
  'artists',
  'music',
  'downloads',
  'local',
]);

export function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { catalogBundle, isAuthenticated, user } = useAuthContext();
  const { profile, savedAlbumIds, followedArtistIds, pinnedPlaylistIds, togglePinPlaylist, settings } = useAppState();
  const {
    allTracks,
    playlists,
    likedTrackIds,
    offlineAssets,
    isLoadingLibrary,
    createPlaylist,
    privateAudioTracks,
    uploadPersonalAudioFiles,
    deletePrivateAudioTrack,
    refreshPrivateAudioTracks,
  } = usePlayer();

  const rawTab = searchParams.get('tab') as LibraryTab | null;
  const tab: LibraryTab = rawTab && VALID_LIBRARY_TABS.has(rawTab) ? rawTab : 'all';
  const [sortBy, setSortBy] = useState<SortMode>('recent');
  const [filterBy, setFilterBy] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(settings.library.defaultViewMode);
  useEffect(() => {
    setViewMode(settings.library.defaultViewMode);
  }, [settings.library.defaultViewMode]);
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [sortSheetOpen, setSortSheetOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const personalFileRef = useRef<HTMLInputElement | null>(null);
  const personalUploadFileCache = useRef<Map<string, File>>(new Map());
  const [uploadRows, setUploadRows] = useState<
    Record<string, { pct: number; state: 'uploading' | 'success' | 'error'; message?: string }>
  >({});
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [confirmDeleteCloudId, setConfirmDeleteCloudId] = useState<string | null>(null);
  const [deletingCloudId, setDeletingCloudId] = useState<string | null>(null);

  const changeTab = (next: LibraryTab) => {
    setSearchParams(next === 'all' ? {} : { tab: next });
  };

  const q = query.trim().toLowerCase();
  const offlineIdSet = useMemo(() => new Set(offlineAssets.map((a) => a.trackId)), [offlineAssets]);

  const filteredTracks = useMemo(() => {
    let list = allTracks.filter((t) => {
      if (filterBy === 'Hindi' && t.language !== 'Hindi') return false;
      if (filterBy === 'English' && t.language !== 'English') return false;
      if (filterBy === 'lossless' && !t.audioMetadata.badges.includes('Lossless')) return false;
      if (
        filterBy === 'hires' &&
        !t.audioMetadata.badges.includes('High Resolution') &&
        !t.audioMetadata.badges.includes('High-Res Container')
      ) {
        return false;
      }
      if (filterBy === 'offline' && !offlineIdSet.has(t.id) && t.sourceKind !== 'local-file') return false;
      if (
        filterBy === 'missing-metadata' &&
        (t.metadataStatus === 'verified' || t.metadataStatus === 'high_confidence')
      ) {
        return false;
      }
      if (
        filterBy === 'unavailable' &&
        (t.sourceKind === 'local-file' || Boolean(t.audioUrl) || offlineIdSet.has(t.id))
      ) {
        return false;
      }
      if (q) {
        return (
          t.title.toLowerCase().includes(q) ||
          t.artistName.toLowerCase().includes(q) ||
          t.albumTitle.toLowerCase().includes(q)
        );
      }
      return true;
    });
    if (sortBy === 'title') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sortBy === 'artist') list = [...list].sort((a, b) => a.artistName.localeCompare(b.artistName));
    return list;
  }, [allTracks, filterBy, offlineIdSet, q, sortBy]);

  const filteredPrivateTracks = useMemo(() => {
    let list = privateAudioTracks.filter((track) => {
      if (!q) return true;
      return (
        track.title.toLowerCase().includes(q) ||
        track.artistName.toLowerCase().includes(q) ||
        track.albumTitle.toLowerCase().includes(q)
      );
    });
    if (sortBy === 'title') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
    if (sortBy === 'artist') list = [...list].sort((a, b) => a.artistName.localeCompare(b.artistName));
    return list;
  }, [privateAudioTracks, q, sortBy]);

  const filteredPlaylists = useMemo(() => {
    const base = playlists.filter((p) =>
      q ? p.title.toLowerCase().includes(q) || p.creatorName.toLowerCase().includes(q) : true
    );
    const sorted =
      sortBy === 'title'
        ? [...base].sort((a, b) => a.title.localeCompare(b.title))
        : sortBy === 'artist'
          ? [...base].sort((a, b) => a.creatorName.localeCompare(b.creatorName))
          : base;
    return [...sorted].sort((a, b) => {
      const aPin = pinnedPlaylistIds.includes(a.id) ? 0 : 1;
      const bPin = pinnedPlaylistIds.includes(b.id) ? 0 : 1;
      return aPin - bPin;
    });
  }, [playlists, q, sortBy, pinnedPlaylistIds]);

  const albumPool = catalogBundle?.albums && catalogBundle.albums.length > 0 ? catalogBundle.albums : ALBUMS;
  const artistPool = catalogBundle?.artists && catalogBundle.artists.length > 0 ? catalogBundle.artists : ARTISTS;

  const savedAlbums = useMemo(() => {
    const base = albumPool.filter((a) => {
      if (!savedAlbumIds.includes(a.id) && !q) return false;
      if (filterBy === 'Hindi' && a.language !== 'Hindi') return false;
      if (filterBy === 'English' && a.language !== 'English') return false;
      if (q) {
        return a.title.toLowerCase().includes(q) || a.artistName.toLowerCase().includes(q);
      }
      return true;
    });
    if (sortBy === 'title') return [...base].sort((a, b) => a.title.localeCompare(b.title));
    if (sortBy === 'artist') return [...base].sort((a, b) => a.artistName.localeCompare(b.artistName));
    return base;
  }, [albumPool, savedAlbumIds, filterBy, q, sortBy]);

  const libraryArtists = useMemo(() => {
    const base = artistPool.filter((a) => {
      if (!followedArtistIds.includes(a.id) && !q) return false;
      if (q) return a.name.toLowerCase().includes(q);
      return true;
    });
    if (sortBy === 'title' || sortBy === 'artist') {
      return [...base].sort((a, b) => a.name.localeCompare(b.name));
    }
    return base;
  }, [artistPool, followedArtistIds, q, sortBy]);

  const handleCreatePlaylist = () => {
    if (!newTitle.trim()) return;
    const created = createPlaylist(newTitle, newDesc || 'Personal VELORA playlist');
    setNewTitle('');
    setNewDesc('');
    setCreateOpen(false);
    navigate(`/playlist/${created.id}`);
  };

  const sortLabel = sortBy === 'recent' ? 'Recents' : sortBy === 'title' ? 'Alphabetical' : 'Creator';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))' }}>
      {/* Spotify Android Your Library Header */}
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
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
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>Your Library</h1>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <input
            ref={personalFileRef}
            type="file"
            accept=".flac,.wav,audio/flac,audio/wav,audio/x-wav,audio/wave,audio/x-flac"
            multiple
            aria-label="Select FLAC or WAV files"
            style={{ display: 'none' }}
            onChange={(event) => {
              const files = Array.from(event.target.files ?? []);
              event.target.value = '';
              if (files.length === 0) return;
              files.forEach((file) => personalUploadFileCache.current.set(file.name, file));
              void uploadPersonalAudioFiles(files, (fileName, pct, state, message) => {
                setUploadRows((current) => ({
                  ...current,
                  [fileName]: { pct, state, message },
                }));
              });
            }}
          />
          {isAuthenticated && (
            <button
              type="button"
              className="v-btn v-btn--primary"
              onClick={() => personalFileRef.current?.click()}
              aria-label="Upload FLAC or WAV files"
              style={{ minHeight: 36, gap: 6, padding: '0 10px', fontSize: 12 }}
            >
              <CloudUpload size={16} />
              Upload
            </button>
          )}
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            aria-label="Search within library"
            aria-expanded={searchOpen}
            onClick={() => setSearchOpen((s) => !s)}
            style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
          >
            <Search size={20} />
          </button>
          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            aria-label="New Playlist"
            onClick={() => setCreateOpen(true)}
            style={{ width: 40, height: 40, minWidth: 40, minHeight: 40 }}
          >
            <Plus size={22} />
          </button>
        </div>
      </header>

      {/* Expandable Library Search Input */}
      {searchOpen && (
        <div className="v-input-wrap">
          <Search
            size={16}
            aria-hidden="true"
            style={{ position: 'absolute', left: 12, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
          />
          <input
            type="search"
            aria-label="Search within library"
            className="v-input v-input--with-icon v-input--clearable"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter playlists, songs, albums, artists..."
            autoFocus
          />
          {query && (
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Clear library search"
              onClick={() => setQuery('')}
              style={{ position: 'absolute', right: 4, width: 34, height: 34, minWidth: 34, minHeight: 34 }}
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}

      {/* Horizontal Filter Chips */}
      <div className="v-hscroll" role="tablist" aria-label="Library sections" style={{ gap: 8 }}>
        {(
          [
            ['all', 'All'],
            ['playlists', 'Playlists'],
            ['artists', 'Artists'],
            ['albums', 'Albums'],
            ['songs', 'Songs'],
            ['music', 'My Music'],
            ['downloads', 'Downloads'],
            ['local', 'Local Music'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`v-pill ${tab === id ? 'v-pill--active' : ''}`}
            style={{ minHeight: 34, padding: '0 14px', fontSize: 12.5 }}
            onClick={() => changeTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Spotify Sort + View Toggle Bar */}
      {tab !== 'downloads' && tab !== 'local' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              onClick={() => setSortSheetOpen(true)}
              aria-label={`Sort library: ${sortLabel}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--v-text-primary)',
                minHeight: 34,
                padding: '0 4px',
              }}
            >
              <ArrowUpDown size={15} />
              <span>{sortLabel}</span>
            </button>

            <select
              aria-label="Filter library language or format"
              className="v-input"
              style={{ width: 'auto', minHeight: 32, padding: '4px 10px', fontSize: 12 }}
              value={filterBy}
              onChange={(e) => setFilterBy(e.target.value as FilterMode)}
            >
              <option value="all">All Formats</option>
              <option value="Hindi">Hindi</option>
              <option value="English">English</option>
              <option value="lossless">Lossless</option>
              <option value="hires">Hi-Res</option>
              <option value="offline">Offline / Local</option>
              <option value="missing-metadata">Needs Review</option>
              <option value="unavailable">Unavailable</option>
            </select>
          </div>

          <button
            type="button"
            className="v-icon-btn v-icon-btn--plain"
            aria-label={viewMode === 'list' ? 'Switch to grid view' : 'Switch to list view'}
            onClick={() => setViewMode((v) => (v === 'list' ? 'grid' : 'list'))}
            style={{ width: 36, height: 36, minWidth: 36, minHeight: 36 }}
          >
            {viewMode === 'list' ? <LayoutGrid size={18} /> : <List size={18} />}
          </button>
        </div>
      )}

      {/* Pinned Liked Songs Entry in List Mode */}
      {(tab === 'all' || tab === 'playlists') && !q && (
        <Link
          to="/library/liked"
          className="sp-track-row"
          style={{ padding: '6px 4px', textDecoration: 'none' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 4,
                background: 'linear-gradient(135deg, #450af5 0%, #8e8ee5 100%)',
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <Heart size={22} fill="#ffffff" color="#ffffff" />
            </div>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600, color: '#ffffff' }}>Liked Songs</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                <Pin size={12} color="var(--v-accent)" fill="var(--v-accent)" />
                <span>Playlist • {likedTrackIds.length} songs</span>
              </div>
            </div>
          </div>
        </Link>
      )}

      {(tab === 'all' || tab === 'playlists') && (
        <section>
          <div className="sp-section-head">
            <h2 className="sp-section-head__title" style={{ fontSize: 17 }}>Playlists ({filteredPlaylists.length})</h2>
          </div>
          {isLoadingLibrary ? (
            <TrackListSkeleton rows={3} />
          ) : filteredPlaylists.length === 0 ? (
            <div className="v-card" style={{ padding: 24, textAlign: 'center' }}>
              <div style={{ fontWeight: 600 }}>No playlists match</div>
              <button type="button" className="v-btn v-btn--primary" style={{ marginTop: 10 }} onClick={() => setCreateOpen(true)}>
                Create Playlist
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="v-media-grid">
              {filteredPlaylists.map((pl) => (
                <PlaylistCard key={pl.id} playlist={pl} />
              ))}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filteredPlaylists.map((pl) => {
                const pinned = pinnedPlaylistIds.includes(pl.id);
                return (
                  <div key={pl.id} className="sp-track-row" style={{ padding: '6px 4px' }}>
                    <Link
                      to={`/playlist/${pl.id}`}
                      style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}
                    >
                      <div style={{ width: 56, height: 56, borderRadius: 4, overflow: 'hidden', flexShrink: 0, backgroundColor: '#181818' }}>
                        <ArtworkImage src={pl.artworkUrl} alt={pl.title} style={{ width: '100%', height: '100%' }} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 15, fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {pl.title}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                          {pinned && <Pin size={12} color="var(--v-accent)" fill="var(--v-accent)" />}
                          <span>Playlist • {pl.creatorName} • {pl.trackIds.length} songs</span>
                        </div>
                      </div>
                    </Link>
                    <button
                      type="button"
                      className="v-icon-btn v-icon-btn--plain"
                      aria-label={pinned ? `Unpin ${pl.title}` : `Pin ${pl.title}`}
                      onClick={() => togglePinPlaylist(pl.id)}
                      style={{ width: 36, height: 36, color: pinned ? 'var(--v-accent)' : 'var(--v-text-muted)' }}
                    >
                      <Pin size={16} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {(tab === 'all' || tab === 'albums') && (
        <section>
          <h2 className="sp-section-head__title" style={{ fontSize: 17, marginBottom: 12 }}>Albums ({savedAlbums.length})</h2>
          {savedAlbums.length === 0 ? (
            <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <span>No saved albums yet. Explore releases to bookmark albums to your library.</span>
              <Link to="/explore" className="v-btn v-btn--secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
                Explore Albums
              </Link>
            </div>
          ) : viewMode === 'list' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {savedAlbums.map((a) => (
                <Link key={a.id} to={`/album/${a.id}`} className="sp-track-row" style={{ padding: '6px 4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div style={{ width: 56, height: 56, borderRadius: 4, overflow: 'hidden', flexShrink: 0 }}>
                      <ArtworkImage src={a.artworkUrl} alt={a.title} style={{ width: '100%', height: '100%' }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {a.title}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--v-text-secondary)' }}>
                        Album • {a.artistName}
                      </div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="v-media-grid">
              {savedAlbums.map((a) => (
                <AlbumCard key={a.id} album={a} />
              ))}
            </div>
          )}
        </section>
      )}

      {(tab === 'all' || tab === 'artists') && (
        <section>
          <h2 className="sp-section-head__title" style={{ fontSize: 17, marginBottom: 12 }}>Artists ({libraryArtists.length})</h2>
          {libraryArtists.length === 0 ? (
            <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <span>No followed artists yet.</span>
              <Link to="/explore" className="v-btn v-btn--secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
                Discover Artists
              </Link>
            </div>
          ) : viewMode === 'list' ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {libraryArtists.map((art) => (
                <Link key={art.id} to={`/artist/${art.id}`} className="sp-track-row" style={{ padding: '6px 4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    <div style={{ width: 56, height: 56, borderRadius: '50%', overflow: 'hidden', flexShrink: 0 }}>
                      <ArtworkImage src={art.imageUrl} alt={art.name} circular style={{ width: '100%', height: '100%' }} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 600, color: '#ffffff' }}>{art.name}</div>
                      <div style={{ fontSize: 12.5, color: 'var(--v-text-secondary)' }}>Artist</div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="v-media-grid">
              {libraryArtists.map((art) => (
                <ArtistCard key={art.id} artist={art} />
              ))}
            </div>
          )}
        </section>
      )}

      {(tab === 'all' || tab === 'songs') && (
        <section>
          <h2 className="sp-section-head__title" style={{ fontSize: 17, marginBottom: 10 }}>Songs ({filteredTracks.length})</h2>
          {filteredTracks.length === 0 ? (
            <div className="v-card" style={{ padding: 20, fontSize: 13, color: 'var(--v-text-secondary)', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
              <span>No matching tracks loaded in this session. Search open-licensed music or import your own files to listen.</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Link to="/search?intent=acquire" className="v-btn v-btn--primary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
                  Find Open Music
                </Link>
                <Link to="/local-music" className="v-btn v-btn--secondary" style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}>
                  Import Local Files
                </Link>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {filteredTracks.map((t, idx) => (
                <TrackRow key={t.id} track={t} index={idx} queueIds={filteredTracks.map((x) => x.id)} />
              ))}
            </div>
          )}
        </section>
      )}

      {tab === 'music' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <AddMusicNav active="cloud" />
          <div className="v-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h2 style={{ fontSize: 17, marginBottom: 4 }}>My Music</h2>
                <p style={{ fontSize: 12.5, color: 'var(--v-text-secondary)' }}>
                  Private original audio • FLAC and WAV • 50 MiB per file
                </p>
              </div>
              {isAuthenticated ? (
                <button
                  type="button"
                  className="v-btn v-btn--primary"
                  onClick={() => personalFileRef.current?.click()}
                  style={{ minHeight: 38 }}
                >
                  <CloudUpload size={16} />
                  Upload files
                </button>
              ) : (
                <span style={{ fontSize: 12.5, color: 'var(--v-text-secondary)' }}>Sign in to upload</span>
              )}
            </div>

            {Object.entries(uploadRows).length > 0 && (
              <div role="status" aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {Object.entries(uploadRows).map(([name, row]) => (
                  <div key={name} style={{ display: 'grid', gap: 5 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12 }}>
                      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                      <span style={{ color: row.state === 'error' ? 'var(--v-danger, #ff8080)' : row.state === 'success' ? 'var(--v-accent)' : 'var(--v-text-secondary)' }}>
                        {row.state === 'success' ? 'Uploaded' : row.state === 'error' ? 'Failed' : `${row.pct}%`}
                      </span>
                    </div>
                    <progress max={100} value={row.pct} style={{ width: '100%', height: 5 }} />
                    {row.state === 'error' && row.message && (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontSize: 11, color: 'var(--v-text-secondary)' }}>
                        <span>{row.message}</span>
                        <button
                          type="button"
                          className="v-text-btn"
                          onClick={() => {
                            const original = personalUploadFileCache.current.get(name);
                            if (original) {
                              void uploadPersonalAudioFiles([original], (fileName, pct, state, retryMessage) => {
                                setUploadRows((current) => ({
                                  ...current,
                                  [fileName]: { pct, state, message: retryMessage },
                                }));
                              });
                            }
                          }}
                          style={{ whiteSpace: 'nowrap' }}
                        >
                          Retry
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {isLoadingLibrary ? (
            <TrackListSkeleton rows={4} />
          ) : filteredPrivateTracks.length === 0 ? (
            <div className="v-card" style={{ padding: 24, textAlign: 'center' }}>
              <h3 style={{ fontSize: 15, marginBottom: 6 }}>No personal tracks yet</h3>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginBottom: 12 }}>
                Upload FLAC or WAV files to create your private music library.
              </p>
              {isAuthenticated && (
                <button type="button" className="v-btn v-btn--primary" onClick={() => personalFileRef.current?.click()}>
                  <CloudUpload size={16} />
                  Upload your first track
                </button>
              )}
            </div>
          ) : (
            <>
              <div>
                <h3 style={{ fontSize: 15, marginBottom: 10 }}>Tracks ({filteredPrivateTracks.length})</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {filteredPrivateTracks.map((track, index) => (
                    <div key={track.id} className="v-card" style={{ padding: '6px 8px', display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <TrackRow track={track} index={index} queueIds={filteredPrivateTracks.map((item) => item.id)} />
                      </div>
                      <button
                        type="button"
                        className="v-icon-btn v-icon-btn--plain"
                        aria-label={`Edit metadata for ${track.title}`}
                        onClick={() => {
                          setEditingTrack(track);
                          setEditTitle(track.title);
                          setEditArtist(track.artistName);
                          setEditAlbum(track.albumTitle);
                        }}
                        style={{ width: 36, height: 36, flexShrink: 0 }}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        type="button"
                        className={confirmDeleteCloudId === track.id ? 'v-btn v-btn--secondary' : 'v-icon-btn v-icon-btn--plain'}
                        disabled={deletingCloudId === track.id}
                        aria-label={
                          confirmDeleteCloudId === track.id
                            ? `Confirm deletion of ${track.title} from My Music`
                            : `Delete ${track.title} from My Music`
                        }
                        onClick={() => {
                          if (confirmDeleteCloudId !== track.id) {
                            setConfirmDeleteCloudId(track.id);
                            return;
                          }
                          setDeletingCloudId(track.id);
                          void deletePrivateAudioTrack(track.id).finally(() => {
                            setDeletingCloudId(null);
                            setConfirmDeleteCloudId(null);
                          });
                        }}
                        style={
                          confirmDeleteCloudId === track.id
                            ? { minHeight: 32, padding: '0 10px', fontSize: 11.5, color: 'var(--v-error)', flexShrink: 0 }
                            : { width: 36, height: 36, flexShrink: 0 }
                        }
                      >
                        <Trash2 size={15} aria-hidden="true" />
                        {confirmDeleteCloudId === track.id && (
                          <span>{deletingCloudId === track.id ? 'Deleting…' : 'Confirm'}</span>
                        )}
                      </button>
                      {confirmDeleteCloudId === track.id && deletingCloudId !== track.id && (
                        <button
                          type="button"
                          className="v-btn v-btn--ghost"
                          style={{ minHeight: 32, padding: '0 8px', fontSize: 11.5, flexShrink: 0 }}
                          onClick={() => setConfirmDeleteCloudId(null)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: 15, marginBottom: 10 }}>Albums</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                  {Array.from(new Set(filteredPrivateTracks.map((track) => track.albumTitle))).map((album) => {
                    const count = filteredPrivateTracks.filter((track) => track.albumTitle === album).length;
                    return (
                      <div key={album} className="v-card" style={{ padding: 12 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{album}</div>
                        <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>{count} track{count === 1 ? '' : 's'}</div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: 15, marginBottom: 10 }}>Artists</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
                  {Array.from(new Set(filteredPrivateTracks.map((track) => track.artistName))).map((artist) => {
                    const count = filteredPrivateTracks.filter((track) => track.artistName === artist).length;
                    return (
                      <div key={artist} className="v-card" style={{ padding: 12 }}>
                        <div style={{ fontSize: 13, fontWeight: 600 }}>{artist}</div>
                        <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>{count} track{count === 1 ? '' : 's'}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {tab === 'downloads' && <DownloadsSection searchQuery={query} />}
      {tab === 'local' && <LocalMusicSection searchQuery={query} />}

      <DialogModal
        open={Boolean(editingTrack)}
        onClose={() => setEditingTrack(null)}
        title="Edit Track Metadata"
        maxWidth={420}
      >
        {editingTrack && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!user?.id || !editingTrack.audioAssetId) return;
              void recordUserLibraryAssociation({
                userId: user.id,
                audioAssetId: editingTrack.audioAssetId,
                titleOverride: editTitle.trim() || editingTrack.title,
                artistOverride: editArtist.trim() || 'Unknown Artist',
                albumOverride: editAlbum.trim() || 'Uncategorized',
                metadataOverrides: {
                  genre: editingTrack.genreIds[0] ?? null,
                  trackNumber: editingTrack.trackNumber ?? null,
                  year: editingTrack.releaseYear ? String(editingTrack.releaseYear) : null,
                  artwork: editingTrack.artworkUrl || null,
                  isrc: editingTrack.isrc ?? null,
                },
              }).then(() => {
                setEditingTrack(null);
                void refreshPrivateAudioTracks();
              });
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
              Title
              <input className="v-input" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
              Artist
              <input className="v-input" value={editArtist} onChange={(event) => setEditArtist(event.target.value)} />
            </label>
            <label style={{ display: 'grid', gap: 5, fontSize: 12 }}>
              Album
              <input className="v-input" value={editAlbum} onChange={(event) => setEditAlbum(event.target.value)} />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
              <button type="button" className="v-btn v-btn--secondary" onClick={() => setEditingTrack(null)}>Cancel</button>
              <button type="submit" className="v-btn v-btn--primary">Save metadata</button>
            </div>
          </form>
        )}
      </DialogModal>

      {/* Sort Bottom Sheet */}
      <BottomSheet open={sortSheetOpen} onClose={() => setSortSheetOpen(false)} title="Sort by">
        {(
          [
            ['recent', 'Recents'],
            ['title', 'Alphabetical (A–Z)'],
            ['artist', 'Creator / Artist'],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            className="sp-sheet__item"
            style={{ justifyContent: 'space-between' }}
            onClick={() => {
              setSortBy(mode);
              setSortSheetOpen(false);
            }}
          >
            <span style={{ color: sortBy === mode ? 'var(--v-accent)' : '#ffffff', fontWeight: sortBy === mode ? 700 : 500 }}>
              {label}
            </span>
            {sortBy === mode && <Check size={18} color="var(--v-accent)" />}
          </button>
        ))}
      </BottomSheet>

      <DialogModal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Playlist" maxWidth={420}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleCreatePlaylist();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <label htmlFor="pl-title-input" style={{ fontSize: 13, fontWeight: 500 }}>Playlist title</label>
          <input
            id="pl-title-input"
            type="text"
            className="v-input"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="e.g. Late Night Acoustics"
            autoFocus
          />
          <label htmlFor="pl-desc-input" style={{ fontSize: 13, fontWeight: 500 }}>Description</label>
          <input
            id="pl-desc-input"
            type="text"
            className="v-input"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description..."
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 6 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setCreateOpen(false)}>Cancel</button>
            <button type="submit" className="v-btn v-btn--primary" disabled={!newTitle.trim()}>Create</button>
          </div>
        </form>
      </DialogModal>
    </div>
  );
}
