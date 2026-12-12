import { inspectAudioFile, type ParsedAudioHeaderMetadata } from '../../audio/utils/audioMetadata';

function readAscii(view: DataView, offset: number, length: number): string {
  if (offset + length > view.byteLength) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

// Parse IEEE 754 80-bit extended float used for sample rate in AIFF COMM chunks
function readIeee80Extended(view: DataView, offset: number): number | null {
  if (offset + 10 > view.byteLength) return null;
  const expSign = view.getUint16(offset, false);
  const exponent = expSign & 0x7fff;
  const hi = view.getUint32(offset + 2, false);
  const lo = view.getUint32(offset + 6, false);
  if (exponent === 0 && hi === 0 && lo === 0) return 0;
  if (exponent === 0x7fff) return null;
  const mantissa = hi * 2 ** -31 + lo * 2 ** -63;
  const sign = expSign & 0x8000 ? -1 : 1;
  return Math.round(sign * mantissa * 2 ** (exponent - 16383));
}

export function parseAiffHeader(
  view: DataView,
  fileSizeBytes: number
): ParsedAudioHeaderMetadata | null {
  if (view.byteLength < 12) return null;
  if (readAscii(view, 0, 4) !== 'FORM') return null;
  const formType = readAscii(view, 8, 4);
  if (formType !== 'AIFF' && formType !== 'AIFC') return null;

  let offset = 12;
  let channels: number | null = null;
  let numFrames: number | null = null;
  let bitDepth: number | null = null;
  let sampleRateHz: number | null = null;

  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, false);
    const payload = offset + 8;

    if (chunkId === 'COMM' && payload + 18 <= view.byteLength) {
      channels = view.getUint16(payload, false);
      numFrames = view.getUint32(payload + 2, false);
      bitDepth = view.getUint16(payload + 6, false);
      sampleRateHz = readIeee80Extended(view, payload + 8);
    }

    offset = payload + chunkSize + (chunkSize % 2);
  }

  const durationSec =
    numFrames && sampleRateHz && sampleRateHz > 0 ? numFrames / sampleRateHz : null;
  const bitrateKbps =
    durationSec && durationSec > 0 && fileSizeBytes > 0
      ? Math.round((fileSizeBytes * 8) / durationSec / 1000)
      : sampleRateHz && channels && bitDepth
        ? Math.round((sampleRateHz * channels * bitDepth) / 1000)
        : null;

  const badges: ParsedAudioHeaderMetadata['badges'] = ['Lossless'];
  if ((sampleRateHz ?? 0) > 44100 || (bitDepth ?? 0) >= 24) {
    badges.push('High-Res Container');
  }

  return {
    format: 'AIFF',
    codec: formType === 'AIFC' ? 'AIFF-C' : 'Linear PCM (AIFF)',
    container: formType === 'AIFC' ? 'IFF / AIFF-C' : 'IFF / AIFF',
    sampleRateHz,
    bitDepth,
    channels,
    bitrateKbps,
    durationSec,
    isLossless: formType === 'AIFF',
    verifiedBySignature: true,
    badges,
    notes: 'Parsed directly from IFF/AIFF COMM chunk.',
  };
}

export async function detectAudioFormatAndHeader(
  file: File
): Promise<{ parsed: ParsedAudioHeaderMetadata; headerBuffer: ArrayBuffer }> {
  const headBytes = Math.min(file.size, 256 * 1024);
  const headerBuffer = await file.slice(0, headBytes).arrayBuffer();
  const view = new DataView(headerBuffer);

  const aiff = parseAiffHeader(view, file.size);
  if (aiff) {
    return { parsed: aiff, headerBuffer };
  }

  const parsed = await inspectAudioFile(file);
  return { parsed, headerBuffer };
}
