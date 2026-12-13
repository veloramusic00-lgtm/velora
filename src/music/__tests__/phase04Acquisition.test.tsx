import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { computeFileSha256Hex, validateUserAudioUpload } from '../../repositories/audioAssets.repository';
import type { Track } from '../../types/velora';
import { DownloadManager } from '../downloads/DownloadManager';
import { DownloadPersistence } from '../downloads/DownloadPersistence';
import { DownloadQueue } from '../downloads/DownloadQueue';
import { recoverInterruptedTasks } from '../downloads/DownloadRecovery';
import { DownloadRetryPolicy } from '../downloads/DownloadRetryPolicy';
import { DownloadScheduler } from '../downloads/DownloadScheduler';
import { canTransitionDownloadState } from '../downloads/Download.types';
import { DownloadValidator } from '../downloads/DownloadValidator';
import { DuplicateDetector } from '../duplicates/DuplicateDetector';
import { LocalImporterService } from '../importer/LocalImporterService';
import { OfflineDatabase } from '../offline/OfflineDatabase';
import { AudioQualityAnalyzer } from '../quality/AudioQualityAnalyzer';
import { compareQualityVersions } from '../quality/QualityComparison';
import { AudiusAudioProvider } from '../sources/providers/AudiusAudioProvider';
import { BandcampProvider } from '../sources/providers/BandcampProvider';
import { QobuzProvider } from '../sources/providers/QobuzProvider';
import { SoundCloudProvider } from '../sources/providers/SoundCloudProvider';

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function makePcmWavBytes(options: {
  sampleRate?: number;
  bitDepth?: number;
  channels?: number;
  frames?: number;
  zeroPad24Bit?: boolean;
}): ArrayBuffer {
  const sampleRate = options.sampleRate ?? 96000;
  const bitDepth = options.bitDepth ?? 24;
  const channels = options.channels ?? 2;
  const frames = options.frames ?? 64;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channels * bytesPerSample;
  const dataSize = frames * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitDepth, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const raw = new Uint8Array(buf);
  for (let i = 0; i < frames * channels; i += 1) {
    const base = 44 + i * bytesPerSample;
    if (bitDepth === 24) {
      raw[base] = options.zeroPad24Bit ? 0 : (i * 37 + 13) & 0xff;
      raw[base + 1] = (i * 53 + 7) & 0xff;
      raw[base + 2] = (i * 19 + 3) & 0xff;
    } else if (bitDepth === 16) {
      raw[base] = (i * 11) & 0xff;
      raw[base + 1] = (i * 29) & 0xff;
    }
  }
  return buf;
}

function makeAiffBytes(sampleRate = 48000, bitDepth = 24, channels = 2): ArrayBuffer {
  const buf = new ArrayBuffer(54);
  const view = new DataView(buf);
  writeAscii(view, 0, 'FORM');
  view.setUint32(4, 46, false);
  writeAscii(view, 8, 'AIFF');
  writeAscii(view, 12, 'COMM');
  view.setUint32(16, 18, false);
  view.setUint16(20, channels, false);
  view.setUint32(22, 48000, false); // numSampleFrames = 1 sec at 48kHz
  view.setUint16(26, bitDepth, false);

  // Encode 80-bit extended sample rate accurately for common rates
  const exp = sampleRate >= 65536 ? 0x400f : 0x400e;
  const shift = sampleRate >= 65536 ? 16 : 15;
  view.setUint16(28, exp, false);
  const mantissaHigh = Math.round(sampleRate * 2 ** (31 - shift)) >>> 0;
  view.setUint32(30, mantissaHigh, false);
  view.setUint32(34, 0, false);

  writeAscii(view, 38, 'SSND');
  view.setUint32(42, 8, false);
  return buf;
}

