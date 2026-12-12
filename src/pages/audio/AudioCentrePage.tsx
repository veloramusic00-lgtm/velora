import { useSearchParams } from 'react-router-dom';
import {
  CROSSFADE_DURATION_OPTIONS,
  PLAYBACK_SPEED_STEPS,
} from '../../audio/playback/PlaybackEnhancements';
import type { ReplayGainMode, SpectrumVisualMode } from '../../audio/types/dsp.types';
import { DacInfoPanel } from '../../components/audio/DacInfoPanel';
import { EqualizerPanel } from '../../components/audio/EqualizerPanel';
import { ListeningTestPanel } from '../../components/audio/ListeningTestPanel';
import { OutputDevicesPanel } from '../../components/audio/OutputDevicesPanel';
import { ParametricEqPanel } from '../../components/audio/ParametricEqPanel';
import { SpectrumVisualizer } from '../../components/audio/SpectrumVisualizer';
import { useAppState } from '../../context/AppStateContext';
import { usePlayer } from '../../context/PlayerContext';

type AudioTab =
  | 'eq'
  | 'parametric'
  | 'visualizer'
  | 'settings'
  | 'devices'
  | 'dac'
  | 'presets'
  | 'test';

const VISUAL_MODES: Array<{ id: SpectrumVisualMode; label: string }> = [
  { id: 'bars', label: 'Spectrum Bars' },
  { id: 'smooth', label: 'Smooth Curve' },
  { id: 'mirrored', label: 'Mirrored' },
  { id: 'circular', label: 'Circular' },
  { id: 'minimal', label: 'Minimal' },
];

