import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadFFmpegWasm } from '../ffmpegWasmLoader';

describe('FFmpeg WebAssembly asset loader', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reassembles ordered static parts into a WebAssembly blob URL', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('ffmpeg-core-wasm-manifest.json')) {
        return new Response(JSON.stringify({
          byteLength: 4,
          chunks: ['ffmpeg-core-wasm-part-000.bin', 'ffmpeg-core-wasm-part-001.bin'],
        }));
      }
      if (url.endsWith('part-000.bin')) return new Response(new Uint8Array([0, 1]));
      if (url.endsWith('part-001.bin')) return new Response(new Uint8Array([2, 3]));
      return new Response('not found', { status: 404 });
    });
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:ffmpeg-wasm');

    await expect(loadFFmpegWasm()).resolves.toBe('blob:ffmpeg-wasm');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(createUrl).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'application/wasm', size: 4 })
    );
  });

  it('surfaces missing parts and invalid manifest responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ byteLength: 2, chunks: ['unsafe-name.bin'] }))
    );
    await expect(loadFFmpegWasm()).rejects.toThrow(/manifest is invalid/i);

    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({
        byteLength: 1,
        chunks: ['ffmpeg-core-wasm-part-000.bin'],
      })))
      .mockResolvedValueOnce(new Response('missing', { status: 404 }));
    await expect(loadFFmpegWasm()).rejects.toThrow(/part \(HTTP 404\)/i);
  });
});
