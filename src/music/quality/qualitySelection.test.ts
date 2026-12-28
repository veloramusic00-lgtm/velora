import { describe, expect, it } from 'vitest';
import type { AudioSourceCandidate } from '../sources/types/source.types';
import {
  isVerifiedHiRes,
  mapSettingsQualityPreference,
  rankCandidatesForQualityPreference,
  selectBestCandidateForQualityPreference,
} from './qualitySelection';

function makeCandidate(overrides: Partial<AudioSourceCandidate>): AudioSourceCandidate {
  return {
    id: overrides.id ?? 'cand-1',
    trackId: 'track-1',
    providerId: 'audius',
    providerLabel: 'Audius',
    sourceType: 'remote-url',
    streamUrl: 'https://example.com/audio.mp3',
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

describe('selectBestCandidateForQualityPreference', () => {
  it('returns null when no eligible playable candidates exist', () => {
    const res = selectBestCandidateForQualityPreference(
      [
        makeCandidate({ id: 'unavailable', available: false }),
        makeCandidate({ id: 'no-url', streamUrl: null }),
      ],
      'lossless-preferred'
    );
    expect(res.candidate).toBeNull();
    expect(res.verifiedLossless).toBe(false);
    expect(res.isFallback).toBe(false);
  });

  it('prefers verified lossless over unverified lossless claim', () => {
    const unverifiedFlac = makeCandidate({
      id: 'unverified-flac',
      quality: {
        format: 'FLAC',
        isLossless: true,
        verifiedBySignature: false,
        sampleRateHz: 96000,
        bitDepth: 24,
      },
    });
    const verifiedFlac = makeCandidate({
      id: 'verified-flac',
      quality: {
        format: 'FLAC',
        isLossless: true,
        verifiedBySignature: true,
        sampleRateHz: 44100,
        bitDepth: 16,
      },
    });

    const res = selectBestCandidateForQualityPreference(
      [unverifiedFlac, verifiedFlac],
      'lossless-preferred'
    );
    expect(res.candidate?.id).toBe('verified-flac');
    expect(res.verifiedLossless).toBe(true);
    expect(res.isFallback).toBe(false);
  });

  it('flags fallback honestly when lossless-preferred has no verified lossless candidate', () => {
    const mp3 = makeCandidate({
      id: 'mp3-320',
      quality: {
        format: 'MP3',
        isLossless: false,
        verifiedBySignature: true,
        bitrateKbps: 320,
      },
    });
    const res = selectBestCandidateForQualityPreference([mp3], 'lossless-preferred');
    expect(res.candidate?.id).toBe('mp3-320');
    expect(res.verifiedLossless).toBe(false);
    expect(res.isFallback).toBe(true);
  });

  it('selects lowest-bitrate lossy stream in data-saving mode', () => {
    const flac = makeCandidate({
      id: 'verified-flac',
      quality: {
        format: 'FLAC',
        isLossless: true,
        verifiedBySignature: true,
        bitrateKbps: 900,
      },
    });
    const mp3High = makeCandidate({
      id: 'mp3-320',
      quality: { format: 'MP3', isLossless: false, verifiedBySignature: true, bitrateKbps: 320 },
    });
    const aacLow = makeCandidate({
      id: 'aac-128',
      quality: { format: 'AAC', isLossless: false, verifiedBySignature: true, bitrateKbps: 128 },
    });

    const res = selectBestCandidateForQualityPreference([flac, mp3High, aacLow], 'data-saving');
    expect(res.candidate?.id).toBe('aac-128');
    expect(res.verifiedLossless).toBe(false);
  });

  it('maps AppSettings quality preferences consistently', () => {
    expect(mapSettingsQualityPreference('Lossless Preferred')).toBe('lossless-preferred');
    expect(mapSettingsQualityPreference('Lossless (Demo)')).toBe('lossless-preferred');
    expect(mapSettingsQualityPreference('Balanced (AAC/Opus)')).toBe('data-saving');
    expect(mapSettingsQualityPreference('High Quality')).toBe('highest-available');
    expect(mapSettingsQualityPreference('High Resolution (Demo)')).toBe('hi-res-preferred');
    expect(mapSettingsQualityPreference(undefined)).toBe('highest-available');
  });

  it('handles hi-res-preferred selection and falls back honestly to verified CD lossless', () => {
    const cd = makeCandidate({
      id: 'cd-flac',
      quality: { isLossless: true, verifiedBySignature: true, sampleRateHz: 44100, bitDepth: 16 },
    });
    const hiRes = makeCandidate({
      id: 'hires-flac',
      quality: { isLossless: true, verifiedBySignature: true, sampleRateHz: 96000, bitDepth: 24 },
    });
    const fake24_44 = makeCandidate({
      id: 'cd-rate-24bit',
      quality: { isLossless: true, verifiedBySignature: true, sampleRateHz: 44100, bitDepth: 24 },
    });

    expect(isVerifiedHiRes(hiRes)).toBe(true);
    expect(isVerifiedHiRes(cd)).toBe(false);
    expect(isVerifiedHiRes(fake24_44)).toBe(false);

    const exact = selectBestCandidateForQualityPreference([cd, hiRes], 'hi-res-preferred');
    expect(exact.candidate?.id).toBe('hires-flac');
    expect(exact.verifiedLossless).toBe(true);
    expect(exact.isFallback).toBe(false);

    const fallback = selectBestCandidateForQualityPreference([cd], 'hi-res-preferred');
    expect(fallback.candidate?.id).toBe('cd-flac');
    expect(fallback.verifiedLossless).toBe(true);
    expect(fallback.isFallback).toBe(true);
  });

  it('ranks verified lossless above higher-claimed unverified sources', () => {
    const ranked = rankCandidatesForQualityPreference(
      [
        makeCandidate({
          id: 'unverified-hires',
          quality: { isLossless: true, verifiedBySignature: false, sampleRateHz: 192000, bitDepth: 24 },
        }),
        makeCandidate({
          id: 'verified-cd',
          quality: { isLossless: true, verifiedBySignature: true, sampleRateHz: 44100, bitDepth: 16 },
        }),
      ],
      'highest-available'
    );
    expect(ranked.map((c) => c.id)).toEqual(['verified-cd', 'unverified-hires']);
  });
});
