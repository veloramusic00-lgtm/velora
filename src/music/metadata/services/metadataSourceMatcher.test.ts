import { describe, expect, it } from 'vitest';
import type { NormalizedRecordingMetadata } from '../types/metadata.types';
import type { AudioSourceCandidate } from '../../sources/types/source.types';
import { matchMetadataRecordingsToSources } from './metadataSourceMatcher';

function rec(overrides: Partial<NormalizedRecordingMetadata> = {}): NormalizedRecordingMetadata {
  return {
    mbid: 'mb-rec-1',
    title: 'Quiet Harbor',
    normalizedTitle: 'quiet harbor',
    artistName: 'Northbound',
    primaryArtist: 'Northbound',
    featuredArtists: [],
    artistCredits: [],
    albumTitle: 'Coastal Lines',
    durationSec: 210,
    isrcs: ['USRC12345678'],
    primaryIsrc: 'USRC12345678',
    language: 'English',
    genres: [],
    releaseYear: 2024,
    verificationStatus: 'verified',
    confidence: 0.95,
    provenance: {},
    ...overrides,
  } as NormalizedRecordingMetadata;
}

function cand(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: 'cand-1',
    trackId: 't-1',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://stream.example/quiet-harbor.mp3',
    requiresCors: true,
    title: 'Quiet Harbor',
    artistName: 'Northbound',
    durationSec: 210,
    isrc: 'USRC12345678',
    mbRecordingId: 'mb-rec-1',
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

describe('matchMetadataRecordingsToSources', () => {
  it('matches by ISRC and preserves edition separation', () => {
    const standard = rec({ title: 'Quiet Harbor', primaryIsrc: 'USRC12345678', isrcs: ['USRC12345678'] });
    const live = rec({
      title: 'Quiet Harbor (Live)',
      primaryIsrc: 'USRC12345678',
      isrcs: ['USRC12345678'],
      editionTag: 'Live',
    });
    const unmatched = rec({
      title: 'Unplayable Song',
      primaryIsrc: 'USRC99999999',
      isrcs: ['USRC99999999'],
      mbid: undefined,
    });

    const matches = matchMetadataRecordingsToSources([standard, live, unmatched], [cand()]);

    expect(matches[0].playable).toBe(true);
    expect(matches[0].matchMethod).toBe('isrc');
    expect(matches[1].playable).toBe(false);
    expect(matches[1].matchMethod).toBe('none');
    expect(matches[2].playable).toBe(false);
    expect(matches[2].matchMethod).toBe('none');
  });

  it('falls back to MusicBrainz ID and strict title+artist+duration when ISRC is missing', () => {
    const byMb = rec({ primaryIsrc: null, isrcs: [], mbid: 'mb-rec-42' });
    const byTitle = rec({
      title: 'Quiet Harbor',
      primaryIsrc: null,
      isrcs: [],
      mbid: undefined,
      durationSec: 210,
    });

    const matches = matchMetadataRecordingsToSources(
      [byMb, byTitle],
      [
        cand({ id: 'c-mb', isrc: null, mbRecordingId: 'mb-rec-42' }),
        cand({ id: 'c-title', isrc: null, mbRecordingId: null, title: 'Quiet Harbor', durationSec: 212 }),
      ]
    );

    expect(matches[0].matchMethod).toBe('musicbrainz-id');
    expect(matches[0].playable).toBe(true);
    expect(matches[1].matchMethod).toBe('title-artist-duration');
    expect(matches[1].playable).toBe(true);
  });

  it('retains alternative sources and prioritizes verified lossless over lossy', () => {
    const recording = rec({ title: 'Quiet Harbor', primaryIsrc: 'USRC12345678', isrcs: ['USRC12345678'] });
    const lossy = cand({
      id: 'lossy-cand',
      providerId: 'audius',
      providerLabel: 'Audius',
      quality: { format: 'MP3', isLossless: false, verifiedBySignature: true, bitrateKbps: 320 },
    });
    const lossless = cand({
      id: 'lossless-cand',
      providerId: 'internet-archive',
      providerLabel: 'Internet Archive',
      quality: { format: 'FLAC', isLossless: true, verifiedBySignature: true, sampleRateHz: 44100, bitDepth: 16 },
    });

    const [match] = matchMetadataRecordingsToSources([recording], [lossy, lossless], 'lossless-preferred');
    expect(match.playable).toBe(true);
    expect(match.matchedCandidate?.id).toBe('lossless-cand');
    expect(match.alternativeCandidates.map((c) => c.id)).toEqual(['lossy-cand']);
  });

  it('never matches non-parenthetical remix, cover, or live variants to studio recordings', () => {
    const studio = rec({ title: 'Quiet Harbor', primaryIsrc: null, isrcs: [], mbid: undefined });
    const remix = cand({ id: 'remix', isrc: null, mbRecordingId: null, title: 'Quiet Harbor Club Remix' });
    const cover = cand({ id: 'cover', isrc: null, mbRecordingId: null, title: 'Quiet Harbor Acoustic Cover' });

    const [match] = matchMetadataRecordingsToSources([studio], [remix, cover]);
    expect(match.playable).toBe(false);
    expect(match.matchedCandidate).toBeNull();
  });
});
