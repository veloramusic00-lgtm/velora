import { registerPlugin } from '@capacitor/core';
import type {
  NativeAudioDiagnostics,
  NativePlaybackState,
  NativeTrackPayload,
} from './platform.types';

export interface VeloraPlaybackPlugin {
  load(options: {
    track: NativeTrackPayload;
    positionSec?: number;
    autoplay?: boolean;
  }): Promise<{ ok: boolean }>;
  setQueue(options: { tracks: NativeTrackPayload[]; currentTrackId?: string | null }): Promise<{ ok: boolean }>;
  appendQueue(options: { tracks: NativeTrackPayload[]; currentTrackId: string }): Promise<{ ok: boolean }>;
  play(): Promise<{ ok: boolean }>;
  pause(): Promise<{ ok: boolean }>;
  stop(): Promise<{ ok: boolean }>;
  seek(options: { positionSec: number }): Promise<{ ok: boolean }>;
  setPlaybackRate(options: { rate: number }): Promise<{ ok: boolean }>;
  setVolume(options: { volume: number }): Promise<{ ok: boolean }>;
  setShuffle(options: { enabled: boolean }): Promise<{ ok: boolean }>;
  setRepeat(options: { mode: 'off' | 'one' | 'all' }): Promise<{ ok: boolean }>;
  next(): Promise<{ ok: boolean }>;
  previous(): Promise<{ ok: boolean }>;
  getState(): Promise<NativePlaybackState>;
  setPuristMode(options: { enabled: boolean }): Promise<{ ok: boolean }>;
  getAudioDiagnostics(): Promise<NativeAudioDiagnostics>;
  addListener(
    eventName: 'veloraState',
    listener: (state: NativePlaybackState) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'veloraError',
    listener: (error: { code: string; message: string; recoverable: boolean }) => void
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraNext', listener: () => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraPrevious', listener: () => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraOutputChanged', listener: () => void): Promise<{ remove: () => Promise<void> }>;
}

const nativePlayback = registerPlugin<VeloraPlaybackPlugin>('VeloraPlayback');

export function isNativeAndroidPlaybackAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android');
}

export async function nativeLoadTrack(
  track: NativeTrackPayload,
  options: { positionSec?: number; autoplay?: boolean } = {}
): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  try {
    const result = await nativePlayback.load({ track, ...options });
    return result.ok;
  } catch {
    return false;
  }
}

export async function nativeAppendQueue(
  tracks: NativeTrackPayload[],
  currentTrackId: string
): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  try {
    const result = await nativePlayback.appendQueue({ tracks, currentTrackId });
    return result.ok;
  } catch {
    return false;
  }
}

export async function nativeSetQueue(tracks: NativeTrackPayload[], currentTrackId?: string | null): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  try {
    const result = await nativePlayback.setQueue({ tracks, currentTrackId });
    return result.ok;
  } catch {
    return false;
  }
}

export async function nativePlay(): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.play()).ok;
}

export async function nativePause(): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.pause()).ok;
}

export async function nativeStop(): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.stop()).ok;
}

export async function nativeSeek(positionSec: number): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.seek({ positionSec })).ok;
}

export async function nativeSetPlaybackRate(rate: number): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.setPlaybackRate({ rate })).ok;
}

export async function nativeSetVolume(volume: number): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.setVolume({ volume })).ok;
}

export async function nativeSetShuffle(enabled: boolean): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.setShuffle({ enabled })).ok;
}

export async function nativeSetRepeat(mode: 'off' | 'one' | 'all'): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.setRepeat({ mode })).ok;
}

export async function nativeNext(): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.next()).ok;
}

export async function nativePrevious(): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  return (await nativePlayback.previous()).ok;
}

export async function nativeGetState(): Promise<NativePlaybackState | null> {
  if (!isNativeAndroidPlaybackAvailable()) return null;
  try {
    return await nativePlayback.getState();
  } catch {
    return null;
  }
}

export async function nativeSetPuristMode(enabled: boolean): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  try {
    const result = await nativePlayback.setPuristMode({ enabled });
    return result.ok;
  } catch {
    return false;
  }
}

export async function nativeGetAudioDiagnostics(): Promise<NativeAudioDiagnostics | null> {
  if (!isNativeAndroidPlaybackAvailable()) return null;
  try {
    return await nativePlayback.getAudioDiagnostics();
  } catch {
    return null;
  }
}

export function addNativePlaybackListener(
  eventName: 'veloraState' | 'veloraError' | 'veloraNext' | 'veloraPrevious' | 'veloraOutputChanged',
  listener: (event: unknown) => void
): Promise<{ remove: () => Promise<void> }> {
  const listenerRegistrar = nativePlayback as unknown as {
    addListener: (
      eventName: string,
      listener: (event: unknown) => void
    ) => Promise<{ remove: () => Promise<void> }>;
  };
  return listenerRegistrar.addListener(eventName, listener);
}
