import type { AudioCapabilitiesSnapshot } from '../types/audio.types';
import { probeCodecCapabilities } from './CodecSupport';
import {
  enumerateAudioOutputDevices,
  supportsAudioContextSetSinkId,
  supportsElementSetSinkId,
  supportsMediaDeviceEnumeration,
} from './OutputCapabilities';

export async function detectAudioCapabilities(
  activeSinkId: string,
  audioContextSampleRateHz: number | null
): Promise<AudioCapabilitiesSnapshot> {
  const webAudioSupported =
    typeof window !== 'undefined' &&
    Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    );

  const setSinkIdSupported = supportsElementSetSinkId();
  const audioContextSinkIdSupported = supportsAudioContextSetSinkId();
  const mediaDeviceEnumerationSupported = supportsMediaDeviceEnumeration();
  const codecs = probeCodecCapabilities();
  const outputDevices = await enumerateAudioOutputDevices(activeSinkId);

  const limitationSummary = setSinkIdSupported
    ? 'Browser mixing uses 32-bit float resampling at the OS output rate; ASIO/WASAPI exclusive bit-perfect hardware control is unavailable in standard web runtimes.'
    : 'This browser does not expose setSinkId() output device switching or hardware clock information; output routing follows the OS default device.';

  return {
    webAudioSupported,
    setSinkIdSupported,
    audioContextSinkIdSupported,
    mediaDeviceEnumerationSupported,
    audioContextSampleRateHz,
    activeSinkId: activeSinkId || 'default',
    codecs,
    outputDevices,
    limitationSummary,
  };
}
