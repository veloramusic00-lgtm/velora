import { AlertTriangle, Usb } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { QualityBadge } from '../ui/QualityBadge';

export function DacInfoPanel() {
  const { activeOutputDevice } = usePlayer();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        className="v-card"
        style={{
          padding: 16,
          display: 'flex',
          alignItems: 'flex-start',
          gap: 12,
          borderColor: 'rgba(240, 199, 121, 0.35)',
        }}
      >
        <AlertTriangle size={20} color="var(--v-warning)" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--v-text-primary)' }}>Browser Hardware Limitation:</strong> Web browsers do not
          expose bit-exact USB DAC descriptors, hardware clock locks, or native sample-rate switching. Values below
          represent the selected VELORA demonstration profile unless native Android USB audio integration is built later.
        </div>
      </div>

      <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Usb size={20} color="var(--v-accent-soft)" />
            <h2 style={{ fontSize: 18, fontWeight: 600 }}>{activeOutputDevice.name}</h2>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <QualityBadge badge="Demo" />
            <span className="v-badge">{activeOutputDevice.connectionStatus}</span>
          </div>
        </div>

        <dl
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: 16,
          }}
        >
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Connection Type</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>{activeOutputDevice.connectionType}</dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Current Output Rate</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {activeOutputDevice.sampleRate}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Supported Sample Rates (Demo)</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {activeOutputDevice.supportedRates.join(', ')}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Supported Bit Depths (Demo)</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {activeOutputDevice.supportedBitDepths.join(', ')}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Supported Formats (Demo)</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {activeOutputDevice.supportedFormats.join(', ')}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Connection Status</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>{activeOutputDevice.connectionStatus}</dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
