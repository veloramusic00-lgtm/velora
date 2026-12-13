import { createMusicError, type MusicInfrastructureError } from '../errors/musicErrors';
import { offlineDatabase, type OfflineDatabase } from '../offline/OfflineDatabase';
import type { OwnershipClassification } from '../sources/types/source.types';
import type { DownloadHistoryEntry, DownloadTaskRecord } from './Download.types';
import { DownloadPersistence, defaultDownloadPersistence } from './DownloadPersistence';
import { DownloadQueue } from './DownloadQueue';
import { recoverInterruptedTasks } from './DownloadRecovery';
import { DownloadRetryPolicy, defaultDownloadRetryPolicy } from './DownloadRetryPolicy';
import { DownloadScheduler } from './DownloadScheduler';
import { DownloadTaskStateMachine } from './DownloadTask';
import { DownloadValidator } from './DownloadValidator';
import { DownloadWorker, type RefreshUrlContext } from './DownloadWorker';

export interface EnqueueDownloadInput {
  trackId: string;
  title: string;
  artistName: string;
  artworkUrl?: string | null;
  providerId: string;
  providerLabel: string;
  sourceUrl: string;
  storageBucket?: string | null;
  storagePath?: string | null;
  expiresAtMs?: number | null;
  selectedFormat: string;
  codec: string;
  sampleRateHz?: number | null;
  bitDepth?: number | null;
  durationSec?: number | null;
  expectedSizeBytes?: number | null;
  expectedSha256?: string | null;
  ownershipClass: OwnershipClassification;
  licenseName: string;
  licenseUrl?: string | null;
  attribution?: string | null;
  downloadEligible: boolean;
  priority?: number;
}

export interface DownloadManagerHooks {
  refreshSignedUrl?: (
    ctx: RefreshUrlContext
  ) => Promise<{ url: string; expiresAtMs?: number | null } | null>;
  onTaskPersisted?: (task: DownloadTaskRecord) => void | Promise<void>;
  onHistoryPersisted?: (entry: DownloadHistoryEntry) => void | Promise<void>;
  onAssetVerified?: (
    task: DownloadTaskRecord,
    sha256: string | null,
    actualBytes: number
  ) => void | Promise<void>;
}

export interface DownloadManagerSnapshot {
  tasks: DownloadTaskRecord[];
  history: DownloadHistoryEntry[];
  tempCacheBytes: number;
  activeCount: number;
  maxConcurrent: number;
}

export class DownloadManager {
  private readonly persistence: DownloadPersistence;
  private readonly offlineDb: OfflineDatabase;
  private readonly validator: DownloadValidator;
  private readonly retryPolicy: DownloadRetryPolicy;
  private readonly queue: DownloadQueue;
  private readonly scheduler: DownloadScheduler;
  private readonly worker: DownloadWorker;

  private readonly tasksMap = new Map<string, DownloadTaskRecord>();
  private historyList: DownloadHistoryEntry[] = [];
  private tempCacheBytes = 0;

  private readonly controllers = new Map<string, AbortController>();
  private readonly retryTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly listeners = new Set<(snapshot: DownloadManagerSnapshot) => void>();
  private hooks: DownloadManagerHooks = {};
  private initialized = false;

  constructor(options: {
    persistence?: DownloadPersistence;
    offlineDb?: OfflineDatabase;
    validator?: DownloadValidator;
    retryPolicy?: DownloadRetryPolicy;
    maxConcurrent?: number;
    hooks?: DownloadManagerHooks;
  } = {}) {
    this.persistence = options.persistence ?? defaultDownloadPersistence;
    this.offlineDb = options.offlineDb ?? offlineDatabase;
    this.validator = options.validator ?? new DownloadValidator();
    this.retryPolicy = options.retryPolicy ?? defaultDownloadRetryPolicy;
    this.hooks = options.hooks ?? {};

    this.queue = new DownloadQueue();
    this.scheduler = new DownloadScheduler(
      this.queue,
      (taskId) => {
        void this.executeTask(taskId);
      },
      options.maxConcurrent ?? 2
    );
    this.worker = new DownloadWorker(this.persistence, (ctx) =>
      this.hooks.refreshSignedUrl ? this.hooks.refreshSignedUrl(ctx) : Promise.resolve(null)
    );
  }

  public setHooks(hooks: DownloadManagerHooks): void {
    this.hooks = { ...this.hooks, ...hooks };
  }

