import type { AudioBackendId, AudioBackendInfo } from '../types/dsp.types';
import { isNativeAndroidPlaybackAvailable } from '../../platform/nativePlaybackBridge';

export interface NativeAudioBridge {
  isAvailable: () => boolean;
  getBackendLabel?: () => string;
  supportsExclusiveMode?: () => boolean;
}

declare global {
  interface Window {
    __TAURI_INTERNALS__?: unknown;
    __VELORA_NATIVE_AUDIO__?: NativeAudioBridge;
  }
}

export function detectAvailableBackends(): AudioBackendInfo[] {
  const hasWebAudio =
    typeof window !== 'undefined' &&
    Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    );

  const hasNativeBridge =
    typeof window !== 'undefined' &&
    Boolean(
      window.__VELORA_NATIVE_AUDIO__?.isAvailable() ||
        window.__TAURI_INTERNALS__
    );

  const exclusive =
    hasNativeBridge &&
    Boolean(window.__VELORA_NATIVE_AUDIO__?.supportsExclusiveMode?.());

  return [
    {
      id: 'browser-standard',
      label: 'Standard Browser Playback',
      available: typeof document !== 'undefined',
      exclusiveSupported: false,
      bitPerfectVerified: false,
      reason: 'HTMLMediaElement playback without active DSP graph; subject to OS mixer resampling.',
    },
    {
      id: 'browser-webaudio',
      label: 'Enhanced Web Audio DSP',
      available: hasWebAudio,
      exclusiveSupported: false,
      bitPerfectVerified: false,
      reason: hasWebAudio
        ? '32-bit float Web Audio API processing graph (10-band + Parametric EQ, Preamp, ReplayGain, Spectrum). Routed through OS audio mixer.'
        : 'Web Audio API unavailable in current runtime.',
    },
    {
      id: 'native-media3',
      label: 'Android Media3 / ExoPlayer',
      available: isNativeAndroidPlaybackAvailable(),
      exclusiveSupported: false,
      bitPerfectVerified: false,
      reason: isNativeAndroidPlaybackAvailable()
        ? 'AndroidX Media3 -> AudioTrack -> Android system audio policy; device-specific resampling may occur and exclusive/bit-perfect output is not exposed.'
        : 'Unavailable outside the Capacitor Android application.',
    },
    {
      id: 'native-tauri-bridge',
      label: 'Native Desktop WASAPI / ASIO',
      available: hasNativeBridge,
      exclusiveSupported: exclusive,
      bitPerfectVerified: exclusive,
      reason: hasNativeBridge
        ? 'Native desktop audio bridge attached.'
        : 'Unavailable in standard web browser runtime. Requires native Tauri/Rust wasapi+symphonia desktop host for exclusive DAC hardware locking.',
    },
  ];
}

export function resolveBackendSelection(requestedId: AudioBackendId): AudioBackendInfo {
  const list = detectAvailableBackends();
  const match = list.find((b) => b.id === requestedId);
  if (match && match.available) {
    return match;
  }
  return (
    list.find((b) => b.id === 'browser-webaudio' && b.available) ??
    list[0]
  );
}
