import { Bluetooth, CheckCircle2, Headphones, RefreshCw, Speaker, Usb } from 'lucide-react';
import { useEffect, useState } from 'react';
import { usePlayer } from '../../context/PlayerContext';
import { QualityBadge } from '../ui/QualityBadge';
import {
  nativeGetAudioDevices,
  nativeRequestBluetoothPermission,
  type NativeDeviceSnapshot,
} from '../../platform/nativeDeviceBridge';

export function OutputDevicesPanel() {
  const {
    outputDevices,
    activeOutputDevice,
    selectOutputDevice,
    audioCapabilities,
    refreshAudioCapabilities,
  } = usePlayer();
  const [refreshing, setRefreshing] = useState(false);
  const [nativeDevices, setNativeDevices] = useState<NativeDeviceSnapshot | null>(null);

  useEffect(() => {
    let active = true;
    void nativeGetAudioDevices().then((snapshot) => {
      if (active) setNativeDevices(snapshot);
    });
    return () => {
      active = false;
    };
  }, []);

  const getIcon = (kind: (typeof outputDevices)[number]['kind']) => {
    if (kind === 'usb-dac') return Usb;
    if (kind === 'bluetooth') return Bluetooth;
    if (kind === 'wired') return Headphones;
    return Speaker;
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAudioCapabilities();
      setNativeDevices(await nativeGetAudioDevices());
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {nativeDevices && (
        <div className="v-card" style={{ padding: 14, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Android audio routing</strong>
              <div style={{ color: 'var(--v-text-secondary)', marginTop: 4 }}>
                {nativeDevices.message ??
                  `${nativeDevices.devices.length} output device${nativeDevices.devices.length === 1 ? '' : 's'} detected. ${nativeDevices.bluetoothEnabled ? 'Bluetooth is enabled.' : 'Bluetooth is unavailable or disabled.'}`}
              </div>
            </div>
            {!nativeDevices.permissionGranted && (
              <button
                type="button"
                className="v-btn v-btn--secondary"
                onClick={() => void nativeRequestBluetoothPermission().then(() => {
                  void nativeGetAudioDevices().then(setNativeDevices);
                })}
              >
                <Bluetooth size={14} /> Enable Device Discovery
              </button>
            )}
          </div>
          {nativeDevices.devices.map((device) => (
            <div key={device.id} className="v-pill" style={{ marginTop: 8, marginRight: 6 }}>
              {device.bluetooth ? <Bluetooth size={12} /> : device.usb ? <Usb size={12} /> : <Speaker size={12} />}
              <span style={{ marginLeft: 6 }}>{device.name}</span>
            </div>
          ))}
        </div>
      )}
      <div
        className="v-card"
        style={{
          padding: 14,
          fontSize: 13,
          color: 'var(--v-text-secondary)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ flex: 1, minWidth: 240 }}>
          <strong style={{ color: 'var(--v-warning)' }}>Browser Audio Output Capabilities:</strong>{' '}
          {audioCapabilities?.limitationSummary ??
            'Probing browser audio output routing and MediaDevices enumeration...'}
        </div>
        <button
          type="button"
          className="v-pill"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}
        >
          <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
          Refresh Devices
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 12 }}>
        {outputDevices.map((dev) => {
          const Icon = getIcon(dev.kind);
          const selected = dev.id === activeOutputDevice.id;
          return (
            <button
              key={dev.id}
              type="button"
              onClick={() => selectOutputDevice(dev.id)}
              aria-pressed={selected}
              className="v-card v-card--interactive"
              style={{
                padding: 16,
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                borderColor: selected ? 'var(--v-accent)' : undefined,
                backgroundColor: selected ? 'var(--v-accent-surface)' : undefined,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
                  <Icon size={18} color={selected ? 'var(--v-accent-soft)' : 'currentColor'} />
                  {dev.name}
                </span>
                {selected && <CheckCircle2 size={17} color="var(--v-accent-soft)" />}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <span className="v-badge">
                  {dev.isDemonstration ? 'Fallback Route' : 'Browser Enumerated'}
                </span>
                <span className="v-badge">{selected ? 'Selected' : dev.connectionStatus}</span>
                <QualityBadge
                  badge={audioCapabilities?.setSinkIdSupported ? 'Lossless' : 'AAC'}
                />
              </div>

              <div className="tabular-nums" style={{ fontSize: 12, color: 'var(--v-text-secondary)', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span>Routing: {dev.connectionType}</span>
                <span>Format: {dev.outputFormat}</span>
                <span>Mix Rate / Depth: {dev.sampleRate} • {dev.bitDepth}</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
