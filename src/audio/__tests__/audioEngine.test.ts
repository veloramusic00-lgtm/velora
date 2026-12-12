import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '../../types/velora';
import { AudioEngine } from '../core/AudioEngine';

const ASSETLESS_CATALOG_TRACK: Track = {
  id: 'trk-assetless-test',
  title: 'Test Studio Master',
  artistId: 'art-test-1',
  artistName: 'Test Ensemble',
  albumId: 'alb-test-1',
  albumTitle: 'Studio Sessions',
  durationSec: 210,
  trackNumber: 1,
  genreIds: ['acoustic'],
  language: 'English',
  releaseYear: 2025,
  waveformPeaks: [],
  artworkUrl: '/artwork/studio-vocal-warm.jpg',
  isPopular: true,
  sourceKind: 'unavailable',
  lyrics: [],
  audioMetadata: {
    codec: 'FLAC',
    bitDepth: '24-bit',
    sampleRate: '48 kHz',
    bitrate: '1620 kbps',
    fileSize: '42 MB',
    audioSource: 'Catalog Reference',
    playbackFormat: 'FLAC',
    sampleRateHz: 48000,
    bitDepthNum: 24,
    channels: 2,
    isDemonstration: false,
    badges: ['FLAC', 'Lossless', 'High Resolution'],
  },
};
import { QueueManager } from '../queue/QueueManager';
import { sanitizeQueueForPersistence } from '../queue/QueuePersistence';
import { AudioSourceManager, isSafeAudioUrl } from '../sources/AudioSourceManager';
import { inspectAudioFile } from '../utils/audioMetadata';

function createWavBytes(sampleRate = 48000, bitsPerSample = 24, channels = 2, durationSec = 2): Uint8Array {
  const numFrames = sampleRate * durationSec;
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = numFrames * blockAlign;
  const headerSize = 44;
  // Build compact header + tiny slice for fast header parsing
  const buf = new ArrayBuffer(headerSize + 16);
  const view = new DataView(buf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);
  return new Uint8Array(buf);
}

function createFlacBytes(sampleRate = 96000, bitDepth = 24, channels = 2, totalSamples = 96000 * 3): Uint8Array {
  // fLaC (4) + block header (4) + STREAMINFO (34) = 42 bytes
  const buf = new Uint8Array(42);
  buf[0] = 0x66; // f
  buf[1] = 0x4c; // L
  buf[2] = 0x61; // a
  buf[3] = 0x43; // C
  buf[4] = 0x80; // last metadata block = true, type = 0 (STREAMINFO)
  buf[5] = 0x00;
  buf[6] = 0x00;
  buf[7] = 34; // STREAMINFO length = 34

  // STREAMINFO starts at offset 8; sampleRate (20 bits) + channels-1 (3 bits) + bps-1 (5 bits) + totalSamples (36 bits) start at byte +10 = offset 18
  const srBits = sampleRate & 0xfffff;
  const chBits = (channels - 1) & 0x7;
  const bpsBits = (bitDepth - 1) & 0x1f;
  const highSamples = Math.floor(totalSamples / 2 ** 32) & 0xf;
  const lowSamples = totalSamples >>> 0;

  // Byte 18..25 big-endian bit-packed
  buf[18] = (srBits >> 12) & 0xff;
  buf[19] = (srBits >> 4) & 0xff;
  buf[20] = ((srBits & 0xf) << 4) | (chBits << 1) | ((bpsBits >> 4) & 0x1);
  buf[21] = ((bpsBits & 0xf) << 4) | highSamples;
  buf[22] = (lowSamples >>> 24) & 0xff;
  buf[23] = (lowSamples >>> 16) & 0xff;
  buf[24] = (lowSamples >>> 8) & 0xff;
  buf[25] = lowSamples & 0xff;

  return buf;
}

function createMp3Bytes(): Uint8Array {
  // Valid MPEG-1 Layer III, 320 kbps (index 14), 44100 Hz (index 0), Stereo (mode 0)
  // 0xFF 0xFB 0xE0 0x00
  const buf = new Uint8Array(64);
  buf[0] = 0xff;
  buf[1] = 0xfb;
  buf[2] = 0xe0;
  buf[3] = 0x00;
  return buf;
}

function createOggOpusBytes(): Uint8Array {
  const buf = new Uint8Array(64);
  const enc = new TextEncoder();
  buf.set(enc.encode('OggS'), 0);
  // OpusHead magic around payload offset 28
  buf.set(enc.encode('OpusHead'), 28);
  buf[37] = 2; // 2 channels
  return buf;
}

