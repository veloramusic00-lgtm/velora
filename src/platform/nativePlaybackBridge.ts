import { registerPlugin } from '@capacitor/core';
import type { NativePlaybackState, NativeTrackPayload } from './platform.types';

export interface VeloraPlaybackPlugin {
  load(options: { track: NativeTrackPayload }): Promise<{ ok: boolean }>;
  setQueue(options: { tracks: NativeTrackPayload[]; currentTrackId?: string | null }): Promise<{ ok: boolean }>;
  play(): Promise<{ ok: boolean }>;
  pause(): Promise<{ ok: boolean }>;
  stop(): Promise<{ ok: boolean }>;
  seek(options: { positionSec: number }): Promise<{ ok: boolean }>;
  setPlaybackRate(options: { rate: number }): Promise<{ ok: boolean }>;
  setVolume(options: { volume: number }): Promise<{ ok: boolean }>;
  next(): Promise<{ ok: boolean }>;
  previous(): Promise<{ ok: boolean }>;
  getState(): Promise<NativePlaybackState>;
  addListener(eventName: 'veloraState', listener: (state: NativePlaybackState) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraError', listener: (error: { code: string; message: string; recoverable: boolean }) => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraNext', listener: () => void): Promise<{ remove: () => Promise<void> }>;
  addListener(eventName: 'veloraPrevious', listener: () => void): Promise<{ remove: () => Promise<void> }>;
}

const nativePlayback = registerPlugin<VeloraPlaybackPlugin>('VeloraPlayback');

export function isNativeAndroidPlaybackAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
  }).Capacitor;
  return Boolean(cap?.isNativePlatform?.() && cap.getPlatform?.() === 'android');
}

export async function nativeLoadTrack(track: NativeTrackPayload): Promise<boolean> {
  if (!isNativeAndroidPlaybackAvailable()) return false;
  try {
    const result = await nativePlayback.load({ track });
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

export function addNativePlaybackListener(
  eventName: 'veloraState' | 'veloraError' | 'veloraNext' | 'veloraPrevious',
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
