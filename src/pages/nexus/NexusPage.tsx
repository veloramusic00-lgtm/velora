import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { conversionManager } from '../../music/conversion/ConversionManager';
import type { ConversionJob, ConversionOutputFormat } from '../../music/conversion/Conversion.types';
import { openMusicDiscoveryService } from '../../music/discovery/OpenMusicDiscoveryService';
import { providerAccountManager } from '../../music/accounts/ProviderAccountManager';
import { nexusProviderRegistry } from '../../music/sources/nexusProviderRegistry';
import { teraBoxStorageProvider } from '../../music/storage/TeraBoxStorageProvider';
import { formatFileSize } from '../../utils/format';
import { useAppState } from '../../context/AppStateContext';

export function NexusPage() {
  const { notify } = useAppState();
  const {
    discoveredTracks,
    downloadSnapshot,
    offlineAssets,
    offlineStorageUsage,
    supabaseStorageStats,
  } = usePlayer();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [outputFormat, setOutputFormat] =
    useState<ConversionOutputFormat>('flac');
  const [conversionJobs, setConversionJobs] = useState<ConversionJob[]>(
    conversionManager.getJobs()
  );
  const [activeConversionId, setActiveConversionId] = useState<string | null>(null);
  const checkpoint = openMusicDiscoveryService.getCheckpoint();
  const accounts = providerAccountManager.list();

  useEffect(
    () => conversionManager.subscribe(setConversionJobs),
    []
  );

  const counts = useMemo(() => {
    const active = downloadSnapshot.tasks.filter((task) =>
      ['queued', 'resolving', 'downloading', 'retrying', 'verifying'].includes(task.state)
    ).length;
    const failed = downloadSnapshot.tasks.filter((task) => task.state === 'failed').length;
    return { active, failed };
  }, [downloadSnapshot.tasks]);

  const enqueueConversions = () => {
    for (const file of files) {
      conversionManager.enqueue(file, outputFormat);
    }
  };

  const startConversions = async () => {
    const queued = conversionManager
      .getJobs()
      .filter((job) => job.state === 'queued');
    for (const job of queued) {
      if (activeConversionId) break;
      const file = files.find((item) => item.name === job.fileName);
      if (!file) continue;
      setActiveConversionId(job.id);
      const result = await conversionManager.convert(job.id, file);
      if (result) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(result.blob);
        link.download = result.fileName;
        link.click();
        URL.revokeObjectURL(link.href);
      }
      setActiveConversionId(null);
    }
  };

  const registeredProviders = nexusProviderRegistry.list();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header>
        <h1 style={{ fontSize: 28, fontWeight: 700 }}>Nexus Dashboard</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          Discovery, acquisition, storage and conversion status.
        </p>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
        {[
          ['Discovered tracks', String(discoveredTracks.length)],
          ['Acquisition queue', String(counts.active)],
          ['Failed jobs', String(counts.failed)],
          ['Offline assets', String(offlineAssets.length)],
          ['Cloud storage', formatFileSize(supabaseStorageStats.totalBytes)],
          ['Offline storage', formatFileSize(offlineStorageUsage.storedBytes)],
          ['Conversion queue', String(conversionJobs.filter((job) => job.state === 'queued').length)],
        ].map(([label, value]) => (
          <section key={label} className="v-card" style={{ padding: 16 }}>
            <div style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>{label}</div>
            <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>{value}</div>
          </section>
        ))}
      </div>

      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Discovery status</h2>
        {checkpoint ? (
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            Last run: {new Date(checkpoint.lastRunIso).toLocaleString()} · {checkpoint.trackCount} tracks · {checkpoint.genre}
          </p>
        ) : (
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            No discovery checkpoint recorded yet.
          </p>
        )}
      </section>

      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Cloud storage</h2>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <strong>Supabase Personal Vault</strong>
            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
              {supabaseStorageStats.assetCount} indexed assets · {formatFileSize(supabaseStorageStats.totalBytes)}
            </div>
          </div>
          <div>
            <strong>TeraBox</strong>
            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 4 }}>
              {teraBoxStorageProvider.getConfigurationNotice()}
            </div>
            <button
              type="button"
              className="v-btn v-btn--secondary"
              style={{ marginTop: 8 }}
              onClick={async () => {
                const outcome = await teraBoxStorageProvider.connect();
                notify(outcome.notice, outcome.connected ? 'success' : 'warning');
              }}
            >
              Check connection
            </button>
          </div>
        </div>
      </section>

      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Converter Studio</h2>
        <input
          ref={inputRef}
          type="file"
          accept=".flac,.wav,.mp3,.aac,.m4a,.ogg,.opus"
          multiple
          onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
        />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <label style={{ fontSize: 13 }}>
            Output format
            <select
              className="v-input"
              value={outputFormat}
              onChange={(event) => setOutputFormat(event.target.value as ConversionOutputFormat)}
              style={{ marginLeft: 8 }}
            >
              <option value="flac">FLAC</option>
              <option value="wav">WAV</option>
              <option value="mp3">MP3 320 kbps</option>
              <option value="aac">AAC 256 kbps</option>
              <option value="m4a">M4A / AAC</option>
              <option value="opus">OPUS</option>
            </select>
          </label>
          <button type="button" className="v-btn v-btn--secondary" onClick={enqueueConversions} disabled={files.length === 0}>
            Add to Queue
          </button>
          <button type="button" className="v-btn v-btn--primary" onClick={() => void startConversions()} disabled={Boolean(activeConversionId)}>
            Convert
          </button>
        </div>

        {conversionJobs.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>No conversion history.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {conversionJobs.map((job) => (
              <div key={job.id} className="v-card" style={{ padding: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: 13 }}>{job.fileName}</strong>
                  <span className="v-badge">
                    {job.outputFormat.toUpperCase()} · {job.state} · {job.progressPct}%
                  </span>
                </div>
                {job.convertedLossy && (
                  <div style={{ fontSize: 12, color: 'var(--v-warning)', marginTop: 6 }}>
                    Converted Lossy: original lossy information cannot be restored.
                  </div>
                )}
                {job.error && (
                  <div role="alert" style={{ fontSize: 12, color: 'var(--v-danger)', marginTop: 6 }}>
                    {job.error}
                  </div>
                )}
                {job.state === 'running' && (
                  <button
                    type="button"
                    className="v-btn v-btn--secondary"
                    style={{ marginTop: 8 }}
                    onClick={() => conversionManager.cancel(job.id)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Authorization status</h2>
        <div style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
          {accounts.length === 0
            ? 'No connected provider accounts. Credential-gated providers remain unavailable until server-side OAuth is configured.'
            : `${accounts.length} authorization record(s) stored locally; credentials are never stored in this browser record.`}
        </div>
        {registeredProviders.map((registration) => (
          <div key={registration.provider.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
            <span style={{ fontSize: 13 }}>{registration.provider.displayName}</span>
            <span className="v-badge">
              {registration.provider.isConfigured() ? 'Configured' : 'Authorization required'}
            </span>
          </div>
        ))}
      </section>
    </div>
  );
}
