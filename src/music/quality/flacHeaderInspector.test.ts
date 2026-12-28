import { describe, expect, it, vi } from 'vitest';
import {
  inspectRemoteFlacHeader,
  parseFlacHeader,
} from './flacHeaderInspector';

function buildFlacHeader(params: {
  sampleRateHz?: number;
  channels?: number;
  bitDepth?: number;
  totalSamples?: number;
  blockType?: number;
  blockLength?: number;
  minBlockSize?: number;
  maxBlockSize?: number;
  md5Fill?: number;
} = {}): ArrayBuffer {
  const buf = new ArrayBuffer(64);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  // "fLaC"
  bytes.set([0x66, 0x4c, 0x61, 0x43], 0);
  // Block header: isLast=1 | blockType
  bytes[4] = 0x80 | (params.blockType ?? 0);
  const len = params.blockLength ?? 34;
  bytes[5] = (len >> 16) & 0xff;
  bytes[6] = (len >> 8) & 0xff;
  bytes[7] = len & 0xff;

  view.setUint16(8, params.minBlockSize ?? 4096, false);
  view.setUint16(10, params.maxBlockSize ?? 4096, false);

  const sr = params.sampleRateHz ?? 96000;
  const ch = (params.channels ?? 2) - 1;
  const bps = (params.bitDepth ?? 24) - 1;
  const total = params.totalSamples ?? 96000 * 10;

  bytes[18] = (sr >> 12) & 0xff;
  bytes[19] = (sr >> 4) & 0xff;
  bytes[20] = ((sr & 0x0f) << 4) | ((ch & 0x07) << 1) | ((bps >> 4) & 0x01);
  bytes[21] = ((bps & 0x0f) << 4) | (Math.floor(total / 0x100000000) & 0x0f);
  view.setUint32(22, total >>> 0, false);

  bytes.fill(params.md5Fill ?? 0xab, 26, 42);
  return buf;
}

describe('flacHeaderInspector', () => {
  it('parses valid FLAC STREAMINFO accurately and keeps provenance unknown', () => {
    const res = parseFlacHeader(buildFlacHeader({ sampleRateHz: 96000, channels: 2, bitDepth: 24, totalSamples: 960_000 }));
    expect(res.valid).toBe(true);
    expect(res.containerVerified).toBe(true);
    expect(res.technicalPropertiesVerified).toBe(true);
    expect(res.completeStreamIntegrityVerified).toBe(false);
    expect(res.provenanceStatus).toBe('unknown');
    expect(res.streamInfo).toMatchObject({
      sampleRateHz: 96000,
      channels: 2,
      bitDepth: 24,
      totalSamples: 960_000,
      durationSec: 10,
      md5Hex: 'ab'.repeat(16),
      isLastMetadataBlock: true,
    });
  });

  it('rejects missing magic, truncated headers, invalid block type/length, and invalid sample rate', () => {
    expect(parseFlacHeader(new ArrayBuffer(2)).errorKind).toBe('truncated');
    expect(parseFlacHeader(new Uint8Array([0x49, 0x44, 0x33, 0x03]).buffer).errorKind).toBe('not-flac');
    expect(parseFlacHeader(new Uint8Array([0x66, 0x4c, 0x61, 0x43, 0x80]).buffer).errorKind).toBe('truncated');
    expect(parseFlacHeader(buildFlacHeader({ blockType: 4 })).errorKind).toBe('malformed-header');
    expect(parseFlacHeader(buildFlacHeader({ blockLength: 20 })).errorKind).toBe('malformed-header');
    expect(parseFlacHeader(buildFlacHeader({ sampleRateHz: 0 })).errorKind).toBe('malformed-header');
    expect(parseFlacHeader(buildFlacHeader({ minBlockSize: 8 })).errorKind).toBe('malformed-header');
  });

  it('uses bounded HTTP Range GET without credentials and handles HTTP errors and unsafe URLs', async () => {
    const unsafe = await inspectRemoteFlacHeader('javascript:alert(1)');
    expect(unsafe.valid).toBe(false);
    expect(unsafe.errorKind).toBe('unsafe-url');

    const header = buildFlacHeader({ sampleRateHz: 44100, channels: 2, bitDepth: 16 });
    const fetchOk = vi.fn(async () => new Response(header, { status: 206 }));
    const ok = await inspectRemoteFlacHeader('https://archive.example/test.flac', { fetchFn: fetchOk });
    expect(ok.valid).toBe(true);
    expect(fetchOk).toHaveBeenCalledWith(
      'https://archive.example/test.flac',
      expect.objectContaining({
        method: 'GET',
        headers: { Range: 'bytes=0-63' },
        credentials: 'omit',
      })
    );

    const fetch403 = vi.fn(async () => new Response('Forbidden', { status: 403 }));
    const denied = await inspectRemoteFlacHeader('https://archive.example/private.flac', { fetchFn: fetch403 });
    expect(denied.valid).toBe(false);
    expect(denied.errorKind).toBe('http-error');
  });
});
