import { FFmpeg } from '@ffmpeg/ffmpeg';
import ffmpegCoreURL from '@ffmpeg/core?url';
import type { ConversionJob, ConversionOutputFormat } from './Conversion.types';
import { conversionStorage } from './ConversionStorage';
import { loadFFmpegWasm } from './ffmpegWasmLoader';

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

function hasValidOutputSignature(format: ConversionOutputFormat, bytes: Uint8Array): boolean {
  const ascii = (start: number, value: string) =>
    value.split('').every((character, index) => bytes[start + index] === character.charCodeAt(0));
  if (format === 'flac') return ascii(0, 'fLaC');
  if (format === 'wav') return ascii(0, 'RIFF') && ascii(8, 'WAVE');
  if (format === 'm4a') return ascii(4, 'ftyp');
  if (format === 'opus') return ascii(0, 'OggS');
  if (format === 'aac') return bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0;
  if (format === 'mp3') {
    return ascii(0, 'ID3') || (bytes.length > 1 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
  }
  return false;
}

export class ConversionManager {
  private jobs: ConversionJob[] = readJobs();
  private readonly inputFiles = new Map<string, File>();
  private ffmpeg: FFmpeg | null = null;
  private activeController: AbortController | null = null;
  private activeJobId: string | null = null;
  private listeners = new Set<(jobs: ConversionJob[]) => void>();
  private readonly readyPromise = this.restorePersistedJobs();

  public subscribe(listener: (jobs: ConversionJob[]) => void): () => void {
    this.listeners.add(listener);
    listener([...this.jobs]);
    return () => this.listeners.delete(listener);
  }

  public getJobs(): ConversionJob[] {
    return [...this.jobs];
  }

  public async ready(): Promise<void> {
    await this.readyPromise;
  }

  public async enqueue(file: File, outputFormat: ConversionOutputFormat): Promise<ConversionJob> {
    await this.readyPromise;
    const sourceCodec = sourceFormat(file.name);
    const job: ConversionJob = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `conversion-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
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
    await conversionStorage.saveSource(job.id, file);
    this.inputFiles.set(job.id, file);
    this.jobs = [job, ...this.jobs];
    writeJobs(this.jobs);
    this.emit();
    return job;
  }

  public async getInputFile(jobId: string): Promise<File | undefined> {
    await this.readyPromise;
    const cached = this.inputFiles.get(jobId);
    if (cached) return cached;
    const file = await conversionStorage.getSource(jobId);
    if (file) this.inputFiles.set(jobId, file);
    return file;
  }

  public async getOutput(jobId: string): Promise<{ blob: Blob; fileName: string } | undefined> {
    await this.readyPromise;
    const output = await conversionStorage.getOutput(jobId);
    return output ? { blob: output.blob, fileName: output.fileName } : undefined;
  }

  public async cancel(jobId: string): Promise<void> {
    await this.readyPromise;
    const job = this.jobs.find((item) => item.id === jobId);
    if (!job || ['completed', 'cancelled'].includes(job.state)) return;
    if (this.activeJobId === jobId) {
      this.activeController?.abort();
      this.ffmpeg?.terminate();
      this.ffmpeg = null;
    }
    this.inputFiles.delete(jobId);
    this.updateJob(jobId, {
      state: 'cancelled',
      error: null,
    });
    await conversionStorage.deleteJobFiles(jobId);
  }

  public async retry(jobId: string): Promise<void> {
    await this.readyPromise;
    const job = this.jobs.find((item) => item.id === jobId);
    if (!job || !['failed', 'interrupted'].includes(job.state)) return;
    const file = await conversionStorage.getSource(jobId);
    if (!file) throw new Error('The saved source file is unavailable; add the original file again.');
    this.inputFiles.set(jobId, file);
    this.updateJob(jobId, {
      state: 'queued',
      progressPct: 0,
      error: null,
      completedAtIso: null,
    });
  }

  public async convert(jobId: string, suppliedFile?: File): Promise<{ blob: Blob; fileName: string } | null> {
    await this.readyPromise;
    const job = this.jobs.find((item) => item.id === jobId);
    if (!job || job.state !== 'queued' || this.activeController) return null;
    const inputFile = suppliedFile ?? (await this.getInputFile(jobId));
    if (!inputFile) {
      this.updateJob(jobId, {
        state: 'failed',
        error: 'The saved source file is unavailable; add the original file again.',
        completedAtIso: new Date().toISOString(),
      });
      return null;
    }
    const controller = new AbortController();
    this.activeController = controller;
    this.activeJobId = jobId;
    this.updateJob(jobId, { state: 'running', progressPct: 1, error: null });
    let inputName: string | null = null;
    let outputName: string | null = null;
    let ffmpeg: FFmpeg | null = null;
    let progressListener: ((event: { progress: number }) => void) | null = null;

    try {
      if (!this.ffmpeg) this.ffmpeg = new FFmpeg();
      ffmpeg = this.ffmpeg;
      if (!this.ffmpeg.loaded) {
        const wasmURL = await loadFFmpegWasm(controller.signal);
        try {
          await this.ffmpeg.load({
            coreURL: ffmpegCoreURL,
            wasmURL,
          });
        } finally {
          URL.revokeObjectURL(wasmURL);
        }
      }
      progressListener = ({ progress }: { progress: number }) => {
        if (controller.signal.aborted) return;
        this.updateJob(jobId, {
          progressPct: Math.max(1, Math.min(99, Math.round(progress * 100))),
        });
      };
      ffmpeg.on('progress', progressListener);

      const extension = inputFile.name.match(/\.([a-z0-9]{1,10})$/i)?.[1] ?? 'bin';
      inputName = `input-${job.id}.${extension}`;
      outputName = `output-${job.id}.${job.outputFormat}`;
      await ffmpeg.writeFile(inputName, new Uint8Array(await inputFile.arrayBuffer()));
      if (controller.signal.aborted) return null;

      const args: string[] = ['-i', inputName, '-map', '0:a:0', '-map_metadata', '0'];
      if (['flac', 'mp3', 'm4a', 'opus'].includes(job.outputFormat)) {
        args.push('-map', '0:v?', '-c:v', 'copy');
      } else {
        args.push('-vn');
      }
      if (job.outputFormat === 'flac') args.push('-c:a', 'flac');
      if (job.outputFormat === 'wav') args.push('-c:a', 'pcm_s16le');
      if (job.outputFormat === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', '320k');
      if (job.outputFormat === 'aac') args.push('-c:a', 'aac', '-b:a', '256k');
      if (job.outputFormat === 'm4a') args.push('-c:a', 'aac', '-b:a', '256k');
      if (job.outputFormat === 'opus') args.push('-c:a', 'libopus', '-b:a', '192k');
      args.push('-y', outputName);

      await ffmpeg.exec(args);
      if (controller.signal.aborted) return null;
      const output = await ffmpeg.readFile(outputName);
      if (controller.signal.aborted) return null;

      const bytes =
        typeof output === 'string'
          ? new TextEncoder().encode(output)
          : new Uint8Array(output.buffer, output.byteOffset, output.byteLength);
      const ownedBytes = new Uint8Array(bytes.byteLength);
      ownedBytes.set(bytes);
      const blob = new Blob([ownedBytes.buffer], { type: mimeForFormat(job.outputFormat) });
      if (blob.size === 0 || !hasValidOutputSignature(job.outputFormat, ownedBytes)) {
        throw new Error(`The converted ${job.outputFormat.toUpperCase()} output failed file verification.`);
      }
      const stem = inputFile.name.replace(/\.[^.]+$/, '');
      const fileName = `${stem}.${job.outputFormat}`;
      await conversionStorage.saveOutput(jobId, blob, fileName);
      this.updateJob(jobId, {
        state: 'completed',
        progressPct: 100,
        outputSizeBytes: blob.size,
        completedAtIso: new Date().toISOString(),
      });
      this.inputFiles.delete(jobId);
      return { blob, fileName };
    } catch (error) {
      if (controller.signal.aborted) {
        this.updateJob(jobId, { state: 'cancelled', error: null });
        return null;
      }
      this.updateJob(jobId, {
        state: 'failed',
        error: error instanceof Error ? error.message : 'Conversion failed.',
      });
      return null;
    } finally {
      if (ffmpeg) {
        if (progressListener) ffmpeg.off('progress', progressListener);
      }
      if (ffmpeg?.loaded) {
        for (const fileName of [inputName, outputName]) {
          if (!fileName) continue;
          try {
            await ffmpeg.deleteFile(fileName);
          } catch (error) {
            console.warn(`Unable to remove temporary conversion file ${fileName}.`, error);
          }
        }
      }
      if (this.activeController === controller) this.activeController = null;
      if (this.activeJobId === jobId) this.activeJobId = null;
    }
  }

  public async clearHistory(): Promise<void> {
    await this.readyPromise;
    const removed = this.jobs.filter((job) => job.state !== 'running' && job.state !== 'queued');
    this.jobs = this.jobs.filter((job) => job.state === 'running' || job.state === 'queued');
    for (const jobId of this.inputFiles.keys()) {
      if (!this.jobs.some((job) => job.id === jobId)) this.inputFiles.delete(jobId);
    }
    writeJobs(this.jobs);
    this.emit();
    await Promise.all(removed.map((job) => conversionStorage.deleteJobFiles(job.id)));
  }

  private async restorePersistedJobs(): Promise<void> {
    let changed = false;
    for (const job of this.jobs) {
      if (job.state === 'completed') {
        const output = await conversionStorage.getOutput(job.id);
        if (!output) {
          job.state = 'failed';
          job.error = 'The saved conversion output is unavailable.';
          changed = true;
        }
        continue;
      }
      if (job.state !== 'queued' && job.state !== 'running') continue;
      const source = await conversionStorage.getSource(job.id);
      if (!source) {
        job.state = 'failed';
        job.error = 'The saved source file is unavailable; add the original file again.';
        job.completedAtIso = new Date().toISOString();
      } else {
        this.inputFiles.set(job.id, source);
        if (job.state === 'running') {
          job.state = 'interrupted';
          job.error = 'Conversion was interrupted and can be retried.';
        }
      }
      changed = true;
    }
    if (changed) {
      writeJobs(this.jobs);
      this.emit();
    }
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
