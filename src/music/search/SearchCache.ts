import type { NormalizedRecordingMetadata } from '../metadata/types/metadata.types';
import type { AudioSourceCandidate } from '../sources/types/source.types';

export interface ProgressiveSearchCacheEntry {
  candidates: AudioSourceCandidate[];
  recordings: NormalizedRecordingMetadata[];
  artworkByRecordingId: Record<string, string>;
  expiresAtMs: number;
}

const DB_NAME = 'velora_nexus_search_cache_v1';
const STORE_NAME = 'search_results';
const TTL_MS = 20_000;

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!isIndexedDbAvailable()) {
    return Promise.reject(new Error('IndexedDB is unavailable.'));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Unable to open the Nexus search cache.'));
    };
  });
  return dbPromise;
}

function normalizeCacheKey(query: string): string {
  return query.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

export const searchCache = {
  async get(query: string): Promise<ProgressiveSearchCacheEntry | null> {
    if (!isIndexedDbAvailable()) return null;
    const key = normalizeCacheKey(query);
    if (!key) return null;

    try {
      const db = await openDb();
      return await new Promise<ProgressiveSearchCacheEntry | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).get(key);
        request.onsuccess = () => {
          const row = request.result as
            | (ProgressiveSearchCacheEntry & { key: string })
            | undefined;
          if (!row || row.expiresAtMs <= Date.now()) {
            resolve(null);
            return;
          }
          resolve(row);
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Unable to read the Nexus search cache.'));
      });
    } catch {
      return null;
    }
  },

  async put(
    query: string,
    entry: Omit<ProgressiveSearchCacheEntry, 'expiresAtMs'>
  ): Promise<void> {
    if (!isIndexedDbAvailable()) return;
    const key = normalizeCacheKey(query);
    if (!key) return;

    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({
          key,
          ...entry,
          expiresAtMs: Date.now() + TTL_MS,
        });
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Unable to write the Nexus search cache.'));
      });
    } catch {
      // Search remains functional when IndexedDB storage is unavailable.
    }
  },
};
