import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlbumCard, ArtistCard, PlaylistCard } from '../../components/music/MediaCard';
import { TrackRow } from '../../components/music/TrackRow';
import { DialogModal } from '../../components/ui/DialogModal';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { ALBUMS, ARTISTS } from '../../data/catalog';
import { DownloadsSection } from './DownloadsPage';
import { LocalMusicSection } from './LocalMusicPage';

type LibraryTab = 'all' | 'playlists' | 'songs' | 'albums' | 'artists' | 'downloads' | 'local';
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

export function LibraryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { savedAlbumIds, followedArtistIds, settings } = useAppState();
  const { allTracks, playlists, likedTrackIds, offlineAssets, isLoadingLibrary, createPlaylist } = usePlayer();

  const tab = (searchParams.get('tab') as LibraryTab) || 'all';
  const [sortBy, setSortBy] = useState<SortMode>('recent');
  const [filterBy, setFilterBy] = useState<FilterMode>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>(settings.library.defaultViewMode);
  const [query, setQuery] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');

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
      if (filterBy === 'hires' && !t.audioMetadata.badges.includes('High Resolution')) return false;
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

  const filteredPlaylists = useMemo(
    () =>
      playlists.filter((p) =>
        q ? p.title.toLowerCase().includes(q) || p.creatorName.toLowerCase().includes(q) : true
      ),
    [playlists, q]
  );

  const savedAlbums = useMemo(
    () =>
      ALBUMS.filter((a) => savedAlbumIds.includes(a.id) || filterBy !== 'all' || q.length > 0).filter((a) =>
        q ? a.title.toLowerCase().includes(q) || a.artistName.toLowerCase().includes(q) : true
      ),
    [savedAlbumIds, filterBy, q]
  );

  const libraryArtists = useMemo(
    () =>
      ARTISTS.filter((a) =>
        q ? a.name.toLowerCase().includes(q) : followedArtistIds.includes(a.id) || tab === 'artists'
      ),
    [followedArtistIds, q, tab]
  );

  const handleCreatePlaylist = () => {
    const created = createPlaylist(newTitle, newDesc || 'Personal VELORA playlist');
    setNewTitle('');
    setNewDesc('');
    setCreateOpen(false);
    navigate(`/playlist/${created.id}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>My Library</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 2 }}>
            {playlists.length} playlists • {likedTrackIds.length} liked songs • {savedAlbumIds.length} saved albums
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <Link to="/library/liked" className="v-btn v-btn--secondary">
            Liked Songs ({likedTrackIds.length})
          </Link>
          <button type="button" className="v-btn v-btn--primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> New Playlist
          </button>
        </div>
      </header>

      {/* Tabs */}
      <div className="v-hscroll" role="tablist" aria-label="Library sections" style={{ gap: 8 }}>
        {(
          [
            ['all', 'All'],
            ['playlists', 'Playlists'],
            ['songs', 'Songs'],
            ['albums', 'Albums'],
            ['artists', 'Artists'],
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
            onClick={() => changeTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Library Search, Filter, Sort & View Controls */}
      {tab !== 'downloads' && tab !== 'local' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div className="v-input-wrap" style={{ flex: '1 1 220px' }}>
            <Search
              size={16}
              aria-hidden="true"
              style={{ position: 'absolute', left: 12, color: 'var(--v-text-muted)', pointerEvents: 'none' }}
            />
            <input
              type="search"
              aria-label="Search within library"
              className="v-input v-input--with-icon"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter library..."
            />
          </div>

          <select
            aria-label="Filter library language or format"
            className="v-input"
            style={{ width: 'auto', minWidth: 132 }}
            value={filterBy}
            onChange={(e) => setFilterBy(e.target.value as FilterMode)}
          >
            <option value="all">All Formats</option>
            <option value="Hindi">Hindi</option>
            <option value="English">English</option>
            <option value="lossless">Lossless Audio</option>
            <option value="hires">High Resolution</option>
            <option value="offline">Offline / Local</option>
            <option value="missing-metadata">Needs Metadata Review</option>
            <option value="unavailable">Unavailable Audio Only</option>
          </select>

          <select
            aria-label="Sort library"
            className="v-input"
            style={{ width: 'auto', minWidth: 120 }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortMode)}
          >
            <option value="recent">Recent</option>
            <option value="title">Title (A–Z)</option>
            <option value="artist">Artist (A–Z)</option>
          </select>

          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className="v-icon-btn"
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              style={{ borderColor: viewMode === 'grid' ? 'var(--v-accent)' : undefined }}
            >
              <LayoutGrid size={16} />
            </button>
            <button
              type="button"
              className="v-icon-btn"
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              style={{ borderColor: viewMode === 'list' ? 'var(--v-accent)' : undefined }}
            >
              <List size={16} />
            </button>
          </div>
        </div>
      )}

      {(tab === 'all' || tab === 'playlists') && (
        <section>
          <div className="v-section-head">
            <h2 className="v-section-head__title">Playlists ({filteredPlaylists.length})</h2>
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredPlaylists.map((pl) => (
                <Link key={pl.id} to={`/playlist/${pl.id}`} className="v-card v-card--interactive" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>
                    <strong style={{ display: 'block', fontSize: 14 }}>{pl.title}</strong>
                    <span style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>{pl.creatorName} • {pl.trackIds.length} songs</span>
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--v-accent-soft)' }}>Open</span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {(tab === 'all' || tab === 'albums') && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Albums ({savedAlbums.length})</h2>
          <div className="v-media-grid">
            {savedAlbums.map((a) => (
              <AlbumCard key={a.id} album={a} />
            ))}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'artists') && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Artists ({libraryArtists.length})</h2>
          <div className="v-media-grid">
            {libraryArtists.map((art) => (
              <ArtistCard key={art.id} artist={art} />
            ))}
          </div>
        </section>
      )}

      {(tab === 'all' || tab === 'songs') && (
        <section>
          <h2 className="v-section-head__title" style={{ marginBottom: 12 }}>Songs ({filteredTracks.length})</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {filteredTracks.map((t, idx) => (
              <TrackRow key={t.id} track={t} index={idx} queueIds={filteredTracks.map((x) => x.id)} />
            ))}
          </div>
        </section>
      )}

      {tab === 'downloads' && <DownloadsSection />}
      {tab === 'local' && <LocalMusicSection />}

      <DialogModal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Playlist" maxWidth={420}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
            <button type="button" className="v-btn v-btn--primary" onClick={handleCreatePlaylist}>Create</button>
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
