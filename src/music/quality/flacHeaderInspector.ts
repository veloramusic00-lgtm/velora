import { isSafeAudioUrl } from '../../audio/sources/AudioSourceManager';

export type FlacProvenanceStatus = 'unknown' | 'verified-original' | 'transcoded-from-lossy';

export interface FlacStreamInfo {
  minBlockSize: number;
  maxBlockSize: number;
  minFrameSize: number;
  maxFrameSize: number;
  sampleRateHz: number;
  channels: number;
  bitDepth: number;
  totalSamples: number;
  durationSec: number | null;
  md5Hex: string;
  isLastMetadataBlock: boolean;
}

export interface FlacInspectionResult {
  valid: boolean;
  containerVerified: boolean;
  technicalPropertiesVerified: boolean;
  completeStreamIntegrityVerified: boolean;
  provenanceStatus: FlacProvenanceStatus;
  streamInfo: FlacStreamInfo | null;
  error?: string;
  errorKind?: 'malformed-header' | 'not-flac' | 'truncated' | 'network' | 'http-error' | 'timeout' | 'aborted' | 'unsafe-url';
}

const FLAC_SIGNATURE = [0x66, 0x4c, 0x61, 0x43]; // "fLaC"
const MIN_FLAC_HEADER_BYTES = 42; // 4 magic + 4 metadata header + 34 STREAMINFO

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function readUint24BE(view: DataView, offset: number): number {
  return (view.getUint8(offset) << 16) | (view.getUint8(offset + 1) << 8) | view.getUint8(offset + 2);
}

/**
 * Parses and validates the FLAC magic signature and STREAMINFO metadata block.
 * Never infers original studio lossless provenance from a valid container header alone.
 */
export function parseFlacHeader(buffer: ArrayBuffer): FlacInspectionResult {
  const baseFail = (
    error: string,
    errorKind: FlacInspectionResult['errorKind']
  ): FlacInspectionResult => ({
    valid: false,
    containerVerified: false,
    technicalPropertiesVerified: false,
    completeStreamIntegrityVerified: false,
    provenanceStatus: 'unknown',
    streamInfo: null,
    error,
    errorKind,
  });

  if (buffer.byteLength < 4) {
    return baseFail('Buffer too short to contain FLAC signature.', 'truncated');
  }

  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== FLAC_SIGNATURE[i]) {
      return baseFail('Missing or invalid "fLaC" magic signature.', 'not-flac');
    }
  }

  if (buffer.byteLength < MIN_FLAC_HEADER_BYTES) {
    return baseFail('FLAC header truncated before end of STREAMINFO block (need 42 bytes).', 'truncated');
  }

  const view = new DataView(buffer);
  const blockHeaderByte = view.getUint8(4);
  const isLastMetadataBlock = (blockHeaderByte & 0x80) !== 0;
  const blockType = blockHeaderByte & 0x7f;
  const blockLength = readUint24BE(view, 5);

  if (blockType !== 0) {
    return baseFail(`First FLAC metadata block must be STREAMINFO (0), got ${blockType}.`, 'malformed-header');
  }
  if (blockLength !== 34) {
    return baseFail(`Invalid STREAMINFO block length: expected 34 bytes, got ${blockLength}.`, 'malformed-header');
  }

  const minBlockSize = view.getUint16(8, false);
  const maxBlockSize = view.getUint16(10, false);
  if (minBlockSize < 16 || maxBlockSize < 16 || minBlockSize > maxBlockSize) {
    return baseFail('Invalid FLAC block size bounds in STREAMINFO.', 'malformed-header');
  }

  const minFrameSize = readUint24BE(view, 12);
  const maxFrameSize = readUint24BE(view, 15);

  // Bytes 18..25 hold 64 bits: 20-bit sampleRate | 3-bit channels-1 | 5-bit bps-1 | 36-bit totalSamples
  const b18 = view.getUint8(18);
  const b19 = view.getUint8(19);
  const b20 = view.getUint8(20);
  const b21 = view.getUint8(21);
  const b22 = view.getUint8(22);
  const b23 = view.getUint8(23);
  const b24 = view.getUint8(24);
  const b25 = view.getUint8(25);

  const sampleRateHz = (b18 << 12) | (b19 << 4) | (b20 >> 4);
  const channels = ((b20 >> 1) & 0x07) + 1;
  const bitDepth = (((b20 & 0x01) << 4) | (b21 >> 4)) + 1;

  const totalSamplesHigh4 = b21 & 0x0f;
  const totalSamplesLow32 = ((b22 << 24) | (b23 << 16) | (b24 << 8) | b25) >>> 0;
  const totalSamples = totalSamplesHigh4 * 0x100000000 + totalSamplesLow32;

  if (sampleRateHz <= 0 || sampleRateHz > 655_350) {
    return baseFail(`Invalid FLAC sample rate: ${sampleRateHz} Hz.`, 'malformed-header');
  }
  if (channels < 1 || channels > 8) {
    return baseFail(`Invalid FLAC channel count: ${channels}.`, 'malformed-header');
  }
  if (bitDepth < 4 || bitDepth > 32) {
    return baseFail(`Invalid FLAC bit depth: ${bitDepth}.`, 'malformed-header');
  }

  const md5Bytes = bytes.slice(26, 42);
  const md5Hex = bytesToHex(md5Bytes);
  const durationSec = totalSamples > 0 ? Math.round((totalSamples / sampleRateHz) * 1000) / 1000 : null;

  return {
    valid: true,
    containerVerified: true,
    technicalPropertiesVerified: true,
    // Header inspection alone cannot confirm full-stream MD5 decode integrity.
    completeStreamIntegrityVerified: false,
    // Valid FLAC container does not prove the original recording master was lossless.
    provenanceStatus: 'unknown',
    streamInfo: {
      minBlockSize,
      maxBlockSize,
      minFrameSize,
      maxFrameSize,
      sampleRateHz,
      channels,
      bitDepth,
      totalSamples,
      durationSec,
      md5Hex,
      isLastMetadataBlock,
    },
  };
}

