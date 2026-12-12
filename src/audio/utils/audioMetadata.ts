import type { QualityBadgeType } from '../../types/velora';

export interface ParsedAudioHeaderMetadata {
  format: string;
  codec: string;
  container: string;
  sampleRateHz: number | null;
  bitDepth: number | null;
  channels: number | null;
  bitrateKbps: number | null;
  durationSec: number | null;
  isLossless: boolean;
  verifiedBySignature: boolean;
  badges: QualityBadgeType[];
  notes?: string;
}

const MPEG_BITRATE_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const MPEG_BITRATE_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];
const MPEG_SR_V1 = [44100, 48000, 32000, 0];
const MPEG_SR_V2 = [22050, 24000, 16000, 0];
const MPEG_SR_V25 = [11025, 12000, 8000, 0];
const ADTS_SAMPLE_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

function readAscii(view: DataView, offset: number, length: number): string {
  if (offset + length > view.byteLength) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function buildBadges(format: string, isLossless: boolean, sampleRateHz: number | null, bitDepth: number | null): QualityBadgeType[] {
  const badges: QualityBadgeType[] = [];
  if (format === 'FLAC') badges.push('FLAC');
  else if (format === 'WAV' || format === 'PCM / WAV') badges.push('WAV');
  else if (format === 'ALAC') badges.push('ALAC');
  else if (format === 'MP3') badges.push('MP3');
  else if (format === 'AAC' || format === 'M4A') badges.push('AAC');
  else if (format === 'Opus') badges.push('Opus');

  if (isLossless) {
    badges.push('Lossless');
    if ((sampleRateHz !== null && sampleRateHz > 44100) || (bitDepth !== null && bitDepth >= 24)) {
      badges.push('High Resolution');
    }
  }
  return badges;
}

function parseFlac(view: DataView, byteSize: number): ParsedAudioHeaderMetadata | null {
  if (readAscii(view, 0, 4) !== 'fLaC' || view.byteLength < 42) return null;
  const blockHeader = view.getUint8(4);
  const blockType = blockHeader & 0x7f;
  if (blockType !== 0) return null; // Expected STREAMINFO first

  const off = 8;
  // STREAMINFO bytes 10..17 contain sample rate (20b), channels (3b), bitsPerSample (5b), totalSamples (36b)
  const b10 = view.getUint8(off + 10);
  const b11 = view.getUint8(off + 11);
  const b12 = view.getUint8(off + 12);
  const b13 = view.getUint8(off + 13);

  const sampleRateHz = (b10 << 12) | (b11 << 4) | (b12 >> 4);
  const channels = ((b12 >> 1) & 0x07) + 1;
  const bitDepth = (((b12 & 0x01) << 4) | (b13 >> 4)) + 1;

  const high4 = BigInt(b13 & 0x0f);
  const low32 = BigInt(view.getUint32(off + 14, false));
  const totalSamples = Number((high4 << 32n) | low32);
  const durationSec = sampleRateHz > 0 && totalSamples > 0 ? totalSamples / sampleRateHz : null;
  const bitrateKbps = durationSec && byteSize > 0 ? Math.round((byteSize * 8) / durationSec / 1000) : null;

  return {
    format: 'FLAC',
    codec: 'FLAC',
    container: 'FLAC',
    sampleRateHz: sampleRateHz || null,
    bitDepth: bitDepth || null,
    channels: channels || null,
    bitrateKbps,
    durationSec,
    isLossless: true,
    verifiedBySignature: true,
    badges: buildBadges('FLAC', true, sampleRateHz, bitDepth),
    notes: 'Parsed directly from FLAC STREAMINFO header bytes.',
  };
}

function parseWav(view: DataView, byteSize: number): ParsedAudioHeaderMetadata | null {
  if (readAscii(view, 0, 4) !== 'RIFF' || readAscii(view, 8, 4) !== 'WAVE') return null;

  let offset = 12;
  let audioFormat = 1;
  let channels: number | null = null;
  let sampleRateHz: number | null = null;
  let byteRate: number | null = null;
  let bitDepth: number | null = null;
  let dataSize: number | null = null;

  while (offset + 8 <= view.byteLength) {
    const chunkId = readAscii(view, offset, 4);
    const chunkSize = view.getUint32(offset + 4, true);
    const payloadOff = offset + 8;

    if (chunkId === 'fmt ' && payloadOff + 16 <= view.byteLength) {
      audioFormat = view.getUint16(payloadOff, true);
      channels = view.getUint16(payloadOff + 2, true);
      sampleRateHz = view.getUint32(payloadOff + 4, true);
      byteRate = view.getUint32(payloadOff + 8, true);
      bitDepth = view.getUint16(payloadOff + 14, true);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
    }

    offset = payloadOff + chunkSize + (chunkSize % 2);
  }

  const pcmLike = audioFormat === 1 || audioFormat === 3 || audioFormat === 65534;
  const durationSec =
    dataSize && byteRate && byteRate > 0
      ? dataSize / byteRate
      : byteRate && byteRate > 0 && byteSize > 44
      ? (byteSize - 44) / byteRate
      : null;
  const bitrateKbps = byteRate ? Math.round((byteRate * 8) / 1000) : null;

  return {
    format: 'WAV',
    codec: audioFormat === 3 ? 'IEEE Float PCM' : pcmLike ? 'Linear PCM' : `WAV Format #${audioFormat}`,
    container: 'RIFF / WAVE',
    sampleRateHz,
    bitDepth,
    channels,
    bitrateKbps,
    durationSec,
    isLossless: pcmLike,
    verifiedBySignature: true,
    badges: buildBadges('WAV', pcmLike, sampleRateHz, bitDepth),
    notes: 'Parsed directly from RIFF/WAVE fmt chunk.',
  };
}

function parseOgg(view: DataView, byteSize: number): ParsedAudioHeaderMetadata | null {
  if (readAscii(view, 0, 4) !== 'OggS' || view.byteLength < 36) return null;

  // Locate OpusHead or vorbis packet inside initial pages
  const maxScan = Math.min(view.byteLength - 16, 4096);
  for (let i = 26; i < maxScan; i++) {
    if (readAscii(view, i, 8) === 'OpusHead' && i + 19 <= view.byteLength) {
      const channels = view.getUint8(i + 9);
      const inputRate = view.getUint32(i + 12, true);
      return {
        format: 'Opus',
        codec: 'Opus',
        container: 'Ogg Opus',
        sampleRateHz: inputRate > 0 ? inputRate : 48000,
        bitDepth: null,
        channels: channels || null,
        bitrateKbps: null,
        durationSec: null,
        isLossless: false,
        verifiedBySignature: true,
        badges: buildBadges('Opus', false, 48000, null),
        notes: 'Parsed from Ogg OpusHead header; decoded via 48 kHz Opus pipeline.',
      };
    }
    if (view.getUint8(i) === 0x01 && readAscii(view, i + 1, 6) === 'vorbis' && i + 28 <= view.byteLength) {
      const channels = view.getUint8(i + 11);
      const sampleRateHz = view.getUint32(i + 12, true);
      const nominalBitrate = view.getInt32(i + 20, true);
      return {
        format: 'OGG',
        codec: 'Vorbis',
        container: 'Ogg Vorbis',
        sampleRateHz: sampleRateHz || null,
        bitDepth: null,
        channels: channels || null,
        bitrateKbps: nominalBitrate > 0 ? Math.round(nominalBitrate / 1000) : null,
        durationSec: byteSize > 0 && nominalBitrate > 0 ? (byteSize * 8) / nominalBitrate : null,
        isLossless: false,
        verifiedBySignature: true,
        badges: buildBadges('OGG', false, sampleRateHz, null),
        notes: 'Parsed from Ogg Vorbis identification header.',
      };
    }
  }

  return {
    format: 'OGG',
    codec: 'Ogg Audio',
    container: 'Ogg',
    sampleRateHz: null,
    bitDepth: null,
    channels: null,
    bitrateKbps: null,
    durationSec: null,
    isLossless: false,
    verifiedBySignature: true,
    badges: [],
  };
}

function parseWebmEbml(view: DataView): ParsedAudioHeaderMetadata | null {
  if (view.byteLength < 16) return null;
  // EBML magic: 0x1A 0x45 0xDF 0xA3
  if (
    view.getUint8(0) !== 0x1a ||
    view.getUint8(1) !== 0x45 ||
    view.getUint8(2) !== 0xdf ||
    view.getUint8(3) !== 0xa3
  ) {
    return null;
  }
  const headText = readAscii(view, 4, Math.min(96, view.byteLength - 4)).toLowerCase();
  const isWebm = headText.includes('webm') || headText.includes('matroska');
  if (!isWebm) return null;
  return {
    format: 'Opus',
    codec: 'WebM / Opus',
    container: 'WebM (EBML)',
    sampleRateHz: 48000,
    bitDepth: null,
    channels: 2,
    bitrateKbps: null,
    durationSec: null,
    isLossless: false,
    verifiedBySignature: true,
    badges: buildBadges('Opus', false, 48000, null),
    notes: 'Parsed from EBML WebM container signature.',
  };
}

function parseMp3OrAdts(
  view: DataView,
  byteSize: number,
  skipId3Tag = false
): ParsedAudioHeaderMetadata | null {
  let startOffset = 0;
  if (!skipId3Tag && readAscii(view, 0, 3) === 'ID3' && view.byteLength >= 10) {
    // Synchsafe 28-bit ID3v2 tag length
    const tagSize =
      ((view.getUint8(6) & 0x7f) << 21) |
      ((view.getUint8(7) & 0x7f) << 14) |
      ((view.getUint8(8) & 0x7f) << 7) |
      (view.getUint8(9) & 0x7f);
    startOffset = 10 + tagSize;
  }

  const limit = Math.min(view.byteLength - 4, startOffset + 8192);
  for (let i = Math.max(0, startOffset); i < limit; i++) {
    const b0 = view.getUint8(i);
    const b1 = view.getUint8(i + 1);
    if (b0 !== 0xff || (b1 & 0xe0) !== 0xe0) continue;

    const layerBits = (b1 >> 1) & 0x03;
    // ADTS AAC has layerBits === 0 and sync 0xFFF*
    if (b1 >= 0xf0 && layerBits === 0 && i + 6 < view.byteLength) {
      const b2 = view.getUint8(i + 2);
      const b3 = view.getUint8(i + 3);
      const srIdx = (b2 >> 2) & 0x0f;
      const sampleRateHz = ADTS_SAMPLE_RATES[srIdx] ?? null;
      const channels = ((b2 & 0x01) << 2) | (b3 >> 6);
      return {
        format: 'AAC',
        codec: 'AAC ADTS',
        container: 'ADTS',
        sampleRateHz,
        bitDepth: null,
        channels: channels || null,
        bitrateKbps: null,
        durationSec: null,
        isLossless: false,
        verifiedBySignature: true,
        badges: buildBadges('AAC', false, sampleRateHz, null),
        notes: 'Parsed from ADTS AAC frame header.',
      };
    }

    // MPEG Layer III (MP3)
    const versionBits = (b1 >> 3) & 0x03;
    if (layerBits === 1 && versionBits !== 1) {
      const b2 = view.getUint8(i + 2);
      const b3 = view.getUint8(i + 3);
      const brIdx = (b2 >> 4) & 0x0f;
      const srIdx = (b2 >> 2) & 0x03;
      const bitrateKbps =
        versionBits === 3 ? MPEG_BITRATE_V1_L3[brIdx] : MPEG_BITRATE_V2_L3[brIdx];
      const srTable =
        versionBits === 3 ? MPEG_SR_V1 : versionBits === 2 ? MPEG_SR_V2 : MPEG_SR_V25;
      const sampleRateHz = srTable[srIdx] || null;
      const channelMode = (b3 >> 6) & 0x03;
      const channels = channelMode === 3 ? 1 : 2;
      if (bitrateKbps > 0 && sampleRateHz) {
        const audioBytes = Math.max(0, byteSize - startOffset);
        const durationSec = (audioBytes * 8) / (bitrateKbps * 1000);
        return {
          format: 'MP3',
          codec: 'MP3',
          container: 'MPEG Audio',
          sampleRateHz,
          bitDepth: null,
          channels,
          bitrateKbps,
          durationSec,
          isLossless: false,
          verifiedBySignature: true,
          badges: buildBadges('MP3', false, sampleRateHz, null),
          notes: 'Parsed from MPEG Layer-3 frame header.',
        };
      }
    }
  }

  return null;
}

function parseIsoBmff(view: DataView): ParsedAudioHeaderMetadata | null {
  if (view.byteLength < 16 || readAscii(view, 4, 4) !== 'ftyp') return null;

  // Scan the bounded buffer window for 'alac' or 'mp4a' sample description markers
  const max = Math.min(view.byteLength - 36, 131072);
  let hasAlac = false;
  let hasMp4a = false;
  let sampleRateHz: number | null = null;
  let channels: number | null = null;
  let bitDepth: number | null = null;

  for (let i = 8; i < max; i++) {
    if (
      view.getUint8(i) === 0x61 &&
      view.getUint8(i + 1) === 0x6c &&
      view.getUint8(i + 2) === 0x61 &&
      view.getUint8(i + 3) === 0x63
    ) {
      hasAlac = true;
      // Check ALAC specific box magic inside stsd entry where channels & bit depth live
      if (i + 28 < view.byteLength && view.getUint16(i + 12, false) > 0) {
        const chCandidate = view.getUint16(i + 12, false);
        const bdCandidate = view.getUint16(i + 14, false);
        const srCandidate = view.getUint32(i + 20, false) >>> 16;
        if (chCandidate >= 1 && chCandidate <= 8) channels = chCandidate;
        if ([16, 24, 32].includes(bdCandidate)) bitDepth = bdCandidate;
        if (srCandidate >= 8000) sampleRateHz = srCandidate;
      }
      break;
    }
    if (
      view.getUint8(i) === 0x6d &&
      view.getUint8(i + 1) === 0x70 &&
      view.getUint8(i + 2) === 0x34 &&
      view.getUint8(i + 3) === 0x61
    ) {
      hasMp4a = true;
      const chCandidate = view.getUint16(i + 12, false);
      const srCandidate = view.getUint32(i + 20, false) >>> 16;
      if (chCandidate >= 1 && chCandidate <= 8) channels = chCandidate;
      if (srCandidate >= 8000) sampleRateHz = srCandidate;
    }
  }

  if (hasAlac) {
    return {
      format: 'ALAC',
      codec: 'ALAC',
      container: 'MP4 / M4A',
      sampleRateHz,
      bitDepth,
      channels,
      bitrateKbps: null,
      durationSec: null,
      isLossless: true,
      verifiedBySignature: true,
      badges: buildBadges('ALAC', true, sampleRateHz, bitDepth),
      notes: 'Parsed from ISO BMFF / M4A ALAC atom.',
    };
  }

  return {
    format: 'M4A',
    codec: hasMp4a ? 'AAC' : 'MP4 Audio',
    container: 'MP4 / M4A',
    sampleRateHz,
    bitDepth: null,
    channels,
    bitrateKbps: null,
    durationSec: null,
    isLossless: false,
    verifiedBySignature: true,
    badges: buildBadges('AAC', false, sampleRateHz, null),
    notes: 'Parsed from ISO BMFF / M4A container signature.',
  };
}

export async function inspectAudioFile(file: File): Promise<ParsedAudioHeaderMetadata> {
  try {
    const slice = file.slice(0, 262144);
    const buf = await slice.arrayBuffer();
    const view = new DataView(buf);

    const flac = parseFlac(view, file.size);
    if (flac) return flac;

    const wav = parseWav(view, file.size);
    if (wav) return wav;

    const ogg = parseOgg(view, file.size);
    if (ogg) return ogg;

    const iso = parseIsoBmff(view);
    if (iso) return iso;

    const webm = parseWebmEbml(view);
    if (webm) return webm;

    // Handle MP3/ADTS files whose embedded ID3v2 cover artwork exceeds 256 KB
    if (readAscii(view, 0, 3) === 'ID3' && view.byteLength >= 10) {
      const id3Size =
        ((view.getUint8(6) & 0x7f) << 21) |
        ((view.getUint8(7) & 0x7f) << 14) |
        ((view.getUint8(8) & 0x7f) << 7) |
        (view.getUint8(9) & 0x7f);
      const audioStart = 10 + id3Size;
      if (audioStart >= view.byteLength - 64 && audioStart < file.size) {
        const postBuf = await file.slice(audioStart, audioStart + 16384).arrayBuffer();
        const postMp3 = parseMp3OrAdts(new DataView(postBuf), file.size, true);
        if (postMp3) return postMp3;
      }
    }

    const mp3 = parseMp3OrAdts(view, file.size);
    if (mp3) return mp3;
  } catch {
    // Fall back safely to conservative extension/MIME classification below
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type.toLowerCase();
  if (ext === 'flac' || mime.includes('flac')) {
    return {
      format: 'FLAC',
      codec: 'FLAC',
      container: 'FLAC',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: true,
      verifiedBySignature: false,
      badges: ['FLAC', 'Lossless'],
    };
  }
  if (ext === 'wav' || mime.includes('wav')) {
    return {
      format: 'WAV',
      codec: 'PCM / WAV',
      container: 'RIFF / WAVE',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: true,
      verifiedBySignature: false,
      badges: ['WAV', 'Lossless'],
    };
  }
  if (ext === 'alac') {
    return {
      format: 'ALAC',
      codec: 'ALAC',
      container: 'MP4 / M4A',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: true,
      verifiedBySignature: false,
      badges: ['ALAC', 'Lossless'],
    };
  }
  if (ext === 'opus' || mime.includes('opus')) {
    return {
      format: 'Opus',
      codec: 'Opus',
      container: 'Ogg / WebM',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: false,
      verifiedBySignature: false,
      badges: ['Opus'],
    };
  }
  if (ext === 'ogg' || mime.includes('ogg')) {
    return {
      format: 'OGG',
      codec: 'Vorbis / Ogg',
      container: 'Ogg',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: false,
      verifiedBySignature: false,
      badges: [],
    };
  }
  if (ext === 'm4a' || ext === 'aac' || mime.includes('aac') || mime.includes('mp4')) {
    return {
      format: ext === 'm4a' ? 'M4A' : 'AAC',
      codec: 'AAC',
      container: 'MP4 / AAC',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: false,
      verifiedBySignature: false,
      badges: ['AAC'],
    };
  }
  if (ext === 'mp3' || mime.includes('mpeg')) {
    return {
      format: 'MP3',
      codec: 'MP3',
      container: 'MPEG Audio',
      sampleRateHz: null,
      bitDepth: null,
      channels: null,
      bitrateKbps: null,
      durationSec: null,
      isLossless: false,
      verifiedBySignature: false,
      badges: ['MP3'],
    };
  }

  return {
    format: mime ? mime.replace('audio/', '').toUpperCase() : 'Unknown',
    codec: 'Unknown',
    container: 'Unknown',
    sampleRateHz: null,
    bitDepth: null,
    channels: null,
    bitrateKbps: null,
    durationSec: null,
    isLossless: false,
    verifiedBySignature: false,
    badges: [],
    notes: 'Container signature could not be verified.',
  };
}
