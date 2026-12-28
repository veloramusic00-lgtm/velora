import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DacInfoPanel } from '../../components/audio/DacInfoPanel';
import { EqualizerPanel } from '../../components/audio/EqualizerPanel';
import { OutputDevicesPanel } from '../../components/audio/OutputDevicesPanel';
import { DialogModal } from '../../components/ui/DialogModal';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';
import {
  getProviderHealthSnapshot,
  formatProviderStatusLabel,
  testSingleProviderConnection,
  type ProviderConfigurationStatus,
} from '../../music/config/providerConfiguration';
import { addonManager } from '../../music/addons/addonManager';
import { getSearchTelemetrySummary } from '../../music/search/SearchTelemetry';

const CATEGORIES = [
  'General',
  'Appearance',
  'Playback',
  'Audio Quality',
  'Equalizer',
  'Output Devices',
  'Library',
  'Storage',
  'Downloads',
  'Provider Connections',
  'Notifications',
  'Privacy',
  'About VELORA',
] as const;

type SettingsCategory = (typeof CATEGORIES)[number];

export function SettingsPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthContext();
  const { theme, setTheme } = useTheme();
  const { settings, updateSettings, resetSettings, resetOnboarding, clearRecentSearches, notify } = useAppState();
  const { clearListeningHistory, localTracks } = usePlayer();
  const [activeCat, setActiveCat] = useState<SettingsCategory>('General');
  const [confirmClearType, setConfirmClearType] = useState<'history' | 'search' | null>(null);
  const [providerStatuses, setProviderStatuses] = useState<ProviderConfigurationStatus[]>([]);
  const [providerStatusLoading, setProviderStatusLoading] = useState(false);
  const [providerInfraError, setProviderInfraError] = useState<string | null>(null);
  const [testingProviderIds, setTestingProviderIds] = useState<Set<string>>(() => new Set());
  const [addons, setAddons] = useState(() => addonManager.listAddons());
  const telemetrySummary = activeCat === 'Provider Connections' ? getSearchTelemetrySummary() : null;

  useEffect(() => {
    if (activeCat !== 'Provider Connections') return;
    const controller = new AbortController();
    setProviderStatusLoading(true);
    void getProviderHealthSnapshot({ signal: controller.signal })
      .then((snapshot) => {
        if (!controller.signal.aborted) {
          setProviderStatuses(snapshot.providers);
          setProviderInfraError(snapshot.infrastructureError);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setProviderStatusLoading(false);
      });
    return () => controller.abort();
  }, [activeCat]);

  const refreshProviderStatuses = async () => {
    const controller = new AbortController();
    setProviderStatusLoading(true);
    try {
      const snapshot = await getProviderHealthSnapshot({ signal: controller.signal, forceRefresh: true });
      setProviderStatuses(snapshot.providers);
      setProviderInfraError(snapshot.infrastructureError);
    } finally {
      setProviderStatusLoading(false);
    }
  };

  const testProvider = async (providerId: string) => {
    setTestingProviderIds((prev) => new Set(prev).add(providerId));
    try {
      const result = await testSingleProviderConnection(providerId);
      if (result.infrastructureError) setProviderInfraError(result.infrastructureError);
      if (result.status) {
        setProviderStatuses((prev) =>
          prev.map((item) => (item.id === providerId ? result.status! : item))
        );
      }
    } finally {
      setTestingProviderIds((prev) => {
        const next = new Set(prev);
        next.delete(providerId);
        return next;
      });
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>Settings</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            All 13 VELORA preference categories •{' '}
            {isAuthenticated ? 'Cloud synchronized to your Supabase account.' : 'Stored locally in guest mode.'}
          </p>
        </div>
        <button type="button" className="v-btn v-btn--secondary" onClick={resetSettings}>
          <RotateCcw size={15} /> Reset All Settings
        </button>
      </header>

      <div className="v-hscroll" role="tablist" aria-label="Settings categories" style={{ gap: 8 }}>
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={activeCat === cat}
            className={`v-pill ${activeCat === cat ? 'v-pill--active' : ''}`}
            onClick={() => setActiveCat(cat)}
          >
            {cat}
          </button>
        ))}
      </div>

      <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2 style={{ fontSize: 19, fontWeight: 600 }}>{activeCat}</h2>

        {activeCat === 'General' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Display Language</span>
              <span className="v-badge">English</span>
            </div>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Default Start Screen</span>
              <select
                className="v-input"
                style={{ width: 160 }}
                value={settings.general.startScreen}
                onChange={(e) => {
                  updateSettings('general', { startScreen: e.target.value as 'Home' | 'Explore' | 'Library' });
                  notify('Start screen preference saved', 'success');
                }}
              >
                <option value="Home">Home</option>
                <option value="Explore">Explore</option>
                <option value="Library">Library</option>
              </select>
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Offline Mode (Pause Online Streams &amp; Searches)</span>
              <input
                type="checkbox"
                checked={settings.general.demoOfflineMode}
                onChange={(e) => {
                  updateSettings('general', { demoOfflineMode: e.target.checked });
                  notify(e.target.checked ? 'Offline mode enabled' : 'Online music reconnected', 'info');
                }}
              />
            </label>
            <div>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                onClick={() => {
                  resetOnboarding();
                  navigate('/onboarding');
                }}
              >
                Replay Onboarding Flow
              </button>
            </div>
          </div>
        )}

        {activeCat === 'Appearance' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
              Switch instantly between <strong>Velora Night</strong> (default), <strong>Velora Crimson</strong>,
              and <strong>Ember Glass</strong>.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {[
                {
                  id: 'spotify-android' as const,
                  name: 'Velora Night (Default)',
                  desc: 'Near-black charcoal surfaces with VELORA emerald-green accents.',
                  swatch: '#1db954',
                },
                {
                  id: 'velora-crimson' as const,
                  name: 'Velora Crimson',
                  desc: 'Deep burgundy canvas and crimson-coral highlights.',
                  swatch: '#ef3646',
                },
                {
                  id: 'ember-glass' as const,
                  name: 'Ember Glass',
                  desc: 'Warm espresso surfaces with intimate amber illumination.',
                  swatch: '#f4b36a',
                },
              ].map((t) => {
                const selected = theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={selected}
                    className="v-card v-card--interactive"
                    onClick={() => {
                      setTheme(t.id);
                      updateSettings('appearance', { theme: t.id });
                      notify(`Theme changed to ${t.name}`, 'success');
                    }}
                    style={{
                      padding: 16,
                      textAlign: 'left',
                      borderColor: selected ? 'var(--v-accent)' : undefined,
                      backgroundColor: selected ? 'var(--v-accent-surface)' : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span
                        aria-hidden="true"
                        style={{ width: 18, height: 18, borderRadius: '50%', background: t.swatch }}
                      />
                      <strong style={{ fontSize: 14 }}>{t.name}</strong>
                    </div>
                    <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 6 }}>{t.desc}</p>
                  </button>
                );
              })}
            </div>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>Force Reduced Motion</span>
              <input
                type="checkbox"
                checked={settings.appearance.reducedMotionOverride}
                onChange={(e) => {
                  updateSettings('appearance', { reducedMotionOverride: e.target.checked });
                  notify('Settings saved', 'success');
                }}
              />
            </label>
          </div>
        )}

        {activeCat === 'Playback' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Autoplay next track</span>
              <input
                type="checkbox"
                checked={settings.playback.autoplay}
                onChange={(e) => updateSettings('playback', { autoplay: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Gapless playback preloading</span>
              <input
                type="checkbox"
                checked={settings.playback.gaplessPlayback}
                onChange={(e) => updateSettings('playback', { gaplessPlayback: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Volume normalisation (ReplayGain Track Mode)</span>
              <input
                type="checkbox"
                checked={settings.playback.volumeNormalisation}
                onChange={(e) => updateSettings('playback', { volumeNormalisation: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>Crossfade duration: <strong className="tabular-nums">{settings.playback.crossfadeSec}s</strong></span>
              <input
                type="range"
                min={0}
                max={12}
                value={settings.playback.crossfadeSec}
                onChange={(e) => updateSettings('playback', { crossfadeSec: Number(e.target.value) })}
                style={{ width: 160, accentColor: 'var(--v-accent)' }}
              />
            </label>
          </div>
        )}

        {activeCat === 'Audio Quality' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Show Codec Badges in Player Bar</span>
              <input
                type="checkbox"
                checked={settings.audioQuality.showCodecInPlayerBar}
                onChange={(e) => updateSettings('audioQuality', { showCodecInPlayerBar: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Preferred Quality Tier</span>
              <select
                className="v-input"
                style={{ width: 220 }}
                value={settings.playback.defaultQualityPreference}
                onChange={(e) =>
                  updateSettings('playback', {
                    defaultQualityPreference: e.target.value as typeof settings.playback.defaultQualityPreference,
                  })
                }
              >
                <option value="High Quality">High Quality</option>
                <option value="Lossless Preferred">Lossless Preferred</option>
                <option value="Balanced (AAC/Opus)">Balanced (AAC/Opus)</option>
              </select>
            </label>
          </div>
        )}

        {activeCat === 'Equalizer' && <EqualizerPanel showPresetsSection={true} />}
        {activeCat === 'Output Devices' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <OutputDevicesPanel />
            <DacInfoPanel />
          </div>
        )}

        {activeCat === 'Library' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Default Library View</span>
              <select
                className="v-input"
                style={{ width: 150 }}
                value={settings.library.defaultViewMode}
                onChange={(e) => updateSettings('library', { defaultViewMode: e.target.value as 'grid' | 'list' })}
              >
                <option value="grid">Grid</option>
                <option value="list">List</option>
              </select>
            </label>
          </div>
        )}

        {activeCat === 'Storage' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
              Loaded session local audio files: <strong>{localTracks.length}</strong>. Offline cache warning threshold:{' '}
              <strong className="tabular-nums">{settings.storage.maxDemoCacheMb} MB</strong>.
            </p>
            <input
              type="range"
              min={128}
              max={2048}
              step={128}
              aria-label="Offline cache limit in MB"
              value={settings.storage.maxDemoCacheMb}
              onChange={(e) => updateSettings('storage', { maxDemoCacheMb: Number(e.target.value) })}
              style={{ width: 'min(260px, 100%)', accentColor: 'var(--v-accent)' }}
            />
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>
                <strong>Automatically sync imported local music</strong>
                <span style={{ display: 'block', marginTop: 4, fontSize: 12, color: 'var(--v-text-secondary)' }}>
                  When enabled, VELORA uploads your imported audio to your owner-only cloud library while signed in. Your originals remain on this device.
                </span>
              </span>
              <input
                type="checkbox"
                aria-label="Automatically sync imported local music"
                checked={settings.storage.automaticallySyncLocalMusic}
                onChange={(event) =>
                  updateSettings('storage', { automaticallySyncLocalMusic: event.target.checked })
                }
              />
            </label>
          </div>
        )}

        {activeCat === 'Downloads' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Wi-Fi only download preference</span>
              <input
                type="checkbox"
                checked={settings.downloads.wifiOnlyPreference}
                onChange={(e) => updateSettings('downloads', { wifiOnlyPreference: e.target.checked })}
              />
            </label>
          </div>
        )}

        {activeCat === 'Provider Connections' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {telemetrySummary && (
              <section aria-label="Search telemetry health" className="v-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>Integration &amp; Search Health</strong>
                  <span style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                    {telemetrySummary.totalSamples} recorded samples
                  </span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Cache hit rate</div>
                    <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
                      {Math.round(telemetrySummary.cacheHitRate * 100)}%
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Hits / Misses</div>
                    <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
                      {telemetrySummary.cacheHits} / {telemetrySummary.cacheMisses}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Failures / Timeouts</div>
                    <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
                      {telemetrySummary.providerFailures} / {telemetrySummary.providerTimeouts}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Provider P50 / P95</div>
                    <div className="tabular-nums" style={{ fontSize: 18, fontWeight: 700 }}>
                      {telemetrySummary.byMetric.provider_response_ms
                        ? `${Math.round(telemetrySummary.byMetric.provider_response_ms.p50Ms)} / ${Math.round(telemetrySummary.byMetric.provider_response_ms.p95Ms)} ms`
                        : '—'}
                    </div>
                  </div>
                </div>
              </section>
            )}

            <section aria-label="Modular provider addons" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <strong style={{ fontSize: 14 }}>Source Addons &amp; Lifecycle</strong>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
                {addons.map((addon) => {
                  const enabled = addon.state === 'enabled';
                  return (
                    <div key={addon.manifest.id} className="v-card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{addon.manifest.name}</strong>
                        <span className="v-badge" style={{ textTransform: 'capitalize' }}>
                          {addon.state}
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                        {addon.manifest.kind} • v{addon.manifest.version} • Priority {addon.manifest.priority}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4 }}>
                        <button
                          type="button"
                          className={`v-btn ${enabled ? 'v-btn--secondary' : 'v-btn--primary'}`}
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5 }}
                          onClick={() => {
                            if (enabled) addonManager.disableAddon(addon.manifest.id);
                            else addonManager.enableAddon(addon.manifest.id);
                            setAddons(addonManager.listAddons());
                          }}
                        >
                          {enabled ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <p style={{ margin: 0, maxWidth: 720, fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
                Provider activation uses Supabase Edge Function secrets. VELORA never displays or exposes credential values.
              </p>
              <button
                type="button"
                className="v-btn v-btn--secondary"
                disabled={providerStatusLoading}
                onClick={() => void refreshProviderStatuses()}
              >
                {providerStatusLoading ? 'Checking…' : 'Refresh All'}
              </button>
            </div>

            {providerInfraError && (
              <div
                role="alert"
                className="v-card"
                style={{
                  padding: 12,
                  borderColor: 'var(--v-error)',
                  fontSize: 12.5,
                  color: 'var(--v-text-primary)',
                  lineHeight: 1.45,
                }}
              >
                <strong style={{ color: 'var(--v-error)' }}>Infrastructure Error: </strong>
                {providerInfraError}
              </div>
            )}

            {providerStatuses.length === 0 ? (
              <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
                {providerStatusLoading ? 'Checking provider configuration…' : 'Provider status has not been loaded.'}
              </p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10 }}>
                {providerStatuses.map((provider) => {
                  const statusLabel = formatProviderStatusLabel(provider);
                  const isTesting = testingProviderIds.has(provider.id);
                  const color =
                    statusLabel === 'Connected' ||
                    statusLabel === 'Operational' ||
                    statusLabel === 'Authenticated' ||
                    statusLabel === 'Metadata Working' ||
                    statusLabel === 'Playback Working'
                      ? 'var(--v-success)'
                      : statusLabel === 'Not Configured' ||
                          statusLabel === 'Configured' ||
                          statusLabel === 'Not Tested' ||
                          statusLabel === 'Checking…' ||
                          statusLabel === 'Public (Unverified)' ||
                          statusLabel === 'Rate Limited' ||
                          statusLabel === 'Degraded'
                        ? 'var(--v-warning)'
                        : 'var(--v-error)';
                  return (
                    <div key={provider.id} className="v-card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 14 }}>{provider.name}</strong>
                        <span className="v-badge" style={{ color, borderColor: color }}>
                          {isTesting ? 'Checking…' : statusLabel}
                        </span>
                      </div>
                      {provider.capabilities && provider.capabilities.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {provider.capabilities.map((cap) => (
                            <span key={cap} className="v-badge" style={{ fontSize: 10 }}>
                              {cap}
                            </span>
                          ))}
                        </div>
                      )}
                      <p style={{ margin: '4px 0', fontSize: 12, color: 'var(--v-text-secondary)', lineHeight: 1.45 }}>
                        {provider.message}
                      </p>
                      {!provider.credentialRequired ? (
                        <p style={{ margin: 0, fontSize: 11, color: 'var(--v-text-muted)' }}>
                          No private credentials required.
                        </p>
                      ) : provider.configuredVariables.length > 0 ? (
                        <p style={{ margin: 0, fontSize: 11, color: 'var(--v-text-secondary)' }}>
                          Variables: {provider.configuredVariables.join(', ')}
                        </p>
                      ) : null}
                      {(provider.checkedAtIso || provider.lastSuccessAtIso) && (
                        <p style={{ margin: 0, fontSize: 10.5, color: 'var(--v-text-muted)' }}>
                          {provider.checkedAtIso ? `Checked: ${new Date(provider.checkedAtIso).toLocaleTimeString()}` : ''}
                          {provider.lastSuccessAtIso ? ` • Last OK: ${new Date(provider.lastSuccessAtIso).toLocaleTimeString()}` : ''}
                        </p>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="v-btn v-btn--secondary"
                          style={{ minHeight: 28, padding: '0 10px', fontSize: 11.5 }}
                          disabled={isTesting}
                          onClick={() => void testProvider(provider.id)}
                        >
                          {isTesting ? 'Testing…' : 'Test Connection'}
                        </button>
                        {provider.registrationUrl &&
                          (provider.state === 'missing' ||
                            provider.state === 'invalid' ||
                            provider.state === 'configured') && (
                          <a
                            href={provider.registrationUrl}
                            target="_blank"
                            rel="noreferrer"
                            style={{ fontSize: 12, color: 'var(--v-accent)' }}
                          >
                            Credential registration
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeCat === 'Notifications' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Action toast notifications</span>
              <input
                type="checkbox"
                checked={settings.notifications.showActionToasts}
                onChange={(e) => updateSettings('notifications', { showActionToasts: e.target.checked })}
              />
            </label>
          </div>
        )}

        {activeCat === 'Privacy' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span>Save listening history {isAuthenticated ? '(synced & local)' : 'locally'}</span>
              <input
                type="checkbox"
                checked={settings.privacy.saveListeningHistory}
                onChange={(e) => updateSettings('privacy', { saveListeningHistory: e.target.checked })}
              />
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="v-btn v-btn--secondary" onClick={() => setConfirmClearType('history')}>
                Clear Listening History
              </button>
              <button type="button" className="v-btn v-btn--secondary" onClick={() => setConfirmClearType('search')}>
                Clear Search History
              </button>
            </div>
          </div>
        )}

        {activeCat === 'About VELORA' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.55 }}>
            <div>
              <strong style={{ color: 'var(--v-text-primary)', fontSize: 15 }}>VELORA — The Art of Listening</strong>
            </div>
            <p>
              High-fidelity music player and personal library ecosystem combining Web Audio 10-band &amp; parametric EQ,
              ReplayGain normalisation, local FLAC/WAV/MP3 playback, open-license discovery,
              metadata verification, and private cloud library storage.
            </p>
            <p>Platform: Production Web &amp; PWA Shell (Cloudflare Workers + Supabase).</p>
          </div>
        )}
      </section>

      <DialogModal
        open={confirmClearType !== null}
        onClose={() => setConfirmClearType(null)}
        title={confirmClearType === 'history' ? 'Clear Listening History' : 'Clear Search History'}
        maxWidth={400}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
            {confirmClearType === 'history'
              ? 'Remove all recently played track records?'
              : 'Remove all saved recent search queries?'}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="v-btn v-btn--secondary" onClick={() => setConfirmClearType(null)}>
              Cancel
            </button>
            <button
              type="button"
              className="v-btn v-btn--primary"
              style={{ backgroundColor: 'var(--v-error)' }}
              onClick={() => {
                if (confirmClearType === 'history') clearListeningHistory();
                else clearRecentSearches();
                setConfirmClearType(null);
              }}
            >
              Confirm Clear
            </button>
          </div>
        </div>
      </DialogModal>
    </div>
  );
}
