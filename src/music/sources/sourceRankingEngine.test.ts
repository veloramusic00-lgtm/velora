import { describe, expect, it } from 'vitest';
import type { Track } from '../../types/velora';
import { SourceHealthTracker } from './sourceHealthTracker';
import { rankSourceCandidatesForTrack } from './sourceRankingEngine';
import type { AudioSourceCandidate } from './types/source.types';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'trk-1',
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
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: overrides.id ?? 'cand-1',
    trackId: 'p-1',
    providerId: overrides.providerId ?? 'audius',
    providerLabel: overrides.providerLabel ?? 'Audius',
    sourceType: 'remote-url',
    streamUrl: overrides.streamUrl ?? `https://audio.example/${overrides.id ?? 'cand-1'}`,
    requiresCors: true,
    title: 'Quiet Harbor',
    artistName: 'Northbound',
    albumTitle: 'Coastal Lines',
    durationSec: 210,
    isrc: 'USRC12345678',
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

describe('rankSourceCandidatesForTrack', () => {
  it('never picks a higher-bitrate wrong recording or wrong edition over an exact match', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    const exactMp3 = makeCandidate({
      id: 'exact-mp3',
      quality: { format: 'MP3', codec: 'MP3', bitrateKbps: 192, isLossless: false, verifiedBySignature: true },
    });
    const wrongRemixHiRes = makeCandidate({
      id: 'wrong-remix-hires',
      title: 'Quiet Harbor (Club Remix)',
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 192000, bitDepth: 24, isLossless: true, verifiedBySignature: true },
    });
    const wrongIsrcHiRes = makeCandidate({
      id: 'wrong-isrc-hires',
      isrc: 'USRC99999999',
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 192000, bitDepth: 24, isLossless: true, verifiedBySignature: true },
    });

    const ranked = rankSourceCandidatesForTrack(
      makeTrack(),
      [wrongRemixHiRes, wrongIsrcHiRes, exactMp3],
      { healthTracker: tracker, preference: 'hi-res-preferred' }
    );
    expect(ranked.map((r) => r.candidate.id)).toEqual(['exact-mp3']);
  });

  it('excludes providers in cooldown, respects recovery, and deduplicates identical stream URLs', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    const now = 5_000_000;
    tracker.recordFailure('audius', '503', now);
    tracker.recordFailure('audius', '503', now + 10);
    tracker.recordFailure('audius', '503', now + 20);

    const audius = makeCandidate({ id: 'aud-1', providerId: 'audius', streamUrl: 'https://audio.example/shared' });
    const ia = makeCandidate({ id: 'ia-1', providerId: 'internet-archive', streamUrl: 'https://audio.example/ia' });
    const iaDup = makeCandidate({ id: 'ia-dup', providerId: 'internet-archive', streamUrl: 'https://audio.example/ia' });

    const duringCooldown = rankSourceCandidatesForTrack(
      makeTrack(),
      [audius, ia, iaDup],
      { healthTracker: tracker, nowMs: now + 1_000 }
    );
    expect(duringCooldown.map((r) => r.candidate.id)).toEqual(['ia-1']);

    tracker.recordSuccess('audius', 50, now + 2_000);
    const afterRecovery = rankSourceCandidatesForTrack(
      makeTrack(),
      [audius, ia],
      { healthTracker: tracker, nowMs: now + 2_500 }
    );
    expect(afterRecovery.length).toBe(2);
  });

  it('ranks verified lossless above unverified claims and respects data-saving preference', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    const verifiedFlac = makeCandidate({
      id: 'verified-flac',
      providerId: 'internet-archive',
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 44100, bitDepth: 16, bitrateKbps: 900, isLossless: true, verifiedBySignature: true },
    });
    const unverifiedFlac = makeCandidate({
      id: 'unverified-flac',
      providerId: 'audius',
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 96000, bitDepth: 24, isLossless: true, verifiedBySignature: false },
    });
    const aacLow = makeCandidate({
      id: 'aac-low',
      providerId: 'jamendo',
      quality: { format: 'AAC', codec: 'AAC', bitrateKbps: 128, isLossless: false, verifiedBySignature: true },
    });

    const lossless = rankSourceCandidatesForTrack(
      makeTrack(),
      [unverifiedFlac, aacLow, verifiedFlac],
      { healthTracker: tracker, preference: 'lossless-preferred' }
    );
    expect(lossless[0].candidate.id).toBe('verified-flac');

    const dataSaving = rankSourceCandidatesForTrack(
      makeTrack(),
      [verifiedFlac, aacLow],
      { healthTracker: tracker, preference: 'data-saving' }
    );
    expect(dataSaving[0].candidate.id).toBe('aac-low');
  });

  it('supports local-preferred and lowest-latency modes with explainable confidence fields', () => {
    const tracker = new SourceHealthTracker({ persist: false });
    tracker.recordSuccess('fast-prov' as never, 40, 1_000);
    tracker.recordSuccess('slow-prov' as never, 2500, 1_000);

    const localMp3 = makeCandidate({
      id: 'local-mp3',
      providerId: 'local-device',
      sourceType: 'local-file',
      quality: { format: 'MP3', codec: 'MP3', bitrateKbps: 256, isLossless: false, verifiedBySignature: true },
    });
    const remoteFlac = makeCandidate({
      id: 'remote-flac',
      providerId: 'internet-archive',
      sourceType: 'remote-url',
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 44100, bitDepth: 16, isLossless: true, verifiedBySignature: true },
    });

    const localFirst = rankSourceCandidatesForTrack(
      makeTrack(),
      [remoteFlac, localMp3],
      { healthTracker: tracker, preference: 'local-preferred' }
    );
    expect(localFirst[0].candidate.id).toBe('local-mp3');
    expect(localFirst[0].editionMatch).toBe(true);
    expect(localFirst[0].identityConfidence).toBe(1);
    expect(localFirst[0].codecConfidence).toBeGreaterThan(0);
    expect(localFirst[0].reasons.some((r) => r.includes('Provenance:'))).toBe(true);

    const fast = makeCandidate({
      id: 'fast',
      providerId: 'fast-prov' as never,
      quality: { format: 'MP3', codec: 'MP3', bitrateKbps: 192, isLossless: false, verifiedBySignature: true },
    });
    const slow = makeCandidate({
      id: 'slow',
      providerId: 'slow-prov' as never,
      quality: { format: 'FLAC', codec: 'FLAC', sampleRateHz: 44100, bitDepth: 16, isLossless: true, verifiedBySignature: true },
    });
    const lowestLatency = rankSourceCandidatesForTrack(
      makeTrack(),
      [slow, fast],
      { healthTracker: tracker, preference: 'lowest-latency' }
    );
    expect(lowestLatency[0].candidate.id).toBe('fast');
  });
});
