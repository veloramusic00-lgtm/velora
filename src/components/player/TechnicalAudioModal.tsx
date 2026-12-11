import { usePlayer } from '../../context/PlayerContext';
import { DialogModal } from '../ui/DialogModal';
import { QualityBadge } from '../ui/QualityBadge';

export function TechnicalAudioModal() {
  const { isAudioInfoOpen, setAudioInfoOpen, currentTrack, activeOutputDevice } = usePlayer();

  if (!currentTrack) return null;

  const meta = currentTrack.audioMetadata;
  const rows: { label: string; value: string }[] = [
    { label: 'Codec', value: meta.codec || 'Unknown' },
    { label: 'Bit Depth', value: meta.bitDepth || 'Unknown' },
    { label: 'Sample Rate', value: meta.sampleRate || 'Unknown' },
    { label: 'Bitrate', value: meta.bitrate || 'Unknown' },
    { label: 'File Size', value: meta.fileSize || 'Unknown' },
    { label: 'Audio Source', value: meta.audioSource || 'Unknown' },
    { label: 'Output Device', value: activeOutputDevice.name },
    { label: 'Playback Format', value: meta.playbackFormat || 'Unknown' },
  ];

  return (
    <DialogModal
      open={isAudioInfoOpen}
      onClose={() => setAudioInfoOpen(false)}
      title="Technical Audio Information"
      maxWidth={540}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>{currentTrack.title}</div>
            <div style={{ fontSize: 12, color: 'var(--v-text-secondary)' }}>{currentTrack.artistName}</div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {meta.badges.map((badge) => (
              <QualityBadge key={badge} badge={badge} />
            ))}
            {meta.isDemonstration && <QualityBadge badge="Demo" />}
          </div>
        </div>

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
          {rows.map((row) => (
            <div key={row.label}>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)', marginBottom: 2 }}>{row.label}</dt>
              <dd className="tabular-nums" style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        <p style={{ fontSize: 12, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
          {meta.isDemonstration
            ? 'Demonstration values shown for frontend prototyping. VELORA never guesses missing bit depth or claims a compressed source is lossless.'
            : meta.notes || 'Read directly from browser-accessible file properties; unavailable fields are marked Unknown.'}
        </p>
      </div>
    </DialogModal>
  );
}
