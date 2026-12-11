export interface RetryDecision {
  shouldRetry: boolean;
  delayMs: number;
  reason: string;
}

export class DownloadRetryPolicy {
  private readonly maxRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;

  constructor(options: { maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number } = {}) {
    this.maxRetries = options.maxRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 1200;
    this.maxDelayMs = options.maxDelayMs ?? 15000;
  }

  public evaluate(params: {
    attempt: number;
    statusCode?: number;
    errorCode?: string;
    isAborted?: boolean;
  }): RetryDecision {
    if (params.isAborted) {
      return { shouldRetry: false, delayMs: 0, reason: 'Cancelled or paused by user.' };
    }

    if (
      params.errorCode === 'DOWNLOAD_NOT_PERMITTED' ||
      params.errorCode === 'AUDIO_ASSET_CORRUPTED'
    ) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: 'Non-recoverable permission or file integrity error.',
      };
    }

    if (params.statusCode && [400, 401, 403, 404, 410, 416, 451].includes(params.statusCode)) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Remote provider returned non-retryable HTTP ${params.statusCode}.`,
      };
    }

    if (params.attempt >= this.maxRetries) {
      return {
        shouldRetry: false,
        delayMs: 0,
        reason: `Exceeded maximum retry attempts (${this.maxRetries}).`,
      };
    }

    const exp = Math.min(this.maxDelayMs, this.baseDelayMs * 2 ** params.attempt);
    const jitter = Math.round(exp * 0.15);
    return {
      shouldRetry: true,
      delayMs: exp + jitter,
      reason: `Transient failure; retrying in ${Math.round((exp + jitter) / 1000)}s.`,
    };
  }
}

export const defaultDownloadRetryPolicy = new DownloadRetryPolicy();
