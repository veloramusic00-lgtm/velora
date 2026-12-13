import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import type { ConversionJob, ConversionOutputFormat } from './Conversion.types';

const STORAGE_KEY = 'velora_nexus_conversion_jobs_v1';

function readJobs(): ConversionJob[] {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as ConversionJob[];
  } catch {
    return [];
  }
}

function writeJobs(jobs: ConversionJob[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(jobs));
}

function sourceFormat(fileName: string): string {
  const ext = fileName.split('.').pop()?.toUpperCase() ?? 'UNKNOWN';
  if (ext === 'M4A') return 'AAC';
  return ext;
}

function mimeForFormat(format: ConversionOutputFormat): string {
  if (format === 'flac') return 'audio/flac';
  if (format === 'wav') return 'audio/wav';
  if (format === 'mp3') return 'audio/mpeg';
  if (format === 'aac') return 'audio/aac';
  if (format === 'm4a') return 'audio/mp4';
  return 'audio/ogg';
}

export class ConversionManager {
  private jobs: ConversionJob[] = readJobs();
  private ffmpeg: FFmpeg | null = null;
  private activeController: AbortController | null = null;
  private listeners = new Set<(jobs: ConversionJob[]) => void>();

  public subscribe(listener: (jobs: ConversionJob[]) => void): () => void {
    this.listeners.add(listener);
    listener([...this.jobs]);
    return () => this.listeners.delete(listener);
  }

  public getJobs(): ConversionJob[] {
    return [...this.jobs];
  }

  public enqueue(file: File, outputFormat: ConversionOutputFormat): ConversionJob {
    const sourceCodec = sourceFormat(file.name);
    const job: ConversionJob = {
      id: crypto.randomUUID?.() ?? `conversion-${Date.now()}`,
      fileName: file.name,
      outputFormat,
      state: 'queued',
      progressPct: 0,
      outputSizeBytes: null,
      convertedLossy:
        ['MP3', 'AAC', 'M4A', 'OGG', 'OPUS'].includes(sourceCodec) &&
        (outputFormat === 'flac' || outputFormat === 'wav'),
      sourceCodec,
      error: null,
      createdAtIso: new Date().toISOString(),
      completedAtIso: null,
    };
    this.jobs = [job, ...this.jobs];
    writeJobs(this.jobs);
    this.emit();
    return job;
  }

  public cancel(jobId: string): void {
    this.activeController?.abort();
    this.updateJob(jobId, {
      state: 'cancelled',
      error: null,
    });
  }

  public async convert(jobId: string, inputFile: File): Promise<{ blob: Blob; fileName: string } | null> {
    const job = this.jobs.find((item) => item.id === jobId);
    if (!job || job.state === 'cancelled') return null;
    this.activeController = new AbortController();
    this.updateJob(jobId, { state: 'running', progressPct: 1, error: null });

    try {
      if (!this.ffmpeg) this.ffmpeg = new FFmpeg();
      if (!this.ffmpeg.loaded) {
        const baseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
        await this.ffmpeg.load({
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        });
      }
      this.ffmpeg.on('progress', ({ progress }) => {
        if (this.activeController?.signal.aborted) return;
        this.updateJob(jobId, {
          progressPct: Math.max(1, Math.min(99, Math.round(progress * 100))),
        });
      });

      const inputName = `input-${job.id}-${inputFile.name}`;
      const outputName = `output-${job.id}.${job.outputFormat === 'm4a' ? 'm4a' : job.outputFormat}`;
      await this.ffmpeg.writeFile(inputName, new Uint8Array(await inputFile.arrayBuffer()));

      const args: string[] = ['-i', inputName];
      if (job.outputFormat === 'flac') args.push('-vn', '-c:a', 'flac');
      if (job.outputFormat === 'wav') args.push('-vn', '-c:a', 'pcm_s16le');
      if (job.outputFormat === 'mp3') args.push('-vn', '-c:a', 'libmp3lame', '-b:a', '320k');
      if (job.outputFormat === 'aac') args.push('-vn', '-c:a', 'aac', '-b:a', '256k');
      if (job.outputFormat === 'm4a') args.push('-vn', '-c:a', 'aac', '-b:a', '256k');
      if (job.outputFormat === 'opus') args.push('-vn', '-c:a', 'libopus', '-b:a', '192k');
      args.push('-y', outputName);

      await this.ffmpeg.exec(args);
      const output = await this.ffmpeg.readFile(outputName);
      await this.ffmpeg.deleteFile(inputName);
      await this.ffmpeg.deleteFile(outputName);

      const bytes =
        typeof output === 'string'
          ? new TextEncoder().encode(output)
          : new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
      const ownedBytes = new Uint8Array(bytes.byteLength);
      ownedBytes.set(bytes);
      const blob = new Blob([ownedBytes.buffer], { type: mimeForFormat(job.outputFormat) });
      this.updateJob(jobId, {
        state: 'completed',
        progressPct: 100,
        outputSizeBytes: blob.size,
        completedAtIso: new Date().toISOString(),
      });
      const stem = inputFile.name.replace(/\.[^.]+$/, '');
      return { blob, fileName: `${stem}.${job.outputFormat === 'm4a' ? 'm4a' : job.outputFormat}` };
    } catch (error) {
      if (this.activeController.signal.aborted) {
        this.updateJob(jobId, { state: 'cancelled', error: null });
        return null;
      }
      this.updateJob(jobId, {
        state: 'failed',
        error: error instanceof Error ? error.message : 'Conversion failed.',
      });
      return null;
    } finally {
      this.activeController = null;
    }
  }

  public clearHistory(): void {
    this.jobs = this.jobs.filter((job) => job.state === 'running' || job.state === 'queued');
    writeJobs(this.jobs);
    this.emit();
  }

  private updateJob(jobId: string, patch: Partial<ConversionJob>): void {
    this.jobs = this.jobs.map((job) => (job.id === jobId ? { ...job, ...patch } : job));
    writeJobs(this.jobs);
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) listener([...this.jobs]);
  }
}

export const conversionManager = new ConversionManager();
