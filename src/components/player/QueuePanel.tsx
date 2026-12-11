import { ArrowDown, ArrowUp, GripVertical, ListMusic, Pause, Play, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { formatDuration } from '../../utils/format';
import { ArtworkImage } from '../ui/ArtworkImage';
import { DialogModal } from '../ui/DialogModal';

export function QueuePanel() {
  const {
    isQueueOpen,
    setQueueOpen,
    currentTrack,
    isPlaying,
    togglePlayPause,
    upNextIds,
    getTrackById,
    playTrack,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    saveQueueAsPlaylist,
  } = usePlayer();

  const [playlistTitle, setPlaylistTitle] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  const upNextTracks = upNextIds
    .map((id, idx) => ({ track: getTrackById(id), idx }))
    .filter((item): item is { track: NonNullable<typeof item.track>; idx: number } => Boolean(item.track));

  const handleSave = () => {
    saveQueueAsPlaylist(playlistTitle || 'Queue Mix');
    setPlaylistTitle('');
    setShowSaveForm(false);
  };

  return (
    <DialogModal open={isQueueOpen} onClose={() => setQueueOpen(false)} title="Playback Queue" maxWidth={560}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {currentTrack && (
          <div>
            <h2 style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 8 }}>
              Currently Playing
            </h2>
            <div
              className="v-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: 10,
                borderColor: 'var(--v-accent-border)',
                background: 'var(--v-accent-surface)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <ArtworkImage src={currentTrack.artworkUrl} alt={currentTrack.title} style={{ width: 46, height: 46, borderRadius: 10 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {currentTrack.title}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>{currentTrack.artistName}</div>
                </div>
              </div>
              <button
                type="button"
                className="v-orb-btn"
                style={{ width: 38, height: 38, flexShrink: 0 }}
                aria-label={isPlaying ? 'Pause current track' : 'Play current track'}
                onClick={togglePlayPause}
              >
                {isPlaying ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" style={{ marginLeft: 2 }} />}
              </button>
            </div>
          </div>
        )}

        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <h2 style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Up Next ({upNextTracks.length})
            </h2>
            {upNextTracks.length > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 12 }}
                  onClick={() => setShowSaveForm((s) => !s)}
                >
                  <Save size={13} /> Save as Playlist
                </button>
                <button
                  type="button"
                  className="v-btn v-btn--ghost"
                  style={{ minHeight: 32, padding: '0 10px', fontSize: 12, color: 'var(--v-error)' }}
                  onClick={clearQueue}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          {showSaveForm && (
            <div className="v-card" style={{ padding: 12, marginBottom: 12, display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="v-input"
                value={playlistTitle}
                onChange={(e) => setPlaylistTitle(e.target.value)}
                placeholder="Playlist name..."
                aria-label="New playlist name"
              />
              <button type="button" className="v-btn v-btn--primary" onClick={handleSave}>
                Save
              </button>
            </div>
          )}

          {upNextTracks.length === 0 ? (
            <div className="v-card" style={{ padding: 28, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <ListMusic size={28} color="var(--v-text-muted)" />
              <div style={{ fontSize: 14, fontWeight: 600 }}>Your queue is empty</div>
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                Use "Add to Queue" or "Play Next" on any track to build your listening session.
              </p>
            </div>
          ) : (
            <ul style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {upNextTracks.map(({ track, idx }) => (
                <li
                  key={`${track.id}-${idx}`}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) {
                      reorderQueue(dragIndex, idx);
                    }
                    setDragIndex(null);
                  }}
                  className="v-card"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '8px 10px',
                    borderRadius: 14,
                    borderColor: dragIndex === idx ? 'var(--v-accent)' : undefined,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                    <span style={{ color: 'var(--v-text-muted)', cursor: 'grab', display: 'inline-flex' }} aria-hidden="true">
                      <GripVertical size={16} />
                    </span>
                    <button
                      type="button"
                      onClick={() => playTrack(track.id)}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1, textAlign: 'left' }}
                    >
                      <ArtworkImage src={track.artworkUrl} alt={track.title} style={{ width: 40, height: 40, borderRadius: 8, flexShrink: 0 }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {track.title}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--v-text-secondary)' }}>
                          {track.artistName} • <span className="tabular-nums">{formatDuration(track.durationSec)}</span>
                        </div>
                      </div>
                    </button>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <button
                      type="button"
                      className="v-icon-btn v-icon-btn--plain"
                      style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
                      aria-label={`Move ${track.title} up`}
                      disabled={idx === 0}
                      onClick={() => reorderQueue(idx, idx - 1)}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="v-icon-btn v-icon-btn--plain"
                      style={{ width: 32, height: 32, minWidth: 32, minHeight: 32 }}
                      aria-label={`Move ${track.title} down`}
                      disabled={idx === upNextTracks.length - 1}
                      onClick={() => reorderQueue(idx, idx + 1)}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="v-icon-btn v-icon-btn--plain"
                      style={{ width: 32, height: 32, minWidth: 32, minHeight: 32, color: 'var(--v-error)' }}
                      aria-label={`Remove ${track.title} from queue`}
                      onClick={() => removeFromQueue(idx)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </DialogModal>
  );
}
