import type { AudioOutputDeviceInfo } from '../types/audio.types';

export function supportsElementSetSinkId(): boolean {
  if (typeof document === 'undefined') return false;
  const audio = document.createElement('audio') as HTMLAudioElement & { setSinkId?: unknown };
  return typeof audio.setSinkId === 'function';
}

export function supportsAudioContextSetSinkId(): boolean {
  if (typeof window === 'undefined') return false;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;
  return typeof (AudioCtx.prototype as AudioContext & { setSinkId?: unknown }).setSinkId === 'function';
}

export function supportsMediaDeviceEnumeration(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices) &&
    typeof navigator.mediaDevices.enumerateDevices === 'function'
  );
}

export async function enumerateAudioOutputDevices(
  activeSinkId: string
): Promise<AudioOutputDeviceInfo[]> {
  if (!supportsMediaDeviceEnumeration()) {
    return [
      {
        deviceId: 'default',
        label: 'System Default Output (Browser Managed)',
        kind: 'audiooutput',
        isDefault: true,
        isCurrent: activeSinkId === 'default' || !activeSinkId,
        isRealBrowserDevice: false,
      },
    ];
  }

  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const outputs = devices.filter((d) => d.kind === 'audiooutput');
    if (outputs.length === 0) {
      return [
        {
          deviceId: 'default',
          label: 'System Default Output (Labels hidden until audio/media permission)',
          kind: 'audiooutput',
          isDefault: true,
          isCurrent: true,
          isRealBrowserDevice: false,
        },
      ];
    }

    return outputs.map((dev, index) => ({
      deviceId: dev.deviceId || `output-${index}`,
      label:
        dev.label ||
        (dev.deviceId === 'default'
          ? 'System Default Audio Output'
          : `Audio Output Device ${index + 1}`),
      kind: 'audiooutput',
      isDefault: dev.deviceId === 'default' || index === 0,
      isCurrent: activeSinkId ? dev.deviceId === activeSinkId : index === 0,
      isRealBrowserDevice: true,
    }));
  } catch {
    return [
      {
        deviceId: 'default',
        label: 'System Default Audio Output',
        kind: 'audiooutput',
        isDefault: true,
        isCurrent: true,
        isRealBrowserDevice: false,
      },
    ];
  }
}
