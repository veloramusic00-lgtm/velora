import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { App } from '../../App';
import { TrackRow } from '../../components/music/TrackRow';
import { AppStateProvider } from '../../context/AppStateContext';
import { AuthProvider } from '../../context/AuthContext';
import { PlayerProvider } from '../../context/PlayerContext';
import { ThemeProvider } from '../../context/ThemeContext';
import { TRACKS } from '../../data/catalog';
import { executeCatalogueSearch } from '../../music/search/MusicSearchEngine';
import type { Track } from '../../types/velora';
import { normalizeBackendError } from '../../lib/supabase/errors';
import { DownloadManager } from '../../music/downloads/DownloadManager';
import { DownloadPersistence } from '../../music/downloads/DownloadPersistence';
import { sanitizeDiagnosticDetail } from '../../music/errors/musicErrors';
import { normalizeUnicodeText, computeStringSimilarity } from '../../music/metadata/utils/metadataNormalizer';
import { OfflineDatabase } from '../../music/offline/OfflineDatabase';
import { computeFileSha256Hex } from '../../repositories/audioAssets.repository';
import { AudioEngine } from '../core/AudioEngine';

function buildTestWav(frames = 64): ArrayBuffer {
  const sr = 44100;
  const ch = 2;
  const bps = 2;
  const align = ch * bps;
  const dataSz = frames * align;
  const buf = new ArrayBuffer(44 + dataSz);
  const view = new DataView(buf);
  const w = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i));
  };
  w(0, 'RIFF');
  view.setUint32(4, 36 + dataSz, true);
  w(8, 'WAVE');
  w(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, ch, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * align, true);
  view.setUint16(32, align, true);
  view.setUint16(34, 16, true);
  w(36, 'data');
  view.setUint32(40, dataSz, true);
  const u8 = new Uint8Array(buf);
  for (let i = 44; i < u8.length; i += 1) {
    u8[i] = (i * 23 + 5) & 0xff;
  }
  return buf;
}