  public async initialize(): Promise<DownloadManagerSnapshot> {
    if (this.initialized) {
      return this.getSnapshot();
    }
    const recovered = await recoverInterruptedTasks(this.persistence);
    this.tasksMap.clear();
    for (const task of recovered) {
      this.tasksMap.set(task.id, task);
    }
    this.historyList = await this.persistence.getHistoryEntries();
    this.tempCacheBytes = await this.persistence.getTempBytesEstimate();
    this.queue.syncFromTasks(recovered);
    this.initialized = true;
    this.emit();
    this.scheduler.pump();
    return this.getSnapshot();
  }

  public subscribe(listener: (snapshot: DownloadManagerSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  public getSnapshot(): DownloadManagerSnapshot {
    const tasks = Array.from(this.tasksMap.values()).sort((a, b) =>
      b.createdAtIso.localeCompare(a.createdAtIso)
    );
    return {
      tasks,
      history: [...this.historyList],
      tempCacheBytes: this.tempCacheBytes,
      activeCount: this.scheduler.getActiveCount(),
      maxConcurrent: this.scheduler.getMaxConcurrent(),
    };
  }

  public setConcurrency(limit: number): void {
    this.scheduler.setMaxConcurrent(limit);
    this.emit();
  }

  public async enqueueDownload(input: EnqueueDownloadInput): Promise<DownloadTaskRecord> {
    await this.initialize();

    if (!input.downloadEligible) {
      throw createMusicError(
        'DOWNLOAD_NOT_PERMITTED',
        `${input.providerLabel} does not permit downloading "${input.title}" under its active license (${input.licenseName}).`,
        { provider: input.providerLabel, retryable: false }
      );
    }

    // Prevent duplicating an identical active download (trackId + format)
    const duplicateActive = Array.from(this.tasksMap.values()).find(
      (t) =>
        t.trackId === input.trackId &&
        t.selectedFormat === input.selectedFormat &&
        (t.state === 'queued' ||
          t.state === 'resolving' ||
          t.state === 'downloading' ||
          t.state === 'paused' ||
          t.state === 'retrying' ||
          t.state === 'verifying')
    );
    if (duplicateActive) {
      if (duplicateActive.state === 'paused') {
        return this.resumeDownload(duplicateActive.id);
      }
      return duplicateActive;
    }

    const existingOffline = await this.offlineDb.getAsset(input.trackId);
    if (existingOffline && existingOffline.fileSizeBytes > 0) {
      const existingCompleted = Array.from(this.tasksMap.values()).find(
        (t) =>
          t.trackId === input.trackId &&
          t.selectedFormat === input.selectedFormat &&
          t.state === 'completed'
      );
      if (existingCompleted) {
        return existingCompleted;
      }
    }

    const estimate = await this.offlineDb.getStorageEstimate();
    if (
      estimate.quotaBytes !== null &&
      estimate.usageBytes !== null &&
      input.expectedSizeBytes &&
      estimate.usageBytes + input.expectedSizeBytes > estimate.quotaBytes
    ) {
      throw createMusicError(
        'OFFLINE_STORAGE_FULL',
        'Browser offline storage quota exceeded. Free space before downloading additional tracks.'
      );
    }

    const nowIso = new Date().toISOString();
    const record: DownloadTaskRecord = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      trackId: input.trackId,
      title: input.title,
      artistName: input.artistName,
      artworkUrl: input.artworkUrl ?? null,
      providerId: input.providerId,
      providerLabel: input.providerLabel,
      sourceUrl: input.sourceUrl,
      storageBucket: input.storageBucket ?? null,
      storagePath: input.storagePath ?? null,
      expiresAtMs: input.expiresAtMs ?? null,
      selectedFormat: input.selectedFormat,
      codec: input.codec,
      sampleRateHz: input.sampleRateHz ?? null,
      bitDepth: input.bitDepth ?? null,
      durationSec: input.durationSec ?? null,
      expectedSizeBytes: input.expectedSizeBytes ?? null,
      expectedSha256: input.expectedSha256 ?? null,
      bytesReceived: 0,
      totalBytes: input.expectedSizeBytes ?? null,
      speedBytesPerSec: 0,
      etaSeconds: null,
      progressPct: 0,
      state: 'queued',
      retryCount: 0,
      maxRetries: 3,
      etag: null,
      lastModified: null,
      supportsRange: true,
      ownershipClass: input.ownershipClass,
      licenseName: input.licenseName,
      licenseUrl: input.licenseUrl ?? null,
      attribution: input.attribution ?? null,
      downloadEligible: true,
      verifiedSha256: null,
      error: null,
      statusNote: 'Queued for download...',
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      completedAtIso: null,
      priority: input.priority ?? 50,
    };

    await this.saveAndBroadcastTask(record);
    this.queue.enqueue(record.id, record.priority ?? 50);
    this.scheduler.pump();
    return record;
  }

  public async pauseDownload(taskId: string): Promise<DownloadTaskRecord | null> {
    const existing = this.tasksMap.get(taskId);
    if (!existing) return null;

    const timer = this.retryTimers.get(taskId);
    if (timer) {
      clearTimeout(timer);
      this.retryTimers.delete(taskId);
    }
    this.queue.remove(taskId);

    if (
      existing.state === 'queued' ||
      existing.state === 'resolving' ||
      existing.state === 'downloading' ||
      existing.state === 'retrying'
    ) {
      const controller = this.controllers.get(taskId);
      if (controller) {
        controller.abort('paused');
        this.controllers.delete(taskId);
      }
      const chunks = await this.persistence.getTaskChunks(taskId);
      const flushedBytes = chunks.reduce((sum, c) => sum + c.bytes.byteLength, 0);
      const finalBytes = Math.max(existing.bytesReceived, flushedBytes);
      const machine = new DownloadTaskStateMachine({
        ...existing,
        bytesReceived: finalBytes,
      });
      const paused = machine.transition('paused', {
        bytesReceived: finalBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        statusNote:
          finalBytes > 0
            ? `Paused at ${(finalBytes / 1024).toFixed(0)} KB.`
            : 'Paused in queue.',
      });
      await this.saveAndBroadcastTask(paused);
      this.scheduler.markComplete(taskId);
      return paused;
    }

    return existing;
  }

  public async resumeDownload(taskId: string): Promise<DownloadTaskRecord> {
    const existing = this.tasksMap.get(taskId);
    if (!existing) {
      throw new Error(`Download task ${taskId} not found.`);
    }
    if (existing.state === 'completed') {
      return existing;
    }
    const machine = new DownloadTaskStateMachine(existing);
    const queued = machine.transition('queued', {
      error: null,
      statusNote: existing.bytesReceived > 0 ? 'Resuming download...' : 'Queued...',
    });
    await this.saveAndBroadcastTask(queued);
    this.queue.enqueue(taskId);
    this.scheduler.pump();
    return queued;
  }

  public async cancelDownload(taskId: string): Promise<DownloadTaskRecord | null> {
    const existing = this.tasksMap.get(taskId);
    if (!existing) return null;

    const timer = this.retryTimers.get(taskId);
    if (timer) {
      clearTimeout(timer);
      this.retryTimers.delete(taskId);
    }
    this.queue.remove(taskId);

    const controller = this.controllers.get(taskId);
    if (controller) {
      controller.abort('cancelled');
      this.controllers.delete(taskId);
    }

    if (existing.state === 'completed' || existing.state === 'cancelled') {
      return existing;
    }

    const machine = new DownloadTaskStateMachine(existing);
    const cancelled = machine.transition('cancelled', {
      speedBytesPerSec: 0,
      etaSeconds: null,
      bytesReceived: 0,
      progressPct: 0,
      statusNote: 'Cancelled by user; temporary bytes cleared.',
    });
    await this.persistence.deleteTaskChunks(taskId);
    this.tempCacheBytes = await this.persistence.getTempBytesEstimate();
    await this.saveAndBroadcastTask(cancelled);
    await this.recordHistory(cancelled, 'cancelled');
    this.scheduler.markComplete(taskId);
    return cancelled;
  }

  public async retryDownload(taskId: string): Promise<DownloadTaskRecord> {
    const existing = this.tasksMap.get(taskId);
    if (!existing) {
      throw new Error(`Download task ${taskId} not found.`);
    }
    const machine = new DownloadTaskStateMachine(existing);
    const queued = machine.transition('queued', {
      error: null,
      retryCount: 0,
      statusNote: 'Re-queued for retry...',
    });
    await this.saveAndBroadcastTask(queued);
    this.queue.enqueue(taskId);
    this.scheduler.pump();
    return queued;
  }

  public async clearCompleted(): Promise<void> {
    for (const [id, task] of this.tasksMap.entries()) {
      if (task.state === 'completed' || task.state === 'cancelled') {
        await this.persistence.deleteTask(id);
        this.tasksMap.delete(id);
      }
    }
    this.tempCacheBytes = await this.persistence.getTempBytesEstimate();
    this.emit();
  }

  public async clearTempData(): Promise<number> {
    // Only delete chunks for tasks not actively downloading
    for (const task of this.tasksMap.values()) {
      if (!this.scheduler.isTaskActive(task.id) && task.state !== 'downloading') {
        await this.persistence.deleteTaskChunks(task.id);
        if (task.state === 'paused' || task.state === 'failed') {
          const reset = {
            ...task,
            bytesReceived: 0,
            progressPct: 0,
            statusNote: 'Temporary chunks cleaned up; next resume starts from beginning.',
            updatedAtIso: new Date().toISOString(),
          };
          await this.saveAndBroadcastTask(reset);
        }
      }
    }
    this.tempCacheBytes = await this.persistence.getTempBytesEstimate();
    this.emit();
    return this.tempCacheBytes;
  }

  public async clearHistory(): Promise<void> {
    await this.persistence.clearHistoryEntries();
    this.historyList = [];
    this.emit();
  }

  private async executeTask(taskId: string): Promise<void> {
    const initial = this.tasksMap.get(taskId);
    if (!initial || initial.state === 'paused' || initial.state === 'cancelled') {
      this.scheduler.markComplete(taskId);
      return;
    }

    const controller = new AbortController();
    this.controllers.set(taskId, controller);
    const machine = new DownloadTaskStateMachine(initial);

    try {
      const resolving = machine.transition('resolving', {
        error: null,
        statusNote: 'Connecting to authorized source...',
      });
      await this.saveAndBroadcastTask(resolving);

      const transfer = await this.worker.transfer(machine, controller.signal, (snap) => {
        this.tasksMap.set(snap.id, snap);
        this.emit();
      });

      const verifying = machine.transition('verifying', {
        speedBytesPerSec: 0,
        etaSeconds: null,
        statusNote: 'Verifying SHA-256 checksum & binary audio container...',
      });
      await this.saveAndBroadcastTask(verifying);

      const verification = await this.validator.verifyDownloadedBlob({
        blob: transfer.completedBlob,
        fileNameHint: `${machine.snapshot.title}.${machine.snapshot.selectedFormat.toLowerCase()}`,
        expectedSizeBytes: machine.snapshot.expectedSizeBytes ?? transfer.totalBytes,
        expectedSha256: machine.snapshot.expectedSha256,
        expectedFormat: machine.snapshot.selectedFormat,
      });

      if (!verification.valid || !verification.qualityReport) {
        await this.persistence.deleteTaskChunks(taskId);
        throw (
          verification.error ??
          createMusicError(
            'AUDIO_ASSET_CORRUPTED',
            'Downloaded file failed integrity verification and was discarded.'
          )
        );
      }

      const qr = verification.qualityReport;
      const nowIso = new Date().toISOString();

      const storageEst = await this.offlineDb.getStorageEstimate();
      if (
        storageEst.quotaBytes !== null &&
        storageEst.usageBytes !== null &&
        storageEst.usageBytes + verification.actualSizeBytes > storageEst.quotaBytes
      ) {
        await this.persistence.deleteTaskChunks(taskId);
        throw createMusicError(
          'OFFLINE_STORAGE_FULL',
          'Browser offline storage quota exceeded while storing verified file.'
        );
      }

      await this.offlineDb.putAsset({
        trackId: machine.snapshot.trackId,
        title: machine.snapshot.title,
        artistName: machine.snapshot.artistName,
        codec: qr.verifiedProperties.codec ?? qr.reportedProperties.codec,
        fileSizeBytes: verification.actualSizeBytes,
        durationSec:
          qr.verifiedProperties.durationSec ??
          qr.estimatedProperties.durationSec ??
          machine.snapshot.durationSec ??
          null,
        checksumSha256: verification.sha256,
        ownershipClass: machine.snapshot.ownershipClass,
        licenseName: machine.snapshot.licenseName,
        licenseUrl: machine.snapshot.licenseUrl ?? null,
        providerName: machine.snapshot.providerLabel,
        downloadedAtIso: nowIso,
        lastVerifiedAtIso: nowIso,
        blob: transfer.completedBlob,
      });

      await this.persistence.deleteTaskChunks(taskId);
      this.tempCacheBytes = await this.persistence.getTempBytesEstimate();

      const completed = machine.transition('completed', {
        progressPct: 100,
        bytesReceived: verification.actualSizeBytes,
        totalBytes: verification.actualSizeBytes,
        codec: qr.verifiedProperties.codec ?? qr.reportedProperties.codec,
        sampleRateHz:
          qr.verifiedProperties.sampleRateHz ?? machine.snapshot.sampleRateHz ?? null,
        bitDepth: qr.verifiedProperties.bitDepth ?? machine.snapshot.bitDepth ?? null,
        verifiedSha256: verification.sha256,
        completedAtIso: nowIso,
        statusNote: `Verified (${qr.qualityLabel}) · SHA-256 confirmed.`,
      });
      await this.saveAndBroadcastTask(completed);
      await this.recordHistory(completed, 'completed');

      if (this.hooks.onAssetVerified) {
        try {
          await this.hooks.onAssetVerified(
            completed,
            verification.sha256,
            verification.actualSizeBytes
          );
        } catch {
          // Never fail a locally verified offline download due to background cloud sync
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      const latest = this.tasksMap.get(taskId);
      if (latest && (latest.state === 'paused' || latest.state === 'cancelled')) {
        return;
      }

      const infraError: MusicInfrastructureError =
        err && typeof err === 'object' && 'code' in err && 'message' in err
          ? (err as MusicInfrastructureError)
          : createMusicError(
              'DOWNLOAD_FAILED',
              err instanceof Error ? err.message : 'Download failed unexpectedly.',
              { provider: machine.snapshot.providerLabel, retryable: true }
            );

      const decision = this.retryPolicy.evaluate({
        attempt: machine.snapshot.retryCount,
        statusCode: infraError.statusCode,
        errorCode: infraError.code,
        isAborted: controller.signal.aborted,
      });

      if (decision.shouldRetry && infraError.retryable) {
        const retrying = machine.transition('retrying', {
          retryCount: machine.snapshot.retryCount + 1,
          error: infraError,
          speedBytesPerSec: 0,
          etaSeconds: null,
          statusNote: `${decision.reason} (attempt ${machine.snapshot.retryCount + 1}/${machine.snapshot.maxRetries})`,
        });
        await this.saveAndBroadcastTask(retrying);

        const timer = setTimeout(() => {
          this.retryTimers.delete(taskId);
          const current = this.tasksMap.get(taskId);
          if (!current || current.state !== 'retrying') return;
          const nextMachine = new DownloadTaskStateMachine(current);
          const reQueued = nextMachine.transition('queued', {
            statusNote: 'Retrying download...',
          });
          void this.saveAndBroadcastTask(reQueued).then(() => {
            this.queue.enqueue(taskId);
            this.scheduler.pump();
          });
        }, decision.delayMs);
        this.retryTimers.set(taskId, timer);
      } else {
        const failed = machine.fail(infraError);
        this.tempCacheBytes = await this.persistence.getTempBytesEstimate();
        await this.saveAndBroadcastTask(failed);
        await this.recordHistory(failed, 'failed', infraError.message);
      }
    } finally {
      this.controllers.delete(taskId);
      this.scheduler.markComplete(taskId);
    }
  }

  private async saveAndBroadcastTask(task: DownloadTaskRecord): Promise<void> {
    this.tasksMap.set(task.id, task);
    await this.persistence.saveTask(task);
    this.emit();
    if (this.hooks.onTaskPersisted) {
      try {
        await this.hooks.onTaskPersisted(task);
      } catch {
        // Cloud sync must remain non-blocking
      }
    }
  }

  private async recordHistory(
    task: DownloadTaskRecord,
    finalStatus: DownloadHistoryEntry['finalStatus'],
    errorMessage?: string
  ): Promise<void> {
    const entry: DownloadHistoryEntry = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `dlh-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      taskId: task.id,
      trackId: task.trackId,
      title: task.title,
      artistName: task.artistName,
      providerLabel: task.providerLabel,
      formatLabel: task.selectedFormat,
      finalStatus,
      fileSizeBytes: task.totalBytes ?? task.bytesReceived,
      errorMessage,
      recordedAtIso: new Date().toISOString(),
    };
    await this.persistence.addHistoryEntry(entry);
    this.historyList = [entry, ...this.historyList.filter((h) => h.id !== entry.id)];
    this.emit();

    if (this.hooks.onHistoryPersisted) {
      try {
        await this.hooks.onHistoryPersisted(entry);
      } catch {
        // Non-blocking
      }
    }
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }
}

export const defaultDownloadManager = new DownloadManager();
