import {
  CheckCircle2,
  Cloud,
  Download,
  HardDrive,
  History,
  Pause,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AddMusicNav } from '../../components/library/AddMusicNav';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import { formatEta, formatTransferSpeed } from '../../music/downloads/DownloadProgress';
import { offlineManager } from '../../music/offline/OfflineManager';
import { formatFileSize } from '../../utils/format';

type DownloadsTab = 'queue' | 'history' | 'storage';

export function DownloadsSection({ searchQuery = '' }: { searchQuery?: string }) {
  const { notify, settings } = useAppState();
  const {
    downloads,
    downloadSnapshot,
    supabaseStorageStats,
    getTrackById,
    downloadTrackOffline,
    playTrack,
    offlineAssets,
    offlineStorageUsage,
    removeOfflineTrack,
    pauseDownloadTask,
    resumeDownloadTask,
    cancelDownloadTask,
    retryDownloadTask,
    clearCompletedDownloads,
    clearTempDownloadCache,
    clearDownloadHistory,
    setDownloadConcurrency,
  } = usePlayer();

  const totalLocalUsedBytes = offlineStorageUsage.storedBytes + downloadSnapshot.tempCacheBytes;
  const cacheWarnThresholdBytes = settings.storage.maxDemoCacheMb * 1024 * 1024;
  const isOverCacheThreshold = totalLocalUsedBytes > cacheWarnThresholdBytes;
  const netConn = (navigator as Navigator & { connection?: { type?: string } }).connection;
  const isCellular = netConn?.type === 'cellular';

  const q = searchQuery.trim().toLowerCase();
  const filteredTasks = q
    ? downloadSnapshot.tasks.filter(
        (t) => t.title.toLowerCase().includes(q) || t.artistName.toLowerCase().includes(q)
      )
    : downloadSnapshot.tasks;
  const filteredOffline = q
    ? offlineAssets.filter(
        (a) => a.title.toLowerCase().includes(q) || a.artistName.toLowerCase().includes(q)
      )
    : offlineAssets;

  const [tab, setTab] = useState<DownloadsTab>('queue');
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
      <div
        className="v-card"
        style={{
          padding: 14,
          fontSize: 13,
          color: 'var(--v-text-secondary)',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ flex: 1, minWidth: 240 }}>
          <strong style={{ color: 'var(--v-text-primary)' }}>Offline Library Eligibility:</strong>{' '}
          VELORA stores eligible user-owned or expressly permitted recordings for offline playback. Browser builds use IndexedDB with integrity checks; Android builds use app-scoped Music storage through Android DownloadManager.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Link to="/search" className="v-btn v-btn--primary" style={{ fontSize: 12, padding: '8px 12px' }}>
            <Search size={14} /> Find Music
          </Link>
        </div>
      </div>

      {isOverCacheThreshold && (
        <div
          role="alert"
          className="v-card"
          style={{ padding: 12, borderColor: 'rgba(255, 164, 43, 0.45)', fontSize: 12.5, color: 'var(--v-warning)' }}
        >
          Offline cache ({formatFileSize(totalLocalUsedBytes)}) exceeds your configured warning threshold ({settings.storage.maxDemoCacheMb} MB in Settings &gt; Storage).
        </div>
      )}

      {settings.downloads.wifiOnlyPreference && isCellular && (
        <div
          role="status"
          className="v-card"
          style={{ padding: 12, borderColor: 'rgba(255, 164, 43, 0.45)', fontSize: 12.5, color: 'var(--v-warning)' }}
        >
          Cellular connection detected while Wi-Fi only download preference is active. Review downloads before transferring large lossless files.
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`v-pill${tab === 'queue' ? ' v-pill--active' : ''}`}
            onClick={() => setTab('queue')}
          >
            Queue &amp; Offline ({downloadSnapshot.tasks.length + offlineAssets.length})
          </button>
          <button
            type="button"
            className={`v-pill${tab === 'history' ? ' v-pill--active' : ''}`}
            onClick={() => setTab('history')}
          >
            <History size={14} style={{ marginRight: 6 }} />
            History ({downloadSnapshot.history.length})
          </button>
          <button
            type="button"
            className={`v-pill${tab === 'storage' ? ' v-pill--active' : ''}`}
            onClick={() => setTab('storage')}
          >
            <HardDrive size={14} style={{ marginRight: 6 }} />
            Storage Dashboard
          </button>
        </div>

        {tab === 'queue' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
            <span style={{ color: 'var(--v-text-muted)' }}>Parallel downloads:</span>
            {[1, 2, 3].map((limit) => (
              <button
                key={limit}
                type="button"
                className={`v-pill${downloadSnapshot.maxConcurrent === limit ? ' v-pill--active' : ''}`}
                style={{ minHeight: 36, padding: '0 12px', fontSize: 12 }}
                onClick={() => setDownloadConcurrency(limit)}
              >
                {limit}x
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'queue' && (
        <>
          {filteredTasks.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <h2 className="v-section-head__title">
                  Acquisition Queue ({filteredTasks.length})
                </h2>
                <button
                  type="button"
                  className="v-btn v-btn--ghost"
                  style={{ fontSize: 12 }}
                  onClick={() => void clearCompletedDownloads()}
                >
                  Clear Finished
                </button>
              </div>
              {filteredTasks.map((task) => {
                const isRunning =
                  task.state === 'downloading' ||
                  task.state === 'resolving' ||
                  task.state === 'queued' ||
                  task.state === 'retrying';

                return (
                  <div
                    key={task.id}
                    className="v-card"
                    style={{
                      padding: 14,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <div style={{ minWidth: 210, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 14 }}>{task.title}</strong>
                          <span className="v-badge">{task.selectedFormat}</span>
                          {task.attribution && <span className="v-badge">Attribution: {task.attribution}</span>}
                          <span
                            className="v-badge"
                            style={{
                              color:
                                task.state === 'completed'
                                  ? 'var(--v-accent-soft)'
                                  : task.state === 'failed'
                                    ? 'var(--v-error)'
                                    : undefined,
                            }}
                          >
                            {task.state.toUpperCase()}
                          </span>
                        </div>
                        <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                          {task.artistName}
                          {' • '}
                          {formatFileSize(task.bytesReceived)}
                          {task.totalBytes ? ` / ${formatFileSize(task.totalBytes)}` : ''}
                          {task.state === 'downloading' && (
                            <>
                              {' • '}
                              {formatTransferSpeed(task.speedBytesPerSec)}
                              {' • ETA '}
                              {formatEta(task.etaSeconds)}
                            </>
                          )}
                        </div>
                        {task.statusNote && (
                          <div style={{ fontSize: 11, color: 'var(--v-text-muted)', marginTop: 3 }}>
                            {task.statusNote}
                          </div>
                        )}
                        {task.error && (
                          <div style={{ fontSize: 12, color: 'var(--v-error)', marginTop: 4 }}>
                            {task.error.message}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {isRunning && (
                          <button
                            type="button"
                            className="v-btn v-btn--secondary"
                            onClick={() => void pauseDownloadTask(task.id)}
                          >
                            <Pause size={14} /> Pause
                          </button>
                        )}
                        {task.state === 'paused' && (
                          <button
                            type="button"
                            className="v-btn v-btn--primary"
                            onClick={() => void resumeDownloadTask(task.id)}
                          >
                            <Play size={14} fill="currentColor" /> Resume
                          </button>
                        )}
                        {task.state === 'failed' && (
                          <button
                            type="button"
                            className="v-btn v-btn--secondary"
                            onClick={() => void retryDownloadTask(task.id)}
                          >
                            <RefreshCw size={14} /> Retry
                          </button>
                        )}
                        {task.state === 'completed' && (
                          <button
                            type="button"
                            className="v-btn v-btn--primary"
                            onClick={() => playTrack(task.trackId)}
                          >
                            <Play size={14} fill="currentColor" /> Play Verified File
                          </button>
                        )}
                        {task.state !== 'completed' && task.state !== 'cancelled' && (
                          <button
                            type="button"
                            className="v-icon-btn"
                            aria-label={`Cancel ${task.title}`}
                            onClick={() => void cancelDownloadTask(task.id)}
                          >
                            <XCircle size={15} />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      style={{
                        width: '100%',
                        height: 6,
                        borderRadius: 999,
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.min(100, Math.max(0, task.progressPct))}%`,
                          height: '100%',
                          backgroundColor:
                            task.state === 'failed' ? 'var(--v-error)' : 'var(--v-accent)',
                          transition: 'width 180ms ease-out',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {filteredOffline.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2 className="v-section-head__title">Saved Offline Audio ({filteredOffline.length})</h2>
              {filteredOffline.map((asset) => (
                <div
                  key={asset.trackId}
                  className="v-card"
                  style={{
                    padding: 14,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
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
                      {asset.artistName} • {formatFileSize(asset.fileSizeBytes)}
                      {asset.attribution ? ` • Attribution: ${asset.attribution}` : ''}
                      {asset.checksumSha256 ? ` • SHA-256 ${asset.checksumSha256.slice(0, 12)}...` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="v-btn v-btn--primary"
                      onClick={() => playTrack(asset.trackId)}
                    >
                      <Play size={14} fill="currentColor" /> Play Offline
                    </button>
                    <button
                      type="button"
                      className="v-btn v-btn--secondary"
                      onClick={() => void handleVerifyIntegrity(asset.trackId, asset.title)}
                    >
                      <ShieldCheck size={14} /> Verify SHA-256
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

          {downloads.length > 0 && (
            <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <h2 className="v-section-head__title">Session Transfer Activity ({downloads.length})</h2>
              {downloads.map((item) => {
                const track = getTrackById(item.trackId);
                if (!track) return null;
                return (
                  <div
                    key={item.id}
                    className="v-card"
                    style={{
                      padding: 14,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 200, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => playTrack(track.id)}
                          style={{ fontSize: 14, fontWeight: 600 }}
                        >
                          {track.title}
                        </button>
                        {track.audioMetadata.badges[0] && (
                          <QualityBadge badge={track.audioMetadata.badges[0]} />
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                        {track.artistName} • {item.sizeLabel} • Status: {item.status} ({item.progressPct}%)
                      </div>
                      {item.errorMessage && (
                        <div style={{ fontSize: 12, color: 'var(--v-error)', marginTop: 4 }}>
                          {item.errorMessage}
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {item.status === 'failed' && (
                        <button
                          type="button"
                          className="v-btn v-btn--secondary"
                          onClick={() => void downloadTrackOffline(track)}
                        >
                          <RefreshCw size={14} /> Retry
                        </button>
                      )}
                      <button
                        type="button"
                        className="v-icon-btn"
                        aria-label={`Remove ${track.title} from offline library`}
                        onClick={() => void removeOfflineTrack(track.id)}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {filteredOffline.length === 0 &&
            filteredTasks.length === 0 &&
            downloads.length === 0 && (
              <div
                className="v-card"
                style={{
                  padding: 32,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Download size={30} color="var(--v-text-muted)" />
                <div style={{ fontSize: 16, fontWeight: 600 }}>No downloads in queue</div>
                <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 420 }}>
                  Search for music or import your own audio files from this device.
                </p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Link to="/search" className="v-btn v-btn--primary">
                    Find Music
                  </Link>
                  <Link to="/local-music" className="v-btn v-btn--secondary">
                    Local Music Importer
                  </Link>
                </div>
              </div>
            )}
        </>
      )}

      {tab === 'history' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 className="v-section-head__title">
              Download History ({downloadSnapshot.history.length})
            </h2>
            {downloadSnapshot.history.length > 0 && (
              <button
                type="button"
                className="v-btn v-btn--ghost"
                style={{ fontSize: 12 }}
                onClick={() => void clearDownloadHistory()}
              >
                Clear History
              </button>
            )}
          </div>
          {downloadSnapshot.history.length === 0 ? (
            <div className="v-card" style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--v-text-secondary)' }}>
              No completed, failed, or cancelled acquisition records recorded yet.
            </div>
          ) : (
            downloadSnapshot.history.map((entry) => (
              <div
                key={entry.id}
                className="v-card"
                style={{ padding: 14, display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}
              >
                <div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 14 }}>{entry.title}</strong>
                    <span className="v-badge">{entry.formatLabel}</span>
                    <span
                      className="v-badge"
                      style={{
                        color:
                          entry.finalStatus === 'completed'
                            ? 'var(--v-accent-soft)'
                            : entry.finalStatus === 'failed'
                              ? 'var(--v-error)'
                              : undefined,
                      }}
                    >
                      {entry.finalStatus.toUpperCase()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 3 }}>
                    {entry.artistName}
                    {entry.fileSizeBytes ? ` • ${formatFileSize(entry.fileSizeBytes)}` : ''}
                    {' • '}
                    {new Date(entry.recordedAtIso).toLocaleString()}
                  </div>
                  {entry.errorMessage && (
                    <div style={{ fontSize: 12, color: 'var(--v-error)', marginTop: 3 }}>
                      {entry.errorMessage}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </section>
      )}

      {tab === 'storage' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            <div className="v-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--v-text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <HardDrive size={14} /> Offline Library (IndexedDB)
              </div>
              <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {offlineStorageUsage.storedBytes > 0 ? formatFileSize(offlineStorageUsage.storedBytes) : '0 B'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                {offlineAssets.length} SHA-256 verified file(s)
              </div>
            </div>

            <div className="v-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--v-text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Download size={14} /> Temporary Download Chunks
              </div>
              <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {downloadSnapshot.tempCacheBytes > 0 ? formatFileSize(downloadSnapshot.tempCacheBytes) : '0 B'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                Partial HTTP Range buffers
              </div>
            </div>

            <div className="v-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--v-text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Cloud size={14} /> Supabase Private Audio Vault
              </div>
              <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {supabaseStorageStats.totalBytes > 0 ? formatFileSize(supabaseStorageStats.totalBytes) : '0 B'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                {supabaseStorageStats.assetCount} owner-private upload(s)
              </div>
            </div>

            <div className="v-card" style={{ padding: 16 }}>
              <div style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>Browser Origin Quota</div>
              <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, marginTop: 6 }}>
                {offlineStorageUsage.quotaBytes ? formatFileSize(offlineStorageUsage.quotaBytes) : 'Unavailable'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
                {offlineStorageUsage.usageBytes !== null
                  ? `${formatFileSize(offlineStorageUsage.usageBytes)} origin usage`
                  : 'navigator.storage.estimate() restricted'}
              </div>
            </div>
          </div>

          <div
            className="v-card"
            style={{
              padding: 16,
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ fontSize: 13, color: 'var(--v-text-secondary)', maxWidth: 520 }}>
              Cleaning temporary chunks discards abandoned partial transfers only. Verified offline tracks and your personal Supabase vault uploads remain untouched unless explicitly deleted.
            </div>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              onClick={() => void clearTempDownloadCache()}
            >
              <Trash2 size={14} /> Clean Temporary Chunks
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

export function DownloadsPage() {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
      }}
    >
      <div>
        <h1 style={{ fontSize: 28, fontWeight: 600 }}>Downloads &amp; Storage Dashboard</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Track permitted offline downloads, verify saved files, and manage device storage.
        </p>
      </div>
      <AddMusicNav active="downloads" />
      <DownloadsSection />
    </div>
  );
}
