import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { DialogModal } from '../ui/DialogModal';

export function PlaylistModal() {
  const { addToPlaylistTrack, closeAddToPlaylistModal } = useAppState();
  const { playlists, addTrackToPlaylist, createPlaylist } = usePlayer();
  const [newName, setNewName] = useState('');

  if (!addToPlaylistTrack) return null;

  const handleCreateAndAdd = () => {
    if (!newName.trim()) return;
    createPlaylist(newName, 'Custom playlist', [addToPlaylistTrack.id]);
    setNewName('');
    closeAddToPlaylistModal();
  };

  return (
    <DialogModal
      open={Boolean(addToPlaylistTrack)}
      onClose={closeAddToPlaylistModal}
      title="Add to Playlist"
      maxWidth={440}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
          Select a playlist for <strong>{addToPlaylistTrack.title}</strong>:
        </p>

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            className="v-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            aria-label="New playlist name"
          />
          <button type="button" className="v-btn v-btn--primary" onClick={handleCreateAndAdd}>
            <Plus size={15} /> Create
          </button>
        </div>

        <ul style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
          {playlists.map((pl) => {
            const alreadyIn = pl.trackIds.includes(addToPlaylistTrack.id);
            return (
              <li key={pl.id}>
                <button
                  type="button"
                  className="v-card v-card--interactive"
                  disabled={alreadyIn}
                  onClick={() => {
                    addTrackToPlaylist(pl.id, addToPlaylistTrack.id);
                    closeAddToPlaylistModal();
                  }}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    textAlign: 'left',
                    opacity: alreadyIn ? 0.55 : 1,
                  }}
                >
                  <span>
                    <span style={{ display: 'block', fontSize: 14, fontWeight: 500 }}>{pl.title}</span>
                    <span style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                      {pl.trackIds.length} songs
                    </span>
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--v-accent-soft)' }}>
                    {alreadyIn ? 'Added' : 'Add'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </DialogModal>
  );
}
