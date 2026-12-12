import type { AudioQualityReport } from '../../music/quality/Quality.types';

export type ParametricFilterType =
  | 'peaking'
  | 'lowshelf'
  | 'highshelf'
  | 'lowpass'
  | 'highpass'
  | 'notch'
  | 'bandpass';

export interface ParametricBand {
  id: string;
  enabled: boolean;
  frequencyHz: number;
  gainDb: number;
  q: number;
  type: ParametricFilterType;
}

export type ReplayGainMode = 'off' | 'track' | 'album';

export interface ReplayGainMetadata {
  trackGainDb?: number | null;
  albumGainDb?: number | null;
  trackPeak?: number | null;
  albumPeak?: number | null;
  source: 'embedded-tags' | 'loudness-analysis' | 'none';
}

export interface ReplayGainConfig {
  mode: ReplayGainMode;
  strength: number; // 0.0 .. 1.0
  preventClipping: boolean;
  fallbackGainDb: number; // used when enabled on un-tagged tracks if loudness analysis unavailable
}

export interface ClippingTelemetry {
  isClipping: boolean;
  peakLinear: number;
  peakDbfs: number;
  clipCount: number;
  limiterEnabled: boolean;
}

export interface AbRepeatLoop {
  pointASec: number | null;
  pointBSec: number | null;
  active: boolean;
}

export type SpectrumVisualMode =
  | 'bars'
  | 'smooth'
  | 'mirrored'
  | 'circular'
  | 'minimal';

export interface VisualizationConfig {
  mode: SpectrumVisualMode;
  sensitivity: number; // 0.5 .. 2.5
  smoothing: number; // 0.1 .. 0.92
  showPeakHold: boolean;
}

export type AudioBackendId =
  | 'browser-standard'
  | 'browser-webaudio'
  | 'native-media3'
  | 'native-tauri-bridge';

export interface AudioBackendInfo {
  id: AudioBackendId;
  label: string;
  available: boolean;
  exclusiveSupported: boolean;
  bitPerfectVerified: boolean;
  reason: string;
}

export interface DspRuntimeConfig {
  dspEnabled: boolean;
  puristMode: boolean;
  preampDb: number; // -12 .. +12
  limiterEnabled: boolean;
  parametricEnabled: boolean;
  parametricBands: ParametricBand[];
  replayGain: ReplayGainConfig;
}

export interface AudioDiagnosticSnapshot {
  trackId: string | null;
  trackTitle: string;
  artistName: string;
  albumTitle: string;
  sourceProvider: string;
  sourceFormat: string;
  codec: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  bitrateKbps: number | null;
  channels: number | null;
  durationSec: number;
  fileSizeBytes: number | null;
  reportedQuality: string;
  verifiedQuality: string;
  outputSampleRateHz: number | null;
  outputBitDepthLabel: string;
  activeBackend: AudioBackendInfo;
  dspActive: boolean;
  eqEnabled: boolean;
  parametricActiveCount: number;
  preampDb: number;
  limiterEnabled: boolean;
  replayGainAppliedDb: number;
  replayGainSource: ReplayGainMetadata['source'];
  qualityReport: AudioQualityReport | null;
  isBitPerfect: false; // Explicitly false unless verified hardware exclusive backend attaches
  transparencyNotes: string[];
}
