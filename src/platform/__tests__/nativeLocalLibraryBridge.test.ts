import { beforeEach, describe, expect, it, vi } from 'vitest';

const pluginMock = vi.hoisted(() => ({
  chooseFolder: vi.fn(async () => ({ tracks: [], cancelled: false, skippedUnsupported: 0 })),
  chooseFiles: vi.fn(async () => ({ tracks: [], cancelled: false, skippedUnsupported: 0 })),
  getLibrary: vi.fn(async () => ({
    tracks: [{
      id: 'android-local:flac-1',
      uri: 'content://provider/document/audio-1',
      title: 'Local FLAC',
      artist: 'Example Artist',
      album: 'Example Album',
      genre: 'Jazz',
      releaseYear: 2020,
      trackNumber: 3,
      durationSec: 123,
      codecMimeType: 'audio/flac',
      codec: 'FLAC',
      sourceMimeType: 'audio/flac',
      sampleRateHz: 96000,
      channels: 2,
      bitrateBps: null,
      bitDepth: null,
      fileSizeBytes: 12000000,
      isLossless: true,
      accessStatus: 'available',
      metadataReaderAvailable: true,
      artworkUrl: '',
    }],
    cancelled: false,
    skippedUnsupported: 1,
  })),
  forgetTrack: vi.fn(async () => ({ ok: true })),
}));

vi.mock('@capacitor/core', () => ({
  registerPlugin: vi.fn(() => pluginMock),
}));

import {
  mapAndroidLibraryTrack,
  nativeChooseLocalFiles,
  nativeChooseLocalFolder,
  nativeForgetLocalTrack,
  nativeGetLocalLibrary,
} from '../nativeLocalLibraryBridge';

describe('Android persistent local library bridge', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (window as unknown as {
      Capacitor?: { isNativePlatform: () => boolean; getPlatform: () => string };
    }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
  });

  it('maps extracted properties without inventing unknown bit depth or output properties', async () => {
    const result = await nativeGetLocalLibrary();
    expect(result).toMatchObject({ cancelled: false, skippedUnsupported: 1 });
    expect(result.tracks[0]).toMatchObject({
      id: 'android-local:flac-1',
      providerId: 'local-device',
      sourceKind: 'local-file',
      audioUrl: 'content://provider/document/audio-1',
      durationSec: 123,
      audioProperties: {
        codec: 'FLAC',
        sampleRateHz: 96000,
        bitDepth: null,
        isLossless: true,
        verifiedBySignature: false,
        outputSampleRateHz: null,
      },
    });
    expect(result.tracks[0].audioMetadata.bitDepth).toBe('Unknown');
    expect(pluginMock.getLibrary).toHaveBeenCalledOnce();
  });

  it('uses the Android file and folder pickers and can forget an indexed item', async () => {
    await nativeChooseLocalFolder();
    await nativeChooseLocalFiles();
    await nativeForgetLocalTrack('android-local:flac-1');
    expect(pluginMock.chooseFolder).toHaveBeenCalledOnce();
    expect(pluginMock.chooseFiles).toHaveBeenCalledOnce();
    expect(pluginMock.forgetTrack).toHaveBeenCalledWith({ trackId: 'android-local:flac-1' });
  });

  it('rejects web use and malformed native content URIs', () => {
    (window as unknown as { Capacitor?: unknown }).Capacitor = undefined;
    expect(() => nativeGetLocalLibrary()).toThrow('only in the Android app');

    expect(() =>
      mapAndroidLibraryTrack({
        id: 'bad',
        uri: 'https://example.test/track.flac',
        title: 'Bad',
        artist: 'Artist',
        album: 'Album',
        genre: null,
        releaseYear: null,
        trackNumber: null,
        durationSec: null,
        codecMimeType: 'audio/flac',
        codec: 'FLAC',
        sourceMimeType: null,
        sampleRateHz: null,
        channels: null,
        bitrateBps: null,
        bitDepth: null,
        fileSizeBytes: null,
        isLossless: true,
        accessStatus: 'available',
        metadataReaderAvailable: false,
        artworkUrl: '',
      })
    ).toThrow('invalid local audio URI');
  });
});
