import { RotateCcw } from 'lucide-react';
import { useMemo } from 'react';
import { computeCombinedFrequencyResponse } from '../../audio/dsp/DspMath';
import { DEFAULT_PARAMETRIC_BANDS } from '../../audio/equalizer/ParametricEqProcessor';
import type { ParametricFilterType } from '../../audio/types/dsp.types';
import { usePlayer } from '../../context/PlayerContext';

const FILTER_TYPES: Array<{ value: ParametricFilterType; label: string }> = [
  { value: 'peaking', label: 'Peaking EQ' },
  { value: 'lowshelf', label: 'Low Shelf' },
  { value: 'highshelf', label: 'High Shelf' },
  { value: 'lowpass', label: 'Low Pass' },
  { value: 'highpass', label: 'High Pass' },
  { value: 'notch', label: 'Notch' },
  { value: 'bandpass', label: 'Band Pass' },
];

export function ParametricEqPanel() {
  const {
    eqState,
    dspConfig,
    updateDspConfig,
    updateParametricBand,
    audioCapabilities,
  } = usePlayer();

  const sampleRate = audioCapabilities?.audioContextSampleRateHz ?? 48000;

  const responsePoints = useMemo(
    () =>
      computeCombinedFrequencyResponse({
        sampleRateHz: sampleRate,
        graphicEnabled: eqState.enabled,
        graphicGainsDb: eqState.gains,
        parametricEnabled: dspConfig.dspEnabled && dspConfig.parametricEnabled,
        parametricBands: dspConfig.parametricBands,
        preampDb: dspConfig.dspEnabled ? dspConfig.preampDb : 0,
        pointCount: 72,
      }),
    [dspConfig, eqState.enabled, eqState.gains, sampleRate]
  );

  const svgPath = useMemo(() => {
    const w = 640;
    const h = 136;
    return responsePoints
      .map((pt, idx) => {
        const x = (idx / Math.max(1, responsePoints.length - 1)) * w;
        const clampedDb = Math.max(-18, Math.min(18, pt.db));
        const y = h / 2 - (clampedDb / 18) * (h * 0.42);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [responsePoints]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div className="v-card" style={{ padding: 18, display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: 17, fontWeight: 600 }}>Parametric Equalizer &amp; Frequency Response</h2>
          <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', marginTop: 2 }}>
            Precision configurable RBJ biquad filters with analytical frequency response evaluation ({(sampleRate / 1000).toFixed(1)} kHz Nyquist safe).
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={dspConfig.dspEnabled && dspConfig.parametricEnabled}
              onChange={(e) =>
                updateDspConfig({
                  dspEnabled: e.target.checked ? true : dspConfig.dspEnabled,
                  parametricEnabled: e.target.checked,
                })
              }
              style={{ accentColor: 'var(--v-accent)', width: 18, height: 18 }}
            />
            <span>{dspConfig.dspEnabled && dspConfig.parametricEnabled ? 'Parametric Active' : 'Bypassed'}</span>
          </label>
          <button
            type="button"
            className="v-btn v-btn--secondary"
            style={{ minHeight: 36, padding: '0 12px' }}
            onClick={() => updateDspConfig({ parametricBands: DEFAULT_PARAMETRIC_BANDS })}
          >
            <RotateCcw size={14} /> Reset Bands
          </button>
        </div>
      </div>

      {/* Live Analytical Frequency Response SVG */}
      <div className="v-card" style={{ padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--v-text-muted)', marginBottom: 6 }}>
          <span>Combined EQ + Parametric Curve (+18 dB to -18 dB)</span>
          <span>20 Hz — 1 kHz — 20 kHz</span>
        </div>
        <svg
          viewBox="0 0 640 136"
          role="img"
          aria-label="Combined parametric equalizer frequency response graph"
          style={{ width: '100%', height: 136, display: 'block', borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.03)' }}
        >
          <line x1="0" y1="68" x2="640" y2="68" stroke="rgba(255,255,255,0.16)" strokeDasharray="4 4" />
          <path d={svgPath} fill="none" stroke="var(--v-accent)" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>

      {/* Band Cards */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {dspConfig.parametricBands.map((band, idx) => (
          <div
            key={band.id}
            className="v-card"
            style={{
              padding: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
              gap: 12,
              alignItems: 'center',
              opacity: band.enabled ? 1 : 0.72,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <input
                type="checkbox"
                aria-label={`Enable parametric band ${idx + 1}`}
                checked={band.enabled}
                onChange={(e) => {
                  updateParametricBand(band.id, { enabled: e.target.checked });
                  if (e.target.checked && (!dspConfig.dspEnabled || !dspConfig.parametricEnabled)) {
                    updateDspConfig({ dspEnabled: true, parametricEnabled: true });
                  }
                }}
                style={{ accentColor: 'var(--v-accent)', width: 17, height: 17 }}
              />
              <select
                aria-label={`Band ${idx + 1} filter type`}
                className="v-input"
                style={{ minHeight: 36, fontSize: 12 }}
                value={band.type}
                onChange={(e) => updateParametricBand(band.id, { type: e.target.value as ParametricFilterType })}
              >
                {FILTER_TYPES.map((ft) => (
                  <option key={ft.value} value={ft.value}>
                    {ft.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                <span style={{ color: 'var(--v-text-muted)' }}>Freq</span>
                <strong className="tabular-nums">{Math.round(band.frequencyHz)} Hz</strong>
              </div>
              <input
                type="range"
                aria-label={`Band ${idx + 1} frequency`}
                min={20}
                max={20000}
                step={10}
                value={band.frequencyHz}
                onChange={(e) => updateParametricBand(band.id, { frequencyHz: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--v-accent)' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                <span style={{ color: 'var(--v-text-muted)' }}>Gain</span>
                <strong className="tabular-nums">{band.gainDb > 0 ? `+${band.gainDb}` : band.gainDb} dB</strong>
              </div>
              <input
                type="range"
                aria-label={`Band ${idx + 1} gain`}
                min={-18}
                max={18}
                step={0.5}
                value={band.gainDb}
                onChange={(e) => updateParametricBand(band.id, { gainDb: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--v-accent)' }}
              />
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, marginBottom: 4 }}>
                <span style={{ color: 'var(--v-text-muted)' }}>Q Factor</span>
                <strong className="tabular-nums">{band.q.toFixed(1)}</strong>
              </div>
              <input
                type="range"
                aria-label={`Band ${idx + 1} Q factor`}
                min={0.1}
                max={18}
                step={0.1}
                value={band.q}
                onChange={(e) => updateParametricBand(band.id, { q: Number(e.target.value) })}
                style={{ width: '100%', accentColor: 'var(--v-accent)' }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
