import { usePlayer } from '../../context/PlayerContext';
import { formatFileSize } from '../../utils/format';
import { isNativeAndroidPlaybackAvailable } from '../../platform/nativePlaybackBridge';
import { DialogModal } from '../ui/DialogModal';
import { QualityBadge } from '../ui/QualityBadge';

export function TechnicalAudioModal() {
  const {
    isAudioInfoOpen,
    setAudioInfoOpen,
    inspectedTrack,
    currentTrack,
    activeOutputDevice,
    verifiedAudioProperties,
    eqState,
    audioCapabilities,
    nativeAudioDiagnostics,
    getDiagnosticSnapshot,
  } = usePlayer();

  const targetTrack = inspectedTrack ?? currentTrack;
  if (!targetTrack) return null;

  const meta = targetTrack.audioMetadata;
  const verified =
    (targetTrack.id === currentTrack?.id ? verifiedAudioProperties : null) ??
    targetTrack.audioProperties ??
    null;
  const diag = getDiagnosticSnapshot();
  const nativePlayback = isNativeAndroidPlaybackAvailable();
  const nativeSource =
    nativePlayback && targetTrack.id === currentTrack?.id
      ? nativeAudioDiagnostics?.sourceQuality
      : null;
  const nativeSourceActive = nativePlayback && targetTrack.id === currentTrack?.id;

  const sourceRows: { label: string; value: string }[] = [
    {
      label: 'Format / Codec',
      value: nativeSourceActive
        ? nativeSource?.codec ?? 'Unknown (Media3 has not reported it)'
        : verified?.codec ?? meta.codec ?? 'Unknown',
    },
    {
      label: 'Sample Rate',
      value: nativeSourceActive
        ? nativeSource?.sampleRateHz
          ? `${(nativeSource.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`
          : 'Unknown'
        : verified?.sampleRateHz
          ? `${(verified.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`
          : meta.sampleRate || 'Unknown',
    },
    {
      label: 'Bit Depth',
      value: nativeSourceActive
        ? nativeSource?.bitDepth
          ? `${nativeSource.bitDepth}-bit`
          : 'Unknown (decoder did not expose source PCM depth)'
        : verified?.bitDepth
          ? `${verified.bitDepth}-bit`
          : meta.bitDepth || 'Unknown',
    },
    {
      label: 'Channels',
      value: nativeSourceActive
        ? nativeSource?.channels
          ? nativeSource.channels === 2
            ? '2 (Stereo)'
            : nativeSource.channels === 1
              ? '1 (Mono)'
              : `${nativeSource.channels}`
          : 'Unknown'
        : verified?.channels
        ? verified.channels === 2
          ? '2 (Stereo)'
          : verified.channels === 1
            ? '1 (Mono)'
            : `${verified.channels}`
        : meta.channels
          ? `${meta.channels}`
          : 'Unknown',
    },
    {
      label: 'Bitrate',
      value: nativeSourceActive
        ? nativeSource?.bitrateBps
          ? `${Math.round(nativeSource.bitrateBps / 1000)} kbps`
          : 'Unknown from Media3 input format'
        : verified?.bitrateKbps
          ? `${verified.bitrateKbps} kbps`
          : meta.bitrate || 'Unknown',
    },
    {
      label: 'File Size',
      value: verified?.fileSizeBytes
        ? formatFileSize(verified.fileSizeBytes)
        : meta.fileSize || 'Unknown',
    },
    {
      label: 'Container / Format',
      value: nativeSourceActive
        ? nativeSource?.container ?? 'Unknown (extractor did not report it)'
        : verified?.container ?? (meta.playbackFormat || 'Unknown'),
    },
    ...(nativePlayback
      ? [{
          label: 'Media3 Decoder',
          value: nativeSource?.decoder ?? 'Unknown (decoder not reported yet)',
        }]
      : []),
    {
      label: 'Duration',
      value: nativeSourceActive
        ? nativeSource?.durationSec
          ? `${Math.floor(nativeSource.durationSec / 60)}:${String(Math.floor(nativeSource.durationSec % 60)).padStart(2, '0')}`
          : 'Unknown'
        : verified?.durationSec
          ? `${Math.floor(verified.durationSec / 60)}:${String(Math.floor(verified.durationSec % 60)).padStart(2, '0')}`
          : `${Math.floor(targetTrack.durationSec / 60)}:${String(Math.floor(targetTrack.durationSec % 60)).padStart(2, '0')}`,
    },
    {
      label: 'Header Verification',
      value:
        nativeSourceActive
          ? nativeSource?.evidence ?? 'Waiting for Media3 to parse the stream.'
          : verified?.verifiedBySignature || meta.verifiedBySignature
          ? 'Verified by binary magic header'
          : meta.isDemonstration
            ? 'Metadata only (no audio stream attached)'
            : 'Extension / MIME metadata',
    },
  ];

  const outputRateHz = verified?.outputSampleRateHz ?? audioCapabilities?.audioContextSampleRateHz ?? null;
  const outputRows: { label: string; value: string }[] = nativePlayback
    ? [
        { label: 'Playback Backend', value: 'AndroidX Media3 / ExoPlayer' },
        {
          label: 'Active Route',
          value: nativeAudioDiagnostics?.activeRouteKnown
            ? nativeAudioDiagnostics.activeOutputRoute.map((device) => device.name).join(', ') || 'No route reported'
            : 'Active route API unavailable',
        },
        {
          label: 'Output Path',
          value: nativeAudioDiagnostics?.outputPath ?? 'Media3 → Android AudioTrack → Android system audio policy',
        },
        {
          label: 'AudioTrack Native Rate',
          value: nativeAudioDiagnostics?.audioTrackNativeOutputSampleRateHz
            ? `${nativeAudioDiagnostics.audioTrackNativeOutputSampleRateHz} Hz (platform default, not stream rate)`
            : 'Not reported',
        },
        { label: 'Current Output Rate', value: 'Unknown; Android/AudioTrack does not expose active stream rate here' },
        { label: 'Application DSP', value: 'EQ, ReplayGain, preamp, limiter and crossfade are not applied by the native player' },
        {
          label: 'Purist Mode',
          value: nativeAudioDiagnostics
            ? nativeAudioDiagnostics.puristMode
              ? 'Enabled; native playback speed forced to 1x'
              : 'Disabled; no application DSP is applied by the native player'
            : 'Status unavailable',
        },
        { label: 'Exclusive / Bit-Perfect', value: 'Unsupported / not verified on hardware' },
      ]
    : [
        { label: 'Playback Backend', value: diag.activeBackend.label },
        { label: 'Output Device', value: activeOutputDevice.name },
        {
          label: 'AudioContext Mix Rate',
          value: outputRateHz
            ? `${(outputRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz (OS Mixer)`
            : 'Not independently verified',
        },
        { label: 'Processing Path', value: verified?.outputBitDepthLabel ?? '32-bit float (Browser Web Audio mix)' },
        {
          label: 'Equalizer Routing',
          value: eqState.enabled
            ? `10-Band EQ${diag.parametricActiveCount > 0 ? ` + ${diag.parametricActiveCount} Parametric` : ''}`
            : diag.parametricActiveCount > 0
              ? `${diag.parametricActiveCount} Parametric Filters Active`
              : 'True Bypass',
        },
        {
          label: 'Preamp & Normalization',
          value: `Preamp ${diag.preampDb > 0 ? '+' : ''}${diag.preampDb} dB • RG ${diag.replayGainAppliedDb > 0 ? '+' : ''}${diag.replayGainAppliedDb} dB`,
        },
        { label: 'Bit-Perfect Hardware Lock', value: 'False (Browser OS Mixer Active)' },
      ];

  return (
    <DialogModal
      open={isAudioInfoOpen}
      onClose={() => setAudioInfoOpen(false)}
      title="Technical Audio Information"
      maxWidth={560}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{targetTrack.title}</div>
            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>{targetTrack.artistName}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {meta.badges.map((badge) => (
              <QualityBadge key={badge} badge={badge} />
            ))}
          </div>
        </div>

        <div>
          <h3 style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Source File Properties
          </h3>
          <dl
            className="v-card"
            style={{
              margin: 0,
              padding: 16,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px 16px',
            }}
          >
            {sourceRows.map((row) => (
              <div key={row.label}>
                <dt style={{ fontSize: 11, color: 'var(--v-text-muted)', marginBottom: 2 }}>{row.label}</dt>
                <dd className="tabular-nums" style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div>
          <h3 style={{ fontSize: 12, fontWeight: 600, color: 'var(--v-text-muted)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            {nativePlayback ? 'Android Output & Processing Path' : 'Browser Output & Processing Path'}
          </h3>
          <dl
            className="v-card"
            style={{
              margin: 0,
              padding: 16,
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '12px 16px',
            }}
          >
            {outputRows.map((row) => (
              <div key={row.label}>
                <dt style={{ fontSize: 11, color: 'var(--v-text-muted)', marginBottom: 2 }}>{row.label}</dt>
                <dd className="tabular-nums" style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div style={{ fontSize: 12, color: 'var(--v-text-secondary)', lineHeight: 1.5, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {(meta.audioSource || targetTrack.licenseName) && (
            <div>
              <strong style={{ color: 'var(--v-text-primary)' }}>Credits &amp; Rights: </strong>
              {[meta.audioSource, targetTrack.licenseName].filter(Boolean).join(' • ')}
              {targetTrack.licenseUrl && (
                <>
                  {' '}
                  <a href={targetTrack.licenseUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--v-accent-soft)' }}>
                    License details
                  </a>
                </>
              )}
            </div>
          )}
          <p style={{ margin: 0 }}>
            {meta.isDemonstration
              ? 'No playable audio stream is attached to this entry. Import a local FLAC, WAV, or MP3 file to inspect and play real audio headers.'
              : verified?.notes ||
                meta.notes ||
                (nativePlayback
                  ? 'Native source values come from the Media3 input Format after stream parsing; unknown values are left unknown. Android may mix or resample output.'
                  : 'Source properties are parsed from file headers; output hardware clock rate remains browser/OS-managed.')}
          </p>
        </div>
      </div>
    </DialogModal>
  );
}