describe('Phase 02 Audio Metadata Header Inspection', () => {
  it('parses RIFF/WAV binary header properties accurately', async () => {
    const wavBytes = createWavBytes(48000, 24, 2, 4);
    const file = new File([wavBytes.buffer as ArrayBuffer], 'studio-master.wav', { type: 'audio/wav' });
    const parsed = await inspectAudioFile(file);

    expect(parsed.format).toBe('WAV');
    expect(parsed.sampleRateHz).toBe(48000);
    expect(parsed.bitDepth).toBe(24);
    expect(parsed.channels).toBe(2);
    expect(parsed.durationSec).toBe(4);
    expect(parsed.isLossless).toBe(true);
    expect(parsed.verifiedBySignature).toBe(true);
    expect(parsed.badges).toContain('WAV');
    expect(parsed.badges).toContain('High-Res Container');
  });

  it('parses FLAC STREAMINFO block properties accurately', async () => {
    const flacBytes = createFlacBytes(96000, 24, 2, 96000 * 5);
    const file = new File([flacBytes.buffer as ArrayBuffer], 'lossless-track.flac', { type: 'audio/flac' });
    const parsed = await inspectAudioFile(file);

    expect(parsed.format).toBe('FLAC');
    expect(parsed.sampleRateHz).toBe(96000);
    expect(parsed.bitDepth).toBe(24);
    expect(parsed.channels).toBe(2);
    expect(parsed.durationSec).toBe(5);
    expect(parsed.isLossless).toBe(true);
    expect(parsed.verifiedBySignature).toBe(true);
    expect(parsed.badges).toContain('FLAC');
    expect(parsed.badges).toContain('High-Res Container');
  });

  it('parses MPEG-1 Layer III frame headers without falsely labeling lossy files as lossless', async () => {
    const mp3Bytes = createMp3Bytes();
    const file = new File([mp3Bytes.buffer as ArrayBuffer], 'compressed.mp3', { type: 'audio/mpeg' });
    const parsed = await inspectAudioFile(file);

    expect(parsed.format).toBe('MP3');
    expect(parsed.sampleRateHz).toBe(44100);
    expect(parsed.bitrateKbps).toBe(320);
    expect(parsed.isLossless).toBe(false);
    expect(parsed.verifiedBySignature).toBe(true);
    expect(parsed.badges).toEqual(['MP3']);
  });

  it('detects Ogg Opus headers cleanly', async () => {
    const opusBytes = createOggOpusBytes();
    const file = new File([opusBytes.buffer as ArrayBuffer], 'voice.opus', { type: 'audio/opus' });
    const parsed = await inspectAudioFile(file);

    expect(parsed.format).toBe('Opus');
    expect(parsed.channels).toBe(2);
    expect(parsed.sampleRateHz).toBe(48000);
    expect(parsed.isLossless).toBe(false);
    expect(parsed.verifiedBySignature).toBe(true);
  });
});

describe('Phase 02 AudioSourceManager & Security Validation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:velora-test/1'),
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }
  });

  it('blocks unsafe URL schemes and plain external HTTP links', () => {
    expect(isSafeAudioUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeAudioUrl('data:audio/wav;base64,AAAA')).toBe(false);
    expect(isSafeAudioUrl('http://untrusted.example.com/track.mp3')).toBe(false);
    expect(isSafeAudioUrl('https://cdn.example.com/audio.flac')).toBe(true);
    expect(isSafeAudioUrl('http://localhost:5173/test.wav')).toBe(true);
    expect(isSafeAudioUrl('blob:http://localhost:5173/1234')).toBe(true);
  });

  it('returns UNAVAILABLE_SOURCE for assetless tracks instead of faking playback', async () => {
    const manager = new AudioSourceManager();
    const res = await manager.resolveTrackSource(ASSETLESS_CATALOG_TRACK);
    expect(res.resolved.sourceType).toBe('unavailable');
    expect(res.resolved.url).toBeNull();
    expect(res.error?.code).toBe('UNAVAILABLE_SOURCE');
  });

  it('rejects expired signed Supabase Storage URLs with EXPIRED_SIGNED_URL', async () => {
    const manager = new AudioSourceManager();
    const track: Track = {
      ...ASSETLESS_CATALOG_TRACK,
      id: 'trk-signed-expired',
      sourceKind: 'supabase-storage',
      audioUrl: 'https://zbeegacjlvuqgrttutol.supabase.co/storage/v1/object/sign/audio/test.flac?token=abc',
      signedUrlExpiresAt: Date.now() - 10_000,
    };

    const res = await manager.resolveTrackSource(track);
    expect(res.resolved.url).toBeNull();
    expect(res.error?.code).toBe('EXPIRED_SIGNED_URL');
  });

  it('creates and properly revokes Blob URLs for local audio files', async () => {
    const createSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:velora/mock-wav');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    const manager = new AudioSourceManager();
    const wavFile = new File([createWavBytes().buffer as ArrayBuffer], 'sample.wav', { type: 'audio/wav' });
    const reg = await manager.registerLocalFile('local-1', wavFile);

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(reg.objectUrl).toBe('blob:velora/mock-wav');
    expect(reg.metadata.format).toBe('WAV');

    manager.unregisterTrack('local-1');
    expect(revokeSpy).toHaveBeenCalledWith('blob:velora/mock-wav');
  });
});

