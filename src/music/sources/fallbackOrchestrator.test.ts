import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Track } from '../../types/velora';
import { FallbackOrchestrator } from './fallbackOrchestrator';
import {
  clearPlaybackTelemetry,
  classifyPlaybackError,
  getPlaybackTelemetrySnapshot,
} from './playbackTelemetry';
import { SourceHealthTracker } from './sourceHealthTracker';
import type { AudioSourceCandidate } from './types/source.types';

function makeTrack(): Track {
  return {
    id: 'trk-fb',
    title: 'Quiet Harbor',
    artistId: 'art-1',
    artistName: 'Northbound',
    albumId: 'alb-1',
    albumTitle: 'Coastal Lines',
    durationSec: 210,
    artworkUrl: '',
    genreIds: ['ambient'],
    language: 'English',
    releaseYear: 2024,
    waveformPeaks: [],
    audioMetadata: {
      codec: 'Unknown',
      bitDepth: 'Unknown',
      sampleRate: 'Unknown',
      bitrate: 'Unknown',
      fileSize: 'Unknown',
      audioSource: 'Test',
      playbackFormat: 'Unknown',
      badges: [],
      isDemonstration: false,
    },
    sourceKind: 'remote-url',
    isrc: 'USRC12345678',
  };
}

function makeCandidate(id: string, providerId: AudioSourceCandidate['providerId'], isLossless = false): AudioSourceCandidate {
  return {
    id,
    trackId: 'p-1',
    providerId,
    providerLabel: providerId,
    sourceType: 'remote-url',
    streamUrl: `https://audio.example/${id}`,
    requiresCors: true,
    title: 'Quiet Harbor',
    artistName: 'Northbound',
    albumTitle: 'Coastal Lines',
    durationSec: 210,
    isrc: 'USRC12345678',
    quality: {
      format: isLossless ? 'FLAC' : 'MP3',
      codec: isLossless ? 'FLAC' : 'MP3',
      isLossless,
      verifiedBySignature: true,
      bitrateKbps: isLossless ? 900 : 320,
      sampleRateHz: 44100,
      bitDepth: isLossless ? 16 : null,
    },
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
  };
}

