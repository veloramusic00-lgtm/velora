import { describe, expect, it, vi } from 'vitest';
import type { Track } from '../../../types/velora';
import { AudioSourceResolver } from './AudioSourceResolver';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

function track(): Track {
  return {
    id: 'local-catalog-track',
    title: 'Quiet Harbor',
    artistId: 'artist-one',
    artistName: 'Northbound',
    albumId: 'album-one',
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
    audioUrl: 'https://primary.example/quiet-harbor',
  };
}

function candidate(
  overrides: Partial<AudioSourceCandidate> = {}
): AudioSourceCandidate {
  return {
    id: 'fallback-one',
    trackId: 'provider-track-one',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://fallback.example/quiet-harbor',
    requiresCors: true,
    title: 'Quiet Harbor',
    artistName: 'Northbound',
    durationSec: 211,
    license: {
      ownershipClass: 'open-license',
      licenseName: 'Creative Commons',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

function provider(results: AudioSourceCandidate[]): AudioProvider {
  return {
    id: 'audius',
    displayName: 'Audius',
    isConfigured: () => true,
    search: vi.fn(async () => results),
    resolveForTrack: vi.fn(async () => null),
  };
}

describe('AudioSourceResolver failover candidates', () => {
  it('only returns available sources matching the exact track identity and excludes failed URLs', async () => {
    const source = provider([
      candidate(),
      candidate({
        id: 'wrong-artist',
        streamUrl: 'https://fallback.example/wrong-artist',
        artistName: 'Different Artist',
      }),
      candidate({
        id: 'different-recording',
        streamUrl: 'https://fallback.example/different-recording',
        durationSec: 260,
      }),
      candidate({
        id: 'unavailable',
        streamUrl: 'https://fallback.example/unavailable',
        available: false,
      }),
    ]);
    const resolver = new AudioSourceResolver([source], [source]);

    const alternatives = await resolver.findAlternativeSources(
      track(),
      new Set(['https://primary.example/quiet-harbor'])
    );

    expect(alternatives.map(({ streamUrl }) => streamUrl)).toEqual([
      'https://fallback.example/quiet-harbor',
    ]);
    expect(source.search).toHaveBeenCalledWith(
      'Quiet Harbor Northbound',
      6,
      expect.any(AbortSignal)
    );
  });

  it('prefers verified lossless alternatives without relaxing identity matching', async () => {
    const source = provider([
      candidate({ id: 'reported', streamUrl: 'https://fallback.example/reported' }),
      candidate({
        id: 'verified-lossless',
        streamUrl: 'https://fallback.example/lossless',
        quality: { verifiedBySignature: true, isLossless: true },
      }),
    ]);
    const resolver = new AudioSourceResolver([source], [source]);

    const alternatives = await resolver.findAlternativeSources(track(), new Set());

    expect(alternatives.map(({ id }) => id)).toEqual(['verified-lossless', 'reported']);
  });

  it('respects data-saving preference during failover ranking', async () => {
    const source = provider([
      candidate({
        id: 'verified-lossless',
        streamUrl: 'https://fallback.example/lossless',
        quality: { verifiedBySignature: true, isLossless: true, bitrateKbps: 900 },
      }),
      candidate({
        id: 'aac-128',
        streamUrl: 'https://fallback.example/aac-128',
        quality: { verifiedBySignature: true, isLossless: false, bitrateKbps: 128 },
      }),
      candidate({
        id: 'mp3-320',
        streamUrl: 'https://fallback.example/mp3-320',
        quality: { verifiedBySignature: true, isLossless: false, bitrateKbps: 320 },
      }),
    ]);
    const resolver = new AudioSourceResolver([source], [source]);

    const alternatives = await resolver.findAlternativeSources(
      track(),
      new Set(),
      undefined,
      'data-saving'
    );

    expect(alternatives.map(({ id }) => id)).toEqual(['aac-128', 'mp3-320', 'verified-lossless']);
  });
});
