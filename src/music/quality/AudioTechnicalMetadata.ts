import { normalizeUnicodeText } from '../metadata/utils/metadataNormalizer';
import { validateIsrc } from '../metadata/utils/metadataValidator';
import type { BitrateMode, EmbeddedAudioTags } from './Quality.types';

function readAscii(view: DataView, offset: number, length: number): string {
  if (offset + length > view.byteLength) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

function decodeId3Text(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const enc = bytes[0];
  const payload = bytes.slice(1);
  try {
    if (enc === 1 || enc === 2) {
      return new TextDecoder(enc === 2 ? 'utf-16be' : 'utf-16').decode(payload).replace(/\0/g, '').trim();
    }
    if (enc === 3) {
      return new TextDecoder('utf-8').decode(payload).replace(/\0/g, '').trim();
    }
    return new TextDecoder('latin1').decode(payload).replace(/\0/g, '').trim();
  } catch {
    return '';
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  if (typeof btoa === 'function') return btoa(binary);
  return '';
}

export function extractEmbeddedTagsFromBuffer(
  buffer: ArrayBuffer
): { tags: EmbeddedAudioTags; bitrateMode: BitrateMode } {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const tags: EmbeddedAudioTags = {};
  let bitrateMode: BitrateMode = 'unknown';

  // 1. Parse ID3v2 header if present
  if (view.byteLength >= 10 && readAscii(view, 0, 3) === 'ID3') {
    const majorVer = view.getUint8(3);
    const tagSize =
      ((view.getUint8(6) & 0x7f) << 21) |
      ((view.getUint8(7) & 0x7f) << 14) |
      ((view.getUint8(8) & 0x7f) << 7) |
      (view.getUint8(9) & 0x7f);

    const end = Math.min(view.byteLength, 10 + tagSize);
    let pos = 10;

    while (pos + 10 <= end && (majorVer === 3 || majorVer === 4)) {
      const frameId = readAscii(view, pos, 4);
      if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

      const rawSize = view.getUint32(pos + 4, false);
      const frameSize =
        majorVer === 4
          ? ((bytes[pos + 4] & 0x7f) << 21) |
            ((bytes[pos + 5] & 0x7f) << 14) |
            ((bytes[pos + 6] & 0x7f) << 7) |
            (bytes[pos + 7] & 0x7f)
          : rawSize;

      const payloadStart = pos + 10;
      const payloadEnd = Math.min(end, payloadStart + frameSize);
      if (frameSize <= 0 || payloadEnd <= payloadStart) break;

      const frameData = bytes.subarray(payloadStart, payloadEnd);
      if (frameId === 'TIT2') tags.title = normalizeUnicodeText(decodeId3Text(frameData));
      else if (frameId === 'TPE1') tags.artist = normalizeUnicodeText(decodeId3Text(frameData));
      else if (frameId === 'TALB') tags.album = normalizeUnicodeText(decodeId3Text(frameData));
      else if (frameId === 'TCON') tags.genre = normalizeUnicodeText(decodeId3Text(frameData));
      else if (frameId === 'TSSE') tags.encoder = normalizeUnicodeText(decodeId3Text(frameData));
      else if (frameId === 'TDRC' || frameId === 'TYER') tags.year = decodeId3Text(frameData).slice(0, 4);
      else if (frameId === 'TRCK') {
        const num = Number.parseInt(decodeId3Text(frameData).split('/')[0] ?? '', 10);
        if (Number.isFinite(num) && num > 0) tags.trackNumber = num;
      } else if (frameId === 'TSRC') {
        const isrcCheck = validateIsrc(decodeId3Text(frameData));
        if (isrcCheck.valid && isrcCheck.normalized) tags.isrc = isrcCheck.normalized;
      } else if (frameId === 'APIC' && !tags.embeddedArtworkDataUrl && frameData.length > 16) {
        let p = 1;
        while (p < frameData.length && frameData[p] !== 0) p++;
        const mime = new TextDecoder('latin1').decode(frameData.subarray(1, p)).toLowerCase();
        p += 2; // skip null + picture type byte
        while (p < frameData.length && frameData[p] !== 0) p++;
        p += 1;
        const imgBytes = frameData.subarray(p);
        if (
          (mime === 'image/jpeg' || mime === 'image/png' || mime === 'image/webp') &&
          imgBytes.length > 0 &&
          imgBytes.length <= 256 * 1024
        ) {
          const b64 = uint8ToBase64(imgBytes);
          if (b64) {
            tags.embeddedArtworkMime = mime;
            tags.embeddedArtworkDataUrl = `data:${mime};base64,${b64}`;
          }
        }
      }

      pos = payloadEnd;
    }

    // Detect VBR Xing/Info/VBRI header after ID3v2
    const tailSlice = readAscii(view, end, Math.min(view.byteLength - end, 256));
    if (tailSlice.includes('Xing') || tailSlice.includes('VBRI')) {
      bitrateMode = 'VBR';
    } else if (tailSlice.includes('Info')) {
      bitrateMode = 'CBR';
    }
  }

  // 2. Parse FLAC VORBIS_COMMENT & PICTURE blocks if fLaC magic present
  if (view.byteLength >= 42 && readAscii(view, 0, 4) === 'fLaC') {
    bitrateMode = 'variable-lossless';
    let pos = 4;
    let isLast = false;

    while (!isLast && pos + 4 <= view.byteLength) {
      const header = view.getUint8(pos);
      isLast = Boolean(header & 0x80);
      const blockType = header & 0x7f;
      const length =
        (view.getUint8(pos + 1) << 16) |
        (view.getUint8(pos + 2) << 8) |
        view.getUint8(pos + 3);
      const payloadStart = pos + 4;
      const payloadEnd = Math.min(view.byteLength, payloadStart + length);

      if (blockType === 4 && payloadStart + 8 <= payloadEnd) {
        // VORBIS_COMMENT
        let cPos = payloadStart;
        const vendorLen = view.getUint32(cPos, true);
        cPos += 4;
        if (cPos + vendorLen <= payloadEnd) {
          tags.encoder = normalizeUnicodeText(
            new TextDecoder('utf-8').decode(bytes.subarray(cPos, cPos + vendorLen))
          );
        }
        cPos += vendorLen;
        if (cPos + 4 <= payloadEnd) {
          const count = Math.min(32, view.getUint32(cPos, true));
          cPos += 4;
          for (let i = 0; i < count && cPos + 4 <= payloadEnd; i++) {
            const commentLen = view.getUint32(cPos, true);
            cPos += 4;
            if (cPos + commentLen > payloadEnd) break;
            const entry = new TextDecoder('utf-8').decode(bytes.subarray(cPos, cPos + commentLen));
            cPos += commentLen;
            const eqIdx = entry.indexOf('=');
            if (eqIdx <= 0) continue;
            const k = entry.slice(0, eqIdx).toUpperCase();
            const val = normalizeUnicodeText(entry.slice(eqIdx + 1));
            if (k === 'TITLE') tags.title = val;
            else if (k === 'ARTIST') tags.artist = val;
            else if (k === 'ALBUM') tags.album = val;
            else if (k === 'GENRE') tags.genre = val;
            else if (k === 'TRACKNUMBER' || k === 'TRACK') {
              const num = Number.parseInt(val.split('/')[0] ?? '', 10);
              if (Number.isFinite(num) && num > 0) tags.trackNumber = num;
            } else if (k === 'DATE' || k === 'YEAR') {
              tags.year = val.slice(0, 4);
            }
            else if (k === 'ISRC') {
              const check = validateIsrc(val);
              if (check.valid && check.normalized) tags.isrc = check.normalized;
            }
          }
        }
      }

      pos = payloadEnd;
    }
  }

  // 3. Parse common RIFF INFO metadata embedded in WAV files.
  if (view.byteLength >= 12 && readAscii(view, 0, 4) === 'RIFF' && readAscii(view, 8, 4) === 'WAVE') {
    let pos = 12;
    while (pos + 8 <= view.byteLength) {
      const chunkId = readAscii(view, pos, 4);
      const chunkSize = view.getUint32(pos + 4, true);
      const payloadStart = pos + 8;
      const payloadEnd = Math.min(view.byteLength, payloadStart + chunkSize);
      if (chunkId === 'LIST' && readAscii(view, payloadStart, 4) === 'INFO') {
        let infoPos = payloadStart + 4;
        while (infoPos + 8 <= payloadEnd) {
          const infoId = readAscii(view, infoPos, 4);
          const infoSize = view.getUint32(infoPos + 4, true);
          const infoStart = infoPos + 8;
          const infoEnd = Math.min(payloadEnd, infoStart + infoSize);
          if (infoEnd > infoStart) {
            const value = new TextDecoder('utf-8')
              .decode(bytes.subarray(infoStart, infoEnd))
              .replace(/\0/g, '')
              .trim();
            if (value) {
              if (infoId === 'INAM') tags.title = normalizeUnicodeText(value);
              else if (infoId === 'IART') tags.artist = normalizeUnicodeText(value);
              else if (infoId === 'IPRD') tags.album = normalizeUnicodeText(value);
              else if (infoId === 'IGNR') tags.genre = normalizeUnicodeText(value);
              else if (infoId === 'ITRK') {
                const num = Number.parseInt(value.split('/')[0] ?? '', 10);
                if (Number.isFinite(num) && num > 0) tags.trackNumber = num;
              } else if (infoId === 'ICRD') {
                tags.year = value.slice(0, 4);
              }
            }
          }
          infoPos = infoStart + infoSize + (infoSize % 2);
        }
      }
      pos = payloadEnd + (chunkSize % 2);
    }
  }

  return { tags, bitrateMode };
}
