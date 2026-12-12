import { beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMocks = vi.hoisted(() => ({
  load: vi.fn(async () => ({ ok: true })),
  setQueue: vi.fn(async () => ({ ok: true })),
  appendQueue: vi.fn(async () => ({ ok: true })),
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
    queueTrackIds: ['trk-native', 'trk-up-next'],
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
  setPuristMode: vi.fn(async () => ({ ok: true })),
  getAudioDiagnostics: vi.fn(async () => ({
    sourceQuality: {
      container: 'audio/flac',
      codec: 'FLAC',
      codecMimeType: 'audio/flac',
      decoder: 'c2.android.flac.decoder',
      sampleRateHz: 96000,
      bitDepth: null,
      channels: 2,
      bitrateBps: null,
      durationSec: 180,
      evidence: 'Media3 input Format',
    },
    outputDevices: [{
      id: 17,
      name: 'USB DAC',
      type: 'USB device',
      usb: true,
      supportedSampleRatesHz: [44100, 48000],
      supportedChannelCounts: [2],
      supportedEncodings: ['PCM 16-bit', 'PCM 24-bit'],
    }],
    activeOutputRoute: [],
    activeRouteKnown: true,
    usbAudioDeviceConnected: false,
    audioSessionId: 7,
    audioTrackNativeOutputSampleRateHz: 48000,
    audioTrackSystemDefaultStereoPcm16MinBufferBytes: 4096,
    currentOutputSampleRateHz: null,
    currentOutputConfiguration: 'Not exposed',
    puristMode: false,
    outputPath: 'Media3 to Android AudioTrack',
    exclusiveOutputSupported: false,
    bitPerfectVerified: false,
    resamplingLimitation: 'Android may resample',
    usbRouting: 'Android managed',
    codecs: [
      {
        format: 'FLAC',
        codecMimeType: 'audio/flac',
        media3ContainerExtractorAvailable: true,
        container: 'FLAC',
        platformDecoderAvailable: true,
        platformDecoderNames: ['c2.android.flac.decoder'],
        evidence: 'Android MediaCodecList',
      },
      {
        format: 'ALAC',
        codecMimeType: 'audio/alac',
        media3ContainerExtractorAvailable: true,
        container: 'MP4 / M4A',
        platformDecoderAvailable: false,
        platformDecoderNames: [],
        evidence: 'Android MediaCodecList',
      },
    ],
    puristLimitations: [],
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
  nativeAppendQueue,
  nativePlay,
  nativeSeek,
  nativeSetPlaybackRate,
  nativeSetVolume,
  nativeGetState,
  nativeGetAudioDiagnostics,
  nativeSetPuristMode,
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
    await expect(nativeLoadTrack(track, { positionSec: 12, autoplay: false })).resolves.toBe(true);
    expect(pluginMocks.load).toHaveBeenLastCalledWith({
      track,
      positionSec: 12,
      autoplay: false,
    });

    await expect(nativeSetQueue([track], track.id)).resolves.toBe(true);
    expect(pluginMocks.setQueue).toHaveBeenCalledWith({ tracks: [track], currentTrackId: track.id });
    await expect(nativeAppendQueue([track], track.id)).resolves.toBe(true);
    expect(pluginMocks.appendQueue).toHaveBeenCalledWith({ tracks: [track], currentTrackId: track.id });

    await expect(nativePlay()).resolves.toBe(true);
    await expect(nativeSeek(12)).resolves.toBe(true);
    await expect(nativeSetPlaybackRate(1.25)).resolves.toBe(true);
    await expect(nativeSetVolume(0.65)).resolves.toBe(true);
    await expect(nativeGetState()).resolves.toMatchObject({
      trackId: 'trk-native',
      queueTrackIds: ['trk-native', 'trk-up-next'],
      isPlaying: true,
      currentTimeSec: 12,
    });
    await expect(nativeSetPuristMode(true)).resolves.toBe(true);
    await expect(nativeGetAudioDiagnostics()).resolves.toMatchObject({
      sourceQuality: { codec: 'FLAC', bitDepth: null },
      outputDevices: [{ usb: true, supportedSampleRatesHz: [44100, 48000] }],
      bitPerfectVerified: false,
      codecs: [
        { format: 'FLAC', platformDecoderAvailable: true },
        { format: 'ALAC', platformDecoderAvailable: false },
      ],
    });

    await addNativePlaybackListener('veloraState', vi.fn());
    expect(pluginMocks.addListener).toHaveBeenCalled();
    await addNativePlaybackListener('veloraOutputChanged', vi.fn());
    expect(pluginMocks.addListener).toHaveBeenLastCalledWith('veloraOutputChanged', expect.any(Function));
  });

  it('restores a native track without autoplay and reports failed bridge calls', async () => {
    (window as unknown as {
      Capacitor: { isNativePlatform: () => boolean; getPlatform: () => string };
    }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    const track = {
      id: 'trk-recovery',
      title: 'Recovered',
      artist: 'VELORA',
      album: '',
      streamUrl: 'https://example.com/audio',
    };

    await expect(nativeLoadTrack(track, { positionSec: 24, autoplay: false })).resolves.toBe(true);
    expect(pluginMocks.load).toHaveBeenCalledWith({
      track,
      positionSec: 24,
      autoplay: false,
    });

    pluginMocks.load.mockRejectedValueOnce(new Error('bridge unavailable'));
    await expect(nativeLoadTrack(track)).resolves.toBe(false);
  });
});
