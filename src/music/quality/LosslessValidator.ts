import type { ParsedAudioHeaderMetadata } from '../../audio/utils/audioMetadata';

export interface LosslessValidationResult {
  isVerifiedLosslessContainer: boolean;
  suspiciousUpsample: boolean;
  suspiciousReasons: string[];
}

const LOSSLESS_FORMATS = new Set(['FLAC', 'WAV', 'AIFF', 'ALAC']);

export function validateLosslessAudio(
  fileName: string,
  parsed: ParsedAudioHeaderMetadata,
  headerBuffer?: ArrayBuffer,
  fileSizeBytes?: number
): LosslessValidationResult {
  const suspiciousReasons: string[] = [];
  let suspiciousUpsample = false;

  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  const fmt = parsed.format.toUpperCase();

  // Catch lossy audio disguised with a lossless filename extension
  if ((ext === 'flac' || ext === 'wav' || ext === 'aiff' || ext === 'alac') && !LOSSLESS_FORMATS.has(fmt)) {
    suspiciousReasons.push(
      `Filename claims ".${ext}", but binary header signature detected ${parsed.format} (${parsed.codec}).`
    );
  }

  // Inspect uncompressed 24-bit integer WAV PCM sample least-significant byte padding
  if (
    fmt === 'WAV' &&
    parsed.bitDepth === 24 &&
    parsed.codec === 'Linear PCM' &&
    headerBuffer &&
    headerBuffer.byteLength > 256
  ) {
    const view = new DataView(headerBuffer);
    let dataOff = -1;
    for (let i = 12; i < headerBuffer.byteLength - 8; i++) {
      if (
        view.getUint8(i) === 0x64 &&
        view.getUint8(i + 1) === 0x61 &&
        view.getUint8(i + 2) === 0x74 &&
        view.getUint8(i + 3) === 0x61
      ) {
        dataOff = i + 8;
        break;
      }
    }

    if (dataOff > 0 && dataOff + 180 <= headerBuffer.byteLength) {
      let checkedSamples = 0;
      let nonZeroLsbCount = 0;
      for (let p = dataOff; p + 3 <= headerBuffer.byteLength && checkedSamples < 64; p += 3) {
        const b0 = view.getUint8(p); // LSB in little-endian 24-bit PCM
        const b1 = view.getUint8(p + 1);
        const b2 = view.getUint8(p + 2);
        if (b1 !== 0 || b2 !== 0) {
          checkedSamples += 1;
          if (b0 !== 0) nonZeroLsbCount += 1;
        }
      }
      if (checkedSamples >= 16 && nonZeroLsbCount === 0) {
        suspiciousUpsample = true;
        suspiciousReasons.push(
          '24-bit PCM container has strictly zero-padded least-significant bytes across sampled frames (likely 16-bit audio stored inside a 24-bit container).'
        );
      }
    }
  }

  // Catch implausibly low bitrate reported for full-size stereo CD-rate or higher lossless audio.
  // Skip tiny header-only buffers (< 64 KiB) where size/duration division cannot yield real bitrate.
  const hasRealFileSize = fileSizeBytes === undefined || fileSizeBytes >= 65_536;
  if (
    hasRealFileSize &&
    LOSSLESS_FORMATS.has(fmt) &&
    typeof parsed.bitrateKbps === 'number' &&
    parsed.bitrateKbps > 0 &&
    parsed.bitrateKbps < 200 &&
    (parsed.sampleRateHz == null || parsed.sampleRateHz >= 44100) &&
    (parsed.channels == null || parsed.channels >= 2)
  ) {
    suspiciousUpsample = true;
    suspiciousReasons.push(
      `Reported bitrate (${parsed.bitrateKbps} kbps) is implausibly low for genuine ${fmt} audio; source may be lossy or metadata may be inaccurate.`
    );
  }

  const isVerifiedLosslessContainer =
    parsed.isLossless && parsed.verifiedBySignature && LOSSLESS_FORMATS.has(fmt);

  return {
    isVerifiedLosslessContainer,
    suspiciousUpsample,
    suspiciousReasons,
  };
}
