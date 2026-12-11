import type { ReplayGainConfig, ReplayGainMetadata } from '../types/dsp.types';
import { dbToLinear } from './DspMath';

function parseReplayGainDb(raw: string): number | null {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(?:dB)?$/i);
  if (!m) return null;
  const val = Number(m[1]);
  return Number.isFinite(val) ? Math.max(-24, Math.min(24, val)) : null;
}

function parseReplayGainPeak(raw: string): number | null {
  const val = Number(raw.trim());
  return Number.isFinite(val) && val > 0 && val <= 4 ? val : null;
}

/**
 * Extracts genuine ReplayGain tags from binary audio headers (FLAC VORBIS_COMMENT
 * or ID3v2 TXXX frames) without altering or writing original audio files.
 */
export function extractReplayGainFromHeader(buffer: ArrayBuffer): ReplayGainMetadata {
  const result: ReplayGainMetadata = {
    trackGainDb: null,
    albumGainDb: null,
    trackPeak: null,
    albumPeak: null,
    source: 'none',
  };
  if (buffer.byteLength < 16) return result;

  const bytes = new Uint8Array(buffer);
  const text = new TextDecoder('latin1').decode(bytes);

  const patterns: Array<{ key: keyof ReplayGainMetadata; regex: RegExp; isPeak?: boolean }> = [
    { key: 'trackGainDb', regex: new RegExp('REPLAYGAIN_TRACK_GAIN[\\0=:\\s]+([+-]?\\d+(?:\\.\\d+)?\\s*(?:dB)?)', 'i') },
    { key: 'albumGainDb', regex: new RegExp('REPLAYGAIN_ALBUM_GAIN[\\0=:\\s]+([+-]?\\d+(?:\\.\\d+)?\\s*(?:dB)?)', 'i') },
    { key: 'trackPeak', regex: new RegExp('REPLAYGAIN_TRACK_PEAK[\\0=:\\s]+(\\d+(?:\\.\\d+)?)', 'i'), isPeak: true },
    { key: 'albumPeak', regex: new RegExp('REPLAYGAIN_ALBUM_PEAK[\\0=:\\s]+(\\d+(?:\\.\\d+)?)', 'i'), isPeak: true },
  ];

  let foundAny = false;
  for (const p of patterns) {
    const match = text.match(p.regex);
    if (!match?.[1]) continue;
    if (p.isPeak) {
      const peakVal = parseReplayGainPeak(match[1]);
      if (peakVal !== null) {
        if (p.key === 'trackPeak') result.trackPeak = peakVal;
        if (p.key === 'albumPeak') result.albumPeak = peakVal;
        foundAny = true;
      }
    } else {
      const dbVal = parseReplayGainDb(match[1]);
      if (dbVal !== null) {
        if (p.key === 'trackGainDb') result.trackGainDb = dbVal;
        if (p.key === 'albumGainDb') result.albumGainDb = dbVal;
        foundAny = true;
      }
    }
  }

  if (foundAny) {
    result.source = 'embedded-tags';
  }
  return result;
}

/**
 * Estimates track integrated RMS / true-sample peak from a decoded AudioBuffer
 * targeting -14 LUFS (~ -18 dBFS RMS reference) without modifying the file.
 */
export function analyzeBufferLoudness(buffer: AudioBuffer): ReplayGainMetadata {
  let sumSq = 0;
  let totalSamples = 0;
  let maxPeak = 0;

  for (let ch = 0; ch < buffer.numberOfChannels; ch += 1) {
    const data = buffer.getChannelData(ch);
    const step = data.length > 200_000 ? 4 : 1;
    for (let i = 0; i < data.length; i += step) {
      const sample = data[i];
      const abs = Math.abs(sample);
      if (abs > maxPeak) maxPeak = abs;
      sumSq += sample * sample;
      totalSamples += 1;
    }
  }

  if (totalSamples === 0 || maxPeak < 1e-6) {
    return { source: 'none', trackGainDb: null, trackPeak: null };
  }

  const rms = Math.sqrt(sumSq / totalSamples);
  const rmsDbfs = 20 * Math.log10(Math.max(1e-6, rms));
  const targetRmsDbfs = -18;
  const gainDb = Math.max(-18, Math.min(12, Number((targetRmsDbfs - rmsDbfs).toFixed(2))));

  return {
    trackGainDb: gainDb,
    trackPeak: Number(maxPeak.toFixed(4)),
    source: 'loudness-analysis',
  };
}

export interface ComputedReplayGainDecision {
  appliedDb: number;
  appliedLinear: number;
  clippedLimited: boolean;
  sourceUsed: ReplayGainMetadata['source'];
}

export class ReplayGainCalculator {
  private readonly appliedTrackKeys = new Set<string>();

  public computeEffectiveGain(params: {
    trackKey: string;
    config: ReplayGainConfig;
    metadata: ReplayGainMetadata;
    alreadyAppliedInNativeStage?: boolean;
  }): ComputedReplayGainDecision {
    const { config, metadata } = params;
    if (config.mode === 'off' || params.alreadyAppliedInNativeStage) {
      return {
        appliedDb: 0,
        appliedLinear: 1,
        clippedLimited: false,
        sourceUsed: metadata.source,
      };
    }

    // Prevent double-applying on identical playback token pass if upstream already scaled
    if (this.appliedTrackKeys.has(`applied-upstream:${params.trackKey}`)) {
      return {
        appliedDb: 0,
        appliedLinear: 1,
        clippedLimited: false,
        sourceUsed: metadata.source,
      };
    }

    const strength = Math.max(0, Math.min(1, Number.isFinite(config.strength) ? config.strength : 1));
    let rawGainDb: number | null = null;
    let peakRef: number | null = null;

    if (config.mode === 'album') {
      rawGainDb = metadata.albumGainDb ?? metadata.trackGainDb ?? null;
      peakRef = metadata.albumPeak ?? metadata.trackPeak ?? null;
    } else {
      rawGainDb = metadata.trackGainDb ?? metadata.albumGainDb ?? null;
      peakRef = metadata.trackPeak ?? metadata.albumPeak ?? null;
    }

    if (rawGainDb === null) {
      rawGainDb = config.fallbackGainDb ?? 0;
    }

    let scaledDb = rawGainDb * strength;
    let clippedLimited = false;

    if (config.preventClipping && peakRef && peakRef > 0) {
      const targetCeilingLinear = 0.944; // -0.5 dBFS safety ceiling
      const maxGainDbBeforeClip = 20 * Math.log10(targetCeilingLinear / peakRef);
      if (scaledDb > maxGainDbBeforeClip) {
        scaledDb = maxGainDbBeforeClip;
        clippedLimited = true;
      }
    }

    scaledDb = Math.max(-18, Math.min(12, Number(scaledDb.toFixed(2))));
    return {
      appliedDb: scaledDb,
      appliedLinear: dbToLinear(scaledDb),
      clippedLimited,
      sourceUsed: metadata.source,
    };
  }

  public markUpstreamApplied(trackKey: string): void {
    this.appliedTrackKeys.add(`applied-upstream:${trackKey}`);
  }

  public clearUpstreamFlags(): void {
    this.appliedTrackKeys.clear();
  }
}

export const replayGainCalculator = new ReplayGainCalculator();
