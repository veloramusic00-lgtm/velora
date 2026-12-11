import {
  canTransitionDownloadState,
  type DownloadLifecycleState,
  type DownloadTaskRecord,
} from './Download.types';
import { createMusicError, type MusicInfrastructureError } from '../errors/musicErrors';

export class DownloadTaskStateMachine {
  private record: DownloadTaskRecord;

  constructor(initial: DownloadTaskRecord) {
    this.record = { ...initial };
  }

  public get snapshot(): DownloadTaskRecord {
    return { ...this.record };
  }

  public transition(
    nextState: DownloadLifecycleState,
    patch: Partial<DownloadTaskRecord> = {}
  ): DownloadTaskRecord {
    if (!canTransitionDownloadState(this.record.state, nextState)) {
      throw new Error(
        `Invalid download state transition: ${this.record.state} -> ${nextState} (task ${this.record.id})`
      );
    }

    this.record = {
      ...this.record,
      ...patch,
      state: nextState,
      updatedAtIso: new Date().toISOString(),
    };
    return this.snapshot;
  }

  public updateProgress(patch: {
    bytesReceived: number;
    totalBytes: number | null;
    speedBytesPerSec: number;
    etaSeconds: number | null;
    progressPct: number;
  }): DownloadTaskRecord {
    this.record = {
      ...this.record,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    };
    return this.snapshot;
  }

  public fail(error: MusicInfrastructureError): DownloadTaskRecord {
    return this.transition('failed', {
      error,
      speedBytesPerSec: 0,
      etaSeconds: null,
      statusNote: error.message,
    });
  }

  public static createErrorFromStatus(
    statusCode: number,
    providerLabel: string
  ): MusicInfrastructureError {
    if (statusCode === 401 || statusCode === 403) {
      return createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        `${providerLabel} denied download authorization (HTTP ${statusCode}).`,
        { provider: providerLabel, retryable: false, statusCode }
      );
    }
    if (statusCode === 404 || statusCode === 410 || statusCode === 451) {
      return createMusicError(
        'AUDIO_SOURCE_UNAVAILABLE',
        `${providerLabel} asset unavailable (HTTP ${statusCode}).`,
        { provider: providerLabel, retryable: false, statusCode }
      );
    }
    if (statusCode === 429 || statusCode >= 500) {
      return createMusicError(
        'DOWNLOAD_FAILED',
        `${providerLabel} returned temporary server error HTTP ${statusCode}.`,
        { provider: providerLabel, retryable: true, statusCode }
      );
    }
    return createMusicError(
      'DOWNLOAD_FAILED',
      `${providerLabel} failed download request (HTTP ${statusCode}).`,
      { provider: providerLabel, retryable: statusCode >= 500, statusCode }
    );
  }
}
