import { CheckCircle2, Download, HardDrive, Play, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { offlineManager } from '../../music/offline/OfflineManager';
import { formatFileSize } from '../../utils/format';

export function DownloadsSection() {
  const { notify } = useAppState();
  const {
    downloads,
    getTrackById,
    retryDemoDownload,
    removeDemoDownload,
    playTrack,
    offlineAssets,
    offlineStorageUsage,
    removeOfflineTrack,
  } = usePlayer();
  const [verifiedMap, setVerifiedMap] = useState<Record<string, boolean>>({});

  const handleVerifyIntegrity = async (trackId: string, title: string) => {
    const res = await offlineManager.verifyIntegrity(trackId);
    setVerifiedMap((prev) => ({ ...prev, [trackId]: res.valid }));
    notify(
      res.valid ? `SHA-256 integrity verified for "${title}"` : res.reason ?? 'Verification failed',
      res.valid ? 'success' : 'error'
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="v-card" style={{ padding: 14, fontSize: 13, color: 'var(--v-text-secondary)', display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 240 }}>
          <strong style={{ color: 'var(--v-text-primary)' }}>Offline Library Eligibility:</strong> VELORA stores offline
          audio in IndexedDB only for user-owned cloud tracks or explicitly permitted Public Domain / Creative Commons
          open-licensed recordings. Restricted streams are never cached illicitly.
        </div>
        <div className="v-badge tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <HardDrive size={13} />
          Offline:{' '}
          {offlineStorageUsage.storedBytes > 0
            ? formatFileSize(offlineStorageUsage.storedBytes)
            : '0 MB'}
          {offlineStorageUsage.quotaBytes
            ? ` / ${formatFileSize(offlineStorageUsage.quotaBytes)} quota`
            : ''}
        </div>
      </div>

      {offlineAssets.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="v-section-head__title">Saved Offline Audio ({offlineAssets.length})</h2>
          {offlineAssets.map((asset) => (
            <div
              key={asset.trackId}
              className="v-card"
              style={{ padding: 14, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}
            >
              <div style={{ minWidth: 200, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 14 }}>{asset.title}</strong>
                  <span className="v-badge">{asset.codec}</span>
                  <span className="v-badge">{asset.licenseName}</span>
                  {verifiedMap[asset.trackId] && (
                    <span className="v-badge" style={{ color: 'var(--v-accent-soft)' }}>
                      <CheckCircle2 size={12} style={{ marginRight: 4 }} /> Verified
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 3 }}>
                  {asset.artistName} • {formatFileSize(asset.fileSizeBytes)} • {asset.providerName}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="v-btn v-btn--primary" onClick={() => playTrack(asset.trackId)}>
                  <Play size={14} fill="currentColor" /> Play Offline
                </button>
                <button
                  type="button"
                  className="v-btn v-btn--secondary"
                  onClick={() => void handleVerifyIntegrity(asset.trackId, asset.title)}
                >
                  <ShieldCheck size={14} /> Verify
                </button>
                <button
                  type="button"
                  className="v-icon-btn"
                  aria-label={`Delete offline asset ${asset.title}`}
                  onClick={() => void removeOfflineTrack(asset.trackId)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {offlineAssets.length === 0 && downloads.length === 0 ? (
        <div className="v-card" style={{ padding: 32, textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
          <Download size={30} color="var(--v-text-muted)" />
          <div style={{ fontSize: 16, fontWeight: 600 }}>No offline downloads yet</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 400 }}>
            Discover Public Domain / Creative Commons tracks in Search or save personal cloud audio files to make them
            available offline in this browser.
          </p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            <Link to="/search" className="v-btn v-btn--primary">Search Open Audio</Link>
            <Link to="/local-music" className="v-btn v-btn--secondary">Local Music</Link>
          </div>
        </div>
      ) : downloads.length > 0 ? (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 className="v-section-head__title">Transfer Queue ({downloads.length})</h2>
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
                    {track.audioMetadata.isDemonstration && <QualityBadge badge="Demo" />}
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
        </section>
      ) : null}
    </div>
  );
}

export function DownloadsPage() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <h1 style={{ fontSize: 28, fontWeight: 600 }}>Downloads &amp; Offline Library</h1>
      <DownloadsSection />
    </div>
  );
}
