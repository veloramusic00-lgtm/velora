import type { DownloadQueue } from './DownloadQueue';

export class DownloadScheduler {
  private maxConcurrent: number;
  private readonly activeTaskIds = new Set<string>();
  private readonly queue: DownloadQueue;
  private readonly dispatchHandler: (taskId: string) => void;

  constructor(
    queue: DownloadQueue,
    dispatchHandler: (taskId: string) => void,
    maxConcurrent = 2
  ) {
    this.queue = queue;
    this.dispatchHandler = dispatchHandler;
    this.maxConcurrent = Math.max(1, Math.min(6, maxConcurrent));
  }

  public setMaxConcurrent(limit: number): void {
    this.maxConcurrent = Math.max(1, Math.min(6, Math.round(limit)));
    this.pump();
  }

  public getMaxConcurrent(): number {
    return this.maxConcurrent;
  }

  public getActiveCount(): number {
    return this.activeTaskIds.size;
  }

  public isTaskActive(taskId: string): boolean {
    return this.activeTaskIds.has(taskId);
  }

  public markComplete(taskId: string): void {
    this.activeTaskIds.delete(taskId);
    this.pump();
  }

  public pump(): void {
    while (this.activeTaskIds.size < this.maxConcurrent) {
      const nextId = this.queue.dequeueNext();
      if (!nextId) break;
      if (this.activeTaskIds.has(nextId)) continue;
      this.activeTaskIds.add(nextId);
      this.dispatchHandler(nextId);
    }
  }
}
