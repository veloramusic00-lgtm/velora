import { describe, expect, it } from 'vitest';
import { AcquisitionManager } from '../sources/services/AcquisitionManager';
import { AudioSourceResolver } from '../sources/services/AudioSourceResolver';
import { ProviderSearchCoordinator } from '../sources/services/ProviderSearchCoordinator';
import type { AudioProvider, AudioSourceCandidate } from '../sources/types/source.types';

function candidate(
  id: string,
  quality: AudioSourceCandidate['quality']
): AudioSourceCandidate {
  return {
    id,
    trackId: id,
    providerId: 'internet-archive',
    providerLabel: 'Internet Archive',
    sourceType: 'remote-url',
    streamUrl: `https://archive.org/download/${id}/audio`,
    requiresCors: true,
    title: 'Test Recording',
    artistName: 'Test Artist',
    quality,
    license: {
      ownershipClass: 'public-domain',
      licenseName: 'Public Domain',
      downloadEligible: true,
    },
    available: true,
  };
}

function provider(results: AudioSourceCandidate[]): AudioProvider {
  return {
    id: 'internet-archive',
    displayName: 'Internet Archive',
    isConfigured: () => true,
    search: async () => results,
    resolveForTrack: async () => null,
  };
}

describe('honest acquisition quality handling', () => {
  it('does not silently downgrade strict lossless or hi-res searches', async () => {
    const unverifiedFlac = candidate('claimed-flac', {
      format: 'FLAC',
      codec: 'FLAC',
      isLossless: true,
      verifiedBySignature: false,
      sampleRateHz: 192000,
      bitDepth: 24,
    });
    const verifiedCdLossless = candidate('verified-cd', {
      format: 'FLAC',
      codec: 'FLAC',
      isLossless: true,
      verifiedBySignature: true,
      sampleRateHz: 44100,
      bitDepth: 16,
    });
    const coordinator = new ProviderSearchCoordinator([
      provider([unverifiedFlac, verifiedCdLossless]),
    ]);

    await expect(
      coordinator.search('Test Recording', 5, undefined, undefined, 'lossless-priority')
    ).resolves.toMatchObject({ results: [verifiedCdLossless] });

    const hiRes = await coordinator.search(
      'Test Recording',
      5,
      undefined,
      undefined,
      'hi-res-priority'
    );
    expect(hiRes.results).toEqual([]);
    expect(hiRes.providerNotes).toContain(
      'No playable source with verified hi-res lossless file-signature evidence was found.'
    );
  });

  it('reports measured first-candidate latency from provider completion timing', async () => {
    const coordinator = new ProviderSearchCoordinator([provider([candidate('one', undefined)])]);
    const result = await coordinator.search('Test Recording');
    expect(result.metrics.cacheHit).toBe(false);
    expect(result.metrics.firstResultLatencyMs).not.toBeNull();
    expect(result.metrics.totalLatencyMs).toBeGreaterThanOrEqual(
      result.metrics.firstResultLatencyMs ?? 0
    );
  });

  it('does not invent codec properties or label unverified remote bytes as lossless', () => {
    const manager = new AcquisitionManager({ providers: [] });
    const unknownTrack = manager.candidateToPlayableTrack(candidate('unknown', undefined));
    expect(unknownTrack.audioMetadata).toMatchObject({
      codec: 'Unknown',
      sampleRate: 'Unknown',
      bitDepth: 'Unknown',
      bitrate: 'Unknown',
      playbackFormat: 'Unknown',
      badges: [],
    });
    expect(unknownTrack.audioMetadata.verifiedBySignature).toBe(false);
    expect(unknownTrack.providerId).toBe('internet-archive');

    const claimTrack = manager.candidateToPlayableTrack(
      candidate('claimed', {
        format: 'FLAC',
        codec: 'FLAC',
        isLossless: true,
        verifiedBySignature: false,
        sampleRateHz: 96000,
      })
    );
    expect(claimTrack.audioMetadata.badges).not.toContain('Lossless');
    expect(claimTrack.audioMetadata.sampleRate).toContain('provider-reported');
    expect(claimTrack.ownershipClass).toBe('public-domain');
  });

  it('does not infer an open license from an arbitrary HTTPS audio URL', async () => {
    const manager = new AcquisitionManager({ providers: [] });
    const track = manager.candidateToPlayableTrack(candidate('remote', undefined));
    const resolver = new AudioSourceResolver([]);
    const result = await resolver.resolveTrack({
      ...track,
      sourceKind: 'remote-url',
      audioUrl: 'https://media.example/audio',
      providerId: 'authorized-https',
      ownershipClass: undefined,
      licenseName: null,
      downloadEligible: false,
    });

    expect(result.candidate?.providerId).toBe('authorized-https');
    expect(result.candidate?.license.ownershipClass).toBe('licensed-stream');
    expect(result.candidate?.license.downloadEligible).toBe(false);
  });

  it('resolves persisted Android SAF content URIs only inside the native Android shell', async () => {
    const track = new AcquisitionManager({ providers: [] }).candidateToPlayableTrack(
      candidate('android-local-file', undefined)
    );
    track.sourceKind = 'local-file';
    track.providerId = 'local-device';
    track.audioUrl = 'content://documents/document/music%3Atrack.flac';
    const resolver = new AudioSourceResolver([], []);

    (window as unknown as {
      Capacitor?: { isNativePlatform: () => boolean; getPlatform: () => string };
    }).Capacitor = {
      isNativePlatform: () => true,
      getPlatform: () => 'android',
    };
    await expect(resolver.resolveTrack(track)).resolves.toMatchObject({
      candidate: {
        providerId: 'local-device',
        sourceType: 'local-file',
        streamUrl: track.audioUrl,
      },
    });

    await expect(
      resolver.resolveTrack({
        ...track,
        externalIdentifiers: { accessStatus: 'permission-revoked' },
      })
    ).resolves.toMatchObject({
      candidate: null,
      error: { code: 'AUDIO_SOURCE_UNAVAILABLE' },
    });

    delete (window as unknown as { Capacitor?: unknown }).Capacitor;
    await expect(resolver.resolveTrack(track)).resolves.toMatchObject({
      candidate: null,
      error: { code: 'AUDIO_SOURCE_UNAUTHORIZED' },
    });
  });

  it('surfaces provider resolution failures instead of returning a generic no-source result', async () => {
    const failingProvider: AudioProvider = {
      ...provider([]),
      resolveForTrack: async () => {
        throw new Error('signed URL refresh failed');
      },
    };
    const resolver = new AudioSourceResolver([failingProvider], []);
    const track = new AcquisitionManager({ providers: [] }).candidateToPlayableTrack(
      candidate('cloud-source', undefined)
    );
    track.audioUrl = undefined;

    const outcome = await resolver.resolveTrack(track);
    expect(outcome.candidate).toBeNull();
    expect(outcome.error).toMatchObject({
      code: 'AUDIO_SOURCE_UNAVAILABLE',
      provider: 'internet-archive',
      retryable: true,
    });
    expect(outcome.error?.message).toContain('could not resolve');
  });
});
