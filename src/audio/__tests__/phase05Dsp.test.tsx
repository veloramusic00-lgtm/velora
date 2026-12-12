import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { DEFAULT_APP_SETTINGS } from '../../context/AppStateContext';
import { EQUALIZER_PRESETS } from '../../data/devices';
import { buildAudioDiagnosticSnapshot } from '../analysis/AudioDiagnostics';
import { detectAvailableBackends, resolveBackendSelection } from '../backends/AudioBackend';
import { AudioEngine } from '../core/AudioEngine';
import {
  clampParametricBand,
  computeBiquadCoefficients,
  computeCombinedFrequencyResponse,
  dbToLinear,
  evaluateBiquadMagnitudeDb,
  isBiquadStable,
} from '../dsp/DspMath';
import {
  extractReplayGainFromHeader,
  ReplayGainCalculator,
} from '../dsp/ReplayGainProcessor';
import { DEFAULT_PARAMETRIC_BANDS } from '../equalizer/ParametricEqProcessor';
import {
  buildEqualPowerCrossfadeCurves,
  clearAbLoop,
  PLAYBACK_SPEED_STEPS,
  setAbPointA,
  setAbPointB,
  shouldTriggerAbLoop,
} from '../playback/PlaybackEnhancements';
import type { ParametricFilterType } from '../types/dsp.types';
import { AudioSpectrumAnalyzer, DEFAULT_VISUALIZATION_CONFIG } from '../visualization/AudioSpectrumAnalyzer';
import { waveformAnalyzer } from '../visualization/WaveformAnalyzer';