describe('Phase 02 QueueManager & QueuePersistence', () => {
  it('supports queue insertion, reordering, previous history back-stepping, and repeat modes', () => {
    const qm = new QueueManager();
    qm.playTrack('t1', ['t1', 't2', 't3']);
    expect(qm.getSnapshot().queue.upNextIds).toEqual(['t2', 't3']);

    qm.addNext('t4');
    qm.addToQueue('t5');
    expect(qm.getSnapshot().queue.upNextIds).toEqual(['t4', 't2', 't3', 't5']);

    qm.reorder(1, 2);
    expect(qm.getSnapshot().queue.upNextIds).toEqual(['t4', 't3', 't2', 't5']);

    const next = qm.advanceNext(false);
    expect(next.nextTrackId).toBe('t4');

    const prev = qm.stepPrevious();
    expect(prev.previousTrackId).toBe('t1');
    expect(qm.getSnapshot().queue.upNextIds[0]).toBe('t4');

    qm.setRepeat('one');
    const stay = qm.advanceNext(false);
    expect(stay.restartedCurrent).toBe(true);
    expect(stay.nextTrackId).toBe('t1');
  });

  it('cycles non-repeating shuffle across all unplayed queue entries before repeating', () => {
    const qm = new QueueManager({ shuffle: true, repeat: 'all' }, () => 0);
    qm.playTrack('t1', ['t1', 't2', 't3', 't4']);

    const order: string[] = [];
    for (let i = 0; i < 3; i++) {
      const res = qm.advanceNext(true);
      if (res.nextTrackId) order.push(res.nextTrackId);
    }

    expect(new Set(order).size).toBe(3);
    expect(order).not.toContain('t1');
  });

  it('sanitizes ephemeral local-* track IDs out of persisted queue snapshots', () => {
    const sanitized = sanitizeQueueForPersistence(
      {
        currentTrackId: 'local-1234',
        upNextIds: ['trk-midnight-confessions', 'local-9999', 'trk-starlit-reverie'],
        historyIds: [],
      },
      {
        shuffle: true,
        repeat: 'all',
        positionSec: 42,
        volume: 1.4,
        muted: false,
        playbackRate: 3,
      }
    );

    expect(sanitized.currentTrackId).toBeNull();
    expect(sanitized.upNextIds).toEqual(['trk-midnight-confessions', 'trk-starlit-reverie']);
    expect(sanitized.volume).toBe(1);
    expect(sanitized.playbackRate).toBe(2);
  });
});

describe('Phase 02 AudioEngine State Machine & Error Recovery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(() => 'blob:velora-test/engine'),
      });
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', {
        configurable: true,
        writable: true,
        value: vi.fn(),
      });
    }
  });

  it('transitions unavailable tracks explicitly without throwing and recovers on local track load', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:velora-test/wav');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

    const engine = new AudioEngine();
    const okUnavailable = await engine.loadTrack(ASSETLESS_CATALOG_TRACK, { autoplay: true });
    expect(okUnavailable).toBe(false);
    expect(engine.getPlaybackState().status).toBe('unavailable');
    expect(engine.getPlaybackState().error?.code).toBe('UNAVAILABLE_SOURCE');
    expect(engine.getPlaybackState().isPlaying).toBe(false);

    const wavFile = new File([createWavBytes(96000, 24, 2, 3).buffer as ArrayBuffer], 'hires.wav', {
      type: 'audio/wav',
    });
    const localTrack: Track = {
      ...ASSETLESS_CATALOG_TRACK,
      id: 'local-wav-1',
      sourceKind: 'local-file',
      localFile: wavFile,
      audioMetadata: {
        ...ASSETLESS_CATALOG_TRACK.audioMetadata,
        isDemonstration: false,
      },
    };

    const okLocal = await engine.loadTrack(localTrack, { autoplay: true });
    expect(okLocal).toBe(true);
    const state = engine.getPlaybackState();
    expect(state.trackId).toBe('local-wav-1');
    expect(state.sourceType).toBe('local-file');
    expect(state.error).toBeNull();
    expect(state.audioProperties?.sampleRateHz).toBe(96000);
    expect(state.audioProperties?.bitDepth).toBe(24);
    expect(state.audioProperties?.verifiedBySignature).toBe(true);

    engine.setPlaybackRate(1.5);
    expect(engine.getPlaybackState().playbackRate).toBe(1.5);

    engine.setVolume(0.4);
    engine.setMuted(true);
    expect(engine.getPlaybackState().volume).toBe(0.4);
    expect(engine.getPlaybackState().muted).toBe(true);

    engine.applyEqualizer(true, [3, 2, 1, 0, 0, 0, 0, 1, 2, 3]);
    expect(engine.getPlaybackState().audioProperties?.isProcessedThroughEq).toBe(true);

    engine.applyEqualizer(false, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    expect(engine.getPlaybackState().audioProperties?.isProcessedThroughEq).toBe(false);

    engine.stop();
    expect(engine.getPlaybackState().currentTimeSec).toBe(0);
    expect(engine.getPlaybackState().isPlaying).toBe(false);

    engine.destroy();
  });
});