describe('FallbackOrchestrator', () => {
  beforeEach(() => {
    clearPlaybackTelemetry();
  });

  it('classifies expired URLs, unsupported codecs, CORS, and auth failures accurately', () => {
    expect(classifyPlaybackError({ code: 'EXPIRED_SIGNED_URL', message: 'Expired', recoverable: true })).toBe('expired-url');
    expect(classifyPlaybackError({ code: 'UNSUPPORTED_CODEC', message: 'No codec', recoverable: false })).toBe('unsupported-codec');
    expect(classifyPlaybackError({ code: 'NETWORK_ERROR', message: 'CORS policy blocked', recoverable: true })).toBe('cors');
    expect(classifyPlaybackError({ code: 'NETWORK_ERROR', message: 'HTTP 403 forbidden', recoverable: true })).toBe('auth-error');
  });

  it('falls back across multiple candidates, restores playback position, and records health/telemetry', async () => {
    const orchestrator = new FallbackOrchestrator();
    const tracker = new SourceHealthTracker({ persist: false });
    const attemptedUrls = new Set<string>();
    const attemptPlayback = vi
      .fn<(candidate: AudioSourceCandidate, startPositionSec: number) => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    const outcome = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'EXPIRED_SIGNED_URL', message: 'Signed URL expired', recoverable: true },
      failedProviderId: 'jamendo',
      failedUrl: 'https://audio.example/expired',
      positionSec: 74.5,
      attemptedUrls,
      qualityPreference: 'lossless-preferred',
      collectCandidates: async () => [
        makeCandidate('alt-flac', 'internet-archive', true),
        makeCandidate('alt-mp3', 'audius', false),
      ],
      attemptPlayback,
      isTrackStillActive: () => true,
      healthTracker: tracker,
    });

    expect(outcome.status).toBe('recovered');
    expect(outcome.selectedCandidate?.id).toBe('alt-mp3');
    expect(outcome.attemptsMade).toBe(2);
    expect(outcome.restoredPositionSec).toBe(74.5);
    expect(attemptPlayback).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'alt-flac' }), 74.5);
    expect(attemptPlayback).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'alt-mp3' }), 74.5);

    const events = getPlaybackTelemetrySnapshot();
    expect(events.some((e) => e.type === 'fallback-succeeded' && e.providerId === 'audius')).toBe(true);
    expect(tracker.getSnapshot().find((r) => r.providerId === 'jamendo')?.totalFailures).toBe(1);
    expect(tracker.getSnapshot().find((r) => r.providerId === 'audius')?.totalSuccesses).toBe(1);
  });

  it('prevents duplicate concurrent fallback operations for the same track', async () => {
    const orchestrator = new FallbackOrchestrator();
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'NETWORK_ERROR', message: 'Dropped', recoverable: true },
      positionSec: 10,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => {
        await gate;
        return [makeCandidate('alt-1', 'audius')];
      },
      attemptPlayback: async () => true,
      isTrackStillActive: () => true,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });

    const second = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'NETWORK_ERROR', message: 'Duplicate error', recoverable: true },
      positionSec: 10,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [],
      attemptPlayback: async () => false,
      isTrackStillActive: () => true,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });

    expect(second.status).toBe('skipped-in-flight');
    releaseFirst();
    const firstOutcome = await first;
    expect(firstOutcome.status).toBe('recovered');
  });

  it('cancels cleanly without interrupting if the active track changed mid-fallback', async () => {
    const orchestrator = new FallbackOrchestrator();
    const attemptPlayback = vi.fn(async () => true);

    const outcome = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'DECODE_ERROR', message: 'Corrupt frame', recoverable: true },
      positionSec: 25,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [makeCandidate('alt-1', 'audius')],
      attemptPlayback,
      isTrackStillActive: () => false,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });

    expect(outcome.status).toBe('cancelled');
    expect(attemptPlayback).not.toHaveBeenCalled();
  });

  it('stops on non-recoverable errors such as AUTOPLAY_BLOCKED', async () => {
    const orchestrator = new FallbackOrchestrator();
    const outcome = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'AUTOPLAY_BLOCKED', message: 'Gesture required', recoverable: false },
      positionSec: 0,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [makeCandidate('alt-1', 'audius')],
      attemptPlayback: async () => true,
      isTrackStillActive: () => true,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });
    expect(outcome.status).toBe('non-recoverable');
    expect(outcome.attemptsMade).toBe(0);
  });

  it('handles non-seekable sources and explicit restorePosition outcomes honestly', async () => {
    const orchestrator = new FallbackOrchestrator();
    const attemptPlayback = vi.fn(async () => true);

    const nonSeekable = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'NETWORK_ERROR', message: 'Dropped', recoverable: true },
      positionSec: 60,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [makeCandidate('alt-1', 'audius')],
      attemptPlayback,
      isPositionSeekable: () => false,
      isTrackStillActive: () => true,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });
    expect(nonSeekable.status).toBe('recovered');
    expect(nonSeekable.positionRestored).toBe(false);
    expect(nonSeekable.restoredPositionSec).toBe(0);
    expect(attemptPlayback).toHaveBeenCalledWith(expect.objectContaining({ id: 'alt-1' }), 0);

    const failedRestore = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'NETWORK_ERROR', message: 'Dropped', recoverable: true },
      positionSec: 45,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [makeCandidate('alt-2', 'internet-archive', true)],
      attemptPlayback: async () => true,
      isPositionSeekable: () => true,
      restorePosition: async () => false,
      isTrackStillActive: () => true,
      healthTracker: new SourceHealthTracker({ persist: false }),
    });
    expect(failedRestore.status).toBe('recovered');
    expect(failedRestore.positionRestored).toBe(false);
    expect(failedRestore.restoredPositionSec).toBe(0);
  });

  it('never records NotAllowedError as provider failure and classifies HTTP 429 as rate-limited', async () => {
    const orchestrator = new FallbackOrchestrator();
    const tracker = new SourceHealthTracker({ persist: false });

    const notAllowed = await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'UNKNOWN', message: 'NotAllowedError: user gesture required', recoverable: true },
      failedProviderId: 'audius',
      positionSec: 0,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [],
      attemptPlayback: async () => false,
      isTrackStillActive: () => true,
      healthTracker: tracker,
    });
    expect(notAllowed.status).toBe('non-recoverable');
    expect(tracker.getSnapshot().length).toBe(0);

    await orchestrator.runFallback({
      track: makeTrack(),
      error: { code: 'NETWORK_ERROR', message: 'HTTP 429 rate limited', recoverable: true },
      failedProviderId: 'jamendo',
      positionSec: 0,
      attemptedUrls: new Set(),
      qualityPreference: 'highest-available',
      collectCandidates: async () => [],
      attemptPlayback: async () => false,
      isTrackStillActive: () => true,
      healthTracker: tracker,
    });
    expect(tracker.getSnapshot().find((r) => r.providerId === 'jamendo')?.lastError).toContain('429');
  });
});
