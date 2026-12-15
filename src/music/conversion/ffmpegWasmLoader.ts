interface FFmpegWasmManifest {
  byteLength: number;
  chunks: string[];
}

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL ?? '/';
  return new URL(`${base.replace(/\/?$/, '/')}${path}`, window.location.origin).toString();
}

export async function loadFFmpegWasm(signal?: AbortSignal): Promise<string> {
  const manifestResponse = await fetch(assetUrl('assets/ffmpeg-core-wasm-manifest.json'), { signal });
  if (!manifestResponse.ok) {
    throw new Error(`Unable to load FFmpeg WebAssembly manifest (HTTP ${manifestResponse.status}).`);
  }
  const manifest = (await manifestResponse.json()) as FFmpegWasmManifest;
  if (
    !Number.isSafeInteger(manifest.byteLength) ||
    manifest.byteLength <= 0 ||
    !Array.isArray(manifest.chunks) ||
    manifest.chunks.length === 0 ||
    manifest.chunks.some((chunk) => !/^ffmpeg-core-wasm-part-\d{3}\.bin$/.test(chunk))
  ) {
    throw new Error('FFmpeg WebAssembly manifest is invalid.');
  }

  const responses = await Promise.all(
    manifest.chunks.map(async (chunk) => {
      const response = await fetch(assetUrl(`assets/${chunk}`), { signal });
      if (!response.ok) {
        throw new Error(`Unable to load FFmpeg WebAssembly part (HTTP ${response.status}).`);
      }
      return response.arrayBuffer();
    })
  );
  const bytes = new Uint8Array(manifest.byteLength);
  let offset = 0;
  for (const part of responses) {
    if (offset + part.byteLength > bytes.byteLength) {
      throw new Error('FFmpeg WebAssembly parts exceed the declared asset size.');
    }
    bytes.set(new Uint8Array(part), offset);
    offset += part.byteLength;
  }
  if (offset !== bytes.byteLength) {
    throw new Error('FFmpeg WebAssembly parts do not match the declared asset size.');
  }
  return URL.createObjectURL(new Blob([bytes], { type: 'application/wasm' }));
}
