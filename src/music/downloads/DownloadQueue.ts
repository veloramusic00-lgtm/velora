import type { DownloadTaskRecord } from './Download.types';

export class DownloadQueue {
  private readonly orderedTaskIds: string[] = [];
  private priorityByTaskId = new Map<string, number>();

  public syncFromTasks(tasks: DownloadTaskRecord[]): void {
    const queuedIds = tasks
      .filter((t) => t.state === 'queued')
      .sort((a, b) =>
        (b.priority ?? 50) - (a.priority ?? 50) ||
        a.createdAtIso.localeCompare(b.createdAtIso)
      )
      .map((t) => t.id);
    this.priorityByTaskId = new Map(
      tasks.map((task) => [task.id, task.priority ?? 50])
    );
    this.orderedTaskIds.length = 0;
    for (const id of queuedIds) {
      this.orderedTaskIds.push(id);
    }
  }

  public enqueue(taskId: string, priority = 50): void {
    if (!this.orderedTaskIds.includes(taskId)) {
      this.priorityByTaskId.set(taskId, priority);
      const insertIndex = this.orderedTaskIds.findIndex(
        (queuedId) =>
          priority > (this.priorityByTaskId.get(queuedId) ?? 50)
      );
      if (insertIndex >= 0) this.orderedTaskIds.splice(insertIndex, 0, taskId);
      else this.orderedTaskIds.push(taskId);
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
