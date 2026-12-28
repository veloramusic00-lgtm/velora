import { describe, expect, it } from 'vitest';
import { assessCandidateQuality } from './audioQualityAssessment';
import type { AudioSourceCandidate } from '../sources/types/source.types';

function makeCandidate(overrides: Partial<AudioSourceCandidate> = {}): AudioSourceCandidate {
  return {
    id: 'c1',
    trackId: 't1',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://audio.example/track',
    requiresCors: true,
    title: 'Sample',
    artistName: 'Artist',
    license: {
      ownershipClass: 'open-license',
      licenseName: 'CC BY 4.0',
      downloadEligible: false,
    },
    available: true,
    ...overrides,
  };
}

describe('assessCandidateQuality', () => {
  it('classifies signature-verified FLAC, WAV, ALAC, AAC, and MP3 accurately', () => {
    const flac = assessCandidateQuality(
      makeCandidate({
        quality: {
          format: 'FLAC',
          codec: 'FLAC',
          sampleRateHz: 96000,
          bitDepth: 24,
          isLossless: true,
          verifiedBySignature: true,
        },
      })
    );
    expect(flac.category).toBe('verified-flac');
    expect(flac.isVerifiedLossless).toBe(true);
    expect(flac.isVerifiedHiRes).toBe(true);

    const wav = assessCandidateQuality(
      makeCandidate({
        quality: {
          format: 'WAV',
          codec: 'Linear PCM',
          sampleRateHz: 44100,
          bitDepth: 16,
          isLossless: true,
          verifiedBySignature: true,
        },
      })
    );
    expect(wav.category).toBe('verified-wav');
    expect(wav.isVerifiedLossless).toBe(true);
    expect(wav.isVerifiedHiRes).toBe(false);

    const alac = assessCandidateQuality(
      makeCandidate({
        quality: {
          format: 'ALAC',
          codec: 'ALAC',
          sampleRateHz: 48000,
          bitDepth: 24,
          isLossless: true,
          verifiedBySignature: true,
        },
      })
    );
    expect(alac.category).toBe('verified-alac');
    expect(alac.isVerifiedHiRes).toBe(true);

    const aac = assessCandidateQuality(
      makeCandidate({
        quality: { format: 'AAC', codec: 'AAC', bitrateKbps: 256, isLossless: false, verifiedBySignature: true },
      })
    );
    expect(aac.category).toBe('verified-aac');
    expect(aac.isVerifiedLossy).toBe(true);

    const mp3 = assessCandidateQuality(
      makeCandidate({
        quality: { format: 'MP3', codec: 'MP3', bitrateKbps: 320, isLossless: false, verifiedBySignature: true },
      })
    );
    expect(mp3.category).toBe('verified-mp3');
    expect(mp3.isVerifiedLossy).toBe(true);
  });

  it('never infers genuine lossless from MIME, extension, or unverified labels', () => {
    const claimed = assessCandidateQuality(
      makeCandidate({
        mimeType: 'audio/flac',
        streamUrl: 'https://audio.example/fake.flac',
        quality: {
          format: 'FLAC',
          codec: 'FLAC',
          isLossless: true,
          verifiedBySignature: false,
        },
      })
    );
    expect(claimed.category).toBe('unverified-claim');
    expect(claimed.isVerifiedLossless).toBe(false);
    expect(claimed.isVerifiedHiRes).toBe(false);
  });

  it('handles unknown quality honestly', () => {
    const unknown = assessCandidateQuality(makeCandidate({ quality: undefined }));
    expect(unknown.category).toBe('unknown');
    expect(unknown.isVerifiedLossless).toBe(false);
    expect(unknown.honestLabel).toBe('Unknown Quality');
  });

  it('accepts valid low-bitrate FLAC with honest unknown provenance and flags malformed headers', () => {
    const quietFlac = assessCandidateQuality(
      makeCandidate({
        quality: {
          format: 'FLAC',
          codec: 'FLAC',
          sampleRateHz: 44100,
          channels: 2,
          bitrateKbps: 128,
          fileSizeBytes: 3_000_000,
          isLossless: true,
          verifiedBySignature: true,
        },
      })
    );
    expect(quietFlac.category).toBe('verified-flac');
    expect(quietFlac.isVerifiedLossless).toBe(true);
    expect(quietFlac.provenanceStatus).toBe('unknown');

    const malformed = assessCandidateQuality(
      makeCandidate({
        quality: { format: 'FLAC', codec: 'FLAC', isLossless: false, verifiedBySignature: false },
      }),
      { malformedHeader: true }
    );
    expect(malformed.category).toBe('corrupt-or-malformed');
    expect(malformed.containerVerified).toBe(false);
    expect(malformed.isVerifiedLossless).toBe(false);

    const transcoded = assessCandidateQuality(
      makeCandidate({
        quality: { format: 'FLAC', codec: 'FLAC', isLossless: true, verifiedBySignature: true },
      }),
      { transcodedFromLossy: true }
    );
    expect(transcoded.category).toBe('transcoded-claim');
    expect(transcoded.isVerifiedLossless).toBe(false);
    expect(transcoded.provenanceStatus).toBe('transcoded-from-lossy');
  });
});