export function AudioCentrePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateSettings } = useAppState();
  const {
    isPlaying,
    playbackRate,
    setPlaybackRate,
    dspConfig,
    updateDspConfig,
    visualizationConfig,
    updateVisualizationConfig,
    availableBackends,
    activeBackendInfo,
    selectAudioBackend,
  } = usePlayer();
  const rawTab = (searchParams.get('tab') as AudioTab) || 'eq';
  const tab = rawTab === 'presets' ? 'eq' : rawTab;

  const selectTab = (next: AudioTab) => {
    setSearchParams({ tab: next });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, paddingTop: 'calc(12px + env(safe-area-inset-top, 0px))' }}>
      <header>
        <h1 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.02em' }}>Audiophile Control Centre</h1>
        <p style={{ fontSize: 13, color: 'var(--v-text-secondary)', marginTop: 4 }}>
          10-band graphic EQ, parametric biquad filters, ReplayGain, real-time spectrum analysis, backend selection, and hardware transparency.
        </p>
      </header>

      <div className="v-hscroll" role="tablist" aria-label="Audio Control Centre tabs" style={{ gap: 8 }}>
        {(
          [
            ['eq', 'Equalizer & Presets'],
            ['parametric', 'Parametric EQ'],
            ['visualizer', 'Visualizer'],
            ['settings', 'Playback & DSP'],
            ['devices', 'Output Devices'],
            ['dac', 'DAC Information'],
            ['test', 'Preference Test'],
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
      {tab === 'parametric' && <ParametricEqPanel />}

      {tab === 'visualizer' && (
        <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 600 }}>Real-Time Spectrum Analyzer</h2>
            <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
              Logarithmic Web Audio FFT visualizer (zero audio modification).
            </p>
          </div>

          <SpectrumVisualizer config={visualizationConfig} isPlaying={isPlaying} height={140} barCount={44} />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {VISUAL_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`v-pill ${visualizationConfig.mode === m.id ? 'v-pill--active' : ''}`}
                onClick={() => updateVisualizationConfig({ mode: m.id })}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14 }}>
            <label style={{ fontSize: 13 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>Sensitivity</span>
                <strong className="tabular-nums">{visualizationConfig.sensitivity.toFixed(2)}x</strong>
              </span>
              <input
                type="range"
                aria-label="Visualizer sensitivity"
                min={0.5}
                max={2.5}
                step={0.05}
                value={visualizationConfig.sensitivity}
                onChange={(e) => updateVisualizationConfig({ sensitivity: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--v-accent)' }}
              />
            </label>

            <label style={{ fontSize: 13 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span>Temporal Smoothing</span>
                <strong className="tabular-nums">{Math.round(visualizationConfig.smoothing * 100)}%</strong>
              </span>
              <input
                type="range"
                aria-label="Visualizer smoothing"
                min={0.1}
                max={0.92}
                step={0.02}
                value={visualizationConfig.smoothing}
                onChange={(e) => updateVisualizationConfig({ smoothing: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--v-accent)' }}
              />
            </label>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={visualizationConfig.showPeakHold}
                onChange={(e) => updateVisualizationConfig({ showPeakHold: e.target.checked })}
                style={{ accentColor: 'var(--v-accent)', width: 17, height: 17 }}
              />
              <span>Show Peak Hold Indicators</span>
            </label>
          </div>
        </section>
      )}

      {tab === 'devices' && <OutputDevicesPanel />}
      {tab === 'dac' && <DacInfoPanel />}
      {tab === 'test' && <ListeningTestPanel />}

      {tab === 'settings' && (
        <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Playback, ReplayGain &amp; Backend Configuration</h2>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <input
              type="checkbox"
              checked={dspConfig.puristMode}
              onChange={(e) => updateSettings('audioQuality', { puristMode: e.target.checked })}
              aria-label="Purist Mode"
            />
            <span>
              <strong style={{ display: 'block', fontSize: 14 }}>Purist Mode</strong>
              <span style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>
                Bypass VELORA EQ, ReplayGain, preamp, and optional DSP. The browser and operating system may still resample; this does not enable bit-perfect output.
              </span>
            </span>
          </label>

          {/* ReplayGain / Normalization */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 14, borderBottom: '1px solid var(--v-divider)' }}>
            <strong style={{ fontSize: 14 }}>ReplayGain &amp; Volume Normalization</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  ['off', 'Off'],
                  ['track', 'Track Gain'],
                  ['album', 'Album Gain (Preserve Dynamics)'],
                ] as Array<[ReplayGainMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`v-pill ${dspConfig.replayGain.mode === mode ? 'v-pill--active' : ''}`}
                  onClick={() =>
                    updateDspConfig({
                      dspEnabled: mode !== 'off' ? true : dspConfig.dspEnabled,
                      replayGain: { ...dspConfig.replayGain, mode },
                    })
                  }
                >
                  {label}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 4 }}>
              <label style={{ fontSize: 12 }}>
                <span style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <span>Normalization Strength</span>
                  <strong className="tabular-nums">{Math.round(dspConfig.replayGain.strength * 100)}%</strong>
                </span>
                <input
                  type="range"
                  aria-label="ReplayGain strength"
                  min={0}
                  max={1}
                  step={0.05}
                  value={dspConfig.replayGain.strength}
                  onChange={(e) =>
                    updateDspConfig({
                      replayGain: { ...dspConfig.replayGain, strength: Number(e.target.value) },
                    })
                  }
                  style={{ width: '100%', accentColor: 'var(--v-accent)' }}
                />
              </label>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={dspConfig.replayGain.preventClipping}
                  onChange={(e) =>
                    updateDspConfig({
                      replayGain: { ...dspConfig.replayGain, preventClipping: e.target.checked },
                    })
                  }
                  style={{ accentColor: 'var(--v-accent)', width: 17, height: 17 }}
                />
                <span>Peak-Safe Clip Prevention (-0.5 dBFS ceiling)</span>
              </label>
            </div>
          </div>

          {/* Gapless & Crossfade */}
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>
              Equal-Power Crossfade ({settings.playback.crossfadeSec === 0 ? 'Disabled' : `${settings.playback.crossfadeSec}s`})
            </strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {CROSSFADE_DURATION_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className={`v-pill ${settings.playback.crossfadeSec === sec ? 'v-pill--active' : ''}`}
                  onClick={() => updateSettings('playback', { crossfadeSec: sec })}
                >
                  {sec === 0 ? '0s (Off)' : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          {/* Playback Speed */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <strong style={{ fontSize: 14 }}>Playback Speed ({playbackRate}x, pitch preserved)</strong>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {PLAYBACK_SPEED_STEPS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  className={`v-pill ${playbackRate === spd ? 'v-pill--active' : ''}`}
                  onClick={() => setPlaybackRate(spd)}
                >
                  {spd}x
                </button>
              ))}
            </div>
          </div>

          {/* Audio Backend Selector */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 6, borderTop: '1px solid var(--v-divider)' }}>
            <strong style={{ fontSize: 14 }}>Audio Playback Backend</strong>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
              {availableBackends.map((b) => {
                const selected = activeBackendInfo.id === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={!b.available}
                    className="v-card v-card--interactive"
                    style={{
                      padding: 12,
                      textAlign: 'left',
                      borderColor: selected ? 'var(--v-accent)' : undefined,
                      opacity: b.available ? 1 : 0.6,
                    }}
                    onClick={() => selectAudioBackend(b.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center' }}>
                      <strong style={{ fontSize: 13 }}>{b.label}</strong>
                      <span
                        className="v-badge"
                        style={{ color: selected ? 'var(--v-accent-soft)' : undefined }}
                      >
                        {selected ? 'Active' : b.bitPerfectVerified ? 'Bit-Perfect' : b.available ? 'Available' : 'Unavailable'}
                      </span>
                    </div>
                    <p style={{ fontSize: 11, color: 'var(--v-text-secondary)', marginTop: 4, lineHeight: 1.4 }}>
                      {b.reason}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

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