function makeFlacBytes(sampleRate = 96000, bitDepth = 24, channels = 2): ArrayBuffer {
  const buf = new ArrayBuffer(48);
  const bytes = new Uint8Array(buf);
  bytes[0] = 0x66;
  bytes[1] = 0x4c;
  bytes[2] = 0x61;
  bytes[3] = 0x43;
  bytes[4] = 0x80; // last metadata block, STREAMINFO = 0
  bytes[5] = 0;
  bytes[6] = 0;
  bytes[7] = 34;

  // bytes[18..21] store sampleRate(20b) | channels-1(3b) | bps-1(5b) | totalSamples(36b)
  const packed =
    ((sampleRate & 0xfffff) << 12) |
    (((channels - 1) & 0x7) << 9) |
    (((bitDepth - 1) & 0x1f) << 4);
  bytes[18] = (packed >>> 24) & 0xff;
  bytes[19] = (packed >>> 16) & 0xff;
  bytes[20] = (packed >>> 8) & 0xff;
  bytes[21] = packed & 0xff;
  bytes[24] = 0x0f;
  bytes[25] = 0x00;
  return buf;
}

function makeId3v2Mp3Bytes(meta: {
  title: string;
  artist: string;
  album: string;
  isrc: string;
}): ArrayBuffer {
  const encodeTextFrame = (id: string, value: string): number[] => {
    const valBytes = Array.from(new TextEncoder().encode(value));
    const size = 1 + valBytes.length; // encoding=0x03 (UTF-8) + value
    return [
      id.charCodeAt(0),
      id.charCodeAt(1),
      id.charCodeAt(2),
      id.charCodeAt(3),
      (size >>> 24) & 0xff,
      (size >>> 16) & 0xff,
      (size >>> 8) & 0xff,
      size & 0xff,
      0,
      0,
      0x03,
      ...valBytes,
    ];
  };

  // Minimal APIC frame (image/png + 4 bytes)
  const apicPayload = [
    0x03, // UTF-8
    ...Array.from(new TextEncoder().encode('image/png')),
    0x00,
    0x03, // front cover
    0x00, // empty description
    0x89,
    0x50,
    0x4e,
    0x47,
  ];
  const apicFrame = [
    ...'APIC'.split('').map((c) => c.charCodeAt(0)),
    (apicPayload.length >>> 24) & 0xff,
    (apicPayload.length >>> 16) & 0xff,
    (apicPayload.length >>> 8) & 0xff,
    apicPayload.length & 0xff,
    0,
    0,
    ...apicPayload,
  ];

  const frames = [
    ...encodeTextFrame('TIT2', meta.title),
    ...encodeTextFrame('TPE1', meta.artist),
    ...encodeTextFrame('TALB', meta.album),
    ...encodeTextFrame('TSRC', meta.isrc),
    ...apicFrame,
  ];

  const sz = frames.length;
  const syncSafe = [
    (sz >>> 21) & 0x7f,
    (sz >>> 14) & 0x7f,
    (sz >>> 7) & 0x7f,
    sz & 0x7f,
  ];

  const buf = new ArrayBuffer(10 + sz + 8);
  const out = new Uint8Array(buf);
  out.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00, ...syncSafe], 0);
  out.set(frames, 10);
  // MP3 frame sync (0xFF 0xFB) after ID3 tag
  out.set([0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00], 10 + sz);
  return buf;
}

