import { RotateCcw, Save } from 'lucide-react';
import { useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { EQUALIZER_PRESETS } from '../../data/devices';
import { EQ_BANDS } from '../../utils/audioEngine';

export function EqualizerPanel({ showPresetsSection = true }: { showPresetsSection?: boolean }) {
  const { eqState, setEqEnabled, setEqBandGain, applyEqPreset, resetEq, saveCustomEqPreset } = usePlayer();
  const [presetName, setPresetName] = useState('');

  const allPresets = [...EQUALIZER_PRESETS, ...eqState.customPresets];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Ten-Band Graphic Equalizer</h2>
          <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
            Applies live Web Audio API Biquad filters to browser-played local files and demonstration synthesis.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={eqState.enabled}
              onChange={(e) => setEqEnabled(e.target.checked)}
              style={{ accentColor: 'var(--v-accent)', width: 18, height: 18 }}
            />
            <span>{eqState.enabled ? 'Enabled' : 'Bypassed'}</span>
          </label>
          <button type="button" className="v-btn v-btn--secondary" style={{ minHeight: 36, padding: '0 12px' }} onClick={resetEq}>
            <RotateCcw size={14} /> Flat / Reset
          </button>
        </div>
      </div>

      {/* 10-band Sliders (Responsive Grid so every band has comfortable touch & keyboard control) */}
      <div
        className="v-card"
        style={{
          padding: 18,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: 14,
          opacity: eqState.enabled ? 1 : 0.55,
        }}
      >
        {EQ_BANDS.map((band, idx) => {
          const val = eqState.gains[idx] ?? 0;
          const id = `eq-band-${idx}`;
          return (
            <div
              key={band.freqLabel}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                padding: 10,
                borderRadius: 12,
                background: 'var(--v-surface)',
                border: '1px solid var(--v-border)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <label htmlFor={id} style={{ fontSize: 12, fontWeight: 600 }}>
                  {band.freqLabel}
                </label>
                <span className="tabular-nums" style={{ fontSize: 12, color: val !== 0 ? 'var(--v-accent-soft)' : 'var(--v-text-muted)' }}>
                  {val > 0 ? `+${val}` : val} dB
                </span>
              </div>
              <input
                id={id}
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={val}
                aria-label={`${band.freqLabel} gain in decibels`}
                onChange={(e) => setEqBandGain(idx, Number(e.target.value))}
                style={{ width: '100%', accentColor: 'var(--v-accent)', cursor: 'pointer', minHeight: 28 }}
              />
            </div>
          );
        })}
      </div>

      {showPresetsSection && (
        <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600 }}>Equalizer Presets</h3>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {allPresets.map((preset) => {
              const active = eqState.activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  className={`v-pill ${active ? 'v-pill--active' : ''}`}
                  onClick={() => applyEqPreset(preset.id)}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!presetName.trim()) return;
              saveCustomEqPreset(presetName);
              setPresetName('');
            }}
            style={{ display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 6 }}
          >
            <input
              type="text"
              className="v-input"
              style={{ flex: '1 1 200px' }}
              aria-label="Custom preset name"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Save current curve as custom preset..."
            />
            <button type="submit" className="v-btn v-btn--primary" disabled={!presetName.trim()}>
              <Save size={15} /> Save Preset
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
