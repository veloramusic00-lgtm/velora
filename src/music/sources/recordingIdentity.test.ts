import { describe, expect, it } from 'vitest';
import type { Track } from '../../types/velora';
import {
  evaluateRecordingIdentity,
  extractEditionVariantSignature,
} from './recordingIdentity';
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
      codec: 'FLAC',
      bitDepth: '16-bit',
      sampleRate: '44.1 kHz',
      bitrate: 'Unknown',
      fileSize: 'Unknown',
      audioSource: 'Test',
      playbackFormat: 'FLAC',
      badges: [],
      isDemonstration: false,
    },
    sourceKind: 'remote-url',
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: 'cand-1',
    trackId: 'p-1',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://audio.example/quiet-harbor.flac',
    requiresCors: true,
    title: 'Quiet Harbor',
    artistName: 'Northbound',
    albumTitle: 'Coastal Lines',
    durationSec: 210,
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

describe('recordingIdentity', () => {
  it('accepts exact ISRC and MusicBrainz recording ID matches', () => {
    const isrcRes = evaluateRecordingIdentity(
      makeTrack({ isrc: 'USRC12345678' }),
      makeCandidate({ isrc: 'USRC12345678' })
    );
    expect(isrcRes.accepted).toBe(true);
    expect(isrcRes.method).toBe('isrc');
    expect(isrcRes.confidence).toBe(1);

    const mbRes = evaluateRecordingIdentity(
      makeTrack({ musicbrainzRecordingId: 'mb-123' }),
      makeCandidate({ mbRecordingId: 'mb-123' })
    );
    expect(mbRes.accepted).toBe(true);
    expect(mbRes.method).toBe('musicbrainz-id');
  });

  it('rejects conflicting ISRCs or MusicBrainz IDs', () => {
    expect(
      evaluateRecordingIdentity(
        makeTrack({ isrc: 'USRC12345678' }),
        makeCandidate({ isrc: 'USRC99999999' })
      ).accepted
    ).toBe(false);

    expect(
      evaluateRecordingIdentity(
        makeTrack({ musicbrainzRecordingId: 'mb-123' }),
        makeCandidate({ mbRecordingId: 'mb-999' })
      ).accepted
    ).toBe(false);
  });

  it('keeps studio, live, remix, acoustic, instrumental, cover, karaoke, sped up, and slowed editions distinct', () => {
    const studio = makeTrack({ title: 'Quiet Harbor', isrc: 'USRC12345678' });
    const editions = [
      'Quiet Harbor (Live)',
      'Quiet Harbor Club Remix',
      'Quiet Harbor Acoustic',
      'Quiet Harbor Instrumental',
      'Quiet Harbor Cover',
      'Quiet Harbor Karaoke Version',
      'Quiet Harbor Sped Up',
      'Quiet Harbor Slowed + Reverb',
    ];

    for (const title of editions) {
      const res = evaluateRecordingIdentity(studio, makeCandidate({ title, isrc: 'USRC12345678' }));
      expect(res.accepted).toBe(false);
      expect(res.editionMatch).toBe(false);
    }

    expect(extractEditionVariantSignature('Song (2020 Remaster)')).toBe('remastered');
    expect(extractEditionVariantSignature('Song')).toBe('');
  });

  it('rejects misleading durations and loose fuzzy title matches', () => {
    expect(
      evaluateRecordingIdentity(
        makeTrack({ durationSec: 210 }),
        makeCandidate({ durationSec: 260 })
      ).accepted
    ).toBe(false);

    expect(
      evaluateRecordingIdentity(
        makeTrack({ title: 'Quiet Harbor' }),
        makeCandidate({ title: 'Quiet Harbor Nights' })
      ).accepted
    ).toBe(false);

    expect(
      evaluateRecordingIdentity(
        makeTrack({ artistName: 'Northbound' }),
        makeCandidate({ artistName: 'Southbound' })
      ).accepted
    ).toBe(false);
  });
});
