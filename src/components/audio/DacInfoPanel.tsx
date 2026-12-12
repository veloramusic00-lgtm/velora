import { AlertTriangle, CheckCircle2, Usb, XCircle } from 'lucide-react';
import { usePlayer } from '../../context/PlayerContext';
import { isNativeAndroidPlaybackAvailable } from '../../platform/nativePlaybackBridge';

export function DacInfoPanel() {
  const { activeOutputDevice, audioCapabilities, nativeAudioDiagnostics } = usePlayer();

  if (isNativeAndroidPlaybackAvailable()) {
    const diagnostics = nativeAudioDiagnostics;
    const activeRoute = diagnostics?.activeOutputRoute.map((device) => device.name).join(', ');
    const outputDevices = diagnostics?.outputDevices ?? [];

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="v-card" style={{ padding: 16, display: 'flex', gap: 12 }}>
          <AlertTriangle size={20} color="var(--v-warning)" style={{ flexShrink: 0, marginTop: 2 }} />
          <div style={{ fontSize: 13, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
            <strong style={{ color: 'var(--v-text-primary)' }}>Android output transparency:</strong>{' '}
            Media3 sends PCM through Android AudioTrack and the system audio policy. Android controls the
            active hardware rate; this app cannot request exclusive output or verify bit-perfect delivery.
          </div>
        </div>

        <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Usb size={20} color="var(--v-accent-soft)" />
            <h2 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>Native Android output</h2>
          </div>
          <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 16 }}>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Active route</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics?.activeRouteKnown ? activeRoute || 'No active route reported' : 'Not exposed on this Android version'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Connected outputs</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics ? outputDevices.map((device) => device.name).join(', ') || 'None reported' : 'Reading Android audio devices…'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>USB audio device</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics
                  ? diagnostics.usbAudioDeviceConnected
                    ? 'Connected; Android route policy selects output'
                    : 'Not detected'
                  : 'Checking Android audio devices…'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Device-declared sample rates</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {outputDevices.flatMap((device) => device.supportedSampleRatesHz).length
                  ? [...new Set(outputDevices.flatMap((device) => device.supportedSampleRatesHz))]
                      .map((rate) => `${(rate / 1000).toFixed(1)} kHz`)
                      .join(', ')
                  : 'Not reported by the device API'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Device-declared channel counts</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {[...new Set(outputDevices.flatMap((device) => device.supportedChannelCounts))]
                  .map((count) => `${count} ch`)
                  .join(', ') || 'Not reported by the device API'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Device-declared encodings</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {[...new Set(outputDevices.flatMap((device) => device.supportedEncodings))]
                  .join(', ') || 'Not reported by the device API'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>AudioTrack native output rate</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics?.audioTrackNativeOutputSampleRateHz
                  ? `${(diagnostics.audioTrackNativeOutputSampleRateHz / 1000).toFixed(1)} kHz (platform default capability; not active stream rate)`
                  : 'Not reported'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>AudioTrack Buffer Probe</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics?.audioTrackSystemDefaultStereoPcm16MinBufferBytes
                  ? `${diagnostics.audioTrackSystemDefaultStereoPcm16MinBufferBytes} bytes (default route, stereo PCM16; not USB-specific)`
                  : 'Not reported'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Current output rate / configuration</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                {diagnostics?.currentOutputConfiguration ?? 'Unavailable from Android Media3 APIs'}
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Routing / exclusive output</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14 }}>
                Android-managed route; exclusive output unsupported
              </dd>
            </div>
            <div>
              <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Bit-perfect verification</dt>
              <dd style={{ margin: '2px 0 0', fontSize: 14, color: 'var(--v-warning)' }}>
                Not verified; system mixing or resampling may occur
              </dd>
            </div>
          </dl>
          {diagnostics?.resamplingLimitation && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--v-text-secondary)', lineHeight: 1.5 }}>
              {diagnostics.resamplingLimitation} {diagnostics.usbRouting}
            </p>
          )}
        </section>

        {diagnostics && (
          <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h3 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Android codec and container support</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10 }}>
              {diagnostics.codecs.map((codec) => {
                const supported = codec.media3ContainerExtractorAvailable && codec.platformDecoderAvailable;
                return (
                  <div key={`${codec.format}-${codec.container}`} style={{ padding: '10px 12px', border: '1px solid var(--v-border-subtle)', borderRadius: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{codec.format}</strong>
                      {supported ? <CheckCircle2 size={16} color="var(--v-accent-soft)" /> : <XCircle size={16} color="var(--v-warning)" />}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)', marginTop: 4 }}>
                      {codec.container}: {codec.media3ContainerExtractorAvailable ? 'Media3 extractor available' : 'Media3 extractor unavailable'}
                      {' • '}
                      {codec.platformDecoderAvailable ? 'Android decoder found' : 'No Android decoder found'}
                    </div>
                    {codec.platformDecoderNames.length > 0 && (
                      <div style={{ fontSize: 10, color: 'var(--v-text-muted)', marginTop: 4 }}>
                        {codec.platformDecoderNames.join(', ')}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    );
  }

  const mixRateLabel = audioCapabilities?.audioContextSampleRateHz
    ? `${(audioCapabilities.audioContextSampleRateHz / 1000).toFixed(1).replace(/\.0$/, '')} kHz (AudioContext mix)`
    : 'Not initialized (starts on first playback)';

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
          <strong style={{ color: 'var(--v-text-primary)' }}>Browser Hardware &amp; DAC Transparency:</strong> Web
          browsers do not expose USB Audio Class 2.0 descriptors, ASIO/WASAPI exclusive locks, hardware DAC clock rates,
          or bit-perfect bypass. VELORA reports only verified browser APIs (`AudioContext`, `setSinkId()`, and codecs).
        </div>
      </div>

      <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Usb size={20} color="var(--v-accent-soft)" />
            <h2 style={{ fontSize: 18, fontWeight: 600 }}>{activeOutputDevice.name}</h2>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="v-badge">
              {audioCapabilities?.setSinkIdSupported ? 'setSinkId Supported' : 'OS Default Route Only'}
            </span>
            <span className="v-badge">{activeOutputDevice.connectionStatus}</span>
          </div>
        </div>

        <dl
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: 16,
          }}
        >
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Output Routing Mode</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>{activeOutputDevice.connectionType}</dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Web Audio Mix Rate</dt>
            <dd className="tabular-nums" style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {mixRateLabel}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Browser Internal Precision</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>32-bit float DSP + safety limiter</dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Exclusive Mode / Bit-Perfect</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500, color: 'var(--v-warning)' }}>
              Unsupported in web browsers
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>Device Enumeration API</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {audioCapabilities?.mediaDeviceEnumerationSupported ? 'Available' : 'Unavailable'}
            </dd>
          </div>
          <div>
            <dt style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>AudioContext.setSinkId()</dt>
            <dd style={{ margin: '2px 0 0', fontSize: 14, fontWeight: 500 }}>
              {audioCapabilities?.audioContextSinkIdSupported ? 'Supported' : 'Unsupported'}
            </dd>
          </div>
        </dl>
      </section>

      {audioCapabilities && (
        <section className="v-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h3 style={{ fontSize: 16, fontWeight: 600 }}>Browser Native Codec Decoding Matrix</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
            {audioCapabilities.codecs.map((codec) => {
              const supported = codec.nativeSupport !== 'unsupported';
              return (
                <div
                  key={codec.format}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 12,
                    border: '1px solid var(--v-border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{codec.format}</div>
                    <div style={{ fontSize: 11, color: 'var(--v-text-muted)' }}>
                      {codec.isLossless ? 'Lossless' : 'Lossy'} • {codec.nativeSupport}
                    </div>
                  </div>
                  {supported ? (
                    <CheckCircle2 size={16} color="var(--v-accent-soft)" />
                  ) : (
                    <XCircle size={16} color="var(--v-warning)" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
