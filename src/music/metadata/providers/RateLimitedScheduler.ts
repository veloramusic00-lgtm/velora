import { createMusicError } from '../../errors/musicErrors';

export interface SchedulerOptions {
  providerName: string;
  minIntervalMs?: number;
  maxRetries?: number;
  backoffBaseMs?: number;
  timeoutMs?: number;
}

export class RateLimitedScheduler {
  private readonly providerName: string;
  private readonly minIntervalMs: number;
  private readonly maxRetries: number;
  private readonly backoffBaseMs: number;
  private readonly timeoutMs: number;
  private queue: Promise<void> = Promise.resolve();
  private lastDispatchMs = 0;

  constructor(options: SchedulerOptions) {
    this.providerName = options.providerName;
    this.minIntervalMs = options.minIntervalMs ?? 1050;
    this.maxRetries = options.maxRetries ?? 2;
    this.backoffBaseMs = options.backoffBaseMs ?? 800;
    this.timeoutMs = options.timeoutMs ?? 9000;
  }

  public async schedule<T>(
    task: (signal: AbortSignal) => Promise<T>,
    externalSignal?: AbortSignal
  ): Promise<T> {
    if (externalSignal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }

    const run = this.queue.then(async () => {
      if (externalSignal?.aborted) {
        throw new DOMException('Request aborted', 'AbortError');
      }

      const elapsed = Date.now() - this.lastDispatchMs;
      if (this.lastDispatchMs > 0 && elapsed < this.minIntervalMs) {
        await this.sleep(this.minIntervalMs - elapsed, externalSignal);
      }

      let attempt = 0;
      while (true) {
        this.lastDispatchMs = Date.now();
        const controller = new AbortController();
        const onAbort = () => controller.abort();
        externalSignal?.addEventListener('abort', onAbort, { once: true });
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);

        try {
          return await task(controller.signal);
        } catch (err) {
          if (externalSignal?.aborted) {
            throw err;
          }
          const isTimeout =
            err instanceof DOMException && err.name === 'AbortError' && !externalSignal?.aborted;
          const statusCode =
            err && typeof err === 'object' && 'statusCode' in err
              ? Number((err as { statusCode?: unknown }).statusCode)
              : undefined;
          const retryAfterMs =
            err && typeof err === 'object' && 'retryAfterMs' in err
              ? Number((err as { retryAfterMs?: unknown }).retryAfterMs)
              : undefined;

          const retryableStatus = statusCode === 429 || statusCode === 503;
          if ((retryableStatus || isTimeout) && attempt < this.maxRetries) {
            attempt += 1;
            const backoff =
              retryAfterMs && Number.isFinite(retryAfterMs) && retryAfterMs > 0
                ? retryAfterMs
                : this.backoffBaseMs * 2 ** (attempt - 1);
            await this.sleep(backoff, externalSignal);
            continue;
          }

          if (isTimeout) {
            throw createMusicError('NETWORK_TIMEOUT', `${this.providerName} request timed out.`, {
              provider: this.providerName,
              retryable: true,
            });
          }
          throw err;
        } finally {
          clearTimeout(timer);
          externalSignal?.removeEventListener('abort', onAbort);
        }
      }
    });

    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const id = setTimeout(() => {
        signal?.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      const onAbort = () => {
        clearTimeout(id);
        reject(new DOMException('Request aborted', 'AbortError'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
    });
  }
}
