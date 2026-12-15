import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vitest/config';

const FFMPEG_WASM_PATH = resolve(
  process.cwd(),
  'node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.wasm'
);
const FFMPEG_CHUNK_SIZE = 8 * 1024 * 1024;
const FFMPEG_MANIFEST_PATH = '/assets/ffmpeg-core-wasm-manifest.json';

function ffmpegWasmAssetsPlugin(): Plugin {
  const wasm = readFileSync(FFMPEG_WASM_PATH);
  const chunks: Buffer[] = [];
  for (let offset = 0; offset < wasm.length; offset += FFMPEG_CHUNK_SIZE) {
    chunks.push(wasm.subarray(offset, Math.min(offset + FFMPEG_CHUNK_SIZE, wasm.length)));
  }
  const manifest = {
    byteLength: wasm.length,
    chunks: chunks.map((_, index) =>
      `ffmpeg-core-wasm-part-${String(index).padStart(3, '0')}.bin`
    ),
  };

  return {
    name: 'velora-ffmpeg-wasm-static-assets',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? '/', 'http://localhost').pathname;
        if (pathname === FFMPEG_MANIFEST_PATH) {
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify(manifest));
          return;
        }
        const match = pathname.match(/^\/assets\/ffmpeg-core-wasm-part-(\d{3})\.bin$/);
        if (!match) {
          next();
          return;
        }
        const chunk = chunks[Number(match[1])];
        if (!chunk) {
          response.statusCode = 404;
          response.end('FFmpeg WebAssembly part not found');
          return;
        }
        response.setHeader('Content-Type', 'application/octet-stream');
        response.setHeader('Content-Length', String(chunk.byteLength));
        response.end(chunk);
      });
    },
    generateBundle() {
      chunks.forEach((chunk, index) => {
        this.emitFile({
          type: 'asset',
          fileName: `assets/ffmpeg-core-wasm-part-${String(index).padStart(3, '0')}.bin`,
          source: chunk,
        });
      });
      this.emitFile({
        type: 'asset',
        fileName: 'assets/ffmpeg-core-wasm-manifest.json',
        source: JSON.stringify(manifest),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), ffmpegWasmAssetsPlugin()],
  build: {
    rolldownOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/@supabase')) return 'vendor-supabase';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
          if (
            id.includes('node_modules/react/') ||
            id.includes('node_modules/react-dom/') ||
            id.includes('node_modules/react-router')
          ) {
            return 'vendor-react';
          }
          if (id.includes('/src/music/') || id.includes('\\src\\music\\')) {
            return 'velora-music-infra';
          }
          if (id.includes('/src/audio/') || id.includes('\\src\\audio\\')) {
            return 'velora-audio-engine';
          }
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/testSetup.ts'],
  },
});
