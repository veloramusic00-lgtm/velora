import { History, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { TrackRow } from '../../components/music/TrackRow';
import { DialogModal } from '../../components/ui/DialogModal';
import { TrackListSkeleton } from '../../components/ui/Skeletons';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { computeListeningStats } from '../../music/history/listeningStats';
import { formatTotalCollectionDuration } from '../../utils/format';

export function HistoryPage() {
  const { isAuthenticated } = useAuthContext();
  const { history, historyHasMore, isLoadingLibrary, getTrackById, clearListeningHistory, loadMoreHistory } =
    usePlayer();
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const items = history
    .map((entry) => ({ entry, track: getTrackById(entry.trackId) }))
    .filter((item): item is { entry: NonNullable<typeof item.entry>; track: NonNullable<typeof item.track> } =>
      Boolean(item.track)
    );

  const stats = useMemo(
    () => computeListeningStats(history, getTrackById, 3),
    [history, getTrackById]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 600 }}>Listening History</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            {isAuthenticated
              ? 'Cloud-synchronized playback activity across your devices.'
              : 'Recently played tracks saved locally in this browser session.'}
          </p>
        </div>
        {items.length > 0 && (
          <button type="button" className="v-btn v-btn--secondary" onClick={() => setConfirmClearOpen(true)}>
            <Trash2 size={15} /> Clear History
          </button>
        )}
      </header>

      {isLoadingLibrary ? (
        <TrackListSkeleton rows={5} />
      ) : items.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <History size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No listening history yet</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            Play any track from Home or your Library and it will appear here with its timestamp.
          </p>
          <Link to="/home" className="v-btn v-btn--primary">Discover Music</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <section
            aria-label="Listening statistics"
            className="v-card"
            style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Total plays</div>
                <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{stats.totalPlays}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Completed</div>
                <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{stats.completedPlays}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Unique tracks</div>
                <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>{stats.uniqueTracks}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Time listened</div>
                <div className="tabular-nums" style={{ fontSize: 20, fontWeight: 700 }}>
                  {formatTotalCollectionDuration(stats.totalListenedSec)}
                </div>
              </div>
            </div>

            {stats.topArtists.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, borderTop: '1px solid var(--v-border)', paddingTop: 10 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--v-text-muted)', marginBottom: 4 }}>Most played tracks</div>
                  {stats.topTracks.map((item) => (
                    <div key={item.id} style={{ fontSize: 12, color: 'var(--v-text-secondary)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                      <span className="tabular-nums" style={{ color: 'var(--v-text-muted)' }}>{item.playCount}x</span>
                    </div>
                  ))}
                </div>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--v-text-muted)', marginBottom: 4 }}>Most played artists</div>
                  {stats.topArtists.map((item) => (
                    <div key={item.id} style={{ fontSize: 12, color: 'var(--v-text-secondary)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                      <span className="tabular-nums" style={{ color: 'var(--v-text-muted)' }}>{item.playCount}x</span>
                    </div>
                  ))}
                </div>
                {stats.topAlbums.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--v-text-muted)', marginBottom: 4 }}>Most played albums</div>
                    {stats.topAlbums.map((item) => (
                      <div key={item.id} style={{ fontSize: 12, color: 'var(--v-text-secondary)', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                        <span className="tabular-nums" style={{ color: 'var(--v-text-muted)' }}>{item.playCount}x</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {items.map(({ entry, track }, idx) => (
              <div key={entry.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <TrackRow track={track} index={idx} />
                <div style={{ fontSize: 11, color: 'var(--v-text-muted)', paddingLeft: 14 }}>
                  Played {new Date(entry.playedAtIso).toLocaleString()}
                  {entry.completed ? ' • Completed' : ''}
                </div>
              </div>
            ))}
          </div>

          {historyHasMore && (
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ alignSelf: 'center' }}
              onClick={() => void loadMoreHistory()}
            >
              Load Earlier History
            </button>
          )}
        </div>
      )}

      <DialogModal
        open={confirmClearOpen}
        onClose={() => setConfirmClearOpen(false)}
        title="Clear Listening History"
        maxWidth={400}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
            Remove all listening history entries{isAuthenticated ? ' from your cloud account and this device' : ' from this browser session'}?
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setConfirmClearOpen(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--primary"
              style={{ backgroundColor: 'var(--v-error)' }}
              onClick={() => {
                clearListeningHistory();
                setConfirmClearOpen(false);
              }}
            >
              Clear History
            </button>
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
