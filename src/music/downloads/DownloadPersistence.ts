import type {
  DownloadHistoryEntry,
  DownloadTaskRecord,
  PartialChunkRecord,
} from './Download.types';

const DB_NAME = 'velora_downloads_v2';
const DB_VERSION = 1;
const STORE_TASKS = 'tasks';
const STORE_CHUNKS = 'chunks';
const STORE_HISTORY = 'history';

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined';
}

let cachedDownloadsDbPromise: Promise<IDBDatabase> | null = null;

function openDownloadsDb(): Promise<IDBDatabase> {
  if (cachedDownloadsDbPromise) return cachedDownloadsDbPromise;
  cachedDownloadsDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_TASKS)) {
        db.createObjectStore(STORE_TASKS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_CHUNKS)) {
        const chunkStore = db.createObjectStore(STORE_CHUNKS, { keyPath: 'key' });
        chunkStore.createIndex('by_task', 'taskId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_HISTORY)) {
        db.createObjectStore(STORE_HISTORY, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedDownloadsDbPromise = null;
      };
      db.onclose = () => {
        cachedDownloadsDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedDownloadsDbPromise = null;
      reject(req.error ?? new Error('Failed to open VELORA downloads database.'));
    };
  });
  return cachedDownloadsDbPromise;
}

export class DownloadPersistence {
  private readonly memTasks = new Map<string, DownloadTaskRecord>();
  private readonly memChunks = new Map<string, PartialChunkRecord>();
  private readonly memHistory = new Map<string, DownloadHistoryEntry>();

  public async saveTask(task: DownloadTaskRecord): Promise<void> {
    if (!hasIndexedDb()) {
      this.memTasks.set(task.id, { ...task });
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TASKS, 'readwrite');
      tx.objectStore(STORE_TASKS).put(task);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to persist download task.'));
      };
    });
  }

  public async getAllTasks(): Promise<DownloadTaskRecord[]> {
    if (!hasIndexedDb()) {
      return Array.from(this.memTasks.values()).sort((a, b) =>
        b.createdAtIso.localeCompare(a.createdAtIso)
      );
    }
    const db = await openDownloadsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TASKS, 'readonly');
      const req = tx.objectStore(STORE_TASKS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as DownloadTaskRecord[]) ?? [];
        resolve(rows.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso)));
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed to read persisted download tasks.'));
      };
    });
  }

  public async deleteTask(taskId: string): Promise<void> {
    await this.deleteTaskChunks(taskId);
    if (!hasIndexedDb()) {
      this.memTasks.delete(taskId);
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_TASKS, 'readwrite');
      tx.objectStore(STORE_TASKS).delete(taskId);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to delete download task.'));
      };
    });
  }

  public async appendChunk(record: PartialChunkRecord): Promise<void> {
    if (!hasIndexedDb()) {
      this.memChunks.set(record.key, record);
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readwrite');
      tx.objectStore(STORE_CHUNKS).put(record);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to persist partial download chunk.'));
      };
    });
  }

  public async getTaskChunks(taskId: string): Promise<PartialChunkRecord[]> {
    if (!hasIndexedDb()) {
      return Array.from(this.memChunks.values())
        .filter((c) => c.taskId === taskId)
        .sort((a, b) => a.sequence - b.sequence);
    }
    const db = await openDownloadsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readonly');
      const index = tx.objectStore(STORE_CHUNKS).index('by_task');
      const req = index.getAll(taskId);
      req.onsuccess = () => {
        const chunks = (req.result as PartialChunkRecord[]) ?? [];
        resolve(chunks.sort((a, b) => a.sequence - b.sequence));
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed to read partial chunks.'));
      };
    });
  }

  public async deleteTaskChunks(taskId: string): Promise<void> {
    if (!hasIndexedDb()) {
      for (const [k, chunk] of this.memChunks.entries()) {
        if (chunk.taskId === taskId) this.memChunks.delete(k);
      }
      return;
    }
    const existing = await this.getTaskChunks(taskId);
    if (existing.length === 0) return;

    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readwrite');
      const store = tx.objectStore(STORE_CHUNKS);
      for (const chunk of existing) {
        store.delete(chunk.key);
      }
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to remove partial chunks.'));
      };
    });
  }

  public async assembleTaskBlob(taskId: string, mimeType: string): Promise<Blob> {
    const chunks = await this.getTaskChunks(taskId);
    const parts: BlobPart[] = chunks.map((chunk) => {
      const copy = new Uint8Array(chunk.bytes.byteLength);
      copy.set(chunk.bytes);
      return copy.buffer;
    });
    return new Blob(parts, { type: mimeType || 'application/octet-stream' });
  }

  public async getTempBytesEstimate(): Promise<number> {
    if (!hasIndexedDb()) {
      let total = 0;
      for (const chunk of this.memChunks.values()) {
        total += chunk.bytes.byteLength;
      }
      return total;
    }
    const db = await openDownloadsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readonly');
      const req = tx.objectStore(STORE_CHUNKS).getAll();
      req.onsuccess = () => {
        const rows = (req.result as PartialChunkRecord[]) ?? [];
        const total = rows.reduce((sum, item) => sum + (item.bytes?.byteLength ?? 0), 0);
        resolve(total);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed to measure temporary download cache.'));
      };
    });
  }

  public async clearAllTempChunks(): Promise<void> {
    if (!hasIndexedDb()) {
      this.memChunks.clear();
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CHUNKS, 'readwrite');
      tx.objectStore(STORE_CHUNKS).clear();
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to clear temporary download cache.'));
      };
    });
  }

  public async addHistoryEntry(entry: DownloadHistoryEntry): Promise<void> {
    if (!hasIndexedDb()) {
      this.memHistory.set(entry.id, { ...entry });
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).put(entry);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to store download history record.'));
      };
    });
  }

  public async getHistoryEntries(): Promise<DownloadHistoryEntry[]> {
    if (!hasIndexedDb()) {
      return Array.from(this.memHistory.values()).sort((a, b) =>
        b.recordedAtIso.localeCompare(a.recordedAtIso)
      );
    }
    const db = await openDownloadsDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readonly');
      const req = tx.objectStore(STORE_HISTORY).getAll();
      req.onsuccess = () => {
        const rows = (req.result as DownloadHistoryEntry[]) ?? [];
        resolve(rows.sort((a, b) => b.recordedAtIso.localeCompare(a.recordedAtIso)));
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed to read download history.'));
      };
    });
  }

  public async clearHistoryEntries(): Promise<void> {
    if (!hasIndexedDb()) {
      this.memHistory.clear();
      return;
    }
    const db = await openDownloadsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_HISTORY, 'readwrite');
      tx.objectStore(STORE_HISTORY).clear();
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed to clear download history.'));
      };
    });
  }
}

export const defaultDownloadPersistence = new DownloadPersistence();