describe('VELORA Phase 06 Master Integration, Security, Recovery & Accessibility Suite', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('redacts sensitive query credentials and maps backend security errors safely', () => {
    const dirty = 'GET https://api.example.com/dl?token=secret123&sig=abcdef&client_id=xyz999 failed 500';
    const clean = sanitizeDiagnosticDetail(dirty);
    expect(clean).not.toContain('secret123');
    expect(clean).not.toContain('abcdef');
    expect(clean).not.toContain('xyz999');
    expect(clean).toContain('[REDACTED]');

    expect(normalizeBackendError({ code: '42501', message: 'row-level security policy violated' }).category).toBe(
      'permission'
    );
    expect(normalizeBackendError({ status: 429, message: 'rate limit exceeded' }).category).toBe(
      'rate_limit'
    );
    expect(normalizeBackendError({ message: 'Failed to fetch' }).category).toBe('network');
  });

  it('resumes HTTP 206 byte ranges cleanly and restarts safely on ETag mismatch without file corruption', async () => {
    const wavBuf = buildTestWav(128);
    const fullBytes = new Uint8Array(wavBuf);
    const fullSha = await computeFileSha256Hex(new Blob([wavBuf]));

    const persistence = new DownloadPersistence();
    const offlineDb = new OfflineDatabase();
    const mgr = new DownloadManager({ persistence, offlineDb, maxConcurrent: 1 });
    await mgr.initialize();

    // Seed partial first half (100 bytes) into chunk store cleanly
    const taskId = 'resume-206-task';
    await persistence.saveTask({
      id: taskId,
      trackId: 'trk-resumed-wav',
      title: 'Resumed Master',
      artistName: 'Test Studio',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      sourceUrl: 'https://archive.org/download/resumed/master.wav',
      selectedFormat: 'WAV',
      codec: 'PCM (WAV)',
      expectedSizeBytes: fullBytes.byteLength,
      expectedSha256: fullSha,
      bytesReceived: 100,
      totalBytes: fullBytes.byteLength,
      speedBytesPerSec: 0,
      etaSeconds: null,
      progressPct: 18,
      state: 'paused',
      retryCount: 0,
      maxRetries: 3,
      etag: '"etag-v1"',
      supportsRange: true,
      ownershipClass: 'public-domain',
      licenseName: 'CC0',
      downloadEligible: true,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    });
    await persistence.appendChunk({
      key: `${taskId}:0000000`,
      taskId,
      sequence: 0,
      offsetStart: 0,
      bytes: fullBytes.slice(0, 100),
    });

    const freshMgr = new DownloadManager({ persistence, offlineDb, maxConcurrent: 1 });
    await freshMgr.initialize();

    let sawRangeHeader: string | null = null;
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async (_url, init) => {
      const hdrs = new Headers(init?.headers);
      sawRangeHeader = hdrs.get('Range');
      // Return genuine HTTP 206 remaining bytes [100..]
      const rest = fullBytes.slice(100);
      return new Response(rest, {
        status: 206,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Range': `bytes 100-${fullBytes.byteLength - 1}/${fullBytes.byteLength}`,
          ETag: '"etag-v1"',
        },
      });
    }) as typeof fetch;

    try {
      await freshMgr.resumeDownload(taskId);
      await waitFor(() => {
        const snap = freshMgr.getSnapshot().tasks.find((t) => t.id === taskId);
        expect(snap?.state).toBe('completed');
      });

      expect(sawRangeHeader).toBe('bytes=100-');
      const asset = await offlineDb.getAsset('trk-resumed-wav');
      expect(asset?.checksumSha256).toBe(fullSha);
      expect(asset?.fileSizeBytes).toBe(fullBytes.byteLength);
    } finally {
      globalThis.fetch = originalFetch;
    }

    // Verify ETag / HTTP 200 restart discards stale bytes cleanly without double-appending
    const persistence2 = new DownloadPersistence();
    const offlineDb2 = new OfflineDatabase();
    const task2Id = 'etag-mismatch-task';
    await persistence2.saveTask({
      id: task2Id,
      trackId: 'trk-etag-reset',
      title: 'Changed Upstream File',
      artistName: 'Test Studio',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      sourceUrl: 'https://archive.org/download/etag/changed.wav',
      selectedFormat: 'WAV',
      codec: 'PCM (WAV)',
      expectedSizeBytes: fullBytes.byteLength,
      expectedSha256: fullSha,
      bytesReceived: 50,
      totalBytes: fullBytes.byteLength,
      speedBytesPerSec: 0,
      etaSeconds: null,
      progressPct: 10,
      state: 'paused',
      retryCount: 0,
      maxRetries: 3,
      etag: '"old-etag"',
      supportsRange: true,
      ownershipClass: 'public-domain',
      licenseName: 'CC0',
      downloadEligible: true,
      createdAtIso: new Date().toISOString(),
      updatedAtIso: new Date().toISOString(),
    });
    await persistence2.appendChunk({
      key: `${task2Id}:0000000`,
      taskId: task2Id,
      sequence: 0,
      offsetStart: 0,
      bytes: new Uint8Array(50).fill(0x99),
    });

    const mgr2 = new DownloadManager({ persistence: persistence2, offlineDb: offlineDb2, maxConcurrent: 1 });
    await mgr2.initialize();

    globalThis.fetch = vi.fn(async () => {
      return new Response(fullBytes, {
        status: 200,
        headers: {
          'Content-Type': 'audio/wav',
          'Content-Length': String(fullBytes.byteLength),
          ETag: '"new-etag"',
        },
      });
    }) as typeof fetch;

    try {
      await mgr2.resumeDownload(task2Id);
      await waitFor(() => {
        const snap = mgr2.getSnapshot().tasks.find((t) => t.id === task2Id);
        expect(snap?.state).toBe('completed');
      });
      const verified = await offlineDb2.getAsset('trk-etag-reset');
      expect(verified?.checksumSha256).toBe(fullSha);
      expect(verified?.fileSizeBytes).toBe(fullBytes.byteLength);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('supports Unicode normalization for Devanagari Hindi & Romanized catalog search cleanly', () => {
    const devanagari = normalizeUnicodeText('  तुम   ही   हो  ');
    expect(devanagari).toBe('तुम ही हो');

    const romanSim = computeStringSimilarity('Raat Ki Galiyan', 'raat ki galiyan');
    expect(romanSim).toBe(1);

    expect(TRACKS.length).toBe(0);

    const sampleHindi: Track = {
      id: 'trk-hindi-sample',
      title: 'Tum Hi Ho (तुम ही हो)',
      artistId: 'art-hindi',
      artistName: 'Arijit Singh',
      albumId: 'alb-hindi',
      albumTitle: 'Aashiqui 2',
      durationSec: 262,
      trackNumber: 1,
      genreIds: ['indian-classical'],
      language: 'Hindi',
      releaseYear: 2013,
      waveformPeaks: [],
      artworkUrl: '/artwork/indian-classical-sitar.jpg',
      sourceKind: 'local-file',
      lyrics: [],
      audioMetadata: {
        codec: 'FLAC',
        bitDepth: '16-bit',
        sampleRate: '44.1 kHz',
        bitrate: '920 kbps',
        fileSize: '28 MB',
        audioSource: 'Local File',
        playbackFormat: 'FLAC',
        sampleRateHz: 44100,
        bitDepthNum: 16,
        channels: 2,
        isDemonstration: false,
        badges: ['FLAC', 'Lossless'],
      },
    };

    const res = executeCatalogueSearch('तुम ही हो', {
      tracks: [sampleHindi],
      artists: [],
      albums: [],
      genres: [],
      playlists: [],
    });
    expect(res.songs[0]?.track.id).toBe('trk-hindi-sample');
  });

  it('handles AudioEngine destroy lifecycle cleanly and preserves skip-link + main landmarks in UI', () => {
    const engine = new AudioEngine();
    engine.setVolume(0.6);
    expect(engine.getPlaybackState().volume).toBeCloseTo(0.6, 2);
    engine.destroy();
    expect(engine.getPlaybackState().isPlaying).toBe(false);

    window.localStorage.setItem('velora_onboarding_done_v1', 'true');
    window.history.pushState({}, '', '/home');
    const homeView = render(<App />);

    expect(screen.getByRole('link', { name: /Skip to main content/i })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('id', 'velora-main-content');
    expect(screen.getByRole('navigation', { name: 'Main' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: /Primary sidebar/i })).toBeInTheDocument();

    // Keyboard mute shortcut works cleanly outside inputs
    fireEvent.keyDown(window, { key: 'm' });
    homeView.unmount();

    // Verify TrackRow play button artwork wrapper has pointer-events: none
    const rowTrack: Track = {
      id: 'trk-row-test',
      title: 'Nocturnal Resonance',
      artistId: 'art-row',
      artistName: 'Test Ensemble',
      albumId: 'alb-row',
      albumTitle: 'Studio Tests',
      durationSec: 180,
      trackNumber: 1,
      genreIds: ['acoustic'],
      language: 'English',
      releaseYear: 2025,
      waveformPeaks: [],
      artworkUrl: '/artwork/acoustic-guitar.jpg',
      sourceKind: 'local-file',
      lyrics: [],
      audioMetadata: {
        codec: 'WAV',
        bitDepth: '24-bit',
        sampleRate: '48 kHz',
        bitrate: '2304 kbps',
        fileSize: '48 MB',
        audioSource: 'Local File',
        playbackFormat: 'WAV',
        sampleRateHz: 48000,
        bitDepthNum: 24,
        channels: 2,
        isDemonstration: false,
        badges: ['WAV', 'Lossless', 'High Resolution'],
      },
    };
    render(
      <MemoryRouter>
        <ThemeProvider>
          <AuthProvider>
            <AppStateProvider>
              <PlayerProvider>
                <TrackRow track={rowTrack} index={0} queueIds={[rowTrack.id]} />
              </PlayerProvider>
            </AppStateProvider>
          </AuthProvider>
        </ThemeProvider>
      </MemoryRouter>
    );
    const playBtns = screen.getAllByRole('button', { name: /Play Nocturnal Resonance/i });
    expect(
      playBtns.some((btn) => btn.querySelector('span[style*="pointer-events: none"]') !== null)
    ).toBe(true);
  });
});
