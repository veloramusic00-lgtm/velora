import { usePlayer } from '../../context/PlayerContext';
import { formatFileSize } from '../../utils/format';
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

  const sourceRows: { label: string; value: string }[] = [
    { label: 'Format / Codec', value: verified?.codec ?? meta.codec ?? 'Unknown' },
    {
      label: 'Sample Rate',
      value: verified?.sampleRateHz
        ? `${(verified.sampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz`
        : meta.sampleRate || 'Unknown',
    },
    {
      label: 'Bit Depth',
      value: verified?.bitDepth ? `${verified.bitDepth}-bit` : meta.bitDepth || 'Unknown',
    },
    {
      label: 'Channels',
      value: verified?.channels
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
      value: verified?.bitrateKbps ? `${verified.bitrateKbps} kbps` : meta.bitrate || 'Unknown',
    },
    {
      label: 'File Size',
      value: verified?.fileSizeBytes
        ? formatFileSize(verified.fileSizeBytes)
        : meta.fileSize || 'Unknown',
    },
    { label: 'Container / Format', value: verified?.container ?? (meta.playbackFormat || 'Unknown') },
    {
      label: 'Header Verification',
      value:
        verified?.verifiedBySignature || meta.verifiedBySignature
          ? 'Verified by binary magic header'
          : meta.isDemonstration
            ? 'Metadata only (no audio stream attached)'
            : 'Extension / MIME metadata',
    },
  ];

  const outputRateHz = verified?.outputSampleRateHz ?? audioCapabilities?.audioContextSampleRateHz ?? null;
  const outputRows: { label: string; value: string }[] = [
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
    {
      label: 'Bit-Perfect Hardware Lock',
      value: 'False (Browser OS Mixer Active)',
    },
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
            Browser Output &amp; Processing Path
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

        <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
          {meta.isDemonstration
            ? 'Catalogue entry without an attached playable stream URL. Load a local FLAC, WAV, or MP3 file to inspect and play real audio headers.'
            : verified?.notes || meta.notes || 'Source properties are parsed from file headers; output hardware clock rate remains browser/OS-managed.'}
        </p>
      </div>
    </DialogModal>
  );
}
