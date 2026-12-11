import { canTransitionDownloadState, type DownloadTaskRecord } from './Download.types';
import type { DownloadPersistence } from './DownloadPersistence';

/**
 * Transitions tasks interrupted mid-flight (resolving, downloading, retrying,
 * verifying) during browser refresh or tab crash cleanly back to paused or queued
 * without claiming completion.
 */
export async function recoverInterruptedTasks(
  persistence: DownloadPersistence
): Promise<DownloadTaskRecord[]> {
  const tasks = await persistence.getAllTasks();
  const recovered: DownloadTaskRecord[] = [];
  const nowIso = new Date().toISOString();

  for (const task of tasks) {
    if (
      task.state === 'downloading' ||
      task.state === 'resolving' ||
      task.state === 'retrying' ||
      task.state === 'verifying'
    ) {
      const nextState = task.state === 'verifying' ? 'failed' : 'paused';
      if (!canTransitionDownloadState(task.state, nextState)) {
        recovered.push(task);
        continue;
      }

      const chunks = await persistence.getTaskChunks(task.id);
      const savedBytes = chunks.reduce((sum, c) => sum + c.bytes.byteLength, 0);

      const updated: DownloadTaskRecord = {
        ...task,
        state: nextState,
        bytesReceived: savedBytes,
        speedBytesPerSec: 0,
        etaSeconds: null,
        progressPct:
          task.totalBytes && task.totalBytes > 0
            ? Math.min(99, Math.round((savedBytes / task.totalBytes) * 100))
            : 0,
        statusNote:
          nextState === 'paused'
            ? savedBytes > 0 && task.supportsRange
              ? `Interrupted by session restart (${(savedBytes / 1024).toFixed(0)} KB saved). Resume ready.`
              : 'Interrupted before completion. Ready to resume from start.'
            : 'Verification interrupted before commit. Retry to verify integrity.',
        updatedAtIso: nowIso,
      };
      await persistence.saveTask(updated);
      recovered.push(updated);
    } else {
      recovered.push(task);
    }
  }

  return recovered;
}
