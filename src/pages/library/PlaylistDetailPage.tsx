import {
  ArrowDown,
  ArrowUp,
  Edit3,
  Image as ImageIcon,
  Play,
  Plus,
  Share2,
  Shuffle,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SharePlaylistModal } from '../../components/library/SharePlaylistModal';
import { TrackRow } from '../../components/music/TrackRow';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { DialogModal } from '../../components/ui/DialogModal';
import { usePlayer } from '../../context/PlayerContext';
import { formatTotalCollectionDuration } from '../../utils/format';

const ARTWORK_CHOICES = [
  '/artwork/vocal-crimson-blue.jpg',
  '/artwork/stage-trending-hero.jpg',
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
  const navigate = useNavigate();
  const {
    playlists,
    allTracks,
    getTrackById,
    playTrack,
    renamePlaylist,
    deletePlaylist,
    changePlaylistArtwork,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
    sortPlaylistTracks,
  } = usePlayer();

  const playlist = playlists.find((p) => p.id === id) ?? playlists[0];

  const [renameOpen, setRenameOpen] = useState(false);
  const [titleInput, setTitleInput] = useState(playlist?.title ?? '');
  const [artworkOpen, setArtworkOpen] = useState(false);
  const [addSongsOpen, setAddSongsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  if (!playlist) return null;

  const tracks = playlist.trackIds
    .map((tid) => getTrackById(tid))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const totalSec = tracks.reduce((sum, t) => sum + t.durationSec, 0);

  const handleShuffle = () => {
    if (tracks.length === 0) return;
    const shuffled = [...tracks].sort(() => Math.random() - 0.5);
    playTrack(shuffled[0].id, shuffled.map((t) => t.id));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header
        className="v-card"
        style={{
          padding: 24,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'flex-end',
          gap: 22,
          background:
            'linear-gradient(135deg, rgba(62, 24, 23, 0.55) 0%, var(--v-surface-solid) 75%)',
        }}
      >
        <div style={{ width: 176, borderRadius: 18, overflow: 'hidden', flexShrink: 0 }}>
          <ArtworkImage src={playlist.artworkUrl} alt={playlist.title} eager style={{ width: '100%' }} />
        </div>

        <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--v-accent-soft)' }}>
            {playlist.category} Playlist
          </span>
          <h1 style={{ fontSize: 'clamp(24px, 3.6vw, 34px)', fontWeight: 700 }}>{playlist.title}</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>{playlist.description}</p>
          <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>
            By {playlist.creatorName} • {tracks.length} songs • {formatTotalCollectionDuration(totalSec)}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
            {tracks[0] && (
              <button
                type="button"
                className="v-btn v-btn--primary"
                onClick={() => playTrack(tracks[0].id, tracks.map((t) => t.id))}
              >
                <Play size={16} fill="currentColor" /> Play
              </button>
            )}
            <button type="button" className="v-btn v-btn--secondary" onClick={handleShuffle}>
              <Shuffle size={15} /> Shuffle
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setAddSongsOpen(true)}>
              <Plus size={15} /> Add Songs
            </button>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => {
                setTitleInput(playlist.title);
                setRenameOpen(true);
              }}
            >
              <Edit3 size={15} /> Rename
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setArtworkOpen(true)}>
              <ImageIcon size={15} /> Artwork
            </button>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setShareOpen(true)}>
              <Share2 size={15} /> Share
            </button>
            <button
              type="button"
              className="v-btn v-btn--ghost"
              style={{ color: 'var(--v-error)' }}
              onClick={() => {
                deletePlaylist(playlist.id);
                navigate('/library?tab=playlists');
              }}
            >
              <Trash2 size={15} /> Delete
            </button>
          </div>
        </div>
      </header>

      {/* Sort Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <h2 className="v-section-head__title">Tracks</h2>
        <div style={{ display: 'flex', gap: 6 }}>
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
      </div>

      {tracks.length === 0 ? (
        <div className="v-card" style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div style={{ fontWeight: 600 }}>This playlist has no tracks yet</div>
          <button type="button" className="v-btn v-btn--primary" onClick={() => setAddSongsOpen(true)}>
            Add Songs
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {tracks.map((track, idx) => (
            <div key={`${track.id}-${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <TrackRow track={track} index={idx} queueIds={tracks.map((x) => x.id)} />
              </div>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
                aria-label={`Move ${track.title} up`}
                disabled={idx === 0}
                onClick={() => reorderPlaylistTracks(playlist.id, idx, idx - 1)}
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
                aria-label={`Move ${track.title} down`}
                disabled={idx === tracks.length - 1}
                onClick={() => reorderPlaylistTracks(playlist.id, idx, idx + 1)}
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="v-icon-btn v-icon-btn--plain"
                style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, color: 'var(--v-error)' }}
                aria-label={`Remove ${track.title} from playlist`}
                onClick={() => removeTrackFromPlaylist(playlist.id, track.id)}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <DialogModal open={renameOpen} onClose={() => setRenameOpen(false)} title="Rename Playlist" maxWidth={400}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="text"
            className="v-input"
            aria-label="Playlist title"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            autoFocus
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setRenameOpen(false)}>Cancel</button>
            <button
              type="button"
              className="v-btn v-btn--primary"
              onClick={() => {
                renamePlaylist(playlist.id, titleInput);
                setRenameOpen(false);
              }}
            >
              Save
            </button>
          </div>
        </div>
      </DialogModal>

      <DialogModal open={artworkOpen} onClose={() => setArtworkOpen(false)} title="Choose Playlist Artwork" maxWidth={480}>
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
      </DialogModal>

      <DialogModal open={addSongsOpen} onClose={() => setAddSongsOpen(false)} title="Add Tracks to Playlist" maxWidth={520}>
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
