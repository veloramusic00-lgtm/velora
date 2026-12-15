import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ffmpegState = vi.hoisted(() => ({
  terminated: false,
  execStarted: false,
  rejectExec: null as ((error: Error) => void) | null,
  resolveExec: null as (() => void) | null,
  sources: new Map<string, File>(),
  outputs: new Map<string, { blob: Blob; fileName: string }>(),
}));

vi.mock('@ffmpeg/ffmpeg', () => ({
  FFmpeg: class {
    public loaded = false;
    private progressListeners = new Set<(event: { progress: number }) => void>();

    public async load(): Promise<void> {
      this.loaded = true;
    }

    public async writeFile(): Promise<void> {}

    public async exec(): Promise<void> {
      ffmpegState.execStarted = true;
      await new Promise<void>((resolve, reject) => {
        ffmpegState.resolveExec = resolve;
        ffmpegState.rejectExec = reject;
      });
    }

    public async readFile(): Promise<Uint8Array> {
      return new Uint8Array([1]);
    }

    public async deleteFile(): Promise<void> {}

    public on(_event: 'progress', callback: (event: { progress: number }) => void): void {
      this.progressListeners.add(callback);
    }

    public off(_event: 'progress', callback: (event: { progress: number }) => void): void {
      this.progressListeners.delete(callback);
    }

    public terminate(): void {
      ffmpegState.terminated = true;
      this.loaded = false;
      ffmpegState.rejectExec?.(new Error('FFmpeg terminated'));
    }
  },
}));

vi.mock('../ConversionStorage', () => ({
  conversionStorage: {
    saveSource: vi.fn(async (id: string, file: File) => ffmpegState.sources.set(id, file)),
    getSource: vi.fn(async (id: string) => ffmpegState.sources.get(id)),
    saveOutput: vi.fn(async (id: string, blob: Blob, fileName: string) =>
      ffmpegState.outputs.set(id, { blob, fileName })
    ),
    getOutput: vi.fn(async (id: string) => ffmpegState.outputs.get(id)),
    deleteSource: vi.fn(async (id: string) => ffmpegState.sources.delete(id)),
    deleteJobFiles: vi.fn(async (id: string) => {
      ffmpegState.sources.delete(id);
      ffmpegState.outputs.delete(id);
    }),
  },
}));

vi.mock('../ffmpegWasmLoader', () => ({
  loadFFmpegWasm: vi.fn(async () => 'blob:ffmpeg-wasm-test'),
}));

import { ConversionManager } from '../ConversionManager';

beforeEach(() => {
  localStorage.clear();
  ffmpegState.terminated = false;
  ffmpegState.execStarted = false;
  ffmpegState.rejectExec = null;
  ffmpegState.resolveExec = null;
  ffmpegState.sources.clear();
  ffmpegState.outputs.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('ConversionManager', () => {
  it('persists source files and marks lossy audio converted to FLAC as Converted Lossy', async () => {
    const manager = new ConversionManager();
    const job = await manager.enqueue(new File(['audio'], 'source.mp3'), 'flac');

    expect(job.convertedLossy).toBe(true);
    await expect(manager.getInputFile(job.id)).resolves.toBeInstanceOf(File);
  });

  it('terminates active FFmpeg work and does not report a cancelled job as complete', async () => {
    const manager = new ConversionManager();
    const file = new File(['audio'], 'source.wav');
    const job = await manager.enqueue(file, 'flac');
    const conversion = manager.convert(job.id);

    await vi.waitFor(() => expect(ffmpegState.execStarted).toBe(true));
    await manager.cancel(job.id);

    await expect(conversion).resolves.toBeNull();
    expect(ffmpegState.terminated).toBe(true);
    expect(manager.getJobs()[0].state).toBe('cancelled');
  });

  it('marks queued work as failed when it is restored without its source file', async () => {
    localStorage.setItem(
      'velora_nexus_conversion_jobs_v1',
      JSON.stringify([
        {
          id: 'queued-job',
          fileName: 'source.wav',
          outputFormat: 'flac',
          state: 'queued',
          progressPct: 0,
          outputSizeBytes: null,
          convertedLossy: false,
          sourceCodec: 'WAV',
          error: null,
          createdAtIso: new Date().toISOString(),
          completedAtIso: null,
        },
      ])
    );

    const manager = new ConversionManager();
    await manager.ready();

    expect(manager.getJobs()[0].state).toBe('failed');
    expect(manager.getJobs()[0].error).toContain('saved source file is unavailable');
  });

  it('restores persisted sources and marks active conversions interrupted after reload', async () => {
    const firstManager = new ConversionManager();
    const queued = await firstManager.enqueue(new File(['queued'], 'queued.wav'), 'flac');
    const interrupted = await firstManager.enqueue(new File(['running'], 'running.wav'), 'flac');
    localStorage.setItem(
      'velora_nexus_conversion_jobs_v1',
      JSON.stringify(firstManager.getJobs().map((job) =>
        job.id === interrupted.id ? { ...job, state: 'running' } : job
      ))
    );

    const restoredManager = new ConversionManager();
    await restoredManager.ready();

    expect(restoredManager.getJobs().find((job) => job.id === queued.id)?.state).toBe('queued');
    expect(restoredManager.getJobs().find((job) => job.id === interrupted.id)?.state).toBe('interrupted');
    await expect(restoredManager.getInputFile(interrupted.id)).resolves.toBeInstanceOf(File);
    await restoredManager.retry(interrupted.id);
    expect(restoredManager.getJobs().find((job) => job.id === interrupted.id)?.state).toBe('queued');
  });

  it('does not mark output complete if its format signature fails verification', async () => {
    const manager = new ConversionManager();
    const job = await manager.enqueue(new File(['audio'], 'source.wav'), 'flac');
    const conversion = manager.convert(job.id);

    await vi.waitFor(() => expect(ffmpegState.execStarted).toBe(true));
    ffmpegState.resolveExec?.();

    await expect(conversion).resolves.toBeNull();
    expect(manager.getJobs()[0].state).toBe('failed');
    expect(manager.getJobs()[0].error).toContain('failed file verification');
    expect(ffmpegState.outputs.has(job.id)).toBe(false);
  });
});
