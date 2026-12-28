import { describe, expect, it } from 'vitest';
import { buildAudioDiagnosticSnapshot } from '../analysis/AudioDiagnostics';
import type { AudioBackendInfo, DspRuntimeConfig } from '../types/dsp.types';
import type { PlaybackEngineState, VerifiedTrackAudioProperties } from '../types/audio.types';

const backend: AudioBackendInfo = {
  id: 'browser-webaudio',
  label: 'Browser Web Audio',
  available: true,
  exclusiveSupported: false,
  bitPerfectVerified: false,
  reason: 'OS mixer controlled',
};

const engineState: PlaybackEngineState = {
  status: 'playing',
  trackId: 't1',
  currentTimeSec: 10,
  durationSec: 180,
  bufferedEndSec: 180,
  volume: 1,
  muted: false,
  playbackRate: 1,
  isPlaying: true,
  isLoading: false,
  isBuffering: false,
  isSeekable: true,
  sourceType: 'local-file',
  activeOutputDeviceId: 'default',
  audioProperties: null,
  error: null,
};

const baseDsp: DspRuntimeConfig = {
  dspEnabled: false,
  puristMode: true,
  preampDb: 0,
  limiterEnabled: false,
  parametricEnabled: false,
  parametricBands: [],
  replayGain: {
    mode: 'off',
    strength: 1,
    preventClipping: true,
    fallbackGainDb: 0,
  },
};

describe('buildAudioDiagnosticSnapshot', () => {
  it('reports honest resampling note when source and output sample rates differ', () => {
    const verified: VerifiedTrackAudioProperties = {
      format: 'FLAC',
      codec: 'FLAC',
      container: 'FLAC',
      sampleRateHz: 96000,
      bitDepth: 24,
      channels: 2,
      bitrateKbps: 2800,
      fileSizeBytes: 50_000_000,
      durationSec: 180,
      sourceType: 'local-file',
      isLossless: true,
      verifiedBySignature: true,
      seekable: true,
      outputSampleRateHz: 48000,
      outputBitDepthLabel: '32-bit float (OS Mixer)',
      isProcessedThroughEq: false,
    };

    const snap = buildAudioDiagnosticSnapshot({
      track: null,
      engineState,
      qualityReport: null,
      verifiedProperties: verified,
      activeBackend: backend,
      dspConfig: baseDsp,
      eqEnabled: false,
      replayGainAppliedDb: 0,
      replayGainMetadata: {
        trackGainDb: null,
        trackPeak: null,
        albumGainDb: null,
        albumPeak: null,
        source: 'none',
      },
    });

    expect(snap.isBitPerfect).toBe(false);
    expect(snap.dspActive).toBe(false);
    expect(
      snap.transparencyNotes.some((n) => n.includes('resampling detected') && n.includes('96 kHz') && n.includes('48 kHz'))
    ).toBe(true);
  });
});
