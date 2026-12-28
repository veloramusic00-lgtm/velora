import {
  ArrowDown,
  ArrowUp,
  Copy,
  Edit3,
  Image as ImageIcon,
  Lock,
  Play,
  Plus,
  Search,
  Share2,
  Shuffle,
  Trash2,
  Upload,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SharePlaylistModal } from '../../components/library/SharePlaylistModal';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { DialogModal } from '../../components/ui/DialogModal';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import type { Playlist } from '../../types/velora';
import { formatTotalCollectionDuration } from '../../utils/format';

const ARTWORK_CHOICES = [
  '/artwork/stage-trending-hero.jpg',
  '/artwork/vocal-crimson-blue.jpg',
  '/artwork/soul-jazz-vocal.jpg',
  '/artwork/indie-female-vocal.jpg',
  '/artwork/indian-classical-sitar.jpg',
  '/artwork/ambient-synth.jpg',
  '/artwork/grand-piano.jpg',
  '/artwork/jazz-sax-vinyl.jpg',
  '/artwork/acoustic-guitar.jpg',
];

export function PlaylistDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isAuthenticated, user } = useAuthContext();
  const {
    playlists,
    allTracks,
    isLoadingLibrary,
    getTrackById,
    playTrack,
    createPlaylist,
    renamePlaylist,
    updatePlaylistDescription,
    deletePlaylist,
    changePlaylistArtwork,
    uploadPlaylistArtwork,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    sortPlaylistTracks,
    fetchSharedPlaylist,
  } = usePlayer();

  const token = searchParams.get('token');
  const localMatch = id
    ? playlists.find((p) => p.id === id || p.dbId === id || p.slug === id)
    : playlists[0];

  const [remotePlaylist, setRemotePlaylist] = useState<Playlist | null>(null);
  const [fetchingRemote, setFetchingRemote] = useState(false);

  useEffect(() => {
    if (!id || localMatch) {
      setRemotePlaylist(null);
      return;
    }
    let active = true;
    setFetchingRemote(true);
    void fetchSharedPlaylist(id, token)
      .then((res) => {
        if (active) setRemotePlaylist(res);
      })
      .finally(() => {
        if (active) setFetchingRemote(false);
      });
    return () => {
      active = false;
    };
  }, [id, localMatch, token, fetchSharedPlaylist]);

  const playlist = localMatch ?? remotePlaylist;

  const [renameOpen, setRenameOpen] = useState(false);
  const [titleInput, setTitleInput] = useState(playlist?.title ?? '');
  const [descInput, setDescInput] = useState(playlist?.description ?? '');
  const [artworkOpen, setArtworkOpen] = useState(false);
  const [addSongsOpen, setAddSongsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [uploadingArtwork, setUploadingArtwork] = useState(false);
  const [trackFilter, setTrackFilter] = useState('');
  const artworkFileRef = useRef<HTMLInputElement | null>(null);

  if (fetchingRemote || (isLoadingLibrary && !playlist)) {
    return (
      <div style={{ paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
        <TrackListSkeleton rows={6} />
      </div>
    );
  }

  if (!playlist) {
    return (
      <div style={{ paddingTop: 'calc(24px + env(safe-area-inset-top, 0px))' }}>
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
          <Lock size={30} color="var(--v-text-muted)" />
          <h1 style={{ fontSize: 22, fontWeight: 600 }}>Playlist Unavailable or Private</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
            This playlist does not exist, requires a valid sharing token, or is set to private by its owner.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <Link to="/library" className="v-btn v-btn--primary">Back to Library</Link>
            <Link to="/home" className="v-btn v-btn--secondary">Browse Home</Link>
          </div>
        </div>
      </div>
    );
  }

  const canEdit =
    !playlist.isSystem &&
    playlist.category === 'User' &&
    (!playlist.userId || (isAuthenticated && playlist.userId === user?.id));

  const tracks = playlist.trackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const normalizedFilter = trackFilter.trim().toLowerCase();
  const visibleTracks = normalizedFilter
    ? tracks.filter(
        (t) =>
          t.title.toLowerCase().includes(normalizedFilter) ||
          t.artistName.toLowerCase().includes(normalizedFilter) ||
          (t.albumTitle ?? '').toLowerCase().includes(normalizedFilter)
      )
    : tracks;

  const totalSec = tracks.reduce((sum, t) => sum + t.durationSec, 0);

  const handleDuplicate = () => {
    const copy = createPlaylist(`${playlist.title} (Copy)`, playlist.description, playlist.trackIds);
    navigate(`/library/playlist/${copy.id}`);
  };

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0].id, shuffled.map((t) => t.id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(8px + env(safe-area-inset-top, 0px))' }}>
      <header
        style={{
          padding: '20px 16px 16px',
          borderRadius: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          background:
            'linear-gradient(180deg, rgba(48, 48, 48, 0.72) 0%, rgba(18, 18, 18, 0.96) 100%)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <div style={{ width: 208, maxWidth: '72vw', aspectRatio: '1 / 1', borderRadius: 8, overflow: 'hidden', boxShadow: '0 18px 44px rgba(0,0,0,0.55)' }}>
            <ArtworkImage src={playlist.artworkUrl} alt={playlist.title} eager style={{ width: '100%', height: '100%' }} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h1 style={{ fontSize: 'clamp(22px, 4vw, 32px)', fontWeight: 700, letterSpacing: '-0.02em' }}>
            {playlist.title}
          </h1>
          {playlist.description && (
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.4 }}>{playlist.description}</p>
          )}
          <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
            By {playlist.creatorName} • {tracks.length} songs • {formatTotalCollectionDuration(totalSec)}
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
              onClick={() => setShareOpen(true)}
            >
              <Share2 size={14} /> Share
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
              aria-label="Duplicate playlist"
              onClick={handleDuplicate}
            >
              <Copy size={14} /> Duplicate
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ minHeight: 36, padding: '0 14px', fontSize: 12.5 }}
                  onClick={() => setAddSongsOpen(true)}
                >
                  <Plus size={14} /> Add Songs
                </button>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }}
                  aria-label="Edit playlist details"
                  onClick={() => {
                    setTitleInput(playlist.title);
                    setDescInput(playlist.description);
                    setRenameOpen(true);
                  }}
                >
                  <Edit3 size={14} /> Edit
                </button>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ minHeight: 36, padding: '0 12px', fontSize: 12.5 }}
                  onClick={() => setArtworkOpen(true)}
                >
                  <ImageIcon size={14} /> Artwork
                </button>
                <button
                  type="button"
                  className="v-btn v-btn--ghost"
                  style={{ minHeight: 36, padding: '0 10px', fontSize: 12.5, color: 'var(--v-error)' }}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 size={14} /> Delete
                </button>
              </>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              className="v-icon-btn v-icon-btn--plain"
              aria-label="Shuffle"
              onClick={handleShuffle}
            >
              <Shuffle size={20} color="var(--v-accent)" />
            </button>
            {tracks[0] && (
              <button
                type="button"
                className="sp-play-fab"
                aria-label="Play"
                onClick={() => playTrack(tracks[0].id, tracks.map((t) => t.id))}
              >
                <Play size={22} fill="currentColor" style={{ marginLeft: 2 }} />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Sort & Filter Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h2 className="v-section-head__title">Tracks</h2>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {tracks.length > 0 && (
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={13} color="var(--v-text-muted)" style={{ position: 'absolute', left: 10, pointerEvents: 'none' }} />
              <input
                type="search"
                className="v-input"
                aria-label="Search tracks in playlist"
                placeholder="Search in playlist"
                value={trackFilter}
                onChange={(e) => setTrackFilter(e.target.value)}
                style={{ minHeight: 32, padding: '0 10px 0 30px', fontSize: 12, width: 180 }}
              />
            </div>
          )}
          {canEdit && tracks.length > 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['title', 'artist', 'duration'] as const).map((field) => (
                <button
                  key={field}
                  type="button"
                  className="v-pill"
                  onClick={() => sortPlaylistTracks(playlist.id, field)}
                >
                  Sort by {field}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {tracks.length === 0 ? (
        <div className="v-card" style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 600 }}>This playlist has no tracks yet</div>
          {canEdit && (
            <button type="button" className="v-btn v-btn--primary" onClick={() => setAddSongsOpen(true)}>
              Add Songs
            </button>
          )}
        </div>
      ) : visibleTracks.length === 0 ? (
        <div className="v-card" style={{ padding: 24, textAlign: 'center', fontSize: 13, color: 'var(--v-text-secondary)' }}>
          No tracks in this playlist match &ldquo;{trackFilter.trim()}&rdquo;.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {visibleTracks.map((track, idx) => (
            <div key={`${track.id}-${idx}`} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <TrackRow track={track} index={idx} queueIds={tracks.map((x) => x.id)} />
              {canEdit && !normalizedFilter && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, paddingRight: 4 }}>
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
                    aria-label={`Move ${track.title} up`}
                    disabled={idx === 0}
                    onClick={() => reorderPlaylistTracks(playlist.id, idx, idx - 1)}
                  >
                    <ArrowUp size={13} /> Up
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    style={{ minHeight: 34, padding: '0 10px', fontSize: 12 }}
                    aria-label={`Move ${track.title} down`}
                    disabled={idx === tracks.length - 1}
                    onClick={() => reorderPlaylistTracks(playlist.id, idx, idx + 1)}
                  >
                    <ArrowDown size={13} /> Down
                  </button>
                  <button
                    type="button"
                    className="v-btn v-btn--ghost"
                    style={{ minHeight: 34, padding: '0 10px', fontSize: 12, color: 'var(--v-error)' }}
                    aria-label={`Remove ${track.title} from playlist`}
                    onClick={() => removeTrackFromPlaylist(playlist.id, track.id)}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <DialogModal open={renameOpen} onClose={() => setRenameOpen(false)} title="Edit Playlist Details" maxWidth={440}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (titleInput.trim() && titleInput.trim() !== playlist.title) {
              renamePlaylist(playlist.id, titleInput);
            }
            if (descInput.trim() !== playlist.description) {
              updatePlaylistDescription(playlist.id, descInput);
            }
            setRenameOpen(false);
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <label htmlFor="pl-edit-title" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>Title</label>
          <input
            id="pl-edit-title"
            type="text"
            className="v-input"
            aria-label="Playlist title"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            autoFocus
          />
          <label htmlFor="pl-edit-desc" style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>Description</label>
          <input
            id="pl-edit-desc"
            type="text"
            className="v-input"
            aria-label="Playlist description"
            value={descInput}
            onChange={(e) => setDescInput(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setRenameOpen(false)}>Cancel</button>
            <button type="submit" className="v-btn v-btn--primary" disabled={!titleInput.trim()}>
              Save
            </button>
          </div>
        </form>
      </DialogModal>

      <DialogModal open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)} title="Delete Playlist" maxWidth={400}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
            Delete <strong>{playlist.title}</strong> permanently? This removes the playlist and cannot be undone.
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setDeleteConfirmOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--primary"
              style={{ backgroundColor: 'var(--v-error)' }}
              onClick={() => {
                deletePlaylist(playlist.id);
                setDeleteConfirmOpen(false);
                navigate('/library?tab=playlists');
              }}
            >
              Delete Playlist
            </button>
          </div>
        </div>
      </DialogModal>

      <DialogModal open={artworkOpen} onClose={() => setArtworkOpen(false)} title="Choose Playlist Artwork" maxWidth={480}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {isAuthenticated && (
            <div>
              <input
                ref={artworkFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="visually-hidden"
                aria-label="Upload custom playlist artwork"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setUploadingArtwork(true);
                    void uploadPlaylistArtwork(playlist.id, file).then((ok) => {
                      setUploadingArtwork(false);
                      if (ok) setArtworkOpen(false);
                    });
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="v-btn v-btn--primary"
                disabled={uploadingArtwork}
                style={{ width: '100%' }}
                onClick={() => artworkFileRef.current?.click()}
              >
                <Upload size={15} />
                {uploadingArtwork ? 'Uploading artwork...' : 'Upload Custom Cover (JPEG/PNG/WebP)'}
              </button>
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {ARTWORK_CHOICES.map((url) => (
              <button
                key={url}
                type="button"
                onClick={() => {
                  changePlaylistArtwork(playlist.id, url);
                  setArtworkOpen(false);
                }}
                style={{
                  borderRadius: 12,
                  overflow: 'hidden',
                  border: playlist.artworkUrl === url ? '2px solid var(--v-accent)' : '1px solid var(--v-border)',
                }}
              >
                <ArtworkImage src={url} alt="Artwork option" style={{ width: '100%' }} />
              </button>
            ))}
          </div>
        </div>
      </DialogModal>

      <DialogModal open={addSongsOpen} onClose={() => setAddSongsOpen(false)} title="Add Tracks to Playlist" maxWidth={520}>
        {allTracks.length === 0 ? (
          <div style={{ padding: '16px 4px', fontSize: 13, color: 'var(--v-text-secondary)', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>No tracks loaded in this session yet. Import local files or discover open-license streams first.</span>
            <Link to="/search" className="v-btn v-btn--primary" onClick={() => setAddSongsOpen(false)} style={{ alignSelf: 'flex-start' }}>
              Find Music
            </Link>
          </div>
        ) : (
        <ul style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '55dvh', overflowY: 'auto' }}>
          {allTracks.map((trk) => {
            const exists = playlist.trackIds.includes(trk.id);
            return (
              <li
                key={trk.id}
                className="v-card"
                style={{ padding: '8px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 500 }}>{trk.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>{trk.artistName}</div>
                </div>
                <button
                  type="button"
                  className={`v-btn ${exists ? 'v-btn--secondary' : 'v-btn--primary'}`}
                  style={{ minHeight: 34, padding: '0 12px', fontSize: 12 }}
                  disabled={exists}
                  onClick={() => addTrackToPlaylist(playlist.id, trk.id)}
                >
                  {exists ? 'Added' : 'Add'}
                </button>
              </li>
            );
          })}
        </ul>
        )}
      </DialogModal>

      <SharePlaylistModal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        playlist={playlist}
        tracks={tracks}
      />
    </div>
  );
}
