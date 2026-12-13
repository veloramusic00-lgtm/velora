import type { OwnershipClassification } from '../sources/types/source.types';

export interface OfflineStoredAssetRecord {
  trackId: string;
  title: string;
  artistName: string;
  codec: string;
  fileSizeBytes: number;
  durationSec: number | null;
  checksumSha256: string | null;
  ownershipClass: OwnershipClassification;
  licenseName: string;
  licenseUrl?: string | null;
  attribution?: string | null;
  providerName: string;
  downloadedAtIso: string;
  lastVerifiedAtIso: string;
  blob: Blob;
}

export interface OfflineStorageEstimate {
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
}

const DB_NAME = 'velora_offline_v1';
const DB_VERSION = 1;
const STORE_NAME = 'audio_blobs';

function isIndexedDbAvailable(): boolean {
  return typeof indexedDB !== 'undefined';
}

let cachedOfflineDbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (cachedOfflineDbPromise) return cachedOfflineDbPromise;
  cachedOfflineDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'trackId' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        cachedOfflineDbPromise = null;
      };
      db.onclose = () => {
        cachedOfflineDbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      cachedOfflineDbPromise = null;
      reject(req.error ?? new Error('Unable to open IndexedDB offline store.'));
    };
  });
  return cachedOfflineDbPromise;
}

export class OfflineDatabase {
  private readonly fallbackMemory = new Map<string, OfflineStoredAssetRecord>();

  public async getStorageEstimate(): Promise<OfflineStorageEstimate> {
    const hasEstimate =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.storage) &&
      typeof navigator.storage.estimate === 'function';

    if (!hasEstimate) {
      return { supported: isIndexedDbAvailable(), usageBytes: null, quotaBytes: null };
    }
    try {
      const est = await navigator.storage.estimate();
      return {
        supported: isIndexedDbAvailable(),
        usageBytes: typeof est.usage === 'number' ? est.usage : null,
        quotaBytes: typeof est.quota === 'number' ? est.quota : null,
      };
    } catch {
      return { supported: isIndexedDbAvailable(), usageBytes: null, quotaBytes: null };
    }
  }

  public async putAsset(record: OfflineStoredAssetRecord): Promise<void> {
    if (!isIndexedDbAvailable()) {
      this.fallbackMemory.set(record.trackId, record);
      return;
    }

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed saving offline audio asset.'));
      };
    });
  }

  public async getAsset(trackId: string): Promise<OfflineStoredAssetRecord | null> {
    if (!isIndexedDbAvailable()) {
      return this.fallbackMemory.get(trackId) ?? null;
    }

    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(trackId);
      req.onsuccess = () => {
        resolve((req.result as OfflineStoredAssetRecord | undefined) ?? null);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed reading offline audio asset.'));
      };
    });
  }

  public async listAssets(): Promise<OfflineStoredAssetRecord[]> {
    if (!isIndexedDbAvailable()) {
      return Array.from(this.fallbackMemory.values());
    }

    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        resolve((req.result as OfflineStoredAssetRecord[]) ?? []);
      };
      req.onerror = () => {
        reject(req.error ?? new Error('Failed listing offline audio assets.'));
      };
    });
  }

  public async deleteAsset(trackId: string): Promise<void> {
    this.fallbackMemory.delete(trackId);
    if (!isIndexedDbAvailable()) return;

    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(trackId);
      tx.oncomplete = () => {
        resolve();
      };
      tx.onerror = () => {
        reject(tx.error ?? new Error('Failed deleting offline audio asset.'));
      };
    });
  }
}

export const offlineDatabase = new OfflineDatabase();
