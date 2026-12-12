import { RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DacInfoPanel } from '../../components/audio/DacInfoPanel';
import { EqualizerPanel } from '../../components/audio/EqualizerPanel';
import { OutputDevicesPanel } from '../../components/audio/OutputDevicesPanel';
import { useAppState } from '../../context/AppStateContext';
import { useAuthContext } from '../../context/AuthContext';
import { usePlayer } from '../../context/PlayerContext';
import { useTheme } from '../../context/ThemeContext';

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
  const [activeCat, setActiveCat] = useState<SettingsCategory>('Appearance');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.025em' }}>Settings</h1>
          <p style={{ fontSize: 13, color: 'var(--v-text-secondary)' }}>
            All 12 VELORA preference categories •{' '}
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
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>Display Language</span>
              <select
                className="v-input"
                style={{ width: 160 }}
                value={settings.general.language}
                onChange={(e) => {
                  updateSettings('general', { language: e.target.value as 'English' | 'Hindi' });
                  notify('Settings saved', 'success');
                }}
              >
                <option value="English">English</option>
                <option value="Hindi">Hindi</option>
              </select>
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <span>Offline Demonstration Mode</span>
              <input
                type="checkbox"
                checked={settings.general.demoOfflineMode}
                onChange={(e) => {
                  updateSettings('general', { demoOfflineMode: e.target.checked });
                  notify(e.target.checked ? 'Offline demo mode enabled' : 'Online demo mode restored', 'info');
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
              Switch instantly between <strong>Spotify Android Dark</strong> (default), <strong>Velora Crimson</strong>,
              and <strong>Ember Glass</strong>.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              {[
                {
                  id: 'spotify-android' as const,
                  name: 'Spotify Android Dark (Default)',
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
              <span>Gapless playback preference (Demo)</span>
              <input
                type="checkbox"
                checked={settings.playback.gaplessPlayback}
                onChange={(e) => updateSettings('playback', { gaplessPlayback: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Volume normalisation preference (Demo)</span>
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
              <span>Default Quality Target (Demo)</span>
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
                <option value="High Resolution (Demo)">High Resolution (Demo)</option>
                <option value="Lossless (Demo)">Lossless (Demo)</option>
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
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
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
              Loaded browser session local files: <strong>{localTracks.length}</strong>. Demonstration cache cap:{' '}
              <strong className="tabular-nums">{settings.storage.maxDemoCacheMb} MB</strong>.
            </p>
            <input
              type="range"
              min={128}
              max={2048}
              step={128}
              aria-label="Maximum demo cache size in MB"
              value={settings.storage.maxDemoCacheMb}
              onChange={(e) => updateSettings('storage', { maxDemoCacheMb: Number(e.target.value) })}
              style={{ width: 220, accentColor: 'var(--v-accent)' }}
            />
          </div>
        )}

        {activeCat === 'Downloads' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Wi-Fi only download preference</span>
              <input
                type="checkbox"
                checked={settings.downloads.wifiOnlyPreference}
                onChange={(e) => updateSettings('downloads', { wifiOnlyPreference: e.target.checked })}
              />
            </label>
          </div>
        )}

        {activeCat === 'Notifications' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Action toast notifications</span>
              <input
                type="checkbox"
                checked={settings.notifications.showActionToasts}
                onChange={(e) => updateSettings('notifications', { showActionToasts: e.target.checked })}
              />
            </label>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>New release alerts</span>
              <input
                type="checkbox"
                checked={settings.notifications.newReleaseAlerts}
                onChange={(e) => updateSettings('notifications', { newReleaseAlerts: e.target.checked })}
              />
            </label>
          </div>
        )}

        {activeCat === 'Privacy' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Save listening history locally</span>
              <input
                type="checkbox"
                checked={settings.privacy.saveListeningHistory}
                onChange={(e) => updateSettings('privacy', { saveListeningHistory: e.target.checked })}
              />
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="v-btn v-btn--secondary" onClick={clearListeningHistory}>
                Clear Listening History
              </button>
              <button type="button" className="v-btn v-btn--secondary" onClick={clearRecentSearches}>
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
              Frontend implementation combining the crimson-burgundy visual reference system, Spotify-grade navigation
              and discovery usability, and audiophile transparency (10-band Web Audio EQ, browser local file playback,
              honest metadata & DAC capability notices).
            </p>
            <p>Phase: Frontend prototype (no external streaming backend connected).</p>
          </div>
        )}
      </section>
    </div>
  );
}