export async function inspectLocalFlacHeader(file: Blob): Promise<FlacInspectionResult> {
  const slice = file.slice(0, 64);
  const buffer = await slice.arrayBuffer();
  return parseFlacHeader(buffer);
}

/**
 * Performs a bounded HTTP Range GET (`bytes=0-63`) to inspect a remote FLAC header
 * without downloading the entire audio file. Never sends credentials or cookies.
 */
export async function inspectRemoteFlacHeader(
  url: string,
  options: {
    fetchFn?: typeof fetch;
    signal?: AbortSignal;
    timeoutMs?: number;
  } = {}
): Promise<FlacInspectionResult> {
  if (!isSafeAudioUrl(url)) {
    return {
      valid: false,
      containerVerified: false,
      technicalPropertiesVerified: false,
      completeStreamIntegrityVerified: false,
      provenanceStatus: 'unknown',
      streamInfo: null,
      error: 'Blocked unsafe or unsupported audio URL scheme.',
      errorKind: 'unsafe-url',
    };
  }

  const fetchImpl = options.fetchFn ?? fetch.bind(globalThis);
  const timeoutMs = Math.max(500, options.timeoutMs ?? 6_000);
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => controller.abort();
  options.signal?.addEventListener('abort', onParentAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { Range: 'bytes=0-63' },
      credentials: 'omit',
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        valid: false,
        containerVerified: false,
        technicalPropertiesVerified: false,
        completeStreamIntegrityVerified: false,
        provenanceStatus: 'unknown',
        streamInfo: null,
        error: `HTTP ${response.status} while inspecting FLAC header.`,
        errorKind: 'http-error',
      };
    }

    // Read at most 64 bytes so servers ignoring Range never cause a full-file download.
    let buffer: ArrayBuffer;
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const collected = new Uint8Array(64);
      let offset = 0;
      try {
        while (offset < 64) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          const take = Math.min(value.byteLength, 64 - offset);
          collected.set(value.subarray(0, take), offset);
          offset += take;
        }
      } finally {
        void reader.cancel().catch(() => {});
      }
      buffer = collected.slice(0, offset).buffer;
    } else {
      const full = await response.arrayBuffer();
      buffer = full.slice(0, 64);
    }

    return parseFlacHeader(buffer);
  } catch (err) {
    if (timedOut) {
      return {
        valid: false,
        containerVerified: false,
        technicalPropertiesVerified: false,
        completeStreamIntegrityVerified: false,
        provenanceStatus: 'unknown',
        streamInfo: null,
        error: `FLAC header inspection timed out after ${timeoutMs}ms.`,
        errorKind: 'timeout',
      };
    }
    if (options.signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return {
        valid: false,
        containerVerified: false,
        technicalPropertiesVerified: false,
        completeStreamIntegrityVerified: false,
        provenanceStatus: 'unknown',
        streamInfo: null,
        error: 'FLAC header inspection cancelled.',
        errorKind: 'aborted',
      };
    }
    return {
      valid: false,
      containerVerified: false,
      technicalPropertiesVerified: false,
      completeStreamIntegrityVerified: false,
      provenanceStatus: 'unknown',
      streamInfo: null,
      error: err instanceof Error ? err.message : 'Network or CORS error inspecting FLAC header.',
      errorKind: 'network',
    };
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', onParentAbort);
  }
}
