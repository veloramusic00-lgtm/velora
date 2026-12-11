import type { DownloadTaskRecord } from './Download.types';

export class DownloadQueue {
  private readonly orderedTaskIds: string[] = [];

  public syncFromTasks(tasks: DownloadTaskRecord[]): void {
    const queuedIds = tasks.filter((t) => t.state === 'queued').map((t) => t.id);
    this.orderedTaskIds.length = 0;
    for (const id of queuedIds) {
      this.orderedTaskIds.push(id);
    }
  }

  public enqueue(taskId: string): void {
    if (!this.orderedTaskIds.includes(taskId)) {
      this.orderedTaskIds.push(taskId);
    }
  }

  public remove(taskId: string): void {
    const idx = this.orderedTaskIds.indexOf(taskId);
    if (idx !== -1) {
      this.orderedTaskIds.splice(idx, 1);
    }
  }

  public dequeueNext(): string | null {
    return this.orderedTaskIds.shift() ?? null;
  }

  public size(): number {
    return this.orderedTaskIds.length;
  }

  public listIds(): string[] {
    return [...this.orderedTaskIds];
  }
}
