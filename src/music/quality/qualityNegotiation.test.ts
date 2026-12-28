import { describe, expect, it } from 'vitest';
import type { AudioSourceCandidate } from '../sources/types/source.types';
import { negotiateProviderQuality } from './qualityNegotiation';

function makeCandidate(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: 'c1',
    trackId: 't1',
    providerId: 'internet-archive',
    providerLabel: 'Internet Archive',
    sourceType: 'remote-url',
    streamUrl: 'https://archive.example/track.flac',
    requiresCors: true,
    title: 'Sample',
    artistName: 'Artist',
    license: {
      ownershipClass: 'public-domain',
      licenseName: 'CC0',
      downloadEligible: true,
    },
    available: true,
    quality: {
      format: 'FLAC',
      codec: 'FLAC',
      sampleRateHz: 96000,
      bitDepth: 24,
      bitrateKbps: 2800,
      isLossless: true,
      verifiedBySignature: true,
    },
    ...overrides,
  };
}

describe('negotiateProviderQuality', () => {
  it('returns unavailable when candidate is not playable', () => {
    const res = negotiateProviderQuality(makeCandidate({ available: false, streamUrl: null }));
    expect(res.outcome).toBe('unavailable');
  });

  it('negotiates exact verified Hi-Res and preserves evidence fields', () => {
    const res = negotiateProviderQuality(
      makeCandidate({
        availableVersions: [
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
            id: 'flac-hires',
            formatLabel: 'FLAC 24/96',
            codec: 'FLAC',
            sampleRateHz: 96000,
            bitDepth: 24,
            bitrateKbps: 2800,
            fileSizeBytes: 60_000_000,
            isLossless: true,
            tier: 'hi-res',
            downloadEligible: true,
          },
        ],
      }),
      'hi-res-preferred'
    );
    expect(res.outcome).toBe('negotiated-exact');
    expect(res.selectedVersion?.id).toBe('flac-hires');
    expect(res.evidence.verifiedBySignature).toBe(true);
    expect(res.evidence.sampleRateHz).toBe(96000);
    expect(res.evidence.bitDepth).toBe(24);
  });

  it('flags unverified lossless claims honestly', () => {
    const res = negotiateProviderQuality(
      makeCandidate({
        quality: {
          format: 'FLAC',
          codec: 'FLAC',
          isLossless: true,
          verifiedBySignature: false,
        },
      }),
      'lossless-preferred'
    );
    expect(res.outcome).toBe('unverified-claim');
    expect(res.evidence.verifiedBySignature).toBe(false);
  });

  it('selects lower-bitrate version in data-saving mode', () => {
    const res = negotiateProviderQuality(
      makeCandidate({
        availableVersions: [
          {
            id: 'flac',
            formatLabel: 'FLAC',
            codec: 'FLAC',
            sampleRateHz: 44100,
            bitDepth: 16,
            bitrateKbps: 900,
            fileSizeBytes: 25_000_000,
            isLossless: true,
            tier: 'cd-quality',
            downloadEligible: true,
          },
          {
            id: 'aac-128',
            formatLabel: 'AAC 128',
            codec: 'AAC',
            sampleRateHz: 44100,
            bitDepth: null,
            bitrateKbps: 128,
            fileSizeBytes: 3_000_000,
            isLossless: false,
            tier: 'lossy',
            downloadEligible: true,
          },
        ],
      }),
      'data-saving'
    );
    expect(res.outcome).toBe('negotiated-exact');
    expect(res.selectedVersion?.id).toBe('aac-128');
  });
});
