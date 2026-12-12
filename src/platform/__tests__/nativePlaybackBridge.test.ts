import { beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMocks = vi.hoisted(() => ({
  load: vi.fn(async () => ({ ok: true })),
  setQueue: vi.fn(async () => ({ ok: true })),
  play: vi.fn(async () => ({ ok: true })),
  pause: vi.fn(async () => ({ ok: true })),
  stop: vi.fn(async () => ({ ok: true })),
  seek: vi.fn(async () => ({ ok: true })),
  setPlaybackRate: vi.fn(async () => ({ ok: true })),
  setVolume: vi.fn(async () => ({ ok: true })),
  next: vi.fn(async () => ({ ok: true })),
  previous: vi.fn(async () => ({ ok: true })),
  getState: vi.fn(async () => ({
    status: 'playing',
    trackId: 'trk-native',
    currentTimeSec: 12,
    durationSec: 180,
    bufferedEndSec: 45,
    playbackRate: 1,
    isPlaying: true,
    isLoading: false,
    isBuffering: false,
    errorCode: null,
    errorMessage: null,
  })),
  addListener: vi.fn(async () => ({ remove: vi.fn(async () => {}) })),
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: vi.fn(() => pluginMocks),
}));

import {
  isNativeAndroidPlaybackAvailable,
  nativeLoadTrack,
  nativeSetQueue,
  nativePlay,
  nativeSeek,
  nativeSetPlaybackRate,
  nativeSetVolume,
  nativeGetState,
  addNativePlaybackListener,
} from '../nativePlaybackBridge';

describe('VELORA native Android playback bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports native availability only for an Android Capacitor shell', () => {
    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    expect(isNativeAndroidPlaybackAvailable()).toBe(false);

    (window as unknown as {
      Capacitor: { isNativePlatform: () => boolean; getPlatform: () => string };
    }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    expect(isNativeAndroidPlaybackAvailable()).toBe(true);
  });

  it('loads a real native track payload and synchronizes queue, transport, and state', async () => {
    (window as unknown as {
      Capacitor: { isNativePlatform: () => boolean; getPlatform: () => string };
    }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };

    const track = {
      id: 'trk-native',
      title: 'Native Stream',
      artist: 'VELORA',
      album: 'Test',
      artworkUrl: null,
      streamUrl: 'https://example.com/authorized.flac',
      durationSec: 180,
    };

    await expect(nativeLoadTrack(track)).resolves.toBe(true);
    expect(pluginMocks.load).toHaveBeenCalledWith({ track });

    await expect(nativeSetQueue([track], track.id)).resolves.toBe(true);
    expect(pluginMocks.setQueue).toHaveBeenCalledWith({ tracks: [track], currentTrackId: track.id });

    await expect(nativePlay()).resolves.toBe(true);
    await expect(nativeSeek(12)).resolves.toBe(true);
    await expect(nativeSetPlaybackRate(1.25)).resolves.toBe(true);
    await expect(nativeSetVolume(0.65)).resolves.toBe(true);
    await expect(nativeGetState()).resolves.toMatchObject({
      trackId: 'trk-native',
      isPlaying: true,
      currentTimeSec: 12,
    });

    await addNativePlaybackListener('veloraState', vi.fn());
    expect(pluginMocks.addListener).toHaveBeenCalled();
  });
});
