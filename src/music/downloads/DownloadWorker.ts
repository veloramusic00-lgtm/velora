import { createMusicError, sanitizeDiagnosticDetail } from '../errors/musicErrors';
import type { DownloadTaskRecord } from './Download.types';
import type { DownloadPersistence } from './DownloadPersistence';
import { DownloadSpeedEstimator } from './DownloadProgress';
import { DownloadTaskStateMachine } from './DownloadTask';

export interface WorkerTransferResult {
  completedBlob: Blob;
  mimeType: string;
  totalBytes: number;
  etag: string | null;
  lastModified: string | null;
  supportsRange: boolean;
}

export interface RefreshUrlContext {
  task: DownloadTaskRecord;
}

const CHUNK_FLUSH_THRESHOLD_BYTES = 128 * 1024;

function parseContentRangeStart(headerVal: string | null): {
  start: number;
  end: number | null;
  total: number | null;
} | null {
  if (!headerVal) return null;
  const match = headerVal.trim().match(/^bytes\s+(\d+)-(\d+|\*)\/(\d+|\*)$/i);
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] === '*' ? null : Number(match[2]);
  const total = match[3] === '*' ? null : Number(match[3]);
  if (!Number.isFinite(start)) return null;
  return { start, end, total };
}

export class DownloadWorker {
  private readonly persistence: DownloadPersistence;
  private readonly urlRefresher?: (ctx: RefreshUrlContext) => Promise<{
    url: string;
    expiresAtMs?: number | null;
  } | null>;

  constructor(
    persistence: DownloadPersistence,
    urlRefresher?: (ctx: RefreshUrlContext) => Promise<{
      url: string;
      expiresAtMs?: number | null;
    } | null>
  ) {
    this.persistence = persistence;
    this.urlRefresher = urlRefresher;
  }

