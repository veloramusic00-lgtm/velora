import { describe, expect, it, vi } from 'vitest';
import { NativeMedia3PlaybackAdapter } from './nativePlaybackAdapter';
import {
  normalizeNativePlaybackError,
  sanitizeNativeStateEvent,
} from './sharedPlaybackContract';
import type { NativeTrackPayload } from '../../platform/platform.types';

function sampleTrack(id = 't1'): NativeTrackPayload {
  return {
    id,
    title: 'Sample',
    artist: 'Artist',
    album: 'Album',
    artworkUrl: '',
    durationSec: 180,
    streamUrl: 'https://audio.example/sample.flac',
  };
}

describe('sharedPlaybackContract & NativeMedia3PlaybackAdapter', () => {
  it('normalizes native Android errors into typed AudioPlaybackError codes', () => {
    expect(normalizeNativePlaybackError({ code: 'IO_NETWORK', message: 'HTTP 503' }).code).toBe('NETWORK_ERROR');
    expect(normalizeNativePlaybackError({ code: 'DECODER_INIT_FAILED', message: 'Decoder init failed' }).code).toBe('DECODE_ERROR');
    expect(normalizeNativePlaybackError({ code: 'HTTP_403', message: 'Token expired' }).code).toBe('EXPIRED_SIGNED_URL');
    expect(normalizeNativePlaybackError({ code: 'UNSUPPORTED_FORMAT', message: 'Codec missing' }).code).toBe('UNSUPPORTED_CODEC');
    expect(normalizeNativePlaybackError(null).code).toBe('UNKNOWN');
  });

  it('sanitizes valid native state events and rejects malformed payloads', () => {
    expect(sanitizeNativeStateEvent(null)).toBeNull();
    expect(sanitizeNativeStateEvent({ trackId: 123 })).toBeNull();

    const clean = sanitizeNativeStateEvent({
      trackId: 'trk-1',
      positionSec: -5,
      durationSec: 210,
      isPlaying: true,
      isBuffering: false,
      volume: 1.8,
      status: 'playing',
    });
    expect(clean).toMatchObject({
      platform: 'android-media3',
      lifecycle: 'playing',
      trackId: 'trk-1',
      positionSec: 0,
      durationSec: 210,
      isPlaying: true,
      volume: 1,
    });
  });

  it('handles stale rapid track switches, volume clamping, invalid seeks, and bridge disconnection', async () => {
    let resolveFirst!: (val: boolean) => void;
    const loadTrack = vi
      .fn()
      .mockImplementationOnce(() => new Promise<boolean>((r) => { resolveFirst = r; }))
      .mockResolvedValueOnce(true);

    const adapter = new NativeMedia3PlaybackAdapter({
      loadTrack,
      play: vi.fn(async () => true),
      pause: vi.fn(async () => true),
      stop: vi.fn(async () => { throw new Error('Bridge disconnected'); }),
      seek: vi.fn(async () => true),
      next: vi.fn(async () => true),
      previous: vi.fn(async () => true),
      setVolume: vi.fn(async () => true),
      getState: vi.fn(async () => { throw new Error('Disconnected'); }),
    });

    const first = adapter.loadTrack(sampleTrack('t1'));
    const second = await adapter.loadTrack(sampleTrack('t2'));
    resolveFirst(true);
    const firstResult = await first;

    expect(second).toBe(true);
    expect(firstResult).toBe(false);
    expect(await adapter.seek(-10)).toBe(false);
    expect(await adapter.getPlaybackState()).toBeNull();
    await expect(adapter.release()).resolves.toBeUndefined();
  });
});
