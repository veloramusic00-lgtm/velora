import { History, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { TrackRow } from '../../components/music/TrackRow';
import { usePlayer } from '../../context/PlayerContext';

export function HistoryPage() {
  const { history, getTrackById, clearListeningHistory } = usePlayer();

  const items = history
    .map((entry) => ({ entry, track: getTrackById(entry.trackId) }))
    .filter((item): item is { entry: NonNullable<typeof item.entry>; track: NonNullable<typeof item.track> } =>
      Boolean(item.track)
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 600 }}>Listening History</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>Recently played tracks in this browser session.</p>
        </div>
        {items.length > 0 && (
          <button type="button" className="v-btn v-btn--secondary" onClick={clearListeningHistory}>
            <Trash2 size={15} /> Clear History
          </button>
        )}
      </header>

      {items.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <History size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No listening history yet</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            Play any demonstration or local track and it will appear here.
          </p>
          <Link to="/home" className="v-btn v-btn--primary">Discover Music</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {items.map(({ entry, track }, idx) => (
            <TrackRow key={entry.id} track={track} index={idx} />
          ))}
        </div>
      )}
    </div>
  );
}
