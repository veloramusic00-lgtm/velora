import { Download, RefreshCw, Trash2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { usePlayer } from '../../context/PlayerContext';

export function DownloadsSection() {
  const { downloads, getTrackById, retryDemoDownload, removeDemoDownload, playTrack } = usePlayer();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="v-card" style={{ padding: 14, fontSize: 13, color: 'var(--v-text-secondary)' }}>
        Offline catalogue downloads require an active streaming backend. Items below reflect demonstration cache state
        only (never fake completed streaming downloads).
      </div>

      {downloads.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Download size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No downloads</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 360 }}>
            Select "Demo Cache Track" from any track's context menu to test queued, active, and failed offline states.
          </p>
          <Link to="/home" className="v-btn v-btn--secondary">Browse Home</Link>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {downloads.map((item) => {
            const track = getTrackById(item.trackId);
            if (!track) return null;
            return (
              <div key={item.id} className="v-card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 200, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button type="button" onClick={() => playTrack(track.id)} style={{ fontSize: 14, fontWeight: 600 }}>
                      {track.title}
                    </button>
                    <QualityBadge badge="Demo" />
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                    {track.artistName} • {item.sizeLabel} • Status: {item.status} ({item.progressPct}%)
                  </div>
                  {item.errorMessage && (
                    <div style={{ fontSize: 12, color: 'var(--v-error)', marginTop: 4 }}>{item.errorMessage}</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  {item.status === 'failed' && (
                    <button type="button" className="v-btn v-btn--secondary" onClick={() => retryDemoDownload(item.id)}>
                      <RefreshCw size={14} /> Retry
                    </button>
                  )}
                  <button
                    type="button"
                    className="v-icon-btn"
                    aria-label={`Remove ${track.title} from downloads`}
                    onClick={() => removeDemoDownload(item.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function DownloadsPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Downloads</h1>
      <DownloadsSection />
    </div>
  );
}
