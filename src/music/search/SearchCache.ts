import type { NormalizedRecordingMetadata } from '../metadata/types/metadata.types';
import type { AudioSourceCandidate } from '../sources/types/source.types';
import { recordSearchMetric } from './SearchTelemetry';

export interface ProgressiveSearchCacheEntry {
  candidates: AudioSourceCandidate[];
  recordings: NormalizedRecordingMetadata[];
  artworkByRecordingId: Record<string, string>;
  expiresAtMs: number;
  staleUntilMs?: number;
  isStale?: boolean;
}

const DB_NAME = 'velora_nexus_search_cache_v1';
const STORE_NAME = 'search_results';
const TTL_MS = 20_000;
const STALE_TTL_MS = 120_000;
const MEMORY_CACHE_LIMIT = 40;
const memoryCache = new Map<string, ProgressiveSearchCacheEntry>();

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
    const startedAt = performance.now();
    const key = normalizeCacheKey(query);
    if (!key) return null;
    const memoryEntry = memoryCache.get(key);
    if (memoryEntry && (memoryEntry.staleUntilMs ?? memoryEntry.expiresAtMs) > Date.now()) {
      memoryCache.delete(key);
      memoryCache.set(key, memoryEntry);
      const isStale = memoryEntry.expiresAtMs <= Date.now();
      recordSearchMetric('cache_lookup_ms', performance.now() - startedAt, 'memory');
      recordSearchMetric('cache_hit', 0, isStale ? 'memory-stale' : 'memory');
      return { ...memoryEntry, isStale };
    }
    if (!isIndexedDbAvailable()) {
      recordSearchMetric('cache_lookup_ms', performance.now() - startedAt, 'unavailable');
      recordSearchMetric('cache_miss', 0, 'unavailable');
      return null;
    }

    try {
      const db = await openDb();
      return await new Promise<ProgressiveSearchCacheEntry | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).get(key);
        request.onsuccess = () => {
          const row = request.result as
            | (ProgressiveSearchCacheEntry & { key: string })
            | undefined;
          if (!row || (row.staleUntilMs ?? row.expiresAtMs) <= Date.now()) {
            recordSearchMetric('cache_miss', 0, 'indexeddb');
            resolve(null);
            return;
          }
          const entry = { ...row, isStale: row.expiresAtMs <= Date.now() };
          remember(key, entry);
          recordSearchMetric('cache_lookup_ms', performance.now() - startedAt, 'indexeddb');
          recordSearchMetric('cache_hit', 0, entry.isStale ? 'indexeddb-stale' : 'indexeddb');
          resolve(entry);
        };
        request.onerror = () =>
          reject(request.error ?? new Error('Unable to read the Nexus search cache.'));
      });
    } catch {
      recordSearchMetric('cache_lookup_ms', performance.now() - startedAt, 'error');
      return null;
    }
  },

  async put(
    query: string,
    entry: Omit<ProgressiveSearchCacheEntry, 'expiresAtMs'>
  ): Promise<void> {
    const key = normalizeCacheKey(query);
    if (!key) return;
    const value = {
      ...entry,
      expiresAtMs: Date.now() + TTL_MS,
      staleUntilMs: Date.now() + STALE_TTL_MS,
    };
    remember(key, value);
    if (!isIndexedDbAvailable()) return;

    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put({ key, ...value });
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(tx.error ?? new Error('Unable to write the Nexus search cache.'));
      });
    } catch {
      // Search remains functional when IndexedDB storage is unavailable.
    }
  },

  async invalidate(query?: string): Promise<void> {
    if (query === undefined) {
      memoryCache.clear();
      if (!isIndexedDbAvailable()) return;
      try {
        const db = await openDb();
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('Unable to clear the Nexus search cache.'));
        });
      } catch {
        // Search remains functional when IndexedDB storage is unavailable.
      }
      return;
    }

    const key = normalizeCacheKey(query);
    memoryCache.delete(key);
    if (!key || !isIndexedDbAvailable()) return;
    try {
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Unable to invalidate the Nexus search cache.'));
      });
    } catch {
      // Search remains functional when IndexedDB storage is unavailable.
    }
  },
};

function remember(key: string, value: ProgressiveSearchCacheEntry): void {
  memoryCache.delete(key);
  memoryCache.set(key, value);
  while (memoryCache.size > MEMORY_CACHE_LIMIT) {
    const oldestKey = memoryCache.keys().next().value;
    if (!oldestKey) break;
    memoryCache.delete(oldestKey);
  }
}
