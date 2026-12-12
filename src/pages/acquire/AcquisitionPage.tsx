import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  HardDrive,
  Info,
  Play,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArtworkImage } from '../../components/ui/ArtworkImage';
import { QualityBadge } from '../../components/ui/QualityBadge';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';
import type { QualityVersionOption } from '../../music/quality/Quality.types';
import { describeVersionComparison } from '../../music/quality/QualityComparison';
import {
  defaultAcquisitionManager,
  type AcquisitionSearchResponse,
} from '../../music/sources/services/AcquisitionManager';
import type { AudioProviderId, AudioSourceCandidate } from '../../music/sources/types/source.types';
import { formatDuration, formatFileSize } from '../../utils/format';

const PROVIDER_FILTERS: Array<{ id: 'all' | AudioProviderId; label: string }> = [
  { id: 'all', label: 'All Active Providers' },
  { id: 'audius', label: 'Audius' },
  { id: 'internet-archive', label: 'Internet Archive' },
  { id: 'jamendo', label: 'Jamendo' },
  { id: 'bandcamp', label: 'Bandcamp' },
  { id: 'qobuz', label: 'Qobuz' },
  { id: 'soundcloud', label: 'SoundCloud' },
];

export function AcquisitionPage() {
  const [searchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';
  const { settings, notify } = useAppState();
  const {
    playTrack,
    registerExternalTrack,
    enqueueProviderDownload,
    offlineAssets,
    downloadSnapshot,
  } = usePlayer();

  const [query, setQuery] = useState(initialQuery);
  const [selectedProvider, setSelectedProvider] = useState<'all' | AudioProviderId>('all');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<AcquisitionSearchResponse | null>(null);
  const [inspectCandidate, setInspectCandidate] = useState<AudioSourceCandidate | null>(null);
  const [chosenVersionId, setChosenVersionId] = useState<string | null>(null);

  const statuses = useMemo(() => defaultAcquisitionManager.listProviderStatuses(), []);

  const selectedProviderStatus = useMemo(
    () => (selectedProvider === 'all' ? null : statuses.find((s) => s.id === selectedProvider) ?? null),
    [selectedProvider, statuses]
  );

  const handleSearch = async (overrideQuery?: string, providerOverride?: 'all' | AudioProviderId) => {
    const clean = (overrideQuery ?? query).trim();
    if (!clean) return;
    if (settings.general.demoOfflineMode) {
      notify('Offline mode is enabled — reconnect in Settings before querying online providers.', 'warning');
      return;
    }
    const prov = providerOverride ?? selectedProvider;
    setSearching(true);
    try {
      const response = await defaultAcquisitionManager.searchProviders({
        query: clean,
        providerIds: prov === 'all' ? undefined : [prov],
        limitPerProvider: 8,
      });
      setResults(response);
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (initialQuery.trim()) {
      void handleSearch(initialQuery, 'all');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  const inspectVersions: QualityVersionOption[] = useMemo(() => {
    if (!inspectCandidate) return [];
    if (inspectCandidate.availableVersions && inspectCandidate.availableVersions.length > 0) {
      return inspectCandidate.availableVersions;
    }
    return [
      {
        id: `${inspectCandidate.id}-default`,
        formatLabel: inspectCandidate.quality?.codec ?? inspectCandidate.quality?.format ?? 'Audio Stream',
        codec: inspectCandidate.quality?.codec ?? 'Audio',
        sampleRateHz: inspectCandidate.quality?.sampleRateHz ?? null,
        bitDepth: inspectCandidate.quality?.bitDepth ?? null,
        bitrateKbps: inspectCandidate.quality?.bitrateKbps ?? null,
        fileSizeBytes: inspectCandidate.quality?.fileSizeBytes ?? null,
        isLossless: Boolean(inspectCandidate.quality?.isLossless),
        tier: inspectCandidate.quality?.isLossless ? 'lossless' : 'lossy',
        downloadUrl: inspectCandidate.downloadUrl ?? inspectCandidate.streamUrl,
        downloadEligible: inspectCandidate.license.downloadEligible,
      },
    ];
  }, [inspectCandidate]);

  const activeVersion = useMemo(() => {
    if (inspectVersions.length === 0) return null;
    return inspectVersions.find((v) => v.id === chosenVersionId) ?? inspectVersions[0];
  }, [chosenVersionId, inspectVersions]);

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 20,
        paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 600 }}>Music Acquisition &amp; Open Discovery</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
            Discover open-licensed, public domain, and authorized creator releases with verified format comparison and SHA-256 downloads.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/downloads" className="v-btn v-btn--secondary">
            <HardDrive size={15} /> Downloads ({downloadSnapshot.tasks.length})
          </Link>
          <Link to="/local-music" className="v-btn v-btn--secondary">
            Import Local Files
          </Link>
        </div>
      </div>

      <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSearch();
          }}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}
        >
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={17}
              color="var(--v-text-muted)"
              style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="search"
              className="v-input"
              style={{ paddingLeft: 42 }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search Audius stems, Internet Archive FLAC/WAV, Creative Commons..."
              aria-label="Search external audio providers"
            />
          </div>
          <button type="submit" className="v-btn v-btn--primary" disabled={searching || !query.trim()}>
            <Sparkles size={15} />
            {searching ? 'Querying Providers...' : 'Discover Audio'}
          </button>
        </form>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {PROVIDER_FILTERS.map((pf) => {
            const st = pf.id === 'all' ? null : statuses.find((s) => s.id === pf.id);
            const active = selectedProvider === pf.id;
            return (
              <button
                key={pf.id}
                type="button"
                className={`v-pill${active ? ' v-pill--active' : ''}`}
                onClick={() => {
                  setSelectedProvider(pf.id);
                  if (st && !st.configured) {
                    notify(`${st.displayName} requires API credentials before searching.`, 'info');
                  } else if (query.trim()) {
                    void handleSearch(query, pf.id);
                  }
                }}
              >
                <span>{pf.label}</span>
                {st && !st.configured && (
                  <span style={{ fontSize: 10, opacity: 0.72, marginLeft: 6 }}>(Setup Required)</span>
                )}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--v-text-muted)' }}>Quick tries:</span>
          {['piano solo', 'classical violin', 'ambient electronic', 'acoustic guitar'].map((preset) => (
            <button
              key={preset}
              type="button"
              className="v-pill"
              style={{ fontSize: 12, minHeight: 30, padding: '0 12px' }}
              onClick={() => {
                setQuery(preset);
                void handleSearch(preset);
              }}
            >
              {preset}
            </button>
          ))}
        </div>

        {selectedProviderStatus && selectedProviderStatus.notice && (
          <div
            className="v-glass"
            style={{
              padding: 12,
              borderRadius: 12,
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              fontSize: 12,
              color: selectedProviderStatus.configured ? 'var(--v-text-secondary)' : 'var(--v-warning)',
            }}
          >
            {selectedProviderStatus.configured ? <Info size={16} /> : <ShieldAlert size={16} />}
            <div style={{ flex: 1 }}>
              <strong>{selectedProviderStatus.displayName}:</strong> {selectedProviderStatus.notice}
            </div>
            {!selectedProviderStatus.configured && (
              <button
                type="button"
                className="v-btn v-btn--secondary"
                style={{ minHeight: 28, padding: '0 10px', fontSize: 11 }}
                onClick={() => setSelectedProvider('all')}
              >
                Use Active Providers
              </button>
            )}
          </div>
        )}
      </section>

      {results && results.providerErrors.length > 0 && (
        <div className="v-card" style={{ padding: 14, borderColor: 'rgba(255,152,0,0.35)' }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6, color: 'var(--v-warning)' }}>
            Provider Notices
          </div>
          {results.providerErrors.map((err) => (
            <div key={err.providerId} style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
              <strong>{err.providerId}:</strong> {err.message}
            </div>
          ))}
        </div>
      )}

      {results && results.items.length === 0 && !searching && (
        <div className="v-card" style={{ padding: 32, textAlign: 'center' }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>No authorized audio sources matched "{query}"</div>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 6 }}>
            Try another query or verify provider credentials if selecting a gated partner catalog.
          </p>
        </div>
      )}

      {results && results.items.length > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 className="v-section-head__title">Available Sources ({results.items.length})</h2>
          {results.items.map((candidate) => {
            const isOffline = offlineAssets.some((a) => a.trackId === candidate.trackId);
            const activeTask = downloadSnapshot.tasks.find(
              (t) => t.trackId === candidate.trackId && t.state !== 'cancelled'
            );
            const versions = candidate.availableVersions ?? [];

            return (
              <article
                key={candidate.id}
                className="v-card"
                style={{
                  padding: 14,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 230 }}>
                  <div style={{ width: 56, height: 56, borderRadius: 10, overflow: 'hidden', flexShrink: 0 }}>
                    <ArtworkImage
                      src={candidate.artworkUrl ?? ''}
                      alt={candidate.title}
                      style={{ width: '100%', height: '100%' }}
                    />
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 15 }}>{candidate.title}</strong>
                      <QualityBadge
                        badge={candidate.quality?.isLossless ? 'Lossless' : 'MP3'}
                      />
                      <span className="v-badge">{candidate.providerLabel}</span>
                      {candidate.license.downloadEligible ? (
                        <span className="v-badge" style={{ color: 'var(--v-accent-soft)' }}>
                          Download Permitted
                        </span>
                      ) : (
                        <span className="v-badge">Stream Only</span>
                      )}
                      {isOffline && (
                        <span className="v-badge" style={{ color: 'var(--v-accent-soft)' }}>
                          <CheckCircle2 size={11} style={{ marginRight: 4 }} /> Offline Ready
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 3 }}>
                      {candidate.artistName}
                      {candidate.durationSec ? ` • ${formatDuration(candidate.durationSec)}` : ''}
                      {candidate.quality?.fileSizeBytes
                        ? ` • ${formatFileSize(candidate.quality.fileSizeBytes)}`
                        : ''}
                      {versions.length > 1 ? ` • ${versions.length} versions` : ''}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)', marginTop: 2 }}>
                      Licence: {candidate.license.licenseName}
                      {candidate.license.licenseUrl && (
                        <>
                          {' '}
                          <a
                            href={candidate.license.licenseUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ color: 'var(--v-accent-soft)', display: 'inline-flex', alignItems: 'center', gap: 3 }}
                          >
                            Terms <ExternalLink size={10} />
                          </a>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                  {candidate.streamUrl && (
                    <button
                      type="button"
                      className="v-btn v-btn--secondary"
                      onClick={() => {
                        const t = registerExternalTrack(candidate);
                        playTrack(t.id);
                      }}
                    >
                      <Play size={14} fill="currentColor" /> Stream
                    </button>
                  )}

                  <button
                    type="button"
                    className="v-btn v-btn--secondary"
                    onClick={() => {
                      setInspectCandidate(candidate);
                      setChosenVersionId(versions[0]?.id ?? null);
                    }}
                  >
                    <Info size={14} /> Quality &amp; Formats
                  </button>

                  {candidate.license.downloadEligible && (
                    <button
                      type="button"
                      className="v-btn v-btn--primary"
                      disabled={Boolean(activeTask && (activeTask.state === 'downloading' || activeTask.state === 'verifying'))}
                      onClick={() => void enqueueProviderDownload(candidate, versions[0])}
                    >
                      <CloudDownload size={14} />
                      {activeTask?.state === 'downloading'
                        ? `${activeTask.progressPct}%`
                        : activeTask?.state === 'completed'
                          ? 'Re-download'
                          : 'Download'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {inspectCandidate && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Select quality for ${inspectCandidate.title}`}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 130,
            backgroundColor: 'rgba(10, 6, 8, 0.72)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setInspectCandidate(null)}
        >
          <div
            className="v-card"
            style={{ width: '100%', maxWidth: 520, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 600 }}>{inspectCandidate.title}</h2>
                <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                  {inspectCandidate.artistName} • {inspectCandidate.providerLabel}
                </div>
              </div>
              <button
                type="button"
                className="v-icon-btn"
                aria-label="Close quality selector"
                onClick={() => setInspectCandidate(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-muted)' }}>
                Available Provider Formats (Verified Offerings Only)
              </div>
              {inspectVersions.map((ver) => {
                const isSelected = activeVersion?.id === ver.id;
                const cmp = inspectVersions[0] ? describeVersionComparison(ver, inspectVersions[0]) : null;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    className={`v-card v-playlist-row`}
                    style={{
                      padding: 12,
                      textAlign: 'left',
                      border: isSelected ? '1px solid var(--v-accent)' : '1px solid var(--v-border)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 10,
                    }}
                    onClick={() => setChosenVersionId(ver.id)}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{ver.formatLabel}</div>
                      <div style={{ fontSize: 11, color: 'var(--v-text-secondary)', marginTop: 2 }}>
                        {ver.codec}
                        {ver.sampleRateHz ? ` • ${(ver.sampleRateHz / 1000).toFixed(1)} kHz` : ''}
                        {ver.bitDepth ? ` • ${ver.bitDepth}-bit` : ''}
                        {ver.bitrateKbps ? ` • ${ver.bitrateKbps} kbps` : ''}
                        {ver.fileSizeBytes ? ` • ${formatFileSize(ver.fileSizeBytes)}` : ''}
                      </div>
                      {cmp && (
                        <div style={{ fontSize: 11, color: 'var(--v-text-muted)', marginTop: 2 }}>
                          {cmp}
                        </div>
                      )}
                    </div>
                    <span className="v-badge">
                      {ver.downloadEligible ? 'Downloadable' : 'Stream Only'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
              <strong>Licensing &amp; Attribution:</strong> {inspectCandidate.license.licenseName}
              {inspectCandidate.license.attribution ? ` (${inspectCandidate.license.attribution})` : ''}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                onClick={() => setInspectCandidate(null)}
              >
                Close
              </button>
              {activeVersion?.downloadEligible && (
                <button
                  type="button"
                  className="v-btn v-btn--primary"
                  onClick={() => {
                    void enqueueProviderDownload(inspectCandidate, activeVersion);
                    setInspectCandidate(null);
                  }}
                >
                  <CloudDownload size={15} /> Acquire Selected Version
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
