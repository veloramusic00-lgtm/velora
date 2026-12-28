import type { AudioQualityReport } from '../../music/quality/Quality.types';
import type { Track } from '../../types/velora';
import type { PlaybackEngineState, VerifiedTrackAudioProperties } from '../types/audio.types';
import type { AudioBackendInfo, AudioDiagnosticSnapshot, DspRuntimeConfig, ReplayGainMetadata } from '../types/dsp.types';

export function buildAudioDiagnosticSnapshot(params: {
  track: Track | null;
  engineState: PlaybackEngineState;
  qualityReport: AudioQualityReport | null;
  verifiedProperties: VerifiedTrackAudioProperties | null;
  activeBackend: AudioBackendInfo;
  dspConfig: DspRuntimeConfig;
  eqEnabled: boolean;
  replayGainAppliedDb: number;
  replayGainMetadata: ReplayGainMetadata;
}): AudioDiagnosticSnapshot {
  const { track, engineState, qualityReport, verifiedProperties, activeBackend, dspConfig } = params;
  const meta = track?.audioMetadata;
  const activeParametric = !dspConfig.puristMode && dspConfig.parametricEnabled
    ? dspConfig.parametricBands.filter((b) => b.enabled).length
    : 0;
  const dspActive =
    !dspConfig.puristMode &&
    (params.eqEnabled ||
      activeParametric > 0 ||
      Math.abs(dspConfig.preampDb) > 0.01 ||
      Math.abs(params.replayGainAppliedDb) > 0.01);

  const sampleRateHz =
    verifiedProperties?.sampleRateHz ??
    qualityReport?.verifiedProperties.sampleRateHz ??
    meta?.sampleRateHz ??
    null;
  const bitDepth =
    verifiedProperties?.bitDepth ??
    qualityReport?.verifiedProperties.bitDepth ??
    meta?.bitDepthNum ??
    null;
  const bitrateKbps =
    verifiedProperties?.bitrateKbps ??
    qualityReport?.reportedProperties.bitrateKbps ??
    null;
  const channels =
    verifiedProperties?.channels ??
    qualityReport?.reportedProperties.channels ??
    meta?.channels ??
    null;

  const outputSampleRateHz = verifiedProperties?.outputSampleRateHz ?? null;
  const reportedQuality =
    qualityReport?.qualityLabel ??
    (meta?.isDemonstration ? 'Seeded Demonstration Track' : meta?.codec ?? 'Unknown');

  const verifiedQuality =
    verifiedProperties?.verifiedBySignature || qualityReport?.verifiedBySignature
      ? qualityReport
        ? qualityReport.qualityLabel
        : `${verifiedProperties?.codec ?? meta?.codec} (Verified Container)`
      : 'Unverified (metadata / remote stream)';

  const transparencyNotes: string[] = [];
  if (dspConfig.puristMode) {
    transparencyNotes.push(
      'Purist Mode bypasses VELORA EQ, ReplayGain, preamp, and optional DSP; Android/browser system mixing and resampling may still apply.'
    );
  }
  if (!activeBackend.bitPerfectVerified) {
    transparencyNotes.push(
      'Browser Web Audio mixes at 32-bit float and delegates hardware sample-rate control to the operating system mixer.'
    );
  }
  if (
    sampleRateHz !== null &&
    outputSampleRateHz !== null &&
    sampleRateHz > 0 &&
    outputSampleRateHz > 0 &&
    sampleRateHz !== outputSampleRateHz
  ) {
    transparencyNotes.push(
      `Browser/OS output resampling detected: source is ${(sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz while output AudioContext runs at ${(outputSampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz.`
    );
  }
  if (dspActive) {
    transparencyNotes.push(
      `Signal passes through active browser DSP stages (${[
        params.eqEnabled ? '10-Band EQ' : null,
        activeParametric > 0 ? `${activeParametric} Parametric bands` : null,
        Math.abs(dspConfig.preampDb) > 0.01 ? `Preamp ${dspConfig.preampDb > 0 ? '+' : ''}${dspConfig.preampDb} dB` : null,
        Math.abs(params.replayGainAppliedDb) > 0.01 ? `ReplayGain ${params.replayGainAppliedDb > 0 ? '+' : ''}${params.replayGainAppliedDb} dB` : null,
      ]
        .filter(Boolean)
        .join(', ')}).`
    );
  } else {
    transparencyNotes.push('All EQ/Preamp DSP filters are in true bypass mode.');
  }

  return {
    trackId: track?.id ?? null,
    trackTitle: track?.title ?? 'No active track',
    artistName: track?.artistName ?? '—',
    albumTitle: track?.albumTitle ?? '—',
    sourceProvider: meta?.audioSource ?? 'VELORA Catalogue',
    sourceFormat: verifiedProperties?.container ?? meta?.playbackFormat ?? 'Unknown',
    codec: verifiedProperties?.codec ?? meta?.codec ?? 'Unknown',
    sampleRateHz,
    bitDepth,
    bitrateKbps,
    channels,
    durationSec: engineState.durationSec || track?.durationSec || 0,
    fileSizeBytes: verifiedProperties?.fileSizeBytes ?? meta?.fileSizeBytes ?? null,
    reportedQuality,
    verifiedQuality,
    outputSampleRateHz,
    outputBitDepthLabel:
      verifiedProperties?.outputBitDepthLabel ?? '32-bit float (OS Mixer / Browser Web Audio)',
    activeBackend,
    dspActive,
    eqEnabled: params.eqEnabled,
    parametricActiveCount: activeParametric,
    preampDb: dspConfig.preampDb,
    limiterEnabled: dspConfig.limiterEnabled,
    replayGainAppliedDb: params.replayGainAppliedDb,
    replayGainSource: params.replayGainMetadata.source,
    qualityReport,
    isBitPerfect: false,
    transparencyNotes,
  };
}