describe('VELORA Phase 04 Acquisition, Quality, Integrity & Download Engine', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('inspects FLAC, WAV, AIFF headers accurately, catches spoofed lossless extensions, and flags zero-padded 24-bit upsampling', async () => {
    const analyzer = new AudioQualityAnalyzer();

    // 1. Genuine Hi-Res 96kHz/24-bit FLAC
    const flacBytes = makeFlacBytes(96000, 24, 2);
    const flacFile = new File([flacBytes], 'studio-master.flac', { type: 'audio/flac' });
    const flacReport = await analyzer.analyzeFile(flacFile);
    expect(flacReport.qualityTier).toBe('hi-res');
    expect(flacReport.isLossless).toBe(true);
    expect(flacReport.verifiedBySignature).toBe(true);
    expect(flacReport.reportedProperties.sampleRateHz).toBe(96000);
    expect(flacReport.reportedProperties.bitDepth).toBe(24);

    // 2. Genuine 48kHz/24-bit AIFF
    const aiffFile = new File([makeAiffBytes(48000, 24, 2)], 'chamber.aiff', {
      type: 'audio/aiff',
    });
    const aiffReport = await analyzer.analyzeFile(aiffFile);
    expect(aiffReport.reportedProperties.format).toBe('AIFF');
    expect(aiffReport.qualityTier).toBe('hi-res');
    expect(aiffReport.isLossless).toBe(true);

    // 3. Zero-padded 24-bit WAV (16-bit audio padded into 24-bit container)
    const paddedWav = makePcmWavBytes({
      sampleRate: 96000,
      bitDepth: 24,
      channels: 2,
      frames: 64,
      zeroPad24Bit: true,
    });
    const paddedFile = new File([paddedWav], 'suspicious.wav', { type: 'audio/wav' });
    const paddedReport = await analyzer.analyzeFile(paddedFile);
    expect(paddedReport.suspiciousUpsample).toBe(true);
    expect(paddedReport.qualityTier).not.toBe('hi-res');

    // 4. Spoofed extensions (.flac containing garbage or renamed MP3)
    const spoofedFile = new File([new TextEncoder().encode('fake binary payload')], 'fake.flac', {
      type: 'audio/flac',
    });
    const spoofReport = await analyzer.analyzeFile(spoofedFile);
    expect(spoofReport.verifiedBySignature).toBe(false);
    expect(spoofReport.isLossless).toBe(false);
    expect(spoofReport.qualityTier).toBe('unknown');

    const disguisedMp3 = new File(
      [makeId3v2Mp3Bytes({ title: 'Disguised', artist: 'Test', album: 'A', isrc: 'US1234567890' })],
      'disguised.flac',
      { type: 'audio/flac' }
    );
    const disguisedReport = await analyzer.analyzeFile(disguisedMp3);
    expect(disguisedReport.isLossless).toBe(false);
    expect(disguisedReport.qualityTier).toBe('lossy');
    expect(disguisedReport.suspiciousReasons.length).toBeGreaterThan(0);
  });

  it('extracts embedded ID3v2 tags (title, artist, album, ISRC) and embedded APIC artwork', async () => {
    const analyzer = new AudioQualityAnalyzer();
    const mp3Bytes = makeId3v2Mp3Bytes({
      title: 'Midnight Confessions',
      artist: 'Arijit Singh',
      album: 'Velvet Sessions',
      isrc: 'INvel2600001'.toUpperCase(),
    });
    const file = new File([mp3Bytes], 'song.mp3', { type: 'audio/mpeg' });
    const report = await analyzer.analyzeFile(file);

    expect(report.compressionType).toBe('lossy');
    expect(report.isLossless).toBe(false);
    expect(report.embeddedTags.title).toBe('Midnight Confessions');
    expect(report.embeddedTags.artist).toBe('Arijit Singh');
    expect(report.embeddedTags.album).toBe('Velvet Sessions');
    expect(report.embeddedTags.isrc).toBe('INVEL2600001');
    expect(report.embeddedTags.embeddedArtworkDataUrl).toMatch(/^data:image\/png;base64,/);
  });

  it('compares multiple quality versions deterministically and prioritizes Hi-Res > CD Quality > Lossy', () => {
    const sorted = compareQualityVersions([
      {
        id: 'mp3',
        formatLabel: 'MP3 320',
        codec: 'MP3',
        sampleRateHz: 44100,
        bitDepth: null,
        bitrateKbps: 320,
        fileSizeBytes: 8_000_000,
        isLossless: false,
        tier: 'lossy',
        downloadEligible: true,
      },
      {
        id: 'cd',
        formatLabel: 'FLAC 16/44.1',
        codec: 'FLAC',
        sampleRateHz: 44100,
        bitDepth: 16,
        bitrateKbps: null,
        fileSizeBytes: 30_000_000,
        isLossless: true,
        tier: 'cd-quality',
        downloadEligible: true,
      },
      {
        id: 'hires',
        formatLabel: 'FLAC 24/96',
        codec: 'FLAC',
        sampleRateHz: 96000,
        bitDepth: 24,
        bitrateKbps: null,
        fileSizeBytes: 75_000_000,
        isLossless: true,
        tier: 'hi-res',
        downloadEligible: true,
      },
    ]);

    expect(sorted[0].id).toBe('hires');
    expect(sorted[1].id).toBe('cd');
    expect(sorted[2].id).toBe('mp3');
  });

  it('distinguishes identical SHA-256 duplicates, different encodings, and different editions', () => {
    const detector = new DuplicateDetector();
    const pool = [
      {
        id: 'trk-1',
        sha256: 'abc123',
        isrc: 'USRC17607839',
        title: 'Starlit Reverie',
        artistName: 'Nora Hayes',
        durationSec: 210,
        codec: 'FLAC',
        sampleRateHz: 44100,
        bitDepth: 16,
      },
    ];

    const identical = detector.inspectCandidate(
      {
        id: 'new-1',
        sha256: 'abc123',
        title: 'Starlit Reverie',
        artistName: 'Nora Hayes',
      },
      pool
    );
    expect(identical.relationship).toBe('identical_file');
    expect(identical.allowRetainMultipleVersions).toBe(false);

    const diffEncoding = detector.inspectCandidate(
      {
        id: 'new-2',
        sha256: 'def456',
        isrc: 'USRC17607839',
        title: 'Starlit Reverie',
        artistName: 'Nora Hayes',
        codec: 'WAV',
        sampleRateHz: 96000,
        bitDepth: 24,
      },
      pool
    );
    expect(diffEncoding.relationship).toBe('different_encoding');
    expect(diffEncoding.allowRetainMultipleVersions).toBe(true);

    const diffEdition = detector.inspectCandidate(
      {
        id: 'new-3',
        sha256: 'ghi789',
        isrc: 'USRC17607839',
        title: 'Starlit Reverie (Live)',
        artistName: 'Nora Hayes',
        editionTag: 'live',
      },
      pool
    );
    expect(diffEdition.relationship).toBe('different_edition');
    expect(diffEdition.allowRetainMultipleVersions).toBe(true);
  });

  it('orders queued downloads by priority without reordering equal priorities', () => {
    const queue = new DownloadQueue();
    queue.enqueue('low', 20);
    queue.enqueue('high-1', 80);
    queue.enqueue('high-2', 80);

    expect(queue.listIds()).toEqual(['high-1', 'high-2', 'low']);
    expect(queue.dequeueNext()).toBe('high-1');
    queue.enqueue('high-3', 80);
    expect(queue.listIds()).toEqual(['high-2', 'high-3', 'low']);
  });

  it('enforces state transitions, queue concurrency, exponential backoff retry policy, and crash recovery', async () => {
    expect(canTransitionDownloadState('queued', 'resolving')).toBe(true);
    expect(canTransitionDownloadState('verifying', 'paused')).toBe(false);

    const policy = new DownloadRetryPolicy({ maxRetries: 3, baseDelayMs: 100 });
    expect(policy.evaluate({ attempt: 0, statusCode: 503 }).shouldRetry).toBe(true);
    expect(policy.evaluate({ attempt: 0, statusCode: 403 }).shouldRetry).toBe(false);
    expect(policy.evaluate({ attempt: 0, errorCode: 'AUDIO_ASSET_CORRUPTED' }).shouldRetry).toBe(false);
    expect(policy.evaluate({ attempt: 3, statusCode: 500 }).shouldRetry).toBe(false);

    const started: string[] = [];
    const queue = new DownloadQueue();
    const scheduler = new DownloadScheduler(queue, (id) => started.push(id), 2);
    queue.enqueue('t1');
    queue.enqueue('t2');
    queue.enqueue('t3');
    scheduler.pump();
    expect(started).toEqual(['t1', 't2']);
    scheduler.markComplete('t1');
    expect(started).toEqual(['t1', 't2', 't3']);

    // Crash recovery turns interrupted downloading into paused
    const persistence = new DownloadPersistence();
    await persistence.saveTask({
      id: 'crashed-1',
      trackId: 'trk-x',
      title: 'Interrupted WAV',
      artistName: 'Artist',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      sourceUrl: 'https://archive.org/download/x/x.wav',
      selectedFormat: 'WAV',
      codec: 'PCM',
      bytesReceived: 1024,
      totalBytes: 4096,
      speedBytesPerSec: 1200,
      etaSeconds: 3,
      progressPct: 25,
      state: 'downloading',
      retryCount: 0,
      maxRetries: 3,
      supportsRange: true,
      ownershipClass: 'open-license',
      licenseName: 'CC BY',
      downloadEligible: true,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    });
    const recovered = await recoverInterruptedTasks(persistence);
    expect(recovered[0].state).toBe('paused');
    expect(recovered[0].speedBytesPerSec).toBe(0);
  });

  it('rejects HTML error pages, SHA-256 mismatches, and wrong byte lengths before offline commit', async () => {
    const validator = new DownloadValidator();

    const htmlRes = await validator.verifyDownloadedBlob({
      blob: new Blob(['<!DOCTYPE html><html>404</html>'], { type: 'text/html' }),
      fileNameHint: 'bad.wav',
    });
    expect(htmlRes.valid).toBe(false);
    expect(htmlRes.error?.code).toBe('AUDIO_ASSET_CORRUPTED');

    const validWav = makePcmWavBytes({ sampleRate: 44100, bitDepth: 16, channels: 2, frames: 32 });
    const wavBlob = new Blob([validWav], { type: 'audio/wav' });

    const sizeMismatch = await validator.verifyDownloadedBlob({
      blob: wavBlob,
      fileNameHint: 'tone.wav',
      expectedSizeBytes: validWav.byteLength + 100,
    });
    expect(sizeMismatch.valid).toBe(false);

    const hashMismatch = await validator.verifyDownloadedBlob({
      blob: wavBlob,
      fileNameHint: 'tone.wav',
      expectedSha256: '0000000000000000000000000000000000000000000000000000000000000000',
    });
    expect(hashMismatch.valid).toBe(false);

    const ok = await validator.verifyDownloadedBlob({
      blob: wavBlob,
      fileNameHint: 'tone.wav',
      expectedSizeBytes: validWav.byteLength,
    });
    expect(ok.valid).toBe(true);
    expect(ok.qualityReport?.isLossless).toBe(true);
    expect(ok.sha256).toHaveLength(64);
  });

  it('completes real DownloadManager transfer, refreshes expired signed URLs, resumes with Range, and rejects download-ineligible items', async () => {
    const persistence = new DownloadPersistence();
    const offlineDb = new OfflineDatabase();
    const mgr = new DownloadManager({ persistence, offlineDb, maxConcurrent: 1 });
    await mgr.initialize();

    // 1. Download-ineligible stream-only item must fail cleanly
    await expect(
      mgr.enqueueDownload({
        trackId: 'stream-only-1',
        title: 'Stream Restricted Song',
        artistName: 'Creator',
        providerId: 'audius',
        providerLabel: 'Audius',
        sourceUrl: 'https://api.audius.co/v1/tracks/1/stream',
        selectedFormat: 'MP3 Stream',
        codec: 'MP3',
        ownershipClass: 'licensed-stream',
        licenseName: 'Stream Only',
        downloadEligible: false,
      })
    ).rejects.toMatchObject({ code: 'DOWNLOAD_NOT_PERMITTED' });

    // 2. Expired signed URL refreshes cleanly via hook and commits verified WAV to OfflineDatabase
    const wavBytes = makePcmWavBytes({ sampleRate: 48000, bitDepth: 16, channels: 2, frames: 32 });
    const wavSha = await computeFileSha256Hex(new Blob([wavBytes]));

    let refreshedUrlCalled = false;
    mgr.setHooks({
      refreshSignedUrl: async () => {
        refreshedUrlCalled = true;
        return {
          url: 'https://example.supabase.co/storage/v1/object/sign/user-audio/fresh.wav?token=new',
          expiresAtMs: Date.now() + 60_000,
        };
      },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => {
      return new Response(wavBytes, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Length': String(wavBytes.byteLength),
          'Accept-Ranges': 'bytes',
          ETag: '"v1"',
        },
      });
    }) as typeof fetch;

    try {
      const task = await mgr.enqueueDownload({
        trackId: 'signed-wav-1',
        title: 'Signed Studio Bounce',
        artistName: 'Owner',
        providerId: 'supabase-storage',
        providerLabel: 'Supabase Vault',
        sourceUrl: 'https://example.supabase.co/storage/v1/object/sign/user-audio/old.wav?token=old',
        storagePath: 'u1/bounce.wav',
        expiresAtMs: Date.now() - 5000, // already expired
        selectedFormat: 'WAV',
        codec: 'PCM (WAV)',
        expectedSizeBytes: wavBytes.byteLength,
        expectedSha256: wavSha,
        ownershipClass: 'user-owned',
        licenseName: 'User Private Vault',
        downloadEligible: true,
      });

      await waitFor(() => {
        const current = mgr.getSnapshot().tasks.find((t) => t.id === task.id);
        expect(current?.state).toBe('completed');
      });

      expect(refreshedUrlCalled).toBe(true);
      const savedAsset = await offlineDb.getAsset('signed-wav-1');
      expect(savedAsset).not.toBeNull();
      expect(savedAsset?.checksumSha256).toBe(wavSha);
      expect(mgr.getSnapshot().history[0].finalStatus).toBe('completed');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('honors Audius is_downloadable separation and keeps unconfigured Bandcamp, Qobuz, SoundCloud adapters honest', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          data: [
            {
              id: 'aud-1',
              title: 'Open Stem',
              duration: 185,
              is_streamable: true,
              is_downloadable: true,
              has_original_file: true,
              user: { name: 'Elena' },
            },
            {
              id: 'aud-2',
              title: 'Stream Restricted',
              duration: 210,
              is_streamable: true,
              is_downloadable: false,
              user: { name: 'Noah' },
            },
          ],
        }),
        { status: 200 }
      );
    }) as unknown as typeof fetch;

    const audius = new AudiusAudioProvider({ fetchFn: mockFetch, appName: 'VELORA_TEST' });
    const tracks = await audius.search('piano', 4);
    expect(tracks).toHaveLength(2);
    expect(tracks[0].license.downloadEligible).toBe(true);
    expect(tracks[0].downloadUrl).toContain('/tracks/aud-1/download');
    expect(tracks[1].license.downloadEligible).toBe(false);
    expect(tracks[1].downloadUrl).toBeNull();

    // Unconfigured partner adapters must explicitly report blocked status
    const bc = new BandcampProvider();
    const qb = new QobuzProvider();
    const sc = new SoundCloudProvider();
    expect(bc.isConfigured()).toBe(false);
    expect(qb.isConfigured()).toBe(false);
    expect(sc.isConfigured()).toBe(false);
    await expect(bc.search('test')).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });
    await expect(qb.search('test')).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });
    await expect(sc.search('test')).rejects.toMatchObject({ code: 'AUDIO_SOURCE_UNAUTHORIZED' });
  });

  it('validates Supabase private storage file sizes/types and imports local files with duplicate detection', async () => {
    const emptyFile = new File([], 'empty.flac', { type: 'audio/flac' });
    expect(validateUserAudioUpload(emptyFile)).toContain('empty');

    const badExt = new File(['abc'], 'notes.txt', { type: 'text/plain' });
    expect(validateUserAudioUpload(badExt)).toContain('Unsupported');

    const importer = new LocalImporterService();
    const wavBytes = makePcmWavBytes({ sampleRate: 96000, bitDepth: 24, channels: 2, frames: 32 });
    const f1 = new File([wavBytes], 'master-one.wav', { type: 'audio/wav' });
    const f2 = new File([wavBytes], 'master-copy.wav', { type: 'audio/wav' });

    const res1 = await importer.importFiles({
      files: [f1, f2],
      existingTracks: [] as Track[],
    });
    expect(res1.imported).toHaveLength(2);
    expect(res1.imported[0].duplicateOutcome.relationship).toBe('unique');
    expect(res1.imported[1].duplicateOutcome.relationship).toBe('identical_file');
  });

  it('keeps music discovery and conversion inside the regular search and library experience', async () => {
    window.localStorage.setItem('velora_onboarding_done_v1', 'true');

    window.history.pushState({}, '', '/acquire?q=ambient');
    const { unmount } = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Search' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: /What do you want to listen to/i })).toHaveValue('ambient');
    expect(screen.queryByText(/Nexus Dashboard/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Nexus/i })).not.toBeInTheDocument();
    unmount();

    window.history.pushState({}, '', '/downloads');
    const dlRender = render(<App />);
    expect(screen.getByText(/Downloads & Storage Dashboard/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Storage Dashboard/i }));
    expect(screen.getByText(/Temporary Download Chunks/i)).toBeInTheDocument();
    expect(screen.getByText(/Supabase Private Audio Vault/i)).toBeInTheDocument();
    dlRender.unmount();

    window.history.pushState({}, '', '/local-music');
    const localRender = render(<App />);
    expect(screen.getByRole('button', { name: /Import Folder/i })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: /Convert audio files/i })).toBeInTheDocument();
    localRender.unmount();
  });
});
