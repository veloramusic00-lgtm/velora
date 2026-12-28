import { describe, expect, it } from 'vitest';
import type { ParsedAudioHeaderMetadata } from '../../audio/utils/audioMetadata';
import { validateLosslessAudio } from './LosslessValidator';

function baseParsed(overrides: Partial<ParsedAudioHeaderMetadata> = {}): ParsedAudioHeaderMetadata {
  return {
    format: 'FLAC',
    codec: 'FLAC',
    container: 'FLAC',
    sampleRateHz: 44100,
    bitDepth: 16,
    channels: 2,
    bitrateKbps: 900,
    durationSec: 180,
    isLossless: true,
    verifiedBySignature: true,
    badges: [],
    ...overrides,
  };
}

describe('validateLosslessAudio', () => {
  it('accepts genuine verified FLAC with normal lossless bitrate', () => {
    const result = validateLosslessAudio('track.flac', baseParsed());
    expect(result.isVerifiedLosslessContainer).toBe(true);
    expect(result.suspiciousUpsample).toBe(false);
    expect(result.suspiciousReasons).toEqual([]);
  });

  it('rejects lossy audio disguised with a .flac extension', () => {
    const result = validateLosslessAudio(
      'fake-lossless.flac',
      baseParsed({
        format: 'MP3',
        codec: 'MPEG Audio Layer III',
        container: 'MP3',
        bitDepth: null,
        bitrateKbps: 128,
        isLossless: false,
        verifiedBySignature: true,
      })
    );
    expect(result.isVerifiedLosslessContainer).toBe(false);
    expect(result.suspiciousReasons.some((r) => r.includes('Filename claims ".flac"'))).toBe(true);
  });

  it('flags implausibly low bitrate reported for stereo CD-rate lossless audio', () => {
    const result = validateLosslessAudio(
      'low-bitrate.flac',
      baseParsed({ bitrateKbps: 128 })
    );
    expect(result.suspiciousUpsample).toBe(true);
    expect(result.suspiciousReasons.some((r) => r.includes('implausibly low'))).toBe(true);
  });

  it('flags unverified signature as not verified lossless container', () => {
    const result = validateLosslessAudio(
      'unverified.flac',
      baseParsed({ verifiedBySignature: false })
    );
    expect(result.isVerifiedLosslessContainer).toBe(false);
  });

  it('detects zero-padded 24-bit WAV PCM LSBs', () => {
    const buffer = new ArrayBuffer(300);
    const view = new DataView(buffer);
    // Write 'data' chunk header at offset 36
    view.setUint8(36, 0x64);
    view.setUint8(37, 0x61);
    view.setUint8(38, 0x74);
    view.setUint8(39, 0x61);
    view.setUint32(40, 256, true);
    // Fill 24-bit samples with LSB=0 and non-zero upper bytes
    for (let i = 44; i + 3 <= buffer.byteLength; i += 3) {
      view.setUint8(i, 0);
      view.setUint8(i + 1, 0x12);
      view.setUint8(i + 2, 0x34);
    }

    const result = validateLosslessAudio(
      'padded24.wav',
      baseParsed({ format: 'WAV', codec: 'Linear PCM', container: 'WAV', bitDepth: 24, bitrateKbps: 2116 }),
      buffer
    );
    expect(result.suspiciousUpsample).toBe(true);
    expect(result.suspiciousReasons.some((r) => r.includes('zero-padded'))).toBe(true);
  });
});
