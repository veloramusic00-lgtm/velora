import { GitCompare, Pencil, RotateCcw, Save, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { EQUALIZER_PRESETS } from '../../data/devices';
import { EQ_BANDS } from '../../utils/audioEngine';

export function EqualizerPanel({ showPresetsSection = true }: { showPresetsSection?: boolean }) {
  const {
    eqState,
    setEqEnabled,
    setEqBandGain,
    applyEqPreset,
    resetEq,
    saveCustomEqPreset,
    renameCustomEqPreset,
    deleteCustomEqPreset,
    comparePresetId,
    setComparePresetId,
    dspConfig,
    updateDspConfig,
    clippingTelemetry,
    resetClipCounter,
  } = usePlayer();
  const [presetName, setPresetName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const allPresets = [...EQUALIZER_PRESETS, ...eqState.customPresets];
  const compareTarget = comparePresetId
    ? allPresets.find((p) => p.id === comparePresetId) ?? null
    : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Ten-Band Graphic Equalizer</h2>
          <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
            True-bypass Web Audio IIR biquads (31 Hz to 16 kHz) paired with preamp headroom &amp; safety peak limiter.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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

      {/* Preamp, Safety Limiter & Live Clipping Guard */}
      <div
        className="v-card"
        style={{
          padding: 16,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
          alignItems: 'center',
        }}
      >
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 6 }}>
            <label htmlFor="velora-preamp-slider" style={{ fontSize: 13, fontWeight: 600 }}>
              Master Preamp
            </label>
            <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--v-accent-soft)' }}>
              {dspConfig.preampDb > 0 ? `+${dspConfig.preampDb}` : dspConfig.preampDb} dB
            </span>
          </div>
          <input
            id="velora-preamp-slider"
            type="range"
            min={-12}
            max={12}
            step={0.5}
            value={dspConfig.preampDb}
            aria-label="Master preamp gain in decibels"
            onChange={(e) =>
              updateDspConfig({
                dspEnabled: true,
                preampDb: Number(e.target.value),
              })
            }
            style={{ width: '100%', accentColor: 'var(--v-accent)' }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={dspConfig.limiterEnabled}
              onChange={(e) =>
                updateDspConfig({
                  dspEnabled: true,
                  limiterEnabled: e.target.checked,
                })
              }
              style={{ accentColor: 'var(--v-accent)', width: 17, height: 17 }}
            />
            <span>Clipping Safety Limiter (-1.2 dBFS)</span>
          </label>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div className="tabular-nums" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
            {clippingTelemetry.isClipping || clippingTelemetry.clipCount > 0 ? (
              <span style={{ color: 'var(--v-warning)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <ShieldAlert size={14} /> Peak {clippingTelemetry.peakDbfs} dBFS ({clippingTelemetry.clipCount} clip)
              </span>
            ) : (
              <span style={{ color: 'var(--v-text-secondary)' }}>
                Peak headroom: {clippingTelemetry.peakDbfs > -100 ? `${clippingTelemetry.peakDbfs} dBFS` : 'Quiet'}
              </span>
            )}
          </div>
          {clippingTelemetry.clipCount > 0 && (
            <button type="button" className="v-btn v-btn--ghost" style={{ fontSize: 11, padding: '4px 8px' }} onClick={resetClipCounter}>
              Reset Clip
            </button>
          )}
        </div>
      </div>

      {/* 10-band Sliders */}
      <div
        className="v-card"
        style={{
          padding: 18,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
          gap: 14,
          opacity: eqState.enabled ? 1 : 0.65,
        }}
      >
        {EQ_BANDS.map((band, idx) => {
          const val = eqState.gains[idx] ?? 0;
          const cmpVal = compareTarget ? (compareTarget.gains[idx] ?? 0) : null;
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
              {cmpVal !== null && (
                <div className="tabular-nums" style={{ fontSize: 10, color: 'var(--v-text-muted)' }}>
                  vs {compareTarget?.name}: {cmpVal > 0 ? `+${cmpVal}` : cmpVal} dB
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showPresetsSection && (
        <section className="v-card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h3 style={{ fontSize: 15, fontWeight: 600 }}>Equalizer Presets ({allPresets.length})</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
              <GitCompare size={14} color="var(--v-text-muted)" />
              <select
                aria-label="Compare current EQ curve against preset"
                className="v-input"
                style={{ minHeight: 32, fontSize: 12 }}
                value={comparePresetId ?? ''}
                onChange={(e) => setComparePresetId(e.target.value || null)}
              >
                <option value="">Compare with...</option>
                {allPresets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {allPresets.map((preset) => {
              const active = eqState.activePresetId === preset.id;
              return (
                <div key={preset.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {renamingId === preset.id ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        renameCustomEqPreset(preset.id, renameDraft);
                        setRenamingId(null);
                      }}
                      style={{ display: 'inline-flex', gap: 4 }}
                    >
                      <input
                        type="text"
                        className="v-input"
                        style={{ minHeight: 32, width: 130, fontSize: 12 }}
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        aria-label="Rename custom EQ preset"
                      />
                      <button type="submit" className="v-btn v-btn--primary" style={{ minHeight: 32, padding: '0 8px', fontSize: 11 }}>
                        Save
                      </button>
                    </form>
                  ) : (
                    <>
                      <button
                        type="button"
                        aria-pressed={active}
                        className={`v-pill ${active ? 'v-pill--active' : ''}`}
                        onClick={() => applyEqPreset(preset.id)}
                      >
                        {preset.name}
                      </button>
                      {preset.isCustom && (
                        <>
                          <button
                            type="button"
                            className="v-icon-btn v-icon-btn--plain"
                            style={{ width: 28, height: 28, minWidth: 28, minHeight: 28 }}
                            aria-label={`Rename preset ${preset.name}`}
                            onClick={() => {
                              setRenamingId(preset.id);
                              setRenameDraft(preset.name);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="v-icon-btn v-icon-btn--plain"
                            style={{ width: 28, height: 28, minWidth: 28, minHeight: 28 }}
                            aria-label={`Delete preset ${preset.name}`}
                            onClick={() => deleteCustomEqPreset(preset.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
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
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Custom preset name..."
              aria-label="Custom preset name"
              style={{ maxWidth: 260 }}
            />
            <button type="submit" className="v-btn v-btn--secondary">
              <Save size={15} /> Save Custom Preset
            </button>
          </form>
        </section>
      )}
    </div>
  );
}
