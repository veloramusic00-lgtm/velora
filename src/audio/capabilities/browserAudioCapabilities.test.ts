import { describe, expect, it, vi } from 'vitest';
import { checkBrowserAudioCapability } from './browserAudioCapabilities';

describe('checkBrowserAudioCapability', () => {
  it('uses MediaCapabilities.decodingInfo when supported', async () => {
    const decodingInfo = vi.fn(async () => ({
      supported: true,
      smooth: true,
      powerEfficient: true,
      keySystemAccess: null,
    }));
    const res = await checkBrowserAudioCapability(
      { contentType: 'audio/flac', channels: 2, sampleRateHz: 96000, bitrateKbps: 2800 },
      { mediaCapabilities: { decodingInfo } }
    );
    expect(res.method).toBe('media-capabilities');
    expect(res.support).toBe('supported');
    expect(res.smooth).toBe(true);
    expect(res.powerEfficient).toBe(true);
  });

  it('reports unsupported codec via MediaCapabilities', async () => {
    const res = await checkBrowserAudioCapability(
      { contentType: 'audio/alac' },
      {
        mediaCapabilities: {
          decodingInfo: async () => ({
            supported: false,
            smooth: false,
            powerEfficient: false,
            keySystemAccess: null,
          }),
        },
      }
    );
    expect(res.support).toBe('unsupported');
  });

  it('falls back to HTMLMediaElement.canPlayType when MediaCapabilities is unavailable', async () => {
    const res = await checkBrowserAudioCapability(
      { contentType: 'audio/mpeg' },
      {
        mediaCapabilities: {},
        createAudioElement: () => ({ canPlayType: () => 'probably' }),
      }
    );
    expect(res.method).toBe('can-play-type');
    expect(res.support).toBe('supported');

    const maybe = await checkBrowserAudioCapability(
      { contentType: 'audio/mp4; codecs="alac"' },
      {
        mediaCapabilities: {},
        createAudioElement: () => ({ canPlayType: () => 'maybe' }),
      }
    );
    expect(maybe.support).toBe('maybe');
  });

  it('returns unknown when neither API is available', async () => {
    const res = await checkBrowserAudioCapability(
      { contentType: 'audio/flac' },
      { mediaCapabilities: {}, createAudioElement: () => ({}) }
    );
    expect(res.method).toBe('unavailable');
    expect(res.support).toBe('unknown');
  });
});