  public async transfer(
    machine: DownloadTaskStateMachine,
    abortSignal: AbortSignal,
    onProgress: (snapshot: DownloadTaskRecord) => void
  ): Promise<WorkerTransferResult> {
    let task = machine.snapshot;

    // Guard safe scheme
    if (
      !task.sourceUrl.startsWith('https://') &&
      !task.sourceUrl.startsWith('http://localhost') &&
      !task.sourceUrl.startsWith('http://127.0.0.1') &&
      !task.sourceUrl.startsWith('blob:')
    ) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Blocked download from an unsafe or unsupported URL scheme.',
        { provider: task.providerLabel, retryable: false }
      );
    }

    // Refresh expired signed URL before opening request
    const isExpired =
      typeof task.expiresAtMs === 'number' && Date.now() >= task.expiresAtMs - 10_000;
    if (isExpired) {
      if (!this.urlRefresher) {
        throw createMusicError(
          'AUDIO_SOURCE_EXPIRED',
          'Signed download URL expired and cannot be automatically refreshed.',
          { provider: task.providerLabel, retryable: false }
        );
      }
      const refreshed = await this.urlRefresher({ task });
      if (!refreshed?.url) {
        throw createMusicError(
          'AUDIO_SOURCE_EXPIRED',
          'Failed to renew expired signed download URL.',
          { provider: task.providerLabel, retryable: false }
        );
      }
      task = machine.transition('resolving', {
        sourceUrl: refreshed.url,
        expiresAtMs: refreshed.expiresAtMs ?? null,
        statusNote: 'Renewed signed download authorization.',
      });
      onProgress(task);
    }

    const existingChunks = await this.persistence.getTaskChunks(task.id);
    const savedBytes = existingChunks.reduce((sum, c) => sum + c.bytes.byteLength, 0);

    // Avoid sending Range: bytes=<total>- (HTTP 416) if full payload chunks were already persisted
    if (task.totalBytes && task.totalBytes > 0 && savedBytes >= task.totalBytes) {
      const assembled = await this.persistence.assembleTaskBlob(
        task.id,
        'application/octet-stream'
      );
      if (assembled.size >= task.totalBytes) {
        return {
          completedBlob: assembled,
          mimeType: assembled.type || 'application/octet-stream',
          totalBytes: assembled.size,
          etag: task.etag ?? null,
          lastModified: task.lastModified ?? null,
          supportsRange: task.supportsRange,
        };
      }
    }

    const canAttemptResume = savedBytes > 0 && task.supportsRange;

    const headers = new Headers();
    if (canAttemptResume) {
      headers.set('Range', `bytes=${savedBytes}-`);
      if (task.etag || task.lastModified) {
        headers.set('If-Range', task.etag ?? task.lastModified ?? '');
      }
    }

    let response: Response;
    try {
      response = await fetch(task.sourceUrl, {
        method: 'GET',
        headers,
        signal: abortSignal,
      });
    } catch (err) {
      if (abortSignal.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      throw createMusicError(
        'NETWORK_TIMEOUT',
        `Network error while downloading from ${task.providerLabel}.`,
        {
          provider: task.providerLabel,
          retryable: true,
          detail: err instanceof Error ? err.message : String(err),
        }
      );
    }

    // Handle HTTP 416 (offset invalid -> wipe partial chunks & retry cleanly once)
    if (response.status === 416) {
      await this.persistence.deleteTaskChunks(task.id);
      throw createMusicError(
        'DOWNLOAD_FAILED',
        'Remote byte range no longer matches partial cache; restarting download.',
        { provider: task.providerLabel, retryable: true, statusCode: 416 }
      );
    }

    if (!response.ok) {
      throw DownloadTaskStateMachine.createErrorFromStatus(response.status, task.providerLabel);
    }

    const responseEtag = response.headers.get('etag');
    const responseLastMod = response.headers.get('last-modified');
    const acceptRanges = (response.headers.get('accept-ranges') ?? '').toLowerCase() === 'bytes';
    const mimeType = response.headers.get('content-type') || 'application/octet-stream';

    let startOffset = 0;
    let nextSequence = 0;
    let totalBytes: number | null = task.expectedSizeBytes ?? null;
    let supportsRange = task.supportsRange || acceptRanges;

    if (response.status === 206 && canAttemptResume) {
      const parsedRange = parseContentRangeStart(response.headers.get('content-range'));
      const etagChanged = Boolean(task.etag && responseEtag && task.etag !== responseEtag);

      if (parsedRange && parsedRange.start === savedBytes && !etagChanged) {
        startOffset = savedBytes;
        nextSequence = existingChunks.length;
        supportsRange = true;
        if (parsedRange.total !== null) {
          totalBytes = parsedRange.total;
        }
      } else {
        // Server returned non-matching slice or resource changed -> discard stale partial data
        await this.persistence.deleteTaskChunks(task.id);
        startOffset = 0;
        nextSequence = 0;
      }
    } else {
      // 200 OK full payload: ensure partial cache is wiped before writing offset 0
      if (existingChunks.length > 0) {
        await this.persistence.deleteTaskChunks(task.id);
      }
      const cl = Number(response.headers.get('content-length'));
      if (Number.isFinite(cl) && cl > 0) {
        totalBytes = cl;
      }
      startOffset = 0;
      nextSequence = 0;
    }

    task = machine.transition('downloading', {
      bytesReceived: startOffset,
      totalBytes,
      etag: responseEtag ?? task.etag ?? null,
      lastModified: responseLastMod ?? task.lastModified ?? null,
      supportsRange,
      statusNote: startOffset > 0 ? 'Resumed partial transfer.' : 'Downloading stream...',
    });
    await this.persistence.saveTask(task);
    onProgress(task);

    const estimator = new DownloadSpeedEstimator();
    let bytesReceived = startOffset;
    let lastEmitMs = 0;
    let pendingBuffer: Uint8Array[] = [];
    let pendingBytes = 0;

    const flushPendingChunks = async (): Promise<void> => {
      if (pendingBytes === 0) return;
      const merged = new Uint8Array(pendingBytes);
      let cursor = 0;
      for (const piece of pendingBuffer) {
        merged.set(piece, cursor);
        cursor += piece.byteLength;
      }
      const chunkOffset = bytesReceived - pendingBytes;
      await this.persistence.appendChunk({
        key: `${task.id}:${String(nextSequence).padStart(7, '0')}`,
        taskId: task.id,
        sequence: nextSequence,
        offsetStart: chunkOffset,
        bytes: merged,
      });
      nextSequence += 1;
      pendingBuffer = [];
      pendingBytes = 0;
    };

    const reader = response.body?.getReader();
    if (reader) {
      try {
        while (true) {
          if (abortSignal.aborted) {
            await flushPendingChunks();
            throw new DOMException('Aborted', 'AbortError');
          }
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            pendingBuffer.push(value);
            pendingBytes += value.byteLength;
            bytesReceived += value.byteLength;

            if (pendingBytes >= CHUNK_FLUSH_THRESHOLD_BYTES) {
              await flushPendingChunks();
              const updatedStats = estimator.sample(bytesReceived, totalBytes);
              task = machine.updateProgress({
                bytesReceived,
                totalBytes,
                ...updatedStats,
              });
              await this.persistence.saveTask(task);
              onProgress(task);
              lastEmitMs = Date.now();
            } else if (Date.now() - lastEmitMs >= 120) {
              const updatedStats = estimator.sample(bytesReceived, totalBytes);
              task = machine.updateProgress({
                bytesReceived,
                totalBytes,
                ...updatedStats,
              });
              onProgress(task);
              lastEmitMs = Date.now();
            }
          }
        }
        await flushPendingChunks();
      } catch (err) {
        await flushPendingChunks().catch(() => undefined);
        if (err instanceof DOMException && err.name === 'AbortError') {
          throw err;
        }
        if (abortSignal.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        throw createMusicError(
          'NETWORK_TIMEOUT',
          `Stream interrupted while downloading from ${task.providerLabel}.`,
          {
            provider: task.providerLabel,
            retryable: true,
            detail: sanitizeDiagnosticDetail(err instanceof Error ? err.message : String(err)),
          }
        );
      }
    } else {
      const ab = await response.arrayBuffer();
      const bytes = new Uint8Array(ab);
      if (bytes.byteLength > 0) {
        pendingBuffer.push(bytes);
        pendingBytes = bytes.byteLength;
        bytesReceived += bytes.byteLength;
        await flushPendingChunks();
      }
    }

    const finalTotal = totalBytes ?? bytesReceived;
    task = machine.updateProgress({
      bytesReceived,
      totalBytes: finalTotal,
      speedBytesPerSec: 0,
      etaSeconds: 0,
      progressPct: 100,
    });
    await this.persistence.saveTask(task);
    onProgress(task);

    const completedBlob = await this.persistence.assembleTaskBlob(task.id, mimeType);
    return {
      completedBlob,
      mimeType,
      totalBytes: completedBlob.size,
      etag: responseEtag ?? task.etag ?? null,
      lastModified: responseLastMod ?? task.lastModified ?? null,
      supportsRange,
    };
  }
}
