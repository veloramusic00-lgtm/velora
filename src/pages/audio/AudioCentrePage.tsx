import { useSearchParams } from 'react-router-dom';
import { DacInfoPanel } from '../../components/audio/DacInfoPanel';
import { EqualizerPanel } from '../../components/audio/EqualizerPanel';
import { ListeningTestPanel } from '../../components/audio/ListeningTestPanel';
import { OutputDevicesPanel } from '../../components/audio/OutputDevicesPanel';
import { useAppState } from '../../context/AppStateContext';

type AudioTab = 'eq' | 'presets' | 'devices' | 'dac' | 'test' | 'settings';

export function AudioCentrePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateSettings } = useAppState();
  const tab = (searchParams.get('tab') as AudioTab) || 'eq';

  const selectTab = (next: AudioTab) => {
    setSearchParams({ tab: next });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>Audiophile Control Centre</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          10-band graphic equalizer, demonstration output profiles, DAC transparency, and sound preference tuning.
        </p>
      </header>

      <div className="v-hscroll" role="tablist" aria-label="Audio Control Centre tabs" style={{ gap: 8 }}>
        {(
          [
            ['eq', 'Equalizer'],
            ['presets', 'EQ Presets'],
            ['devices', 'Output Devices'],
            ['dac', 'DAC Information'],
            ['test', 'Preference Test'],
            ['settings', 'Audio Settings'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`v-pill ${tab === id ? 'v-pill--active' : ''}`}
            onClick={() => selectTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'eq' && <EqualizerPanel showPresetsSection={true} />}
      {tab === 'presets' && <EqualizerPanel showPresetsSection={true} />}
      {tab === 'devices' && <OutputDevicesPanel />}
      {tab === 'dac' && <DacInfoPanel />}
      {tab === 'test' && <ListeningTestPanel />}
      {tab === 'settings' && (
        <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Audio Engine Settings</h2>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span>
              <strong style={{ display: 'block', fontSize: 14 }}>Gapless Track Preloading</strong>
              <span style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                Preload the upcoming queued track on the standby deck to minimize transition gaps.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.playback.gaplessPlayback}
              onChange={(e) => updateSettings('playback', { gaplessPlayback: e.target.checked })}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span>
              <strong style={{ display: 'block', fontSize: 14 }}>Crossfade Duration ({settings.playback.crossfadeSec}s)</strong>
              <span style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                Blend deck gains between consecutive tracks (0s disables crossfade).
              </span>
            </span>
            <input
              type="range"
              aria-label="Crossfade duration in seconds"
              min={0}
              max={12}
              step={1}
              value={settings.playback.crossfadeSec}
              onChange={(e) => updateSettings('playback', { crossfadeSec: Number(e.target.value) })}
              style={{ width: 130, accentColor: 'var(--v-accent)' }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <span>
              <strong style={{ display: 'block', fontSize: 14 }}>Show Codec Badge in Desktop Player</strong>
              <span style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                Display FLAC, AAC, Opus, MP3, or WAV tags next to transport tools.
              </span>
            </span>
            <input
              type="checkbox"
              checked={settings.audioQuality.showCodecInPlayerBar}
              onChange={(e) => updateSettings('audioQuality', { showCodecInPlayerBar: e.target.checked })}
            />
          </label>
        </section>
      )}
    </div>
  );
}