describe('VELORA Phase 05 Audiophile DSP, Equalizer, ReplayGain & Visualizer Engine', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('computes mathematically stable RBJ biquad coefficients and accurate frequency responses across all 7 filter types', () => {
    const types: ParametricFilterType[] = [
      'peaking',
      'lowshelf',
      'highshelf',
      'lowpass',
      'highpass',
      'notch',
      'bandpass',
    ];

    for (const type of types) {
      const c = computeBiquadCoefficients(type, 1000, 1.4, 6, 48000);
      expect(isBiquadStable(c)).toBe(true);
    }

    // Clamp unsafe frequency above Nyquist
    const clamped = clampParametricBand(
      { id: 'x', enabled: true, frequencyHz: 99999, gainDb: 50, q: 99, type: 'peaking' },
      44100
    );
    expect(clamped.frequencyHz).toBeLessThanOrEqual(44100 * 0.45);
    expect(clamped.gainDb).toBe(18);
    expect(clamped.q).toBe(20);

    // Peaking +6 dB @ 1 kHz gives ~+6 dB response at 1 kHz and ~0 dB far away
    const peakCoeffs = computeBiquadCoefficients('peaking', 1000, 2.0, 6, 48000);
    expect(evaluateBiquadMagnitudeDb(peakCoeffs, 1000, 48000)).toBeCloseTo(6, 1);
    expect(Math.abs(evaluateBiquadMagnitudeDb(peakCoeffs, 30, 48000))).toBeLessThan(0.5);

    // Notch @ 1 kHz attenuates sharply at 1 kHz
    const notchCoeffs = computeBiquadCoefficients('notch', 1000, 4.0, 0, 48000);
    expect(evaluateBiquadMagnitudeDb(notchCoeffs, 1000, 48000)).toBeLessThan(-24);

    // Combined curve is completely flat (0 dB) when both graphic and parametric are disabled
    const bypassCurve = computeCombinedFrequencyResponse({
      graphicEnabled: false,
      graphicGainsDb: [6, 6, 6, 6, 6, 6, 6, 6, 6, 6],
      parametricEnabled: false,
      parametricBands: DEFAULT_PARAMETRIC_BANDS,
      preampDb: 5,
    });
    expect(bypassCurve.every((p) => p.db === 0)).toBe(true);
    expect(dbToLinear(-6)).toBeCloseTo(0.501, 2);
  });

  it('keeps crossfade disabled by default and supplies all 14+ requested EQ presets', () => {
    expect(DEFAULT_APP_SETTINGS.playback.crossfadeSec).toBe(0);

    const names = EQUALIZER_PRESETS.map((p) => p.name);
    for (const required of [
      'Flat',
      'Bass Boost',
      'Bass Reducer',
      'Treble Boost',
      'Treble Reducer',
      'Vocal',
      'Acoustic',
      'Classical',
      'Electronic',
      'Jazz',
      'Rock',
      'Pop',
      'Hip Hop',
      'Hindi Vocal',
    ]) {
      expect(names).toContain(required);
    }
  });

  it('extracts ReplayGain metadata, distinguishes Track vs Album modes, enforces clip ceiling, and prevents double application', () => {
    const rawHeader = new TextEncoder().encode(
      'fLaC....REPLAYGAIN_TRACK_GAIN=-5.50 dB\x00REPLAYGAIN_ALBUM_GAIN=-3.20 dB\x00REPLAYGAIN_TRACK_PEAK=0.92\x00REPLAYGAIN_ALBUM_PEAK=0.98'
    ).buffer;
    const rg = extractReplayGainFromHeader(rawHeader);
    expect(rg.source).toBe('embedded-tags');
    expect(rg.trackGainDb).toBeCloseTo(-5.5, 2);
    expect(rg.albumGainDb).toBeCloseTo(-3.2, 2);

    const calc = new ReplayGainCalculator();
    const trackMode = calc.computeEffectiveGain({
      trackKey: 'trk-rg-1',
      config: { mode: 'track', strength: 1, preventClipping: true, fallbackGainDb: 0 },
      metadata: rg,
    });
    expect(trackMode.appliedDb).toBeCloseTo(-5.5, 1);

    const albumModeHalfStrength = calc.computeEffectiveGain({
      trackKey: 'trk-rg-1',
      config: { mode: 'album', strength: 0.5, preventClipping: true, fallbackGainDb: 0 },
      metadata: rg,
    });
    expect(albumModeHalfStrength.appliedDb).toBeCloseTo(-1.6, 1);

    // Clipping protection clamps excessive positive gain when peak is already 0.80
    const clipLimited = calc.computeEffectiveGain({
      trackKey: 'trk-rg-2',
      config: { mode: 'track', strength: 1, preventClipping: true, fallbackGainDb: 0 },
      metadata: { trackGainDb: 8.0, trackPeak: 0.8, source: 'embedded-tags' },
    });
    expect(clipLimited.clippedLimited).toBe(true);
    expect(clipLimited.appliedDb).toBeLessThan(2.0);

    // Double-application prevention
    calc.markUpstreamApplied('trk-rg-1');
    const skippedDouble = calc.computeEffectiveGain({
      trackKey: 'trk-rg-1',
      config: { mode: 'track', strength: 1, preventClipping: true, fallbackGainDb: 0 },
      metadata: rg,
    });
    expect(skippedDouble.appliedDb).toBe(0);
  });

  it('implements equal-power crossfade energy conservation, validated A-B repeat, and playback speeds 0.5x..2.0x', () => {
    const { fadeOut, fadeIn } = buildEqualPowerCrossfadeCurves(33);
    expect(fadeOut[0]).toBeCloseTo(1, 3);
    expect(fadeIn[0]).toBeCloseTo(0, 3);
    expect(fadeOut[32]).toBeCloseTo(0, 3);
    expect(fadeIn[32]).toBeCloseTo(1, 3);

    // Total squared energy stays constant at 1.0 throughout midpoint
    const mid = 16;
    expect(fadeOut[mid] ** 2 + fadeIn[mid] ** 2).toBeCloseTo(1.0, 3);

    let loop = clearAbLoop();
    loop = setAbPointA(loop, 20, 200);
    expect(loop.pointASec).toBe(20);
    expect(loop.active).toBe(false);

    // Setting B before A must be rejected
    expect(setAbPointB(loop, 15, 200)).toBeNull();

    const activeLoop = setAbPointB(loop, 45, 200);
    expect(activeLoop).not.toBeNull();
    expect(activeLoop!.active).toBe(true);
    expect(shouldTriggerAbLoop(activeLoop!, 44.5)).toBe(false);
    expect(shouldTriggerAbLoop(activeLoop!, 45.0)).toBe(true);

    expect(PLAYBACK_SPEED_STEPS).toEqual([0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
    const engine = new AudioEngine();
    engine.setPlaybackRate(0.5);
    expect(engine.getPlaybackState().playbackRate).toBe(0.5);
    engine.destroy();
  });

  it('computes real spectrum bins, caches decoded waveform peaks, and reports native backend & diagnostics honestly', () => {
    const analyzer = new AudioSpectrumAnalyzer();
    const fakeAnalyser = {
      frequencyBinCount: 128,
      smoothingTimeConstant: 0.7,
      getByteFrequencyData: vi.fn((arr: Uint8Array) => {
        arr.fill(128);
      }),
    } as unknown as AnalyserNode;

    const frame = analyzer.sample(fakeAnalyser, DEFAULT_VISUALIZATION_CONFIG, 16);
    expect(frame.bins).toHaveLength(16);
    expect(frame.energy).toBeGreaterThan(0.4);
    expect(frame.peaks.every((p, i) => p >= frame.bins[i])).toBe(true);

    // Waveform peaks calculation & caching
    const mockBuffer = {
      numberOfChannels: 2,
      length: 4000,
      getChannelData: () => new Float32Array(4000).fill(0.75),
    } as unknown as AudioBuffer;
    const peaks = waveformAnalyzer.computePeaksFromBuffer(mockBuffer, 32);
    expect(peaks).toHaveLength(32);
    expect(peaks[0]).toBeCloseTo(0.75, 2);
    waveformAnalyzer.set('cache-key-1', peaks);
    expect(waveformAnalyzer.get('cache-key-1')).toEqual(peaks);

    // Backends never claim native exclusive in browser runtime
    const backends = detectAvailableBackends();
    const native = backends.find((b) => b.id === 'native-tauri-bridge');
    expect(native?.available).toBe(false);
    expect(native?.bitPerfectVerified).toBe(false);
    expect(resolveBackendSelection('native-tauri-bridge').id).not.toBe('native-tauri-bridge');

    const diag = buildAudioDiagnosticSnapshot({
      track: null,
      engineState: new AudioEngine().getPlaybackState(),
      qualityReport: null,
      verifiedProperties: null,
      activeBackend: resolveBackendSelection('browser-webaudio'),
      dspConfig: {
        dspEnabled: true,
        puristMode: true,
        preampDb: 0,
        limiterEnabled: true,
        parametricEnabled: true,
        parametricBands: DEFAULT_PARAMETRIC_BANDS,
        replayGain: { mode: 'track', strength: 1, preventClipping: true, fallbackGainDb: 0 },
      },
      eqEnabled: false,
      replayGainAppliedDb: 0,
      replayGainMetadata: { source: 'none' },
    });
    expect(diag.isBitPerfect).toBe(false);
    expect(diag.dspActive).toBe(false);
    expect(diag.parametricActiveCount).toBe(0);
    expect(diag.transparencyNotes[0]).toMatch(/Purist Mode bypasses/i);
  });

  it('renders Phase 05 Equalizer (Preamp & Custom Presets), Parametric EQ, Visualizer, and Playback DSP tabs cleanly', () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/audio?tab=eq');
    render(<App />);

    // Equalizer & Preamp
    expect(screen.getByText(/Ten-Band Graphic Equalizer/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Master preamp gain in decibels/i)).toBeInTheDocument();

    // Save Custom Preset + Rename/Delete visible
    const presetInput = screen.getByLabelText(/Custom preset name/i);
    fireEvent.change(presetInput, { target: { value: 'Night Reference' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Custom Preset/i }));
    expect(screen.getByRole('button', { name: 'Night Reference' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Rename preset Night Reference/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Delete preset Night Reference/i })).toBeInTheDocument();

    // Parametric EQ tab
    fireEvent.click(screen.getByRole('tab', { name: 'Parametric EQ' }));
    expect(screen.getByText(/Parametric Equalizer & Frequency Response/i)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /Combined parametric equalizer frequency response graph/i })).toBeInTheDocument();

    // Visualizer tab
    fireEvent.click(screen.getByRole('tab', { name: 'Visualizer' }));
    expect(screen.getByText(/Real-Time Spectrum Analyzer/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mirrored' })).toBeInTheDocument();

    // Playback & DSP settings tab
    fireEvent.click(screen.getByRole('tab', { name: 'Playback & DSP' }));
    expect(screen.getByText(/ReplayGain & Volume Normalization/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0s (Off)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '0.5x' })).toBeInTheDocument();
    expect(screen.getByText(/Native Desktop WASAPI \/ ASIO/i)).toBeInTheDocument();
  });
});
